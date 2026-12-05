# Basis Labels and Simulation Results (DTSR draft 0.2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn DTSR draft 0.1 into draft 0.2 by replacing `basis`/`production.method` with one `basis` vocabulary and a weakest-part rule, and by describing results from outside simulations.

**Architecture:** Three files change together (schema, False Alarm example, schema test), then a small reference implementation pins the weakest-part rule with test vectors, then the spec text is rewritten to match the names the first two tasks fixed. No player code.

**Tech Stack:** JSON Schema draft 2020-12, Python 3 standard library, `jsonschema` for the schema test only (run with `uv run -q --with jsonschema python ...`; it is not installed system-wide).

**Spec:** `design/2026-12-05-basis-and-simulation-results.md`

## Global Constraints

- Format version is `"0.2"`. The schema file is `schema/dtsr-0.2.schema.json`; `dtsr-0.1.schema.json` is renamed with `git mv`, not kept.
- `basis` values, strongest first: `observed`, `reconstructed`, `simulated`, `illustrative`. The words `approximate`, `modelled` and `hand-traced` no longer appear in the schema or example.
- `production.method` is removed. `production` lives on assets, not takes.
- An asset counts toward the rule unless its `role` is `dependency` or its `type` is `imagery-xyz`.
- Tag wording is fixed and upper case: `OBSERVED`, `PARTLY RECONSTRUCTED`, `RECONSTRUCTED`, `PARTLY SIMULATED`, `SIMULATED`, `PARTLY ILLUSTRATIVE`, `ILLUSTRATIVE`. The word is "PARTLY", never "PART".
- Ensemble selection values: `median`, `typical`, `worst-case`, `best-case`, `hand-picked`.
- Metric and rating `scope` values: `run` (default), `ensemble`.
- CZML recommendation: at most about 1,000 moving entities and 20 MB per asset. The type name `tracks` is reserved and undefined.
- Unknown members stay allowed everywhere (0.1 behaviour).
- Tests are plain scripts that exit non-zero on failure, matching `tests/test_schema.py`. No pytest.
- Work on a branch named `draft-0.2`, not `main`.

## Review Focus

1. **A 0.1 manifest is fed to 0.2 tools.** The schema must reject `"dtsr": "0.1"` and the old basis words; `tools/basis.py` must raise `ValueError` on an unknown basis word, not rank it. (Task 1 reject cases; Task 2 test.)
2. **A simulated file in the shared context.** It must lower every take, since it is on screen in all of them. (Task 2 test.)
3. **A take states a premise stronger than its parts.** The stated value must not raise the result, and `problems()` must report it. (Task 2 test.)
4. **A take with nothing that counts** (only imagery and models, no stated basis). The rule has no answer; `take_basis` must raise `ValueError`, not return `observed`. (Task 2 test.)
5. **An ensemble that says run 250 of 200.** The schema cannot compare two members; `problems()` must report it. (Task 2 test.)

---

### Task 1: Schema 0.2, False Alarm manifest and schema test

**Files:**
- Rename: `schema/dtsr-0.1.schema.json` → `schema/dtsr-0.2.schema.json`
- Modify: `schema/dtsr-0.2.schema.json`
- Modify: `examples/false-alarm/manifest.json`
- Modify: `tests/test_schema.py`
- Create: `.gitignore` containing `__pycache__/`

**Interfaces:**
- Produces: the member names below, which Tasks 2 and 3 use verbatim.
  - asset: `basis`, `basisNote`, `production`, `encodings`
  - take: `label` (name only), `basis` (optional, premise), `basisNote`, `assets`
  - `production`: `model` (required), `version`, `operator`, `date`, `inputs` (list of strings), `parameters` (object), `seed` (integer or string), `calibration` (`{statement, source}`, `statement` required), `ensemble`
  - `ensemble`: `runs` (integer ≥ 1), `run` (integer ≥ 1 or string), `selection`, `criterion` (string); `runs`, `run` and `selection` required
  - `encodings` item: `channel` (string), `meaning` (string), `series` (id), `entities` (list of strings), `basis`; `channel` and `meaning` required
  - metric and rating: `scope`

- [ ] **Step 1: Branch and commit the design documents**

```bash
git checkout -b draft-0.2
printf '__pycache__/\n' > .gitignore
git add .gitignore design/
git commit -m "Add design note and plan for basis labels and simulation results"
```

- [ ] **Step 2: Rename the schema and point the test at it**

```bash
git mv schema/dtsr-0.1.schema.json schema/dtsr-0.2.schema.json
```

In `tests/test_schema.py` change the default path to `schema/dtsr-0.2.schema.json` and the docstring's "0.1" to "0.2".

- [ ] **Step 3: Add the new cases to `tests/test_schema.py`**

Add a helper beside `metric` and `shot`:

