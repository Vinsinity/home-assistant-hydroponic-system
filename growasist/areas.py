"""Physical grow spaces and their selected environment, independent of plants."""
from copy import deepcopy
import hashlib
import math


def canonical_area(tracking, area_id):
    """Resolve historical area references without rewriting immutable records."""
    return tracking.get('area_aliases', {}).get(area_id, area_id)


def consolidate_area(state, tracking):
    """Adopt one workspace, retaining source settings and all journal identities.

    Called once at appliance startup, before monitoring. Multiple running cycles
    must never be silently closed to satisfy the single-cycle invariant.
    """
    if tracking.get('single_area_id'):
        return False
    grows = state.get('cultivations', {}).get('records', {})
    if sum(bool(g.get('active')) for g in grows.values()) > 1:
        raise ValueError('Tek alana geçmeden önce eşzamanlı döngüleri tamamlayın; kayıtlar değiştirilmedi')
    areas = tracking['areas']
    original = deepcopy(areas)
    active = [a for a in areas.values() if a.get('status') != 'archived']
    area = areas.get(tracking.get('selected_area_id'))
    if not area or area.get('status') == 'archived':
        area = next(iter(active), None)
    if area is None:
        area = {'id': 'grow_area', 'name': 'Yetiştirme alanım', 'kind': 'other',
                'location': '', 'dimensions': {}, 'lights': [], 'timezone': 'Europe/Istanbul',
                'status': 'active', 'selected_environment_id': ''}
    area = deepcopy(area)
    target = area['id']
    # Keep the chosen space's dimensions; never add unrelated floor dimensions.
    # Light groups keep their original ids and settings; source copies stay archived.
    light_ids = {light['id'] for light in area.get('lights', [])}
    device_ids = {light.get('device_id') for light in area.get('lights', []) if light.get('device_id')}
    for source in active:
        if source['id'] == target:
            continue
        for light in source.get('lights', []):
            if light.get('device_id') and light['device_id'] in device_ids:
                continue
            item = deepcopy(light)
            if item['id'] in light_ids:
                item['id'] = _legacy_id(source['id'] + '_' + item['id'])
            light_ids.add(item['id'])
            if item.get('device_id'):
                device_ids.add(item['device_id'])
            area.setdefault('lights', []).append(item)
    if len(area.get('lights', [])) > 100:
        raise ValueError('Tek alanda en fazla 100 ışık grubu olabilir; kayıtlar değiştirilmedi')
    tracking['area_archive'] = original
    tracking['area_aliases'] = {key: target for key in original if key != target}
    tracking['areas'] = {target: area}
    tracking['single_area_id'] = tracking['selected_area_id'] = target
    tracking['domain_version'] = 4
    for environment in tracking['circuits'].values():
        environment.setdefault('original_area_id', environment.get('area_id', ''))
        environment.update(area_id=target, area=area['name'])
    for grow in grows.values():
        grow.setdefault('original_area_id', grow.get('area_id', ''))
        grow['area_id'] = target
    selected = area.get('selected_environment_id')
    environments = tracking['circuits']
    if not selected or selected not in environments or environments[selected].get('status') == 'archived':
        area['selected_environment_id'] = next((e['id'] for e in environments.values() if e.get('status') != 'archived'), '')
    sync_selected_area(state, tracking)
    return True


def consolidate_environment(state, tracking):
    """One tent owns one environment; every device monitors that environment."""
    if tracking.get('single_environment_id'):
        return False
    area = tracking['areas'][tracking['single_area_id']]
    environments = tracking['circuits']
    selected = environments.get(area.get('selected_environment_id'))
    if not selected or selected.get('status') == 'archived':
        selected = next((e for e in environments.values() if e.get('status') != 'archived'), None)
    if selected is None:
        selected = {'id': 'grow_environment', 'name': 'RDWC', 'growing_method': 'RDWC',
            'growing_medium': 'Water only', 'working_volume_l': 0,
            'timezone': area['timezone'], 'status': 'active'}
    selected = deepcopy(selected)
    target = selected['id']
    selected.update(area_id=area['id'], area=area['name'], status='active')
    tracking['environment_aliases'] = {key: target for key in environments if key != target}
    tracking['circuits'] = {target: selected}
    tracking['single_environment_id'] = tracking['selected_environment_id'] = target
    area['selected_environment_id'] = target
    for plant in tracking['plants'].values():
        if plant.get('circuit_id'):
            plant['circuit_id'] = target
    for placement in tracking['placements']:
        if placement.get('circuit_id'):
            placement['circuit_id'] = target
    for membership in tracking['memberships']:
        if membership.get('environment_id'):
            membership['environment_id'] = target
    for grow in state.get('cultivations', {}).get('records', {}).values():
        grow['environment_id'] = target
    for binding in state.get('channel_bindings', {}).values():
        binding.update(circuit_id=target, environment_id=target)
    sync_selected_area(state, tracking)
    return True


def canonical_environment(tracking, environment_id):
    return tracking.get('environment_aliases', {}).get(environment_id, environment_id)


def _legacy_id(name):
    return 'area_' + hashlib.sha256(name.casefold().encode()).hexdigest()[:20]


