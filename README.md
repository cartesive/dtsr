# DTSR: Digital Twin Scenario Replay format (draft 0.2)

Draft 0.2 · 5 December 2026

This repository holds the draft specification (this file), its JSON Schema and one worked example.

| Path | Contents |
| --- | --- |
| `README.md` | The specification |
| `schema/dtsr-0.2.schema.json` | JSON Schema (draft 2020-12) for a manifest |
| `examples/false-alarm/manifest.json` | The False Alarm replay as a manifest. Its data files are not included. |
| `examples/ravenhall/manifest.json` | The Ravenhall tipping-bay trailer as a manifest: three simulated takes. Its data files are not included. |
| `examples/decline-haulage/` | An illustrative underground decline as a complete package: manifest, CZML tracks, models and series. Four simulated takes, each the median of 200 runs. |
| `demos/` | Two browser demos on CesiumJS: a small player for the decline package, and a stand-in replay of the Ravenhall shot list. See `demos/README.md`. |
| `tests/test_schema.py` | Checks the example passes the schema and that broken variants fail |
| `tools/basis.py` | Reference implementation of the basis rule (section 9) |
| `tests/test_basis.py` | Checks the basis rule against the example and small made-up manifests |
| `design/` | Design notes behind changes to the draft |

## 1. Purpose and scope

A `.dtsr` package describes one digital twin scenario so that different players replay it the same way and a text-only reader can summarise it. It bundles or references the data (CZML, glTF, tiles, time series) and adds what those formats lack: shared context, alternative takes, assumptions, outcomes, and a timed shot list of camera, clock and captions.

This draft is derived from two hand-built replays running on TerriaJS: the Ravenhall tipping-bay trailer and False Alarm. No player implements it yet. Both have been transcribed into manifests.

In scope:

- One scenario: a shared context, one or more takes, and their outcomes.
- Linear replays ("cuts") made of shots.
- Rights, attribution, sources and assumptions for everything in the package.

Out of scope for 0.2:

- Scripting of any kind.
- Running simulations. Results are packaged; models run elsewhere.
- Interaction. A replay plays through and never waits for the viewer: pause points, branching and choices during playback are not supported. The viewer can only stop it and take the map back.
- Audio and narration (the member name `audio` is reserved).
- How a player integrates with its host application.

> **The format drives a player, and nothing more.**
>
> - **It does not simulate.** A package is played as written. If ice ought to melt slower on a day tagged as cold and the data does not show that, nothing notices. How things behave is the simulator's concern, upstream of the package.
> - **It does not check the story.** Neither the format nor a player tests whether the data is plausible, or whether it agrees with the labels, assumptions and outcomes beside it. Outcome figures are typed by the author and are never worked out from the data.
> - **The player is dumb.** It loads assets, moves the clock and the camera, and draws overlays. It makes no decisions about the scenario.
> - **The validator checks form, not truth.** It confirms a package is well-formed: structure, references, files present. It never confirms that the scenario is right.
>
> Getting the scenario right is the author's job.

A package carries only its own assets. A layer that lives in the host application's own catalogue is not part of the format; whoever records a replay sets it up in the host by hand.

## 2. Design principles

The format is strict about the envelope and about playback, and treats data payloads as opaque. The test for any feature: would two independent players produce the same replay from the same file? If yes it is core; if no it is an extension or an ignorable effect.

- **Declarative only.** A manifest never contains code. Anything that needs a search or a calculation is resolved by the authoring tool and written into the file.
- **Each fact once.** Moments, thresholds and outcome figures are declared in one place and referenced everywhere else.
- **Readable without assets.** Context, takes, assumptions and outcomes are text in the manifest, so a reader with no 3D can print them.
- **Basis is visible.** Every part states where its values came from, and a take is labelled by its weakest part. Only a take whose every part is observed is called observed.
- **Context is constant, takes vary.** What all takes share is declared once; each take states where it diverges and what changed.
- **Player problems stay out.** Finding the host map, waiting for tiles and hiding host interface are implementation matters.

## 3. Package

A package is a zip archive with the extension `.dtsr` and a file named `manifest.json` at its root. The same manifest may also be served unpacked from a URL, with every relative `href` resolved against the manifest's location.

- **Manifest encoding.** UTF-8 JSON, with no comments and no trailing commas.
- **Paths stay inside.** A relative `href` MUST NOT resolve above the package root. This applies to references inside assets too, such as a glTF model named by a CZML file.
- **Dependencies are listed.** Every file an asset needs MUST appear in the asset table, so a packer can verify the archive is complete.
- **Remote assets.** An asset may be an absolute `https` URL instead of a packaged file. Tile services and anything not redistributable stay remote.
- **No credentials.** A manifest MUST NOT contain keys or tokens, in URLs or anywhere else. An asset that needs one declares `credential` and the player supplies it.
- **Integrity.** Each packaged asset MAY carry a `hash` (`sha256-` followed by the hex digest).

The suggested media type is `application/vnd.dtsr+zip`. It is not registered.

## 4. Manifest overview

The manifest is one JSON object. Seven members are required; a package with no `shots` is a valid scenario without a replay.

