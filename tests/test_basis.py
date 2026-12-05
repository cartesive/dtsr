"""Checks the weakest-part rule in tools/basis.py against False Alarm and small made-up manifests.

Run from the repository root: python3 tests/test_basis.py
"""
import json, sys, pathlib, subprocess, tempfile
ROOT=pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/"tools"))
from basis import take_basis, scenario_basis, tag, problems, warnings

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

def sim(**ensemble): return m({"a":czml("simulated",production={"model":"boids","ensemble":dict({"runs":200,"selection":"median"},**ensemble)})})
def table(**bytake):
    """One take with a metric that has no basis of its own, shown by a table widget."""
    d=m({"a":czml("observed")})
    d["outcomes"]={"byTake":{"T":dict({"metrics":[{"id":"c","name":"Cost","value":1}]},**bytake)}}
    d["widgets"]={"w":{"type":"table","metrics":["T.c"]}}
    return d
def cli(manifest):
    """Runs tools/basis.py on a manifest (a path or a dict) and returns (exit code, stdout, stderr)."""
    if isinstance(manifest,dict):
        f=tempfile.NamedTemporaryFile("w",suffix=".json",delete=False); json.dump(manifest,f); f.close(); manifest=f.name
    r=subprocess.run([sys.executable,str(ROOT/"tools/basis.py"),str(manifest)],capture_output=True,text=True)
    return r.returncode,r.stdout,r.stderr
ghost=m({"a":czml("observed")},{"assets":["a","ghost"]})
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
 "stated basis with nothing that counts": lambda: take_basis(m({"img":IMAGERY},{"basis":"simulated"}),"T")==("simulated",False),
 "unknown stated word with nothing that counts": lambda: raises(lambda: take_basis(m({"img":IMAGERY},{"basis":"real"}),"T")),
 "counting asset with no basis": lambda: raises(lambda: take_basis(m({"a":{"type":"czml","role":"take","href":"x.czml"}}),"T")),
 "weak model does not lower the scenario": lambda: scenario_basis(m({"a":czml("observed"),"mod":MODEL}))==("observed",False),
 "tag refuses partly observed": lambda: raises(lambda: tag("observed",True)),
 "run equal to runs is fine": lambda: problems(sim(run=200))==[],
 "named run is fine": lambda: problems(sim(run="seed-8"))==[],
 "run beyond runs written as 200.0 is reported": lambda: len(problems(sim(runs=200.0,run=250)))==1,
 "problems reports a missing asset": lambda: len(problems(ghost))==1,
 "problems reports an asset with no basis": lambda: len(problems(m({"a":{"type":"czml","role":"take","href":"x.czml"}})))==1,
 "table metric with no basis is reported": lambda: len(problems(table()))==1,
 "table metric takes its take's outcome basis": lambda: problems(table(basis="observed"))==[],
 "production on a take is a warning, not a problem": lambda: (lambda d: len(warnings(d))==1 and problems(d)==[])(m({"a":czml("observed")},{"production":{"method":"observed"}})),
 "False Alarm has no warnings": lambda: warnings(fa)==[],
 "cli passes False Alarm": lambda: (lambda r: r[0]==0 and "A  PARTLY ILLUSTRATIVE" in r[1])(cli(ROOT/"examples/false-alarm/manifest.json")),
 "cli reports a problem and still prints the scenario": lambda: (lambda r: r[0]==1 and "problem:" in r[1] and "scenario  OBSERVED" in r[1])(cli(ghost)),
 "cli warning does not fail": lambda: (lambda r: r[0]==0 and "warning:" in r[1])(cli(m({"a":czml("observed")},{"production":{"method":"observed"}}))),
 "cli gives no traceback on a malformed manifest": lambda: (lambda r: r[0]==1 and "problem:" in r[1] and "Traceback" not in r[2])(cli({"context":None,"takes":{"T":{"assets":["a"]}},"assets":[]})),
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
