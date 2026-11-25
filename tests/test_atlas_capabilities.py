"""Protocol fixtures are from the linked Atlas datasheets; no real bus is used."""
from dataclasses import dataclass
from threading import Event, Thread

import pytest

from growasist.atlas_catalog import ATLAS_MODELS, atlas_catalog, lookup_model
from growasist.hardware_gateway import I2CHardwareGateway, cancel_active_operations
from custom_components.hydroponic_system.hardware.atlas_ezo import AtlasEzoBus, AtlasDevice, AtlasProtocolError


class Replies:
    def __init__(self, responses):
        self.responses = list(responses)
        self.writes = []
    def write(self, address, payload):
        self.writes.append((address, payload))
    def read(self, address, length):
        return self.responses.pop(0)
    def close(self):
        pass


def test_ec_one_point_uses_vendor_syntax_and_rejects_nonfinite_references():
    transport = Replies([b'\x01\x00'])
    bus = AtlasEzoBus(transport=transport, sleep=lambda _: None)
    device = AtlasDevice(0x64, "EC")
    bus.calibrate(device, "one", 1413)
    assert transport.writes == [(0x64, b'Cal,1413')]
    for value in (float('nan'), float('inf'), -1):
        with pytest.raises(ValueError):
            bus.calibrate(device, "one", value)
    assert len(transport.writes) == 1


def test_output_parameters_accept_vendor_prefixes_and_reject_duplicates():
    transport = Replies([b'\x01?,O,%,mg\x00', b'\x01?O,EC,TDS\x00', b'\x01?O,EC,EC\x00'])
    bus = AtlasEzoBus(transport=transport, sleep=lambda _: None)
    assert bus.output_parameters(AtlasDevice(0x61, 'DO')) == ('%', 'MG')
    assert bus.output_parameters(AtlasDevice(0x64, 'EC')) == ('EC', 'TDS')
    with pytest.raises(AtlasProtocolError):
        bus.output_parameters(AtlasDevice(0x64, 'EC'))


def test_catalog_keeps_pump_identity_separate_from_sensor_and_unknown_models():
    assert len(atlas_catalog()) == 13
    assert lookup_model('pH').driver == 'atlas_ph'
    assert lookup_model('PMPL').address == 0x6D
    assert lookup_model('EZO-PMP-L').kind == 'pump'
    assert lookup_model('FLO').driver == 'atlas_flo'
    assert lookup_model('PMP-UNKNOWN') is None
    assert not ATLAS_MODELS['PMP'].capabilities()['read']
    assert not ATLAS_MODELS['PMP'].capabilities()['continuous_dispense']


class AtlasFixture:
    """Each address represents an independent circuit with named replies."""
    def __init__(self, devices, calls=None):
        self.devices = devices
        self.calls = calls if calls is not None else []
        self.closed = False
    def identify(self, address):
        self.calls.append((address, 'i'))
        spec = self.devices[address]
        if isinstance(spec, Exception):
            raise spec
        return AtlasDevice(address, spec['model'], '2.15')
    def output_parameters(self, device):
        self.calls.append((device.address, 'O,?'))
        return self.devices[device.address].get('outputs', ())
    def command(self, address, command, **kwargs):
        self.calls.append((address, command))
        if command.startswith('T,') and command != 'T,?':
            return ''
        default = '' if command == 'X' or (command.startswith('D,') and command != 'D,?') else '?T,25'
        result = self.devices[address].get(command, '?Cal,1' if command in {'Cal,?', 'Tcal,?'} else default)
        if isinstance(result, Exception):
            raise result
        return result
    def close(self):
        self.closed = True


def read(devices, assignments):
    calls = []
    gateway = I2CHardwareGateway(atlas_factory=lambda _: AtlasFixture(devices, calls))
    return gateway.read_devices(assignments), calls


def test_disconnected_rtd_is_invalid_without_hiding_healthy_ph():
    rows, _ = read({0x66: {'model': 'RTD', 'S,?': '?S,c', 'R': '-1023'},
                    0x63: {'model': 'pH', 'R': '6.12'}},
                   [{'address': 0x66, 'driver': 'atlas_rtd'}, {'address': 0x63, 'driver': 'atlas_ph'}])
    assert [(r['channel_id'], r['value'], r['quality']) for r in rows] == [
        ('water_temperature', None, 'invalid'), ('ph', 6.12, 'valid')]
    assert '-1023' in rows[0]['error']
    assert rows[1]['device_id'] == 'i2c_1_63'
    assert rows[1]['metadata']['calibration_status'] == '?Cal,1'