| Member | Required | Purpose |
| --- | --- | --- |
| `dtsr` | Yes | Format version, for example `"0.2"` |
| `id` | Yes | Stable identifier for the scenario |
| `title` | Yes | Display title |
| `summary` | No | One sentence for listings |
| `metadata` | Yes | Authors, owner, licence, dates, disclaimer (section 6) |
| `sources` | No | Citations that other members point at (section 6) |
| `requires` | No | What the player's world must provide (section 7) |
| `assets` | Yes | Table of every data file and remote service (section 7) |
| `scene` | Yes | Frame, clock, moments, anchors (section 8) |
| `context` | No | What all takes share (section 9) |
| `takes` | Yes | The variations, at least one (section 9) |
| `assumptions` | No | Statements the scenario rests on (section 9) |
| `subjects` | No | Real-world things and people that outcomes are about (section 9) |
| `outcomes` | No | Results per take and an overall verdict (section 9) |
| `cuts` | No | Named edits of the shot list (section 10) |
| `shots` | No | The shot list (section 10) |
| `cameras` | No | Named cameras that shots reuse (section 10) |
| `widgets` | No | Named overlays that shots show (section 11) |
| `style` | No | Defaults for letterbox, easing, effects, credit (section 11) |
| `intro` | No | Player hints before the first shot (section 12) |
| `handoff` | No | State the player leaves behind (section 12) |
| `extensions` | No | Vendor and host-specific data (section 12) |
| `extensionsRequired` | No | Extensions a player must support to play (section 12) |

A reader MUST ignore members it does not recognise.

## 5. Conventions

These value types are used throughout the manifest. They are fixed by the spec, not declared per file.

**Units.** Lengths are metres. Angles are degrees. Durations are seconds.

**Camera angles.** `heading` is the compass direction the camera faces, clockwise from north. `pitch` is negative when looking down. `range` is the distance from the target. Headings are not wrapped: `[335, 390]` turns clockwise through north.

**Positions.** A position is one of:

| Form | Meaning |
| --- | --- |
| `"wharf"` | The name of an anchor in `scene.anchors` |
| `{"lonLatHeight": [lon, lat, h]}` | WGS84 degrees, height in metres above the ground reference in `requires.ground` |
| `{"local": [along, cross, up]}` | Metres in the scene frame (section 8) |
| `{"entity": "tanker-a", "asset": "take-a", "height": 9}` | The position of an entity at the current simulation time. `asset` is optional when the id is unique. `height` replaces the entity's height. |
| `{"from": P, "to": P}` | A point moving between two positions over the shot |

**Simulation time.** A simulation time is one of:

| Form | Meaning |
| --- | --- |
| `514200` | Seconds from `scene.clock.epoch` |
| `"P5DT5H45M"` | ISO 8601 duration from the epoch |
| `{"moment": "snap", "offset": -1}` | A named moment plus an offset in seconds |

**Shot time.** Times inside a shot (`t`) are presentation seconds from the start of that shot.

**Interpolated values.** A camera channel is a number (constant), `[start, end]`, or `[start, end, ease]`. Ease names are `linear`, `smooth` (smoothstep, 3x² − 2x³), `in` and `out`. The default is `style.ease`, or `smooth` when that is absent.

**Basis.** `basis` answers one question: where did these values come from? It is one of:

| Value | Test |
| --- | --- |
| `observed` | Measured or recorded at the event |
| `reconstructed` | Placed by a person from accounts of a real event |
| `simulated` | Output of a model run. A simulated asset must carry `production` (section 7). |
| `illustrative` | Made up to make a point |

The table is in order, strongest first. `basisNote` adds one sentence and is shown after the tag (section 9).

**Text.** `title`, `text` and `label` members are plain text. `description` members may use CommonMark.

## 6. Metadata, rights and sources

Rights are recorded for the package and again for each asset, because the terms of an asset decide whether it may be packaged at all.

**`metadata`** describes the package as a whole. `authors` and `license` are required.

| Member | Meaning |
| --- | --- |
| `version` | Version of this scenario, chosen by the author |
| `created`, `modified` | ISO 8601 dates |
| `language` | BCP 47 tag for the manifest's text, for example `en-AU` |
| `authors` | List of `{name, role, contact}`; `role` and `contact` are optional |
| `owner` | Person or organisation that holds the rights |
| `license` | SPDX identifier (for example `CC-BY-4.0`) or a URL |
| `rights` | Free-text rights statement |
| `disclaimer` | Text a reader or player must be able to show, for example "Not for navigation" |
| `generator` | `{name, version}` of the tool that built the package |
| `poster` | `href` of a still image for listings |
| `type` | What kind of scenario this is, for filtering a library (below) |
| `keywords` | List of short lower-case tags, for example `["flood", "mooring"]` |
| `related` | Links to other scenarios (below) |

**`type`** is one word. The suggested values are `hazard` (a natural or external threat), `incident` (a reconstruction of something that happened), `operations` (day-to-day running), `planning` (a proposed change) and `training`. Other values are allowed.

**`related`** is a list of `{id, relation, title, href}`. `id` is the other scenario's `id`; `title` and `href` are optional. `relation` is one of:

| `relation` | Meaning |
| --- | --- |
| `supersedes` | This scenario replaces the other one, which should no longer be used |
| `variant-of` | The same situation with a different place, period or set of takes |
| `related` | Any other connection worth following |

**Per-asset rights** sit on each entry in `assets`.

| Member | Meaning |
| --- | --- |
| `license` | SPDX identifier or URL, when it differs from the package |
| `attribution` | Text that must be displayed when the asset is used |
| `source` | Id of an entry in `sources`, or a URL |
| `retrieved` | Date the data was obtained |
| `redistributable` | `false` when the asset must stay a remote reference |
| `credential` | Name of a credential the player must supply, for example `google-maps` |

**`sources`** is a list of citations: `{id, title, publisher, date, url}`. Assumptions, outcomes, moments and thresholds point at a source by its id, and so may a simulated asset's `production.inputs` and `calibration.source`.

