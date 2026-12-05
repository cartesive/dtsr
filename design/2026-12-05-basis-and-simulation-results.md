# Design note: basis labels and outside simulation results

5 December 2026 · proposed changes to DTSR draft 0.1 · not yet applied to the spec

## Why

Draft 0.1 was written from two hand-built replays. Before a player is built, two things need settling:

- how a package says, and a player shows, whether something was observed or made up;
- how results from a simulation run elsewhere (for example a boids crowd model) are described, loaded and played.

The aim is to remove pitfalls, not to add playback features.

## Goals

- One vocabulary for "where did this come from", shown the same way by every player.
- A label nobody can soften: if any part is not observed, the whole is not called observed.
- A simulated take says which run it is, out of how many, and how it was chosen.
- Outside simulations keep working as CZML plus series, with no new playback machinery.

## Not in this change

- Running simulations. They run outside the format and the player.
- Showing many runs at once ("ghosts"). Possible later as an ordinary extra asset.
- Gridded data such as density maps.
- A compact format for large crowds. The name `tracks` is reserved and nothing more.

## What would make this a failure

- A viewer takes a simulated or invented take for a record of what happened.
- A viewer watches the one run where the crush happens and takes it as the expected result.
- The rule is so strict that every package gets the same label and the label stops meaning anything.

## Approaches considered

| Approach | Trade-off | Decision |
| --- | --- | --- |
| Keep `basis` and `production.method` and define how they relate | No migration, but two fields answer one question and the author still types the take's label | Rejected |
| Author writes the label; a validator checks it contains the basis word | Free on-screen copy, but easy to game and awkward to translate | Rejected |
| One `basis` on the parts; the take's and scenario's label worked out by a weakest-part rule; the player writes the tag | Authors lose control of the tag wording; needs a rule for what counts as a part | **Chosen** |

## Design

### 1. One field: `basis`

`basis` answers one question: where did these values come from? It is set on each part: an asset, a series, an outcome figure, an assumption.

| Value | Test | Replaces in 0.1 |
| --- | --- | --- |
| `observed` | Measured or recorded at the event | `observed` |
| `reconstructed` | Placed by a person from accounts of a real event | `approximate`, method `hand-traced` |
| `simulated` | Output of a model run. Must carry `production`. | `modelled`, method `simulated` |
| `illustrative` | Made up to make a point | `illustrative` |

The table is in order, strongest first. `production.method` is removed.

### 2. The weakest-part rule

The principle: if any part of a drink contains alcohol, the drink is alcoholic. Only a take whose every part is observed is labelled observed.

- **A take's basis is worked out, not typed.** It is the weakest basis among the take's assets and the context assets.
- **Which parts count.** Anything that says where, when or how much. Assets with role `dependency` (models) and imagery say only what things look like; they do not count, and are disclosed separately. *(My call.)*
- **A counting asset must state its basis.** A missing one is a validator error, because the result cannot be worked out without it. An asset's basis is the weakest thing inside the file. *(My call.)*
- **A take may state a `basis` for its premise.** It can lower the result, never raise it. This covers a take that reuses another's files but invents the premise, such as False Alarm's Take B.
- **The scenario as a whole** gets one tag by the same rule across all takes, series and outcome figures.

### 3. The tag

The player writes the tag from the worked-out basis. `label` on a take becomes its name only ("Take A"). An author's softer wording goes in `basisNote` and is shown after the tag.

| Parts in the take | Tag |
| --- | --- |
| All observed | OBSERVED |
| Weakest is reconstructed, something stronger present | PARTLY RECONSTRUCTED |
| All reconstructed | RECONSTRUCTED |
| Weakest is simulated, something stronger present | PARTLY SIMULATED |
| All simulated | SIMULATED |
| Weakest is illustrative, something stronger present | PARTLY ILLUSTRATIVE |
| All illustrative | ILLUSTRATIVE |

- "Partly" names the weakest ingredient only. A text reader prints the full breakdown, part by part.
- A take lowered by its stated premise is tagged without "partly".
- A widget that shows a series or an outcome figure shows that item's own basis.
- The English words are fixed by the spec. Translations are the player's. *(My call.)*

Example chip: `TAKE A · PARTLY ILLUSTRATIVE · based on a real event`.

### 4. False Alarm under the rule

| Item | 0.1 | Proposed |
| --- | --- | --- |
| `take-a` asset | no basis | `illustrative` if rope colour follows the current curve, otherwise `reconstructed` |
| `take-c` asset | no basis | `illustrative` |
| `current` series | `illustrative` | `illustrative` |
| Take A | `observed`, label "Take A · Based on a real event" | PARTLY ILLUSTRATIVE, note "based on a real event" |
| Take B | `illustrative` | states `illustrative` for its premise: ILLUSTRATIVE |
| Take C | `illustrative` | ILLUSTRATIVE |
| Scenario | none | PARTLY ILLUSTRATIVE |

### 5. Results from an outside simulation

**Which run.** A simulated asset's `production` gains `ensemble`: how many runs were made, which one this is, and how it was chosen (`median`, `typical`, `worst-case`, `best-case` or `hand-picked`, with an optional sentence). The player shows it beside the tag: `RUN 37 OF 200 · WORST CASE`. *(Member names are my call.)*

**Figures.** An outcome metric gains `scope`: `run` (this run, the default) or `ensemble` (across all runs). A likelihood rating drawn from an ensemble says so the same way.

**The evidence is a number.** Crush risk is density at a pinch point over time. That is a `series` with a threshold, shown on the existing gauge. No new type.

**What colours mean.** An asset may declare `encodings`: a list saying what a visual channel means, for example that rope or figure colour follows a named series. A text reader lists them. This also closes the 0.1 open question about rope colour.

**`production` moves to the asset and widens.** A take is a mix of files, so the detail belongs on the file. Members: model and version, who ran it, date, inputs (source or asset ids), parameters, seed, calibration (a sentence and a source), and `ensemble`. A `simulated` asset must name at least its model.

**CZML ceiling.** CZML remains the way to deliver moving things. The spec recommends at most about 1,000 moving entities and 20 MB per asset; a validator warns above that. These figures are estimates from the False Alarm file sizes and are untested. *(My call.)*

**People.** Simulated people need no special handling. Observed tracks of real people stay bound by the 0.1 rule against identifying individuals.

## Left to whoever edits the spec

- Exact member names and schema shapes for `ensemble`, `scope` and `encodings`.
- Whether this is draft 0.2 or a revision of 0.1. I suggest 0.2, since `basis` values change.
- Updating the False Alarm manifest and the schema test to match.
- Whether a `3d-tiles` asset of a proposed building counts as a part. Under the rule above it does, because its role is `context`.