def test_missing_bus_for_one_probe_does_not_abort_the_other_probes():
    rows, _ = read({0x66: OSError('not connected'), 0x63: {'model': 'pH', 'R': '6.1'}},
                   [{'address': 0x66, 'driver': 'atlas_rtd'}, {'address': 0x63, 'driver': 'atlas_ph'}])
    assert rows[0]['quality'] == 'unavailable'
    assert rows[1]['quality'] == 'valid'


def test_wrong_identity_and_nonfinite_values_never_become_good_readings():
    rows, calls = read({0x63: {'model': 'PMP', 'R': '6.2'}, 0x62: {'model': 'ORP', 'R': 'NaN'}},
                      [{'address': 0x63, 'driver': 'atlas_ph'}, {'address': 0x62, 'driver': 'atlas_orp'}])
    assert all(row['quality'] == 'invalid' and row['value'] is None for row in rows)
    assert (0x63, 'R') not in calls


def test_do_wire_order_is_independent_from_output_query_order():
    rows, _ = read({0x61: {'model': 'DO', 'outputs': ('%', 'MG'), 'R': '8.91,98.2'}},
                   [{'address': 0x61, 'driver': 'atlas_do'}])
    assert [(r['channel_id'], r['value'], r['unit']) for r in rows] == [
        ('dissolved_oxygen', 8.91, 'mg/L'), ('dissolved_oxygen_saturation', 98.2, '%')]


@pytest.mark.parametrize('model,address,driver,outputs,raw,active,all_outputs,all_raw', [
    ('DO', 0x61, 'atlas_do', ('MG',), '3.58', ['dissolved_oxygen'], ('MG', '%'), '3.58,40'),
    ('EC', 0x65, 'atlas_ec', ('EC', 'TDS'), '500,270', ['ec', 'tds'],
     ('EC', 'TDS', 'S', 'SG'), '500,270,0.2,1'),
])
def test_output_recovery_keeps_disabled_channels_out_of_live_state(
        tmp_path, model, address, driver, outputs, raw, active, all_outputs, all_raw):
    from copy import deepcopy
    from growasist.telemetry import TelemetryStore

    path = tmp_path / 'telemetry.db'
    store = TelemetryStore(path)
    assignment = [{'address': address, 'driver': driver}]
    failed, _ = read({address: OSError('bus offline')}, assignment)
    store.record(failed)
    assert len(store.latest()) == len(ATLAS_MODELS[model].channels)

    recovered, _ = read({address: {'model': model, 'outputs': outputs, 'R': raw}}, assignment)
    store.record(recovered)
    assert [row['channel_id'] for row in store.latest()] == sorted(active)
    assert all(row['quality'] == 'valid' for row in store.latest())
    assert len(store.history()) == len(failed) + len(recovered)

    # A subsequent outage before the output query must still show a real error,
    # but cannot revive channels known to be disabled, including after restart.
    store = TelemetryStore(path)
    failed_again, _ = read({address: OSError('bus offline again')}, assignment)
    store.record(failed_again)
    assert [row['channel_id'] for row in store.latest()] == sorted(active)
    assert all(row['quality'] == 'unavailable' and row['value'] is None for row in store.latest())

    # Enabling outputs on the device must bring them back; no hardcoded DO mask.
    enabled, _ = read({address: {'model': model, 'outputs': all_outputs, 'R': all_raw}}, assignment)
    store.record(enabled)
    expected = sorted(channel.channel_id for channel in ATLAS_MODELS[model].channels)
    assert [row['channel_id'] for row in store.latest()] == expected
    assert all(row['quality'] == 'valid' for row in store.latest())
    # Delayed historical records cannot replace the newer output configuration.
    store.record(recovered)
    assert [row['channel_id'] for row in store.latest()] == expected
    malformed = deepcopy(recovered)
    for row in malformed:
        row['observed_at'] = 'not-a-date'
    store.record(malformed)
    assert [row['channel_id'] for row in store.latest()] == expected


@pytest.mark.parametrize('failure,quality', [(OSError('read failed'), 'unavailable'), ('bad-value', 'invalid')])
def test_do_failure_after_output_query_only_reports_enabled_channel(failure, quality):
    rows, _ = read({0x61: {'model': 'DO', 'outputs': ('MG',), 'R': failure}},
                   [{'address': 0x61, 'driver': 'atlas_do'}])
    assert [(row['channel_id'], row['quality'], row['value']) for row in rows] == [
        ('dissolved_oxygen', quality, None)]


def test_disabled_ec_field_does_not_relabel_tds_as_conductivity():
    rows, _ = read({0x64: {'model': 'EC', 'outputs': ('TDS',), 'R': '720'}},
                   [{'address': 0x64, 'driver': 'atlas_ec'}])
    assert len(rows) == 1
    assert rows[0]['channel_id'] == 'tds'
    assert rows[0]['unit'] == 'ppm'