A player MUST display an asset's `attribution` while that asset is visible. A text reader MUST list every attribution and the disclaimer.

## 7. Requirements and assets

**`requires`** states what the scenario was built against, so a player can refuse or warn instead of drawing things in the wrong place.

| Member | Values | Meaning |
| --- | --- | --- |
| `view` | `3d`, `2d`, `any` | The view the shots assume |
| `ground` | `ellipsoid`, `terrain`, or an asset id | The surface that heights are measured from |

**`assets`** is an object keyed by asset id. Everything else in the manifest refers to assets by these ids.

| Member | Required | Meaning |
| --- | --- | --- |
| `type` | Yes | One of the types below |
| `role` | Yes | `context`, `take`, `dependency` or `data` |
| `href` | Yes | Path inside the package, or an absolute `https` URL |
| `usedBy` | For dependencies | Ids of the assets that reference this file |
| `hash` | No | Integrity value (section 3) |
| `basis` | Usually | Where the values came from (section 5). Required unless `role` is `dependency` or `type` is `imagery-xyz`. It is the weakest thing inside the file. |
| `basisNote` | No | One sentence on the basis |
| `production` | When simulated | How a simulated asset was made (below). Required when `basis` is `simulated`. |
| `encodings` | No | What colours and other visual channels in the asset mean (below) |
| Rights members | No | See section 6 |
| `extensions` | No | Host-specific settings, for example Terria catalog traits |

| `type` | Content | Notes |
| --- | --- | --- |
| `czml` | CZML document | The document's own clock is ignored during playback |
| `gltf` | glTF or GLB model | Usually a dependency of a CZML asset. May carry its own animation (below). |
| `3d-tiles` | 3D Tiles tileset | Usually remote and not redistributable |
| `imagery-xyz` | Tile URL template | `{z}`, `{x}`, `{y}` placeholders |
| `geojson` | GeoJSON | Static geometry |
| `series` | A scalar signal over simulation time | Defined below |

**Series.** A series file is JSON: `{"start": 0, "step": 300, "values": [...]}`. Values are evenly spaced from `start` seconds after the epoch. The asset entry adds the meaning:

| Member | Meaning |
| --- | --- |
| `unit` | Display unit, for example `kn` |
| `interpolate` | `linear` (default) or `step` |
| `sign` | One sentence on what positive and negative mean |
| `thresholds` | Named limits: `{"wharf": {"value": 2.5, "label": "The limit", "source": "report"}}` |

**Production.** A simulation runs outside the format; its results are packaged as CZML and series like any other data. `production` on the asset says how they were made.

| Member | Meaning |
| --- | --- |
| `model` | Required. Name of the model or software |
| `version` | Version of the model |
| `operator` | Person or organisation that ran it |
| `date` | Date of the run |
| `inputs` | List of source ids or asset ids the run used |
| `parameters` | Object of the settings that matter |
| `seed` | Random seed |
| `calibration` | `{statement, source}`: what the model was checked against. `statement` is required. |
| `ensemble` | Present when this asset is one run of several (below) |

`ensemble` is `{runs, run, selection, criterion}`. `runs` is how many runs were made, `run` is which one this is (a number counted from 1, or a name), and `selection` is how it was chosen: `median`, `typical`, `worst-case`, `best-case` or `hand-picked`. All three are required. `criterion` adds one sentence, for example "highest peak density at the gate".

A player MUST show the ensemble beside the take's tag while the asset is visible, for example `RUN 37 OF 200 · WORST CASE`, so that one run is not taken for the expected result. When more than one visible asset carries an ensemble, the player shows a line for each.

**Encodings.** When colour or another visual channel in an asset carries meaning, the asset declares it in `encodings`, a list of `{channel, meaning, series, entities, basis}`. `channel` and `meaning` are required. In False Alarm: `{"channel": "color", "meaning": "Rope colour follows the river current.", "series": "current", "basis": "illustrative"}`. An asset's basis MUST be at least as weak as each of its encodings and the series they name. A text reader lists them.

**Model animation.** A glTF model may carry its own animation, such as turning blades or a walk cycle, and one model file may be placed many times by a CZML asset.

- **Playback.** A player plays a model's animations looped and drives them from simulation time, so they stop when time stops and run backwards on a rewind. An asset may turn them off, as CZML does with `runAnimations: false`, and the asset's setting wins.
- **Appearance only.** An animation inside a model says what a thing looks like, like the model itself. Anything the viewer should believe, such as how fast a turbine turns, whether it has stopped or which way water flows, MUST be in the data. CZML can set a model's moving parts over time (node transformations and articulations) when that is needed.
- **Cosmetic limits.** Copies of one model loop in step with each other, and a walk cycle is not matched to the speed of its path. A player MAY vary either.

**Size.** CZML is the way to deliver moving things, including the people or vehicles from a simulation. There is no file-size limit. Two things keep a package playable:

- **Sample paths sparsely.** A path needs a sample only where the motion changes: at each turn of a walked route, more often where simulated agents jostle. A tool SHOULD thin dense output to a stated tolerance.
- **Count the models.** The practical limit is how many animated models are on screen at once, because each placement is drawn separately. As an untested guide, keep it to a few hundred.

The type name `tracks` is reserved for a compact format for larger crowds and is not defined in this draft.

**Entity references.** Shots refer to an entity by its id within an asset. Entity ids need to be unique only within their asset.

## 8. Scene

`scene` fixes where and when the scenario happens. Every position and time elsewhere in the manifest is expressed against it.

**`scene.frame`** defines the local coordinate system: `{"origin": [lon, lat], "bearing": 18}`.

