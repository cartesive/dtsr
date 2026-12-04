"""Checks the DTSR 0.1 schema: the False Alarm manifest must pass, broken variants must fail.

Run from the repository root: python3 tests/test_schema.py
Needs the jsonschema package.
"""
import json, copy, sys, pathlib
from jsonschema import Draft202012Validator
ROOT=pathlib.Path(__file__).resolve().parent.parent
schema=json.load(open(sys.argv[1] if len(sys.argv)>1 else ROOT/"schema/dtsr-0.1.schema.json"))
good=json.load(open(sys.argv[2] if len(sys.argv)>2 else ROOT/"examples/false-alarm/manifest.json"))
Draft202012Validator.check_schema(schema)
V=Draft202012Validator(schema)
errs=list(V.iter_errors(good))
print("manifest errors:",len(errs))
for e in errs[:10]: print("  ",list(e.absolute_path),e.message[:120])
def metric(d,t,i): return next(m for m in d["outcomes"]["byTake"][t]["metrics"] if m["id"]==i)
def shot(d,i): return next(s for s in d["shots"] if s["id"]==i)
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
 "unknown effect": lambda d: shot(d,"rewind")["effects"][0].__setitem__("type","tape"),
 "effect with t and on": lambda d: shot(d,"rope-parts")["effects"][0].__setitem__("t",1),
 "gauge without series": lambda d: d["widgets"]["gauge"].pop("series"),
 "anchor on an entity": lambda d: d["scene"]["anchors"].__setitem__("ship",{"entity":"tanker-a"}),
 "bad epoch": lambda d: d["scene"]["clock"].__setitem__("epoch","2022-02-21"),
 "no takes": lambda d: d.__setitem__("takes",{}),
 "title without text": lambda d: shot(d,"river")["titles"][0].pop("text"),
 "cost in millions": lambda d: metric(d,"A","breakaway-cost").__setitem__("unit","$m"),
 "delay without unit": lambda d: metric(d,"C","misses").__setitem__("kind","delay"),
 "safety with unknown level": lambda d: metric(d,"C","misses").update(kind="safety",value="scary"),
 "bad likelihood": lambda d: d["outcomes"]["byTake"]["C"].__setitem__("risks",[{"event":"x","likelihood":"certain"}]),
 "bad consequence": lambda d: d["outcomes"]["byTake"]["C"].__setitem__("risks",[{"event":"x","consequence":"high"}]),
 "risk without event": lambda d: d["outcomes"]["byTake"]["A"]["risks"][0].pop("event"),
 "subject without name": lambda d: d["subjects"]["tanker"].pop("name"),
 "identifier without scheme": lambda d: d["subjects"]["wharf"].__setitem__("identifiers",[{"value":"WH-0031"}]),
 "empty subject list": lambda d: metric(d,"A","breakaway-cost").__setitem__("subject",[]),
 "bad relation": lambda d: d["metadata"].__setitem__("related",[{"id":"x","relation":"sequel"}]),
 "video href escapes package": lambda d: d["cuts"]["hero"].__setitem__("video",{"href":"../hero.mp4"}),
}
ok={"vendor effect x-sparkle": lambda d: shot(d,"rewind")["effects"][0].__setitem__("type","x-sparkle"),
    "unknown top-level member": lambda d: d.__setitem__("audio",{}),
    "safety as a level": lambda d: metric(d,"C","misses").update(kind="safety",value="major"),
    "risk rating": lambda d: d["outcomes"]["byTake"]["C"].__setitem__("risks",[{"event":"Breakaway","likelihood":"possible","consequence":"major"}]),
    "consequence alone": lambda d: d["outcomes"]["byTake"]["C"].__setitem__("risks",[{"event":"x","consequence":"minor"}]),
    "group of people": lambda d: d["subjects"].__setitem__("passengers",{"name":"Passengers","kind":"group","count":9}),
    "tracked item": lambda d: d["subjects"].__setitem__("pump",{"name":"Water pump","identifiers":[{"scheme":"serial","value":"P-88213"}]}),
    "several subjects": lambda d: metric(d,"A","breakaway-cost").__setitem__("subject",["tanker","wharf"]),
    "delay in minutes": lambda d: metric(d,"C","misses").update(kind="delay",value=42,unit="min"),
    "unknown metric kind": lambda d: metric(d,"C","misses").__setitem__("kind","emissions"),
    "cut with a video": lambda d: d["cuts"]["hero"].__setitem__("video",{"href":"https://example.org/hero.mp4","version":"0.4"}),
    "related scenario": lambda d: d["metadata"].__setitem__("related",[{"id":"ravenhall","relation":"related"}]),
    "no shots at all": lambda d: [d.pop(k) for k in("shots","cuts")]}
bad=0
for n,f in cases.items():
    d=copy.deepcopy(good); f(d); r=not V.is_valid(d); bad+=r; print("reject" if r else "MISSED",n)
for n,f in ok.items():
    d=copy.deepcopy(good); f(d); print("accept" if V.is_valid(d) else "WRONGLY REJECTED",n)
print(bad,"of",len(cases),"rejected")
wrong=[n for n,f in ok.items() if not V.is_valid((lambda d:(f(d),d)[1])(copy.deepcopy(good)))]
sys.exit(1 if errs or bad!=len(cases) or wrong else 0)