```python
SIM={"model":"boids-crowd","version":"1.2","seed":37,"ensemble":{"runs":200,"run":37,"selection":"worst-case"}}
def sim(d,**over):
    p=copy.deepcopy(SIM); p.update(over); d["assets"]["take-c"].update(basis="simulated",production=p)
```

Add to `cases` (must be rejected):

```python
 "version 0.1": lambda d: d.__setitem__("dtsr","0.1"),
 "old basis word": lambda d: d["assets"]["current"].__setitem__("basis","modelled"),
 "counting asset without basis": lambda d: d["assets"]["take-a"].pop("basis"),
 "simulated without production": lambda d: d["assets"]["take-c"].__setitem__("basis","simulated"),
 "production without model": lambda d: d["assets"]["take-c"].update(basis="simulated",production={"seed":8}),
 "ensemble without selection": lambda d: sim(d,ensemble={"runs":200,"run":37}),
 "bad ensemble selection": lambda d: sim(d,ensemble={"runs":200,"run":37,"selection":"scariest"}),
 "bad metric scope": lambda d: metric(d,"C","misses").__setitem__("scope","all"),
 "encoding without meaning": lambda d: d["assets"]["take-a"].__setitem__("encodings",[{"channel":"color"}]),
```

Add to `ok` (must be accepted):

```python
    "dependency without basis": lambda d: d["assets"]["wharf-model"].pop("basis"),
    "simulated run of many": lambda d: sim(d),
    "metric across the ensemble": lambda d: metric(d,"C","misses").__setitem__("scope","ensemble"),
    "rating across the ensemble": lambda d: d["outcomes"]["byTake"]["C"]["ratings"]["miss"].__setitem__("scope","ensemble"),
    "take with no stated basis": lambda d: d["takes"]["B"].pop("basis"),
```

The existing `"bad basis"` case (take A given `basis: "real"`) stays as it is.

- [ ] **Step 4: Run the test and see it fail**

Run: `uv run -q --with jsonschema python tests/test_schema.py; echo exit=$?`
Expected: `exit=1`, with `MISSED` printed for the new reject cases.

- [ ] **Step 5: Edit `schema/dtsr-0.2.schema.json`**

- `$id` → `https://example.org/dtsr/0.2/manifest.schema.json`; `title` → `DTSR manifest, draft 0.2`; `dtsr` pattern → `^0\\.2(\\.\\d+)?$`.
- `$defs.basis` enum → `["observed", "reconstructed", "simulated", "illustrative"]`.
- `$defs.take`: `required` → `["label", "assets"]`; remove `production`; add `basisNote` (string). Keep `basis` as an optional `$ref`.
- New `$defs.production`, `$defs.ensemble` and `$defs.encoding` with the members and required lists in the Interfaces block above. `ensemble.selection` is the enum from Global Constraints.
- `$defs.asset`: add `production` and `encodings` (array of `encoding`). Add two entries to its `allOf`:

```json
{ "if": { "not": { "anyOf": [
      { "properties": { "role": { "const": "dependency" } }, "required": ["role"] },
      { "properties": { "type": { "const": "imagery-xyz" } }, "required": ["type"] } ] } },
  "then": { "required": ["basis"] } },
{ "if": { "properties": { "basis": { "const": "simulated" } }, "required": ["basis"] },
  "then": { "required": ["production"] } }
```

- Add `"scope": { "enum": ["run", "ensemble"] }` to the metric properties and to the rating properties.

- [ ] **Step 6: Edit `examples/false-alarm/manifest.json`**

- `"dtsr": "0.2"`.
- Assets gain `basis` (and one `encodings`):

| Asset | `basis` | `basisNote` |
| --- | --- | --- |
| `scene` | `reconstructed` | "Wharf, dolphins and river banks placed from OpenStreetMap; not surveyed." |
| `take-a` | `illustrative` | "Timeline from the report; track traced by hand; rope colour follows the illustrative current curve." |
| `take-c` | `illustrative` | (none) |

  `take-a` also gains `"encodings": [{ "channel": "color", "meaning": "Rope colour follows the river current.", "series": "current", "basis": "illustrative" }]`. Leave `entities` out: listing fourteen rope ids adds nothing here, and the format defines no wildcard.
- Takes become:

```json
"A": { "label": "Take A", "basisNote": "Based on a real event", "assets": ["take-a"],
       "description": "The rule holds and the ship stays. Timeline from the investigation report; the track is traced by hand." },
"B": { "label": "Take B", "basis": "illustrative", "assets": ["take-a"],
       "divergesAt": "P5DT7H29M30S", "change": "Wait for proof: act only once the alarm is certain." },
"C": { "label": "Take C", "basis": "illustrative", "assets": ["take-c"],
       "divergesAt": { "moment": "depart" }, "change": "Leave on an early, uncertain sign, while the water at the wharf still looks normal." }
```