- The frame is an east-north-up tangent plane at the origin, at height 0 on the ground reference.
- `along` points `bearing` degrees clockwise from north.
- `cross` points 90 degrees clockwise from `along`.
- `up` is height in metres.

Players MUST compute local positions from this definition, not from flat-earth scale factors.

**`scene.clock`** defines simulation time.

| Member | Required | Meaning |
| --- | --- | --- |
| `epoch` | Yes | ISO 8601 UTC instant that simulation second 0 refers to |
| `end` | Yes | Last simulation second covered by the data |
| `timeZone` | No | IANA zone used for every clock readout, for example `Australia/Brisbane` |

**`scene.moments`** names the simulation times that matter. A moment is a number of seconds, or `{"at": 514200, "label": "A stern line parts", "source": "report"}`. Shots SHOULD refer to moments instead of repeating raw times.

**`scene.anchors`** names fixed positions that shots point the camera at. Each value is a position in any form from section 5 except an entity.

**`scene.ready`** lists what must be loaded before playback starts: `{"assets": [...], "entities": [...]}`.

## 9. Context, takes, assumptions and outcomes

These four members are the scenario itself. Context is what is held constant, takes are what is varied, outcomes are what resulted, and assumptions are what all of it rests on. A text reader needs nothing else.

**`context`** describes what every take shares.

| Member | Meaning |
| --- | --- |
| `summary` | One or two sentences setting the scene |
| `place` | Name of the location |
| `window` | `[start, end]` simulation times the scenario covers |
| `rule` | The rule, policy or baseline in force, when there is one |
| `assets` | Ids of the assets that belong to the shared setting |

**`takes`** is an object keyed by take id. A take is a version of events, not a file: two takes may use the same assets.

| Member | Required | Meaning |
| --- | --- | --- |
| `label` | Yes | Short name, for example "Take B". The player adds the basis tag. |
| `basis` | No | The basis of the take's premise, when the premise itself is invented. It can lower the worked-out basis, never raise it. |
| `basisNote` | No | One sentence shown after the tag, for example "Based on a real event" |
| `assets` | Yes | Ids of the assets shown for this take, in addition to the context |
| `change` | No | What is different in this take, in one sentence |
| `divergesAt` | No | Simulation time where it departs from the shared history |
| `description` | No | Longer text |

**Working out a take's basis.** A take's basis is worked out from its parts, not typed. If any part of a drink contains alcohol, the drink is alcoholic; in the same way, only a take whose every part is observed is observed.

- **Parts.** The parts of a take are the assets it lists and the assets in `context.assets`. An asset counts unless its `role` is `dependency` or its `type` is `imagery-xyz`: models and imagery say what things look like, not where, when or how much.
- **Weakest part.** The take's basis is the weakest basis among its parts, in the order of section 5.
- **Series on widgets.** A series is a part of a take only when the take or the context lists it. A series that only a widget shows is labelled on that widget (section 11) and counts toward the scenario's tag, not the take's.
- **Partly.** When a stronger part is also present, the tag says "partly".
- **Premise.** When the take states its own `basis` and that is at least as weak as its weakest part, the stated basis is used and the tag does not say "partly". A stated basis stronger than the parts is ignored, and a validator reports it.
- **No answer.** A take with no counting parts and no stated basis is an error.

| Parts in the take | Tag |
| --- | --- |
| All observed | OBSERVED |
| Weakest is reconstructed, something stronger present | PARTLY RECONSTRUCTED |
| All reconstructed | RECONSTRUCTED |
| Weakest is simulated, something stronger present | PARTLY SIMULATED |
| All simulated | SIMULATED |
| Weakest is illustrative, something stronger present | PARTLY ILLUSTRATIVE |
| All illustrative | ILLUSTRATIVE |

"Partly" names the weakest ingredient only; a text reader prints the basis of every part. The English words are fixed by this document, and a player may translate them.

The scenario as a whole gets one tag by the same rule, across every counting asset, every stated take basis and every basis in `outcomes`.

In False Alarm, Take A is PARTLY ILLUSTRATIVE: its own file is illustrative, because the rope colour in it follows an illustrative curve, and the shared scene in the context is reconstructed. A mix inside one file never gives "partly"; the file takes the basis of its weakest content. Takes B and C state an illustrative premise, so they are ILLUSTRATIVE. The scenario is PARTLY ILLUSTRATIVE. [`tools/basis.py`](tools/basis.py) is the reference implementation; it also reports the basis problems and warnings listed in section 13.

A player MUST show the current take's `label` followed by its tag while a shot of that take is playing, and the ensemble line (section 7) when there is one. A shot cannot hide the tag. Example: `TAKE A · PARTLY ILLUSTRATIVE · based on a real event`. Letter case and separators are the player's choice; the words of the tag are not.

**`assumptions`** is a list of `{id, statement, basis, source, appliesTo}`. `appliesTo` names the assets, takes or series the statement covers. Descriptions inside data files SHOULD NOT be the only place an assumption is recorded.

**`subjects`** names the real-world things and people that outcomes are about, so that risks and metrics can be traced to them and compared across scenarios. It is an object keyed by subject id.

| Member | Meaning |
| --- | --- |
| `name` | Required. What it is, for example "Fuel tanker" or "Passengers" |
| `kind` | One word. Suggested: `vessel`, `vehicle`, `structure`, `equipment`, `person`, `group`, `place` |
| `count` | How many, when the subject is a group or several alike, for example `9` |
| `identifiers` | List of `{scheme, value}`: real-world identifiers such as a serial number or an asset register number |
| `entities` | List of `{asset, entity}`: where the subject appears in the data |
| `description` | Longer text |