def migrate_areas(state, tracking):
    if tracking.get('areas_migrated'):
        return
    areas = tracking.setdefault('areas', {})
    profile = state.get('system_profile', {})
    cabin, light = profile.get('cabin', {}), profile.get('lighting', {})
    has_global = any(cabin.get(k) for k in ('name', 'location', 'width_cm', 'depth_cm', 'height_cm')) or any(light.get(k) for k in ('device_id', 'model', 'brand', 'power_w_each'))
    names = {e.get('area', '').strip() for e in tracking['circuits'].values() if e.get('area', '').strip()}
    global_name = cabin.get('name') or (next(iter(names)) if len(names) == 1 else 'Mevcut alan')
    if has_global:
        names.add(global_name)
    for name in sorted(names):
        area_id = _legacy_id(name)
        is_global = has_global and name == global_name
        fixtures = []
        if is_global and any(light.get(k) for k in ('device_id', 'model', 'brand', 'power_w_each')):
            fixtures = [{**deepcopy(light), 'id': 'legacy_light'}]
            for key in ('power_w_each', 'height_cm'):
                fixtures[0][key] = fixtures[0].get(key) or None
        areas.setdefault(area_id, {'id': area_id, 'name': name, 'kind': 'other',
            'location': cabin.get('location', '') if is_global else '',
            'dimensions': {key: cabin.get(key) or None if is_global else None for key in ('width_cm','depth_cm','height_cm')},
            'lights': fixtures, 'timezone': 'Europe/Istanbul', 'status': 'active',
            'selected_environment_id': '', 'source': 'legacy_system_profile' if is_global else 'legacy_environment_area'})
    for env in tracking['circuits'].values():
        name = env.get('area', '').strip()
        area_id = _legacy_id(name) if name else (_legacy_id(global_name) if has_global and len(areas) == 1 else '')
        env.setdefault('area_id', area_id)
        if area_id and not areas[area_id].get('selected_environment_id') and env.get('status') != 'archived':
            areas[area_id]['selected_environment_id'] = env['id']
    selected_env = tracking['circuits'].get(tracking.get('selected_environment_id'), {})
    selected_area = selected_env.get('area_id') or (next(iter(areas)) if len(areas) == 1 else '')
    tracking.setdefault('selected_area_id', '')
    tracking['selected_area_id'] = tracking['selected_area_id'] or selected_area
    if selected_env.get('area_id'):
        areas[selected_env['area_id']]['selected_environment_id'] = selected_env['id']
    for grow in state.get('cultivations', {}).get('records', {}).values():
        if grow.get('area_id'):
            continue
        environment = tracking['circuits'].get(grow.get('environment_id'), {})
        inferred = environment.get('area_id') or (selected_area if grow.get('active') and len(areas) == 1 else '')
        if inferred:
            grow['area_id'] = inferred
            # Existing snapshots remain unchanged; this only links the physical space.
    tracking['areas_migrated'] = True
    tracking['domain_version'] = 3
    if areas:
        sync_selected_area(state, tracking)


def sync_selected_area(state, tracking):
    area_id = tracking.get('selected_area_id', '')
    collection = state.setdefault('cultivations', {'records': {}, 'order': [], 'active_id': None})
    if not tracking.get('areas'):
        return
    # A pre-area cycle may have no environment at all. Give it an explicit
    # legacy space when the installation adopts areas, so it stays reachable.
    for grow in collection.get('records', {}).values():
        if not grow.get('active') or grow.get('area_id'):
            continue
        env = tracking.get('circuits', {}).get(grow.get('environment_id'), {})
        if env.get('area_id'):
            grow['area_id'] = env['area_id']
            continue
        legacy_id = _legacy_id('legacy_cycle_' + grow['id'])
        snapshot = grow.get('system_snapshot', {})
        cabin = snapshot.get('cabin', {})
        light = snapshot.get('lighting', {})
        lights = []
        if any(light.get(k) for k in ('device_id','model','brand','power_w_each')):
            lights = [{**deepcopy(light), 'id':'legacy_light', 'power_w_each':light.get('power_w_each') or None, 'height_cm':light.get('height_cm') or None}]
        tracking['areas'][legacy_id] = {'id':legacy_id, 'name':'Önceki döngü · ' + grow.get('name', grow['id'])[:90],
            'kind':'other', 'location':cabin.get('location',''), 'dimensions':{k:cabin.get(k) or None for k in ('width_cm','depth_cm','height_cm')},
            'lights':lights, 'timezone':env.get('timezone','Europe/Istanbul'), 'status':'active',
            'selected_environment_id':env.get('id',''), 'source':'legacy_cultivation'}
        if env:
            env['area_id'] = legacy_id
        grow['area_id'] = legacy_id
    collection.update(scope='area', selected_area_id=area_id)
    active = next((g for g in collection.get('records', {}).values() if g.get('active') and g.get('area_id', '') == area_id), None)
    collection['active_id'] = active['id'] if active else None
    state['active_stage'] = (active.get('transitions') or [{}])[-1].get('stage') if active else None
    area = tracking['areas'].get(area_id)
    if area:
        tracking['selected_environment_id'] = area.get('selected_environment_id', '')
    else:
        tracking['selected_environment_id'] = ''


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
            for area in tracking['areas'].values():
                if area['id'] != record['id'] and area.get('status') != 'archived' and any(l.get('device_id') == device_id for l in area.get('lights', [])):
                    raise ValueError('Bu ışık kontrolü başka bir alana bağlı')
    environment_id = record.get('selected_environment_id')
    if environment_id:
        env = tracking['circuits'].get(environment_id)
        if not env or env.get('area_id') != record['id'] or env.get('status') == 'archived':
            raise ValueError('Seçili ortam bu alanın aktif ortamlarından biri olmalı')