- Assumption `track`: `"basis": "reconstructed"`.
- Leave `wharf-model`'s `basis: "illustrative"`, every outcome `basis`, and all shots unchanged.

- [ ] **Step 7: Run the test and see it pass**

Run: `uv run -q --with jsonschema python tests/test_schema.py; echo exit=$?`
Expected: `manifest errors: 0`, no `MISSED` or `WRONGLY REJECTED` lines, `40 of 40 rejected`, `exit=0`.

- [ ] **Step 8: Commit**

```bash
git add -A schema examples tests
git commit -m "Schema 0.2: one basis vocabulary, production on assets, ensemble, encodings, scope"
```

---

### Task 2: Reference implementation of the weakest-part rule

**Files:**
- Create: `tools/basis.py`
- Create: `tests/test_basis.py`

**Interfaces:**
- Consumes: the manifest member names from Task 1.
- Produces, in `tools/basis.py`:
  - `ORDER: tuple[str, ...] = ("observed", "reconstructed", "simulated", "illustrative")`
  - `counts(asset: dict) -> bool`
  - `take_basis(manifest: dict, take_id: str) -> tuple[str, bool]` returning `(basis, partly)`
  - `scenario_basis(manifest: dict) -> tuple[str, bool]`
  - `tag(basis: str, partly: bool) -> str`
  - `problems(manifest: dict) -> list[str]`
  - Run as a script: `python3 tools/basis.py <manifest.json>` prints one line per take (`A  PARTLY ILLUSTRATIVE`), then `scenario  ...`, then each problem; exits 1 if there are problems.

The rule, which the signatures do not determine:

- Parts of a take: the `basis` of every counting asset named in the take's `assets` and in `context.assets`.
- `weakest` is the part furthest along `ORDER`. `partly` is true when any part is stronger than `weakest`.
- If the take states `basis` and it is at least as weak as `weakest`, the result is `(stated, False)`.
- If the take states a `basis` stronger than `weakest`, it is ignored and `problems()` reports it.
- A take with no parts and no stated basis raises `ValueError`. So does a basis word not in `ORDER`, and an asset id that is not in `assets`.
- Scenario parts: every counting asset in `assets`, every take's stated `basis`, and every `basis` under `outcomes.byTake` (the take's, its ratings' and its metrics'). Same `weakest` and `partly`.
- `problems()` also reports an `ensemble` whose integer `run` exceeds `runs`.

- [ ] **Step 1: Write `tests/test_basis.py`**

A plain script: import from `tools/basis.py` by path, run each check, print `ok`/`FAIL` with its name, exit 1 on any failure. Build synthetic manifests with a small helper `m(assets, takes, context=())` that fills only the members the rule reads. Checks:

```python
fa = json.load(open(ROOT/"examples/false-alarm/manifest.json"))
take_basis(fa,"A") == ("illustrative", True)
take_basis(fa,"B") == ("illustrative", False)
take_basis(fa,"C") == ("illustrative", False)
scenario_basis(fa) == ("illustrative", True)
problems(fa) == []

tag("observed", False) == "OBSERVED"
tag("simulated", True) == "PARTLY SIMULATED"
tag("reconstructed", False) == "RECONSTRUCTED"

# one observed czml take                                   -> ("observed", False)
# observed take + reconstructed take asset                 -> ("reconstructed", True)
# two simulated assets                                     -> ("simulated", False)
# observed take + illustrative gltf dependency             -> ("observed", False)
# observed take + imagery-xyz with no basis                -> ("observed", False)
# observed take, simulated czml in context.assets          -> ("simulated", True)
# stated "illustrative", parts observed                    -> ("illustrative", False)
# stated "observed", one illustrative part                 -> ("illustrative", False); problems() has 1 entry
# take whose only asset is imagery-xyz, no stated basis    -> raises ValueError
# asset with basis "modelled"                              -> raises ValueError
# take naming an asset id that does not exist              -> raises ValueError
# simulated asset, ensemble {"runs":200,"run":250,...}     -> problems() has 1 entry
```

- [ ] **Step 2: Run it and see it fail**

Run: `python3 tests/test_basis.py; echo exit=$?`
Expected: an import error for `tools/basis.py`, `exit=1`.

- [ ] **Step 3: Write `tools/basis.py`** to the Interfaces block and the rule above. Standard library only.

- [ ] **Step 4: Run both tests**

Run: `python3 tests/test_basis.py; echo exit=$?` — expected: every line `ok`, `exit=0`.
Run: `python3 tools/basis.py examples/false-alarm/manifest.json` — expected:

```
A  PARTLY ILLUSTRATIVE
B  ILLUSTRATIVE
C  ILLUSTRATIVE
scenario  PARTLY ILLUSTRATIVE
```