- **Specific or class.** A subject may be one particular item or a class of item. A class is identified by its model, for example `{"scheme": "model", "value": "Hyjet-HSJ370"}`. A particular item adds its serial or register number, and SHOULD keep the model so it can still be compared like for like.
- **Schemes.** `scheme` says what kind of identifier it is. The common ones are `model`, `serial`, `imo` and `mmsi`. An organisation's own register uses an `x-` prefix, for example `x-portco-asset-register`.
- **No link to the data is required.** `entities` is optional, and a subject need not be drawn at all. An organisation may also carry its identifiers inside its CZML; the format neither requires nor reads that.
- **People.** A subject may be a person or a group of people. Describe them by role and number, for example nine passengers, and do not put identifiers of individual people in a manifest. Simulated people need no special handling.
- **Identifiers beside figures.** A reader that shows an identifier next to a figure MUST show that figure's basis, so an illustrative cost is not read as a claim about a real item.

A risk or a metric MAY carry `subject`, a subject id or a list of them: `{"event": "Ankle sprain while boarding", "subject": "passengers"}`. Subject ids are local to one manifest; tools match subjects between scenarios by identifier.

**`outcomes`** records results, including for takes that no cut shows.

| Member | Meaning |
| --- | --- |
| `verdict` | The overall conclusion across takes |
| `risks` | The risks that takes are rated against, declared once (below) |
| `byTake` | Object keyed by take id |
| `byTake.*.summary` | What happened in that take, in one or two sentences |
| `byTake.*.basis` | See section 5 |
| `byTake.*.ratings` | That take's likelihood and consequence for each risk (below) |
| `byTake.*.metrics` | List of `{id, name, kind, value, unit, scope, subject, risk, note, basis, source}` |

**Scope.** A metric or a rating MAY state `scope`: `run` (the run shown, the default) or `ensemble` (across all the runs of a simulation). Where a take has an asset with an `ensemble`, a figure from one run and a figure across runs MUST NOT be shown without saying which. Elsewhere `scope` has no effect.

**Metric kinds.** A metric MAY state its `kind`, so that figures can be compared across scenarios. A metric with a kind follows that kind's rules for `value` and `unit`:

| `kind` | Measures | `value` | `unit` |
| --- | --- | --- | --- |
| `cost` | Money lost or spent | Number, in whole currency units (not thousands or millions) | ISO 4217 code, for example `AUD` |
| `delay` | Time lost | Number | `s`, `min`, `h` or `d` |
| `safety` | Risk to people | Number, or a consequence level from the risk scale below | For a number, what is counted, for example `people exposed` |

A `safety` metric SHOULD carry a `note` saying how the figure or level was judged. Other kinds are allowed, and a metric with no `kind` is free-form. A player formats values for display; `100000000` with unit `AUD` may be shown as "$100m".

**Risks and ratings.** `outcomes.risks` declares each risk once, keyed by risk id. Each take then rates the risks that apply to it under `byTake.*.ratings`, keyed by the same ids, so takes can be compared without matching text.

```json
"risks": {
  "breakaway": { "event": "Tanker breaks away from the wharf", "subject": "tanker" },
  "miss": { "event": "The river turns with no early sign" }
},
"byTake": {
  "A": { "ratings": { "breakaway": { "likelihood": "likely", "consequence": "major" } } },
  "C": { "ratings": { "breakaway": { "likelihood": "unlikely", "consequence": "major" },
                      "miss": { "likelihood": "rare", "consequence": "moderate" } } }
}
```

| Member of a risk | Meaning |
| --- | --- |
| `event` | Required. The thing that might happen, in a few words |
| `subject` | The subject or subjects it happens to |
| `criteria` | What defines the levels: a source id, or a sentence. For example "within one flood season" for likelihood, or the organisation's risk criteria. |
| `note`, `source` | As for metrics |

| Member of a rating | Meaning |
| --- | --- |
| `likelihood` | One of the five levels below |
| `consequence` | One of the five levels below |
| `scope`, `note`, `basis`, `source` | As for metrics |

Either level may be given without the other. A take that does not rate a risk says nothing about it. A metric MAY carry `risk`, a risk id, so that a cost or delay can be traced to the risk it results from, and through that risk to its subject.

| Level | `likelihood` | `consequence` |
| --- | --- | --- |
| 1 | `rare` | `insignificant` |
| 2 | `unlikely` | `minor` |
| 3 | `possible` | `moderate` |
| 4 | `likely` | `major` |
| 5 | `almost-certain` | `catastrophic` |

These are the five-level scales in common Australian and New Zealand use, from the guidance published with AS/NZS 4360 (HB 436). The current standard, AS/NZS ISO 31000:2018, sets out the process but leaves the scales and their definitions to each organisation, which is why `criteria` exists. The format records no combined rating such as "high" or "extreme", because the matrix that produces one differs between organisations.

Widgets that display results reference `outcomes` by take and metric id. They do not repeat the values.

## 10. Cuts and shots

A replay is a list of shots played in order against the wall clock. Each shot sets the simulation clock, the camera and what is on screen for a fixed number of seconds.

**`cuts`** names edits of the one shot list: `{"hero": {"shots": "*"}, "teaser": {"shots": ["ropes", "gone"]}}`. Shots play in the order they appear in `shots`. The first cut is the default.

A cut MAY name a rendered video of itself: `"video": {"href": "https://example.org/false-alarm.mp4", "mediaType": "video/mp4", "rendered": "2026-12-04", "version": "0.4"}`. `href` is required, and is a path inside the package or an `https` URL. `version` is the `metadata.version` the video was rendered from. The video is a convenience for places that cannot run a player, such as listings, slides and social posts. The manifest remains the authority: a video whose `version` differs from the manifest's is out of date. A text reader SHOULD list the link.