@pytest.mark.parametrize('outputs,raw', [(('EC', 'TDS'), '1234'), (('NOPE',), '1234'), ((), '1234')])
def test_inconsistent_output_shape_is_invalid(outputs, raw):
    rows, _ = read({0x64: {'model': 'EC', 'outputs': outputs, 'R': raw}},
                   [{'address': 0x64, 'driver': 'atlas_ec'}])
    assert all(row['quality'] == 'invalid' and row['value'] is None for row in rows)


@pytest.mark.parametrize('model,driver,address,outputs,raw,settings,expected', [
    ('ORP', 'atlas_orp', 0x62, (), '225', {}, [('orp', 225, 'mV')]),
    ('CO2', 'atlas_co2', 0x69, ('PPM', 'T'), '680,32.1', {}, [('co2', 680, 'ppm'), ('internal_temperature', 32.1, '°C')]),
    ('O2', 'atlas_o2', 0x6c, ('%', 'PPT'), '20.95,209.5', {}, [('oxygen', 20.95, '%'), ('oxygen_ppt', 209.5, 'ppt')]),
    ('HUM', 'atlas_hum', 0x6f, ('HUM', 'T', 'DEW'), '60,25,Dew,16.7', {}, [('humidity', 60, '%'), ('air_temperature', 25, '°C'), ('dew_point', 16.7, '°C')]),
    ('PRS', 'atlas_prs', 0x6a, (), '1.228,bar', {'U,?': '?U,bar'}, [('pressure', 1.228, 'bar')]),
    ('RGB', 'atlas_rgb', 0x70, ('RGB', 'LUX', 'CIE'), '252,183,20,LUX,900,CIE,0.4,0.3,12', {},
     [('red', 252, None), ('green', 183, None), ('blue', 20, None), ('illuminance', 900, 'lx'), ('cie_x', 0.4, None), ('cie_y', 0.3, None), ('cie_Y', 12, None)]),
])
def test_extended_models_read_real_shapes(model, driver, address, outputs, raw, settings, expected):
    rows, _ = read({address: {'model': model, 'outputs': outputs, 'R': raw, **settings}},
                   [{'address': address, 'driver': driver}])
    assert all(row['quality'] == 'valid' for row in rows)
    assert [(row['channel_id'], row['value'], row['unit']) for row in rows] == expected


def test_flow_requires_explicit_volume_unit_and_uses_device_period():
    device = {0x68: {'model': 'FLO', 'outputs': ('TV', 'FR'), 'Frp,?': '?Frp,h', 'CF,?': '?CF,1', 'R': '50,2'}}
    rows, _ = read(device, [{'address': 0x68, 'driver': 'atlas_flo'}])
    assert all(row['quality'] == 'invalid' for row in rows)
    rows, _ = read(device, [{'address': 0x68, 'driver': 'atlas_flo', 'flow_volume_unit': 'L'}])
    assert [(r['channel_id'], r['unit'], r['quality']) for r in rows] == [('total_volume', 'L', 'valid'), ('flow_rate', 'L/h', 'valid')]


def test_compensation_uses_explicit_same_cycle_rtd_and_converts_fahrenheit():
    devices = {0x66: {'model': 'RTD', 'S,?': '?S,f', 'R': '68'}, 0x63: {'model': 'pH', 'R': '6.2'}}
    rows, calls = read(devices, [{'address': 0x63, 'driver': 'atlas_ph', 'temperature_source_id': 'i2c_1_66'},
                               {'address': 0x66, 'driver': 'atlas_rtd'}])
    assert rows[0]['value'] == 20
    assert (0x63, 'T,20') in calls
    assert rows[1]['metadata']['compensation_mode'] == 'mapped_rtd'
    devices[0x66]['R'] = '-1023'
    rows, calls = read(devices, [{'address': 0x63, 'driver': 'atlas_ph', 'temperature_source_id': 'i2c_1_66'},
                               {'address': 0x66, 'driver': 'atlas_rtd'}])
    assert all(row['quality'] == 'invalid' for row in rows)
    assert (0x63, 'R') not in calls


def test_pumps_are_never_polled_as_sensors():
    rows, calls = read({}, [{'address': 0x67, 'driver': 'atlas_pmp'}])
    assert rows == [] and calls == []


def test_gateways_share_one_reentrant_lock_per_bus():
    first, second, third = I2CHardwareGateway(1), I2CHardwareGateway(1), I2CHardwareGateway(2)
    assert first._lock is second._lock
    assert first._lock is not third._lock


