"""Checks the DTSR 0.2 schema: the False Alarm manifest must pass, broken variants must fail.

Run from the repository root: python3 tests/test_schema.py
Needs the jsonschema package.
"""
import json, copy, sys, pathlib
from jsonschema import Draft202012Validator
ROOT=pathlib.Path(__file__).resolve().parent.parent
schema=json.load(open(sys.argv[1] if len(sys.argv)>1 else ROOT/"schema/dtsr-0.2.schema.json"))
good=json.load(open(sys.argv[2] if len(sys.argv)>2 else ROOT/"examples/false-alarm/manifest.json"))
Draft202012Validator.check_schema(schema)
V=Draft202012Validator(schema)
errs=list(V.iter_errors(good))
print("manifest errors:",len(errs))
for e in errs[:10]: print("  ",list(e.absolute_path),e.message[:120])
others=[p for p in sorted((ROOT/"examples").glob("*/manifest.json")) if len(sys.argv)<3 and p.parent.name!="false-alarm"]
for p in others:
    e=list(V.iter_errors(json.load(open(p)))); errs+=e; print(p.parent.name,"errors:",len(e))
    for x in e[:10]: print("  ",list(x.absolute_path),x.message[:120])
def metric(d,t,i): return next(m for m in d["outcomes"]["byTake"][t]["metrics"] if m["id"]==i)
def grade(d): return next(e for e in d["style"]["effects"] if e["type"]=="grade")
def shot(d,i): return next(s for s in d["shots"] if s["id"]==i)
WALK={"eye":{"entity":"walker"},"target":{"entity":"lookahead"}}
SIM={"model":"boids-crowd","version":"1.2","seed":37,"ensemble":{"runs":200,"run":37,"selection":"worst-case"}}
def sim(d,**over):
    p=copy.deepcopy(SIM); p.update(over); d["assets"]["take-c"].update(basis="simulated",production=p)