**`shots`** is a list of shot objects.

| Member | Required | Meaning |
| --- | --- | --- |
| `id` | Yes | Unique within the manifest |
| `dur` | Yes | Presentation seconds. A player MUST NOT stretch or compress it. |
| `take` | No | Take id. A shot with no take is a context shot and shows no take label. |
| `label` | No | `null` hides the take's name for this shot. The basis tag stays. |
| `labelExtra` | No | Text appended to the take's name, before the tag, for example "Year 4" |
| `clock` | No | Simulation clock for the shot (below) |
| `camera` | Yes | A name from `cameras`, or a camera object (below) |
| `titles` | No | Timed captions (below) |
| `show` | No | Widgets visible during the shot (section 11) |
| `events` | No | Timed changes to widgets (section 11) |
| `effects` | No | Ignorable effects (section 11) |
| `letterbox`, `hostUi` | No | Override the style defaults for this shot |

**`clock`** has three members, all optional.

| Member | Meaning |
| --- | --- |
| `at` | Simulation time to cut to at the start. When absent, time continues from the previous shot. |
| `rate` | Simulation seconds per presentation second. A number, or keyframes `[[t, rate], [t, rate, ease], ...]`. Negative rates run backwards, and a rate of 0 holds simulation time still (a freeze-frame) while the camera may keep moving. |
| `to` | Simulation time to arrive at when the shot ends. The player derives a constant rate. |

`rate` and `to` are mutually exclusive. When both are absent the previous shot's rate continues.

**Starting clock.** A first shot that sets no time starts at the epoch, and one that sets no rate runs at real time (rate 1). While assets load and during the intro, a player MUST hold simulation time still at the first shot's starting time; time first moves on the first frame of the first shot, so a recording shows no jump.

**Clock bounds.** Simulation time stays between 0 and `scene.clock.end`. A rate that would carry it past either end holds it there.

**Shots in more than one cut.** A shot that sets no `clock.at` continues from whatever precedes it, which can differ between cuts. A shot used in more than one cut SHOULD set `clock.at` unless that is intended.

**Camera objects** always look at a target, in one of two forms. The orbit form looks at the target from a compass direction and a distance. The two-point form stands at one position and looks at another.

| Member | Meaning |
| --- | --- |
| `target` | A position (section 5). Both forms. |
| `heading`, `pitch`, `range` | Orbit form. Interpolated values over the shot (section 5). |
| `eye` | Two-point form. A position (section 5) where the camera stands. |

The forms do not mix: a camera with `eye` has no `heading`, `pitch` or `range`. In the two-point form the camera's up is always world up.

An entity with a position and no graphics is a valid `eye` or `target`. A walk through a place is two such entities on one path, the second a few seconds ahead of the first:

```json
"camera": { "eye": { "entity": "walker", "asset": "tour" }, "target": { "entity": "lookahead", "asset": "tour" } }
```

When an entity is not available at the current time, or `eye` and `target` coincide, the camera holds its last view.

**`titles`** is a list of `{t, text, sub, place, until}`. Titles are plain text: a figure in a title is typed by the author and is not linked to `outcomes`, and there is no template syntax. `place` is `lower` (default) or `center`. A title stays until the next title, its `until` time, or the end of the shot, whichever is first.

**State between shots.** Nothing carries over from one shot to the next except:

- simulation time and rate, when the next shot does not set them;
- a widget, when the same widget is shown in consecutive shots: it stays on screen with its state and does not re-enter. A widget that should stay up through a replay is listed in each shot.

## 11. Widgets, effects and style

On-screen elements come in three tiers, so a simple player can still tell the story and a full player can match the original.

| Tier | Elements | Player obligation |
| --- | --- | --- |
| Core overlays | Titles, take label and basis tag, ensemble line, clock direction, attribution | MUST show |
| Standard widgets | The six types below | SHOULD show; MAY skip |
| Effects | The nine types below | MAY ignore |

**`widgets`** is an object keyed by widget id. Shots show a widget with `"show": [{"widget": "gauge", "mode": "side"}]`. An entry in `show` may carry `t` to appear part-way through the shot.

| `type` | Shows | Members |
| --- | --- | --- |
| `gauge` | The current value of a series against a limit | `series`, `title`, `max`, `threshold`; per shot: `mode` (`side` or `big`), `alarm` |
| `clock` | Simulation time in `scene.clock.timeZone` | `format` |
| `card` | A short statement, such as a rule | `kicker`, `text` |
| `sign` | A one-line notice | `text` |
| `counter` | A running count | `title`, `unit` |
| `table` | Outcome metrics as rows | `title`, `take` or `metrics` (ids in `outcomes`) |

A widget that shows a series or an outcome figure MUST show that item's basis. A metric or rating with no `basis` of its own takes its take's `byTake.*.basis`, and a figure shown by a widget needs one or the other.

**`events`** change a widget during a shot: `{"t": 2.3, "widget": "falseAlarms", "add": 1}`. An event may use `"on": {"moment": "snap"}` instead of `t`, to fire when simulation time crosses a moment.

**`effects`** may appear in `style` (whole replay) or on a shot. An effect is named by how it looks. It never says which way time is running or how fast: that is the shot's `clock`, and the player shows it as a core overlay (below).