def test_motor_shutdown_wakes_bounded_run():
    started, stopped = Event(), Event()
    class Inventory:
        def discover(self, _): return [type('Hat', (), {'mode1': 1, 'prescale': 121})()]
        def close(self): pass
    class Controller:
        def __init__(self, **kwargs): pass
        def timed_run(self, *args):
            started.set()
            self.stop_event.wait(5)
            stopped.set()
        def close(self): pass
    gateway = I2CHardwareGateway(motor_inventory_factory=lambda _: Inventory(), motor_controller_factory=Controller)
    worker = Thread(target=gateway.run_pump, args=(0x40, 'A', 3, 60))
    worker.start()
    assert started.wait(1)
    assert cancel_active_operations() >= 1
    worker.join(timeout=1)
    assert not worker.is_alive() and stopped.is_set()


def test_bounded_atlas_pump_uses_timed_mode_and_verifies_stop(monkeypatch):
    calls = []
    fixture = AtlasFixture({0x67: {'model': 'PMP', 'Cal,?': '?Cal,2', 'Dstart,?': '?Dstart,0', 'D,?': '?D,2.00,0'}}, calls)
    gateway = I2CHardwareGateway(atlas_factory=lambda _: fixture)
    monkeypatch.setattr(Event, 'wait', lambda self, timeout=None: False)
    result = gateway.run_atlas_pump({'address': 0x67, 'driver': 'atlas_pmp'}, 2, 10, confirmed=True)
    assert result['stopped'] is True
    assert (0x67, 'D,2,0.166667') in calls
    assert calls[-2:] == [(0x67, 'X'), (0x67, 'D,?')]
    assert fixture.closed


@pytest.mark.parametrize('volume,seconds,confirmed', [(float('nan'), 10, True), (10, 31, True), (11, 10, True), (1, 5, False)])
def test_atlas_pump_rejects_unbounded_inputs_without_opening_bus(volume, seconds, confirmed):
    gateway = I2CHardwareGateway(atlas_factory=lambda _: pytest.fail('must not open hardware'))
    with pytest.raises(ValueError):
        gateway.run_atlas_pump({'address': 0x67, 'driver': 'atlas_pmp'}, volume, seconds, confirmed=confirmed)


def test_atlas_pump_error_still_sends_stop():
    calls = []
    fixture = AtlasFixture({0x67: {'model': 'PMP', 'Cal,?': '?Cal,2', 'Dstart,?': '?Dstart,0',
                                 'D,2,0.166667': '*TOOFAST'}}, calls)
    gateway = I2CHardwareGateway(atlas_factory=lambda _: fixture)
    with pytest.raises(AtlasProtocolError):
        gateway.run_atlas_pump({'address': 0x67, 'driver': 'atlas_pmp'}, 2, 10, confirmed=True)
    assert calls[-1] == (0x67, 'X')
    assert fixture.closed


@pytest.mark.parametrize('reply', ['?Cal,0', '?Cal,1'])
def test_atlas_timed_dispense_requires_volume_time_calibration(reply):
    calls = []
    fixture = AtlasFixture({0x67: {'model': 'PMP', 'Cal,?': reply}}, calls)
    gateway = I2CHardwareGateway(atlas_factory=lambda _: fixture)
    with pytest.raises(ValueError):
        gateway.run_atlas_pump({'address': 0x67, 'driver': 'atlas_pmp'}, 2, 10, confirmed=True)
    assert not any(command.startswith('D,') for _, command in calls)


def test_shutdown_latch_rejects_queued_motor_requests_without_opening_bus():
    from growasist.hardware_gateway import allow_hardware_operations
    gateway = I2CHardwareGateway(motor_inventory_factory=lambda _: pytest.fail('must not open bus'))
    cancel_active_operations(shutdown=True)
    try:
        with pytest.raises(RuntimeError):
            gateway.run_pump(0x40, 'A', 2, 50)
    finally:
        allow_hardware_operations()


def test_linux_transport_rejects_partial_transactions_instead_of_returning_zero_data():
    from custom_components.hydroponic_system.hardware.linux_i2c import LinuxI2CBus
    from pathlib import Path
    bus = object.__new__(LinuxI2CBus)
    bus._fd = 3
    bus.path = Path('/dev/fake-i2c')
    bus._libc = type('Libc', (), {'ioctl': staticmethod(lambda *args: 0)})()
    with pytest.raises(OSError, match='Incomplete'):
        bus.read(0x63, 32)
    with pytest.raises(ValueError):
        bus.read(0, 32)
    with pytest.raises(ValueError):
        bus.read(0x63, 65536)
