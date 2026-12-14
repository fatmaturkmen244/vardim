"""Çevrimdışı yedek: mod seçimi, önbellek, en yakın açık güvenli nokta ve
önbellekteki veriyle (ağ olmadan) QUBO rotası. app/web/offline.js ve engine.js Node ile çalıştırılır."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

WEB = Path(__file__).resolve().parents[2] / "app" / "web"
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node yok")


def run_js(body: str):
    src = (
        f"const O=require({json.dumps(str(WEB / 'offline.js'))});"
        f"const E=require({json.dumps(str(WEB / 'engine.js'))});"
        "const mem=()=>{const m={};return {getItem:k=>k in m?m[k]:null,setItem:(k,v)=>{m[k]=String(v)}}};"
        f"const out=(()=>{{{body}}})();process.stdout.write(JSON.stringify(out));"
    )
    r = subprocess.run([NODE, "-e", src], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_mode_falls_back_to_offline():
    r = run_js("""return [
      O.chooseMode({online:true,key:'k',forceOffline:false}),
      O.chooseMode({online:false,key:'k',forceOffline:false}),
      O.chooseMode({online:true,key:'',forceOffline:false}),
      O.chooseMode({online:true,key:'k',forceOffline:true}),
      O.chooseMode({online:true,key:'k',forceOffline:false,googleFailed:true})]""")
    assert r == ["google", "offline", "offline", "offline", "offline"]


def test_places_cache_roundtrip_and_expiry():
    r = run_js("""const s=mem();
      O.savePlaces(s,[{lat:40.98,lon:29.02,name:'A Eczanesi',cat:'eczane',open:true}],1000);
      const n=O.savePlaces(s,[{lat:40.98,lon:29.02,name:'A Eczanesi',cat:'eczane'},{lat:40.99,lon:29.03,name:'B Karakolu',cat:'karakol'}],2000);
      return [n, O.loadPlaces(s,3000).map(p=>p.name), O.loadPlaces(s,2000+31*864e5).length]""")
    assert r == [2, ["A Eczanesi", "B Karakolu"], 0]


def test_nearest_open_safe_points_with_direction():
    r = run_js("""const from={lat:41.0,lon:29.0};
      const pts=[{lat:41.01,lon:29.0,name:'Kuzey Karakolu',cat:'karakol',open:null},
                 {lat:41.0,lon:29.002,name:'Kapali Eczane',cat:'eczane',open:false},
                 {lat:41.0,lon:29.02,name:'Dogu Hastanesi',cat:'hastane',open:true},
                 {lat:41.0,lon:29.001,name:'Kafe',cat:'kafe',open:true},
                 {lat:41.0101,lon:29.0,name:'Kuzey Karakolu',cat:'karakol',open:null}];
      return O.nearestOpenSafe(from,pts,new Set(['karakol','hastane','eczane']),3).map(p=>[p.name,p.yon,p.dist_m])""")
    assert [x[:2] for x in r] == [["Kuzey Karakolu", "K"], ["Dogu Hastanesi", "D"]]
    assert 1100 < r[0][2] < 1125 and 1670 < r[1][2] < 1690


def test_opening_hours_and_zone_guard():
    r = run_js("""const p=[{open:{day:1,hour:22,minute:0},close:{day:2,hour:2,minute:0}}];
      return [O.openAt(p,1,23), O.openAt(p,2,1), O.openAt(p,2,3), O.openAt([{open:{day:0,hour:0}}],3,4), O.openAt([],1,1),
              O.zoneCoversOrigin({lat:40.9842,lon:29.0262},{lat:40.9845,lon:29.0262},100),
              O.zoneCoversOrigin({lat:40.9860,lon:29.0290},{lat:40.9842,lon:29.0262},100)]""")
    assert r == [True, True, False, True, None, True, False]


def test_offline_route_from_cached_data_only():
    """Ağ yokken: sayfanın önbelleğe aldığı pilot-data.json ile tarayıcı motoru rota üretir."""
    data = str(WEB / "pilot-data.json")
    r = run_js(f"""const D=JSON.parse(require('fs').readFileSync({json.dumps(data)},'utf8'));
      const e=new E(D);const o=e.nearest(40.988656,29.036334);
      const r=e.optimize(o,[{{lat:40.988692,lon:29.034301,radius_m:100}}],{{hour:23}});
      return [r.quantum_route.risk_violations,r.quantum_route.risk_distance_m,!!r.quantum_route.target,r.classical_shortest_route.risk_distance_m>0,O.insidePilot({{lat:40.988656,lon:29.036334}},{{lat:D.pilot.lat,lon:D.pilot.lon,radius_m:D.pilot.radius_m}})]""")
    assert r == [0, 0, True, True, True]