| `type` | What it draws | Members |
| --- | --- | --- |
| `letterbox` | Black bars above and below; their absence marks the live view | none |
| `vignette` | Darkened corners | none |
| `grade` | A colour grade | `mode`: `time-of-day` (follows the clock), `night`, `desaturate` or `vivid` (more contrast and saturation) |
| `tape` | A video-tape transport: scan lines, jitter and a "◀◀ REW" or "FF ▶▶" legend | `counter` |
| `shake` | A brief camera shudder | `on` or `t` |
| `flash` | A single white flash | `on` or `t` |
| `fade` | A fade from or to black at the edge of a shot | `edge`: `in` or `out` (required); `dur` in seconds |
| `highlight` | A ring or outline on one entity | `entity` (required), `asset`; `on` or `t` to start, `until` to stop |
| `trail` | The path an entity has travelled | `entity` (required), `asset`; `length` in simulation seconds |

- **`tape` has no direction.** The player reads the shot's clock and writes the legend itself: rewind when time runs backwards, fast-forward when it runs forwards. `counter` is `"clock"` to show simulation time, or `{"text": "− {n} years", "to": 11}` to count up to a number over the shot.
- **Nothing that shows a fact is an effect.** Moving water, wind, smoke and the like are data: the authoring tool works out the motion and writes it as an asset (section 7). False Alarm's flood streaks are a CZML asset in the context.
- **`highlight` and `trail` point; they do not measure.** What a colour means belongs in an asset's `encodings` (section 7).
- **Vendor effects and grade modes** use an `x-` prefix, for example `x-noir`.
- **Appearance belongs to the player.** Fonts, colours and animation are the player's; a package carries no stylesheets or fonts.

**Clock direction and speed.** Rewind, fast-forward, slow motion and freeze-frame are not effects. They are the shot's `clock` (section 10): a negative rate, a large rate, a rate below 1 and a rate of 0. A player MUST show when simulation time is running backwards or is stopped, and SHOULD show the rate otherwise, for example "◀◀ ×3300". This is a core overlay and does not depend on any effect.

**No facts in effects.** With every effect and widget removed, a text reader must still be able to tell the whole story.

A player MUST suppress `shake`, `flash` and the jitter of `tape` when the user has asked for reduced motion.

