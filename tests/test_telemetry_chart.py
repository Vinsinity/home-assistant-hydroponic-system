"""Charts must cover the requested interval without inventing readings across gaps."""
from datetime import datetime,timedelta,timezone
import pytest
from growasist.storage import GrowAsistStore
from growasist.telemetry import TelemetryStore


def sample(age,value,**changes):
    return {'device_id':'sensor','channel_id':'ec','kind':'sensor','unit':'µS/cm','quality':'valid',
            'stale_after_seconds':90,'value':value,
            'observed_at':(datetime.now(timezone.utc)-timedelta(seconds=age)).isoformat(),**changes}


def test_chart_covers_more_than_ten_thousand_readings_and_preserves_extrema(tmp_path):
    store=GrowAsistStore(tmp_path/'chart.db');telemetry=TelemetryStore(store.database_path)
    rows=[sample((12051-i)*120,999 if i==1 else 2) for i in range(12051)]
    rows[0]['value']=0
    for start in range(0,len(rows),2000):telemetry.record(rows[start:start+2000])
    before=store.health()['revision_count']
    result=telemetry.chart(device_id='sensor',channel_id='ec',hours=720,points=480)
    assert result['summary']['count']==12051
    assert result['summary']['min']==0 and result['summary']['max']==999
    assert sum(p['count'] for p in result['points'])==12051
    assert 1<len(result['points'])<=480
    assert min(p['min'] for p in result['points'])==0
    assert max(p['max'] for p in result['points'])==999
    assert result['summary']['last']['value']==2
    assert store.health()['revision_count']==before


def test_chart_never_bridges_invalid_samples_or_silent_gaps(tmp_path):
    t=TelemetryStore(tmp_path/'chart.db')
    t.record([sample(1195,1),sample(1194,None,quality='unavailable'),sample(1193,2),sample(100,0),sample(80,3)])
    chart=t.chart(device_id='sensor',channel_id='ec',hours=1,points=60)
    assert chart['summary']['count']==4 and chart['summary']['invalid_count']==1
    assert chart['summary']['min']==0
    assert any(p['break_before'] for p in chart['points'] if p['timestamp']>datetime.now(timezone.utc).timestamp()-200)
    assert any(p['break_after'] for p in chart['points'])


def test_chart_single_point_empty_unit_change_boolean_and_device_isolation(tmp_path):
    t=TelemetryStore(tmp_path/'chart.db')
    t.record([sample(80,800,unit='mS/cm'),sample(70,True),sample(60,900,device_id='other'),sample(40,12)])
    chart=t.chart(device_id='sensor',channel_id='ec',hours=1)
    assert chart['unit']=='µS/cm'
    assert chart['summary']['count']==1 and chart['summary']['excluded_unit_count']==1
    assert chart['summary']['invalid_count']==1
    assert chart['summary']['mean']==12
    assert len(chart['points'])==1
    empty=t.chart(device_id='unknown',channel_id='ec',hours=1)
    assert empty['points']==[] and empty['summary']['last'] is None


@pytest.mark.parametrize('hours',[0,-1,float('nan'),float('inf'),2161])
def test_invalid_chart_interval_rejected(tmp_path,hours):
    t=TelemetryStore(tmp_path/'chart.db')
    with pytest.raises(ValueError):t.chart(device_id='sensor',channel_id='ec',hours=hours)