- [ ] **Step 5: Commit**

```bash
git add tools tests/test_basis.py
git commit -m "Add reference implementation and test vectors for the weakest-part rule"
```

---

### Task 3: Spec text (README.md)

**Files:**
- Modify: `README.md`

**Interfaces:**
- Consumes: member names from Task 1; rule wording and expected tags from Task 2. Copy the two tables (basis values, tags) from the design note sections 1 and 3 without rewording.

- [ ] **Step 1: Header, contents table and section 1**

Title and date line → "draft 0.2" and "Draft 0.2 · 5 December 2026". Contents table: schema path → `schema/dtsr-0.2.schema.json`; add rows for `tools/basis.py` ("Reference implementation of the basis rule"), `tests/test_basis.py` and `design/`. "Out of scope for 0.1" → "0.2"; add one bullet: "Running simulations. Results are packaged; models run elsewhere."

- [ ] **Step 2: Sections 2 and 5 (principle and convention)**

Replace the "Basis is visible" principle with: "**Basis is visible.** Every part states where its values came from, and a take is labelled by its weakest part. Only a take whose every part is observed is called observed."

Replace the **Basis** convention with the four-value table from the design note, the sentence "The table is in order, strongest first.", and "`basisNote` adds one sentence and is shown after the tag."

- [ ] **Step 3: Section 7 (assets)**

- Asset table: `basis` row → "Required unless `role` is `dependency` or `type` is `imagery-xyz`. The weakest thing inside the file." Add rows for `production` ("Required when `basis` is `simulated`") and `encodings`.
- New paragraph **Production** with a member table from Task 1's Interfaces block, the five `selection` values, and the rule that a player shows the ensemble beside the tag, with the example `RUN 37 OF 200 · WORST CASE`.
- New paragraph **Encodings**: what a visual channel means, with the False Alarm rope example; a text reader lists them.
- New paragraph **Size**: the CZML recommendation from Global Constraints, stated as an untested estimate, and that the type name `tracks` is reserved.

- [ ] **Step 4: Section 9 (takes and outcomes)**

- Takes table: `label` → "Short name, for example \"Take B\". The player adds the basis tag." `basis` → not required: "The basis of the take's premise, when the premise itself is invented. It can lower the worked-out basis, never raise it." Remove the `production` row and the `production.method` paragraph. Add `basisNote`.
- New subsection **Working out a take's basis**: the rule from Task 2 in prose, the seven-row tag table, the sentence that a take lowered by its premise is tagged without "partly", the scenario-wide tag, and the False Alarm results (A partly illustrative; B and C illustrative; scenario partly illustrative). Point at `tools/basis.py` as the reference.
- Replace "A player MUST show the current take's `label`" with: "A player MUST show the current take's `label` followed by its tag, and the ensemble line when there is one."
- Outcomes: add `scope` to the metric and rating member lists, with one sentence: a figure from one run and a figure across runs must not be shown without saying which.
- People bullet under `subjects`: add "Simulated people need no special handling."

- [ ] **Step 5: Sections 11, 13 and 15**

- Section 11: core overlays row → "Titles, take label and basis tag, attribution". Add: "A widget that shows a series or an outcome figure MUST show that item's basis."
- Section 13: level 0 text reader must also print the scenario tag and the part-by-part breakdown. Validator list gains: works out each take's basis and fails when it cannot; reports a stated basis stronger than the parts; reports an ensemble `run` above `runs`; warns above the CZML size recommendation; warns on `production` found on a take (a 0.1 leftover). Schema paragraph: "0.1" → "0.2", new path, and add to the listed choices that a counting asset requires `basis` and a simulated asset requires `production`.
- Section 15: remove the rope-colour sentence from **Series limits**. Add three questions: whether a `3d-tiles` asset of a proposed building should count as a part; whether showing other runs as "ghosts" belongs in the format; what the `tracks` type should be.

- [ ] **Step 6: Add section 16, "Changes from 0.1"**

Five bullets: `approximate` → `reconstructed`; `modelled` → `simulated`; `production.method` removed and `production` moved to assets; take `basis` now optional and worked out; take `label` is the name only.

- [ ] **Step 7: Check for leftovers**

Run: `grep -n "approximate\|modelled\|hand-traced\|dtsr-0\.1\|PART [A-Z]" README.md`
Expected: matches only inside section 16.

Run: `grep -c "PARTLY" README.md`
Expected: 3 or more.

- [ ] **Step 8: Run both tests again and commit**

Run: `uv run -q --with jsonschema python tests/test_schema.py && python3 tests/test_basis.py; echo exit=$?`
Expected: `exit=0`.

```bash
git add README.md
git commit -m "Spec draft 0.2: basis rule, tags, production and outside simulation results"
```