**`style`** sets defaults: `letterbox` (boolean), `hostUi` (boolean, whether the host application's interface stays visible), `ease`, `effects` and `credit` (a line of text shown throughout).

## 12. Handoff and extensions

**`handoff`** is the state a player leaves behind when the replay ends, so the viewer can explore from a sensible place.

| Member | Meaning |
| --- | --- |
| `take` | The take left visible |
| `at` | Simulation time |
| `rate` | Clock rate |
| `camera` | A camera object, in either form, with constant values |
| `message` | Text shown briefly, for example "Your turn. Drag the timeline." |

When the viewer stops a replay early, the player restores the same state without the message. In both cases it restores any host interface it hid.

**`intro`** holds two optional hints in seconds: `settle` (wait for imagery before starting) and `hostUiBeat` (leave the host interface visible before hiding it). A player MAY ignore them.

**`extensions`** may appear on the manifest and on any object in it. It is an object keyed by extension name.

- A reader MUST ignore extensions it does not know.
- Vendor extensions use an `x-` prefix, for example `x-cartesive-rain`.
- `extensionsRequired` lists extensions without which the replay would be wrong. A player that lacks one MUST refuse to play and say why.

The `authoring` extension holds notes for whoever builds the package, such as the search that produced an entity id and a start time: `{"query": "First truck within 60 m of the entry road after 08:40"}`. Players ignore it. The authoring tool resolves every such search before the manifest is written, and keeping the result true to the data is the author's job.

The `terria` extension carries what TerriaJS needs and nothing else does: catalog ids and traits per asset, workbench order, which item drives the timeline, and the base map.

## 13. Conformance

There are four levels of consumer, each including the one before, so that a package is useful well short of a full player.

| Level | Name | Reads | Must do |
| --- | --- | --- | --- |
| 0 | Text reader | The manifest only | Print title, the scenario's tag, context, takes with their tags and the basis of every part, the production and ensemble of every simulated asset, assumptions, subjects, outcomes, encodings, attributions and disclaimer. Open no assets. |
| 1 | Viewer | Level 0 plus assets and scene | Open paused, at `handoff.at` when there is one and at the epoch otherwise. Load context and takes, let the user switch takes and move the clock, show take labels with their tags, the ensemble line and attributions. |
| 2 | Player | Level 1 plus cuts and shots | Hold the clock still until the first shot begins. Play a cut with correct timing, clock and camera. Show core overlays. Honour `handoff` and `extensionsRequired`. |
| 3 | Full player | Level 2 plus widgets and effects | Show all standard widgets and effects, and honour reduced motion. |

A validator checks a package independently of any player. It checks form, not truth (section 1):

- the manifest matches the JSON Schema for its `dtsr` version;
- every id that is referenced exists (assets, takes, moments, anchors, cameras, widgets, sources, metrics, subjects, risks);
- every packaged `href` exists, stays inside the package, and matches its `hash`;
- every file an asset references is listed as a dependency;
- no URL contains a credential;
- each cut's shots exist, and shot times fall within `scene.clock`;
- a shot that sets no `clock.at` and follows different shots in different cuts gets a warning;
- each take's basis can be worked out (section 9), and no take states a basis stronger than its parts;
- no asset is stronger than one of its encodings or the series that encoding names;
- no `ensemble` names a run beyond its number of runs;
- every figure a widget shows has a basis, its own or its take's;
- an asset that places more models than the guide in section 7 gets a warning;
- `production` on a take, where draft 0.1 put it, gets a warning.

**Schema.** A JSON Schema (draft 2020-12) exists for 0.2, in [`schema/dtsr-0.2.schema.json`](schema/dtsr-0.2.schema.json). It checks the shape of a manifest only: it cannot tell whether a referenced id exists or a file is present, which is why the validator checks above are separate. The schema makes these choices this document otherwise leaves open:

- unknown members are allowed everywhere, so a mistyped member name is not an error;
- a `series` asset requires `unit`;
- an outcome metric requires `id`, `name` and `value`, and a source requires `id` and `title`;
- a metric of kind `cost` or `delay` must follow the value and unit rules in section 9, and a `safety` metric given as a word must use one of the five levels;
- ids use only letters, digits, dot, underscore and hyphen.

## 14. Worked example

The full False Alarm manifest is in [`examples/false-alarm/manifest.json`](examples/false-alarm/manifest.json): three takes of a tanker at a river wharf in flood, 23 shots and 74 seconds. Its authors, licence, verdict and source entry are placeholders, and the data files it points at are not in this repository.

Two of its shots:

```json
{ "id": "river", "dur": 4,
  "clock": { "at": "P3DT16H20M", "rate": 2400 },
  "camera": { "target": { "local": [60, -120, 0] }, "heading": [20, 30], "pitch": [-64, -36], "range": [5200, 1500] },
  "titles": [{ "t": 0.48, "text": "A river in flood." }] }
```

```json
{ "id": "rope-parts", "dur": 3, "take": "A",
  "clock": { "at": { "moment": "snap", "offset": -1 }, "rate": [[0, 1], [1.65, 1], [3, 11, "smooth"]] },
  "camera": { "target": { "from": { "local": [-112.15, 19.84, 6.56] }, "to": { "local": [-70, 16, 7] } },
              "heading": [302, 286], "pitch": [-8, -12], "range": [48, 120, "in"] },
  "effects": [{ "type": "shake", "on": { "moment": "snap" } }, { "type": "flash", "on": { "moment": "snap" } }],
  "titles": [{ "t": 1.14, "text": "10:50 pm." }] }
```

The first shot has no `take`, so it is a context shot. The second cuts to one second before the `snap` moment, plays in real time, then winds up to eleven times real time.

## 15. Open questions

These are undecided in draft 0.2. The first two affect every manifest.

- [ ] **Simulation time notation.** Three forms are allowed. Should authored times be ISO durations or plain seconds, with moment references kept either way?
- [ ] **Titles across cuts.** A title cannot currently span two shots. Should titles be their own track on the cut's timeline instead of belonging to a shot?
- [ ] **Easing list.** Are `linear`, `smooth`, `in` and `out` enough? One existing shot uses a squared smoothstep.
- [ ] **Series limits.** Only evenly spaced scalar series are defined.
- [ ] **2D playback.** Is a cut meaningful in a 2D view, or is `requires.view` always `3d` when there are shots?
- [ ] **Registration.** The `.dtsr` extension and the media type are proposals only.
- [ ] **Totals.** Nothing says whether a take's cost metrics are separate components or include a total, so summing them can double-count.
- [ ] **Comparing ratings.** Likelihood and consequence levels are only comparable between scenarios that share `criteria`. Should a library be able to require one set of criteria?
- [ ] **Collection index.** `type`, `keywords`, metric kinds and `related` make a library searchable, but nothing lists the manifests in a collection. Is an index file part of this format or a separate one?
- [ ] **Proposed things as parts.** A `3d-tiles` asset of a building that does not exist yet counts toward a take's basis, because its role is `context`. Is that right, or is it appearance?
- [ ] **Context shots.** A shot with no take shows no label. Should it show a tag worked out from the context assets alone?
- [ ] **Other runs.** Should a package be able to show the runs that were not chosen, for example as faint "ghosts" behind the one shown?
- [ ] **Tracks.** The type name `tracks` is reserved for large crowds. What should it be?

Not yet validated: no player implements this draft. The False Alarm manifest passes the JSON Schema and the basis rule has a reference implementation, but there is no reusable validator for the cross-reference and file checks.

## 16. Changes from 0.1

- `basis` is now required on every asset except models (`role` `dependency`) and imagery. In 0.1 it was optional, so every 0.1 manifest needs it added.
- `basis` value `approximate` is now `reconstructed`.
- `basis` value `modelled` is now `simulated`.
- `production.method` (`observed`, `hand-traced`, `simulated`) is removed; what was `hand-traced` is `basis` `reconstructed`. `production` moves from the take to the asset and gains `operator`, `date`, `inputs`, `calibration` and `ensemble`.
- A take's `basis` is optional and describes its premise only. The basis shown is worked out from the take's parts.
- A take's `label` is its name only. The player adds the tag.
- Assets gain `encodings`; metrics and ratings gain `scope`.
- Effects are named by how they look. `rewind` and `fast-forward` are replaced by one `tape` effect with no direction, and the `look` member is removed. Direction and speed come from the shot's clock and are a core overlay.
- New effects: `vignette`, `fade`, `highlight` and `trail`. `grade` gains the modes `night`, `desaturate` and `vivid`.
- The `flow` effect is removed. Moving water and the like are assets.
- A camera may be given as two positions, `eye` and `target`.
- The starting clock is defined: held still until the first shot, then the epoch at real time unless the shot says otherwise.
- Interaction is a stated non-goal.
- Section 1 states that the format drives a player only: it does not simulate or check the story. The suggestion that a validator compare moments with the data is removed.
- Animations inside a model are defined: looped, driven by simulation time, and appearance only.
- The 20 MB and 1,000-entity recommendation is replaced by guidance on sparse sampling and on the number of animated models on screen.
