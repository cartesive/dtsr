"""Checks the weakest-part rule in tools/basis.py against False Alarm and small made-up manifests.

Run from the repository root: python3 tests/test_basis.py
"""
import json, sys, pathlib
ROOT=pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"tools"))
from basis import take_basis, scenario_basis, tag, problems

def czml(basis,role="take",**more): return dict({"type":"czml","role":role,"href":"x.czml","basis":basis},**more)
MODEL={"type":"gltf","role":"dependency","href":"m.glb","usedBy":["a"],"basis":"illustrative"}
IMAGERY={"type":"imagery-xyz","role":"context","href":"https://example.org/{z}/{x}/{y}"}
def m(assets,take=None,context=()):
    """A manifest with one take, T, holding only what the rule reads."""
    t={"label":"T","assets":[k for k in assets if k not in context]}
    t.update(take or {})
    return {"assets":assets,"context":{"assets":list(context)},"takes":{"T":t}}
def raises(f):
    try: f()
    except ValueError: return True
    return False
ENC={"channel":"color","meaning":"x","basis":"illustrative"}
SERIES={"type":"series","role":"data","href":"s.json","unit":"kn","basis":"illustrative"}
SIM={"model":"boids","ensemble":{"runs":200,"run":250,"selection":"worst-case"}}

fa=json.load(open(ROOT/"examples/false-alarm/manifest.json"))
stronger=m({"a":czml("illustrative")},{"basis":"observed"})
checks={
 "False Alarm take A": lambda: take_basis(fa,"A")==("illustrative",True),
 "False Alarm take B": lambda: take_basis(fa,"B")==("illustrative",False),
 "False Alarm take C": lambda: take_basis(fa,"C")==("illustrative",False),
 "False Alarm scenario": lambda: scenario_basis(fa)==("illustrative",True),
 "False Alarm has no problems": lambda: problems(fa)==[],
 "tag observed": lambda: tag("observed",False)=="OBSERVED",
 "tag partly simulated": lambda: tag("simulated",True)=="PARTLY SIMULATED",
 "tag reconstructed": lambda: tag("reconstructed",False)=="RECONSTRUCTED",
 "all observed": lambda: take_basis(m({"a":czml("observed")}),"T")==("observed",False),
 "observed and reconstructed": lambda: take_basis(m({"a":czml("observed"),"b":czml("reconstructed")}),"T")==("reconstructed",True),
 "all simulated": lambda: take_basis(m({"a":czml("simulated"),"b":czml("simulated")}),"T")==("simulated",False),
 "a model does not count": lambda: take_basis(m({"a":czml("observed"),"mod":MODEL}),"T")==("observed",False),
 "imagery does not count": lambda: take_basis(m({"a":czml("observed"),"img":IMAGERY},context=["img"]),"T")==("observed",False),
 "simulated context lowers the take": lambda: take_basis(m({"a":czml("observed"),"c":czml("simulated","context")},context=["c"]),"T")==("simulated",True),
 "stated premise lowers, without partly": lambda: take_basis(m({"a":czml("observed")},{"basis":"illustrative"}),"T")==("illustrative",False),
 "stated premise cannot raise": lambda: take_basis(stronger,"T")==("illustrative",False),
 "stronger premise is reported": lambda: len(problems(stronger))==1,
 "nothing that counts": lambda: raises(lambda: take_basis(m({"img":IMAGERY}),"T")),
 "0.1 basis word": lambda: raises(lambda: take_basis(m({"a":czml("modelled")}),"T")),
 "unknown asset id": lambda: raises(lambda: take_basis(m({"a":czml("observed")},{"assets":["a","ghost"]}),"T")),
 "run beyond runs is reported": lambda: len(problems(m({"a":czml("simulated",production=SIM)})))==1,
 "encoding weaker than its asset is reported": lambda: len(problems(m({"a":czml("reconstructed",encodings=[ENC])})))==1,
 "encoding on a weaker series is reported": lambda: len(problems(m({"a":czml("reconstructed",encodings=[{"channel":"color","meaning":"x","series":"s"}]),"s":SERIES},{"assets":["a"]})))==1,
 "encoding no weaker than its asset is fine": lambda: problems(m({"a":czml("illustrative",encodings=[ENC])}))==[],
 "scenario counts outcome figures": lambda: scenario_basis(dict(m({"a":czml("observed")}),
     outcomes={"byTake":{"T":{"metrics":[{"id":"c","name":"Cost","value":1,"basis":"illustrative"}]}}}))==("illustrative",True),
}
failed=0
for n,f in checks.items():
    try: good=f()
    except Exception as e: good=False; n+=" ("+type(e).__name__+": "+str(e)+")"
    failed+=not good; print("ok" if good else "FAIL",n)
print(len(checks)-failed,"of",len(checks),"passed")
sys.exit(1 if failed else 0)
