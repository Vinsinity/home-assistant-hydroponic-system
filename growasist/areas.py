"""The appliance has one growing area and one set of growing settings."""
from copy import deepcopy
import math


def canonical_area(tracking, area_id):
    return tracking.get('area_aliases', {}).get(area_id, area_id)


def canonical_environment(tracking, environment_id):
    return tracking.get('environment_aliases', {}).get(environment_id, environment_id)


def initialize_workspace(state, tracking):
    if not tracking.get('single_area_id') or not tracking.get('single_environment_id'):
        from .legacy_workspace import migrate_areas, consolidate_area, consolidate_environment
        migrate_areas(state, tracking)
        consolidate_area(state, tracking)
        consolidate_environment(state, tracking)
    sync_workspace(state, tracking)
    tracking['domain_version'] = 5


def workspace(tracking):
    area = deepcopy(tracking['areas'][tracking['single_area_id']])
    environment = tracking['circuits'][tracking['single_environment_id']]
    area['growing'] = {key: deepcopy(environment.get(key)) for key in
        ('growing_method', 'growing_medium', 'working_volume_l')}
    area['environment_id'] = environment['id']
    area.pop('selected_environment_id', None)
    return area


def sync_workspace(state, tracking):
    area_id, environment_id = tracking['single_area_id'], tracking['single_environment_id']
    if set(tracking['areas']) != {area_id} or set(tracking['circuits']) != {environment_id}:
        raise ValueError('GrowAsist yalnızca tek yetiştirme alanı kullanır')
    area, environment = tracking['areas'][area_id], tracking['circuits'][environment_id]
    area.update(status='active', selected_environment_id=environment_id)
    environment.update(status='active', area_id=area_id, area=area['name'], timezone=area['timezone'])
    # Storage identifiers stay stable for existing photos and telemetry.
    tracking.update(selected_area_id=area_id, selected_environment_id=environment_id)
    profile = state.setdefault('system_profile', {})
    profile['cabin'] = {**deepcopy(area.get('dimensions', {})), 'name':area['name'], 'location':area.get('location','')}
    profile['lighting'] = deepcopy(area.get('lights', [{}])[0]) if area.get('lights') else {}
    profile['lights'] = deepcopy(area.get('lights', []))
    profile.setdefault('system', {}).update({key:environment[key] for key in ('growing_method','growing_medium')})
    profile['system']['system_volume_l'] = environment.get('working_volume_l', 0)
    collection = state.setdefault('cultivations', {'records': {}, 'order': [], 'active_id': None})
    active = [g for g in collection.get('records', {}).values() if g.get('active')]
    if len(active) > 1:
        raise ValueError('Aynı anda yalnızca bir yetiştirme döngüsü açık olabilir')
    collection.update(scope='global', active_id=active[0]['id'] if active else None)
    collection.pop('selected_area_id', None)
    state['active_stage'] = (active[0].get('transitions') or [{}])[-1].get('stage') if active else None

def number(value, field, maximum, *, integer=False):
    if value in (None, ''):
        return None
    if isinstance(value, bool):
        raise ValueError(f'{field} sayı olmalı')
    try:
        parsed = float(value)
    except (TypeError, ValueError):
        raise ValueError(f'{field} sayı olmalı') from None
    if not math.isfinite(parsed) or not 0 < parsed <= maximum or (integer and not parsed.is_integer()):
        raise ValueError(f'{field} 0’dan büyük ve en fazla {maximum} olmalı' + ('; tam sayı kullanın' if integer else ''))
    return int(parsed) if integer else round(parsed, 3)


def validate_area(record, tracking, state, *, importing=False):
    if not isinstance(record.get('status'), str) or record.get('status') not in {'active','archived'}:
        raise ValueError('Alan durumu geçersiz')
    if not isinstance(record.get('kind'), str) or record.get('kind') not in {'tent','room','greenhouse','outdoor','rack','other'}:
        raise ValueError('Alan türü geçersiz')
    dimensions = record.get('dimensions', {})
    if not isinstance(dimensions, dict):
        raise ValueError('Alan ölçüleri bir nesne olmalı')
    for key, label in (('width_cm','Genişlik'),('depth_cm','Derinlik'),('height_cm','Yükseklik')):
        number(dimensions.get(key), label, 10000)
    lights = record.get('lights', [])
    if not isinstance(lights, list) or len(lights) > 100:
        raise ValueError('En fazla 100 ışık grubu eklenebilir')
    ids, used_devices, devices = set(), set(), state.get('device_registry', {}).get('devices', {})
    for light in lights:
        if not isinstance(light, dict) or not light.get('id') or light['id'] in ids:
            raise ValueError('Işık kimliği eksik veya yineleniyor')
        ids.add(light['id'])
        if not (light.get('model') or light.get('brand') or light.get('power_w_each') or light.get('device_id')):
            raise ValueError('Işık için model, marka, güç veya bağlı cihaz girin')
        number(light.get('fixture_count'), 'Armatür sayısı', 1000, integer=True)
        number(light.get('power_w_each'), 'Armatür gücü', 100000)
        number(light.get('height_cm'), 'Işığın bitkiye uzaklığı', 10000)
        device_id = light.get('device_id')
        if device_id:
            device = devices.get(device_id)
            if not importing and (not device or device.get('role') not in {'light_dimmer','light_power'}):
                raise ValueError('Seçilen cihaz ışık kontrolü olarak tanımlı değil')
            if device_id in used_devices:
                raise ValueError('Aynı ışık kontrolünü bu alana yalnızca bir kez ekleyin')
            used_devices.add(device_id)
    environment_id = record.get('selected_environment_id')
    if environment_id:
        env = tracking['circuits'].get(environment_id)
        if not env or env.get('area_id') != record['id'] or env.get('status') == 'archived':
            raise ValueError('Yetiştirme ayarları alan kaydıyla uyuşmuyor')
