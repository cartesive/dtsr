"""Reference implementation of the DTSR 0.2 basis rule: a take is labelled by its weakest part.

Run: python3 tools/basis.py <manifest.json>
Prints each take's tag, the scenario's tag, then any problems and warnings. Exits 1 if there are problems.
It checks the basis rule only; check the manifest against the JSON Schema first.
"""
import json, sys, numbers

ORDER=("observed","reconstructed","simulated","illustrative")  # strongest first

def rank(basis):
    if basis not in ORDER: raise ValueError("unknown basis: %r" % (basis,))
    return ORDER.index(basis)

def counts(asset):
    """Models and imagery say only what things look like, so they are left out of the rule."""
    return asset.get("role")!="dependency" and asset.get("type")!="imagery-xyz"

def weakest(parts):
    """(basis, partly) for a list of basis words: the weakest, and whether anything stronger is present."""
    ranks=[rank(b) for b in parts]
    return ORDER[max(ranks)], min(ranks)<max(ranks)

def take_parts(manifest,take_id):
    take=manifest["takes"][take_id]
    assets=manifest.get("assets",{})
    parts=[]
    for aid in list(take.get("assets",[]))+list(manifest.get("context",{}).get("assets",[])):
        if aid not in assets: raise ValueError("take %s names an asset that does not exist: %s" % (take_id,aid))
        if not counts(assets[aid]): continue
        if "basis" not in assets[aid]: raise ValueError("asset %s has no basis" % aid)
        parts.append(assets[aid]["basis"])
    return parts

def take_basis(manifest,take_id):
    parts=take_parts(manifest,take_id)
    stated=manifest["takes"][take_id].get("basis")
    if not parts:
        if stated is None: raise ValueError("take %s has nothing to work its basis out from" % take_id)
        rank(stated); return stated, False
    basis,partly=weakest(parts)
    # A stated premise can lower the result, never raise it; a take lowered this way is not "partly".
    if stated is not None and rank(stated)>=rank(basis): return stated, False
    return basis, partly

def scenario_basis(manifest):
    parts=[]
    for aid,a in manifest.get("assets",{}).items():
        if not counts(a): continue
        if "basis" not in a: raise ValueError("asset %s has no basis" % aid)
        parts.append(a["basis"])
    parts+=[t["basis"] for t in manifest.get("takes",{}).values() if "basis" in t]
    for o in manifest.get("outcomes",{}).get("byTake",{}).values():
        figures=[o]+list(o.get("ratings",{}).values())+list(o.get("metrics",[]))
        parts+=[f["basis"] for f in figures if "basis" in f]
    if not parts: raise ValueError("the scenario has nothing to work its basis out from")
    return weakest(parts)

def tag(basis,partly):
    if partly and rank(basis)==0: raise ValueError("nothing is stronger than %s, so it cannot be partly" % basis)
    rank(basis)
    return ("PARTLY " if partly else "")+basis.upper()

def problems(manifest):
    found=[]
    for tid,take in manifest.get("takes",{}).items():
        try:
            take_basis(manifest,tid)
            stated,parts=take.get("basis"),take_parts(manifest,tid)
            if stated is not None and parts and rank(stated)<rank(weakest(parts)[0]):
                found.append("take %s states %s but has a part that is %s" % (tid,stated,weakest(parts)[0]))
        except ValueError as e:
            found.append(str(e))
    for aid,a in manifest.get("assets",{}).items():
        # An asset's basis is the weakest thing inside the file, so no encoding may be weaker than it.
        for enc in a.get("encodings",[]):
            series=manifest.get("assets",{}).get(enc.get("series"),{})
            inside=[b for b in (enc.get("basis"),series.get("basis")) if b is not None]
            if inside and "basis" in a and rank(weakest(inside)[0])>rank(a["basis"]):
                found.append("asset %s is %s but has an encoding that is %s" % (aid,a["basis"],weakest(inside)[0]))
        e=a.get("production",{}).get("ensemble",{})
        run,runs=e.get("run"),e.get("runs")
        if all(isinstance(n,numbers.Real) and not isinstance(n,bool) for n in (run,runs)) and run>runs:
            found.append("asset %s is run %g of %g" % (aid,run,runs))
    # A widget must show the basis of each figure it shows, so each needs one of its own or its take's.
    by_take=manifest.get("outcomes",{}).get("byTake",{})
    for wid,w in manifest.get("widgets",{}).items():
        for ref in w.get("metrics",[]):
            tid,_,mid=ref.partition(".")
            o=by_take.get(tid,{})
            metric=next((x for x in o.get("metrics",[]) if x.get("id")==mid),None)
            if metric is not None and "basis" not in metric and "basis" not in o:
                found.append("widget %s shows metric %s, which has no basis" % (wid,ref))
    return found

def warnings(manifest):
    found=[]
    for tid,take in manifest.get("takes",{}).items():
        if "production" in take:
            found.append("take %s carries production; since 0.2 it belongs on the asset and is ignored here" % tid)
    return found

if __name__=="__main__":
    if len(sys.argv)!=2: sys.exit(__doc__)
    manifest=json.load(open(sys.argv[1]))
    try:
        for tid in manifest.get("takes",{}):
            try: print(tid+"  "+tag(*take_basis(manifest,tid)))
            except ValueError: print(tid+"  (cannot be worked out)")
        try: print("scenario  "+tag(*scenario_basis(manifest)))
        except ValueError as e: print("scenario  (cannot be worked out)"); found=[str(e)]
        else: found=[]
        found+=problems(manifest)
        notes=warnings(manifest)
    except (AttributeError,TypeError,KeyError) as e:
        found,notes=["the manifest is malformed (%s: %s); check it against the schema" % (type(e).__name__,e)],[]
    for p in found: print("problem: "+p)
    for w in notes: print("warning: "+w)
    sys.exit(1 if found else 0)