cases={
 "missing metadata": lambda d: d.pop("metadata"),
 "no authors": lambda d: d["metadata"].pop("authors"),
 "wrong version": lambda d: d.__setitem__("dtsr","1.0"),
 "bad basis": lambda d: d["takes"]["A"].__setitem__("basis","real"),
 "bad asset type": lambda d: d["assets"]["scene"].__setitem__("type","kml"),
 "href escapes package": lambda d: d["assets"]["wharf-model"].__setitem__("href","../../models/wharf.glb"),
 "dependency without usedBy": lambda d: d["assets"]["tug-model"].pop("usedBy"),
 "series without unit": lambda d: d["assets"]["current"].pop("unit"),
 "rate and to together": lambda d: shot(d,"gauge")["clock"].__setitem__("rate",5),
 "bad ISO duration": lambda d: shot(d,"river")["clock"].__setitem__("at","fri 16:20"),
 "bad ease": lambda d: shot(d,"rope-parts")["camera"].__setitem__("range",[48,120,"bounce"]),
 "camera missing pitch": lambda d: shot(d,"river")["camera"].pop("pitch"),
 "zero duration": lambda d: shot(d,"river").__setitem__("dur",0),
 "unknown effect": lambda d: shot(d,"rewind")["effects"][0].__setitem__("type","sparkle"),
 "0.1 effect rewind": lambda d: shot(d,"rewind")["effects"][0].__setitem__("type","rewind"),
 "0.1 effect fast-forward": lambda d: shot(d,"same-ending")["effects"][0].__setitem__("type","fast-forward"),
 "fade without edge": lambda d: shot(d,"river").__setitem__("effects",[{"type":"fade","dur":0.5}]),
 "bad fade edge": lambda d: shot(d,"river").__setitem__("effects",[{"type":"fade","edge":"middle"}]),
 "highlight without entity": lambda d: shot(d,"ropes").__setitem__("effects",[{"type":"highlight"}]),
 "trail without entity": lambda d: shot(d,"tanker").__setitem__("effects",[{"type":"trail","length":600}]),
 "0.1 effect flow": lambda d: d["style"]["effects"].append({"type":"flow","series":"current"}),
 "two-point camera with a heading": lambda d: shot(d,"river").__setitem__("camera",dict(WALK,heading=90)),
 "eye without target": lambda d: shot(d,"river").__setitem__("camera",{"eye":{"entity":"walker"}}),
 "unknown grade mode": lambda d: grade(d).__setitem__("mode","sepia"),
 "effect with t and on": lambda d: shot(d,"rope-parts")["effects"][0].__setitem__("t",1),
 "gauge without series": lambda d: d["widgets"]["gauge"].pop("series"),
 "anchor on an entity": lambda d: d["scene"]["anchors"].__setitem__("ship",{"entity":"tanker-a"}),
 "bad epoch": lambda d: d["scene"]["clock"].__setitem__("epoch","2022-02-21"),
 "no takes": lambda d: d.__setitem__("takes",{}),
 "title without text": lambda d: shot(d,"river")["titles"][0].pop("text"),
 "cost in millions": lambda d: metric(d,"A","breakaway-cost").__setitem__("unit","$m"),
 "delay without unit": lambda d: metric(d,"C","misses").__setitem__("kind","delay"),
 "safety with unknown level": lambda d: metric(d,"C","misses").update(kind="safety",value="scary"),
 "bad likelihood": lambda d: d["outcomes"]["byTake"]["C"]["ratings"]["miss"].__setitem__("likelihood","certain"),
 "bad consequence": lambda d: d["outcomes"]["byTake"]["A"]["ratings"]["breakaway"].__setitem__("consequence","high"),
 "risk without event": lambda d: d["outcomes"]["risks"]["miss"].pop("event"),
 "subject without name": lambda d: d["subjects"]["tanker"].pop("name"),
 "identifier without scheme": lambda d: d["subjects"]["wharf"].__setitem__("identifiers",[{"value":"WH-0031"}]),
 "empty subject list": lambda d: metric(d,"A","breakaway-cost").__setitem__("subject",[]),
 "bad relation": lambda d: d["metadata"].__setitem__("related",[{"id":"x","relation":"sequel"}]),
 "video href escapes package": lambda d: d["cuts"]["hero"].__setitem__("video",{"href":"../hero.mp4"}),
 "version 0.1": lambda d: d.__setitem__("dtsr","0.1"),
 "old basis word": lambda d: d["assets"]["current"].__setitem__("basis","modelled"),
 "counting asset without basis": lambda d: d["assets"]["take-a"].pop("basis"),
 "simulated without production": lambda d: d["assets"]["take-c"].__setitem__("basis","simulated"),
 "production without model": lambda d: d["assets"]["take-c"].update(basis="simulated",production={"seed":8}),
 "ensemble without selection": lambda d: sim(d,ensemble={"runs":200,"run":37}),
 "bad ensemble selection": lambda d: sim(d,ensemble={"runs":200,"run":37,"selection":"scariest"}),
 "bad metric scope": lambda d: metric(d,"C","misses").__setitem__("scope","all"),
 "encoding without meaning": lambda d: d["assets"]["take-a"].__setitem__("encodings",[{"channel":"color"}]),
}
ok={"vendor effect x-sparkle": lambda d: shot(d,"rewind")["effects"][0].__setitem__("type","x-sparkle"),
    "unknown top-level member": lambda d: d.__setitem__("audio",{}),
    "safety as a level": lambda d: metric(d,"C","misses").update(kind="safety",value="major"),
    "consequence alone": lambda d: d["outcomes"]["byTake"]["B"]["ratings"]["breakaway"].pop("likelihood"),
    "class of item by model": lambda d: d["subjects"].__setitem__("pump",{"name":"Water pump","identifiers":[{"scheme":"model","value":"Hyjet-HSJ370"}]}),
    "group of people": lambda d: d["subjects"].__setitem__("passengers",{"name":"Passengers","kind":"group","count":9}),
    "tracked item": lambda d: d["subjects"].__setitem__("pump",{"name":"Water pump","identifiers":[{"scheme":"serial","value":"P-88213"}]}),
    "several subjects": lambda d: metric(d,"A","breakaway-cost").__setitem__("subject",["tanker","wharf"]),
    "delay in minutes": lambda d: metric(d,"C","misses").update(kind="delay",value=42,unit="min"),
    "unknown metric kind": lambda d: metric(d,"C","misses").__setitem__("kind","emissions"),
    "cut with a video": lambda d: d["cuts"]["hero"].__setitem__("video",{"href":"https://example.org/hero.mp4","version":"0.4"}),
    "related scenario": lambda d: d["metadata"].__setitem__("related",[{"id":"ravenhall","relation":"related"}]),
    "fade out of a shot": lambda d: shot(d,"gone").__setitem__("effects",[{"type":"fade","edge":"out","dur":0.8}]),
    "highlight an entity": lambda d: shot(d,"ropes").__setitem__("effects",[{"type":"highlight","entity":"tanker-a","asset":"take-a","t":1,"until":2.5}]),
    "trail behind an entity": lambda d: shot(d,"gone").__setitem__("effects",[{"type":"trail","entity":"tanker-a","length":600}]),
    "vivid grade": lambda d: grade(d).__setitem__("mode","vivid"),
    "night grade": lambda d: grade(d).__setitem__("mode","night"),
    "vendor grade mode": lambda d: grade(d).__setitem__("mode","x-noir"),
    "tape on a forward shot": lambda d: shot(d,"gauge").__setitem__("effects",[{"type":"tape"}]),
    "0.1 production on a take is tolerated": lambda d: d["takes"]["A"].__setitem__("production",{"method":"hand-traced"}),
    "two-point camera on a shot": lambda d: shot(d,"river").__setitem__("camera",WALK),
    "two-point named camera": lambda d: d["cameras"].__setitem__("walk",WALK),
    "two-point handoff camera": lambda d: d["handoff"].__setitem__("camera",{"eye":"wharf","target":"wide"}),
    "no shots at all": lambda d: [d.pop(k) for k in("shots","cuts")],
    "dependency without basis": lambda d: d["assets"]["wharf-model"].pop("basis"),
    "simulated run of many": lambda d: sim(d),
    "metric across the ensemble": lambda d: metric(d,"C","misses").__setitem__("scope","ensemble"),
    "rating across the ensemble": lambda d: d["outcomes"]["byTake"]["C"]["ratings"]["miss"].__setitem__("scope","ensemble"),
    "take with no stated basis": lambda d: d["takes"]["B"].pop("basis")}
bad=0
for n,f in cases.items():
    d=copy.deepcopy(good); f(d); r=not V.is_valid(d); bad+=r; print("reject" if r else "MISSED",n)
for n,f in ok.items():
    d=copy.deepcopy(good); f(d); print("accept" if V.is_valid(d) else "WRONGLY REJECTED",n)
print(bad,"of",len(cases),"rejected")
wrong=[n for n,f in ok.items() if not V.is_valid((lambda d:(f(d),d)[1])(copy.deepcopy(good)))]
sys.exit(1 if errs or bad!=len(cases) or wrong else 0)
