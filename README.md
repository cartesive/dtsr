# DTSR: Digital Twin Scenario Replay format (draft 0.1)

Draft 0.1 · 4 December 2026

This repository holds the draft specification (this file), its JSON Schema and one worked example.

| Path | Contents |
| --- | --- |
| `README.md` | The specification |
| `schema/dtsr-0.1.schema.json` | JSON Schema (draft 2020-12) for a manifest |
| `examples/false-alarm/manifest.json` | The False Alarm replay as a manifest. Its data files are not included. |
| `tests/test_schema.py` | Checks the example passes the schema and that broken variants fail |

## 1. Purpose and scope

A `.dtsr` package describes one digital twin scenario so that different players replay it the same way and a text-only reader can summarise it. It bundles or references the data (CZML, glTF, tiles, time series) and adds what those formats lack: shared context, alternative takes, assumptions, outcomes, and a timed shot list of camera, clock and captions.

This draft is derived from two hand-built replays running on TerriaJS: the Ravenhall tipping-bay trailer and False Alarm. No player implements it yet, and only False Alarm has been transcribed into a manifest.

In scope:

- One scenario: a shared context, one or more takes, and their outcomes.
- Linear replays ("cuts") made of shots.
- Rights, attribution, sources and assumptions for everything in the package.

Out of scope for 0.1:

- Scripting of any kind.
- Branching or user-driven playback beyond stop and hand back.
- Audio and narration (the member name `audio` is reserved).
- How a player integrates with its host application.

## 2. Design principles

The format is strict about the envelope and about playback, and treats data payloads as opaque. The test for any feature: would two independent players produce the same replay from the same file? If yes it is core; if no it is an extension or an ignorable effect.

- **Declarative only.** A manifest never contains code. Anything that needs a search or a calculation is resolved by the authoring tool and written into the file.
- **Each fact once.** Moments, thresholds and outcome figures are declared in one place and referenced everywhere else.
- **Readable without assets.** Context, takes, assumptions and outcomes are text in the manifest, so a reader with no 3D can print them.
- **Basis is visible.** Every take, series and outcome states whether it is observed, approximate, modelled or illustrative, and a player must show it.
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
| `dtsr` | Yes | Format version, for example `"0.1"` |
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

**Camera angles.** `heading` is the compass direction the camera faces, clockwise from north. `pitch` is negative when looking down. `range` is the distance from the target.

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

**Basis.** One of `observed`, `approximate`, `modelled` or `illustrative`. An optional `basisNote` adds one sentence.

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

**`sources`** is a list of citations: `{id, title, publisher, date, url}`. Assumptions, outcomes, moments and thresholds point at a source by its id.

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
| `basis`, `basisNote` | No | How far the asset reflects reality (section 5) |
| Rights members | No | See section 6 |
| `extensions` | No | Host-specific settings, for example Terria catalog traits |

| `type` | Content | Notes |
| --- | --- | --- |
| `czml` | CZML document | The document's own clock is ignored during playback |
| `gltf` | glTF or GLB model | Usually a dependency of a CZML asset |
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

Where a moment is also visible in the data (a rope that disappears, a polygon that turns on), a validator SHOULD check that the two agree.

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
| `label` | Yes | Short on-screen label, for example "Take B · Illustrative" |
| `basis` | Yes | See section 5 |
| `assets` | Yes | Ids of the assets shown for this take, in addition to the context |
| `change` | No | What is different in this take, in one sentence |
| `divergesAt` | No | Simulation time where it departs from the shared history |
| `description` | No | Longer text |
| `production` | No | How it was made: `{method, model, version, parameters, seed}` |

`production.method` is `observed`, `hand-traced` or `simulated`. A simulated take SHOULD record its model, parameters and random seed so it can be regenerated.

A player MUST show the current take's `label` while a shot of that take is playing.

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
- **People.** A subject may be a person or a group of people. Describe them by role and number, for example nine passengers, and do not put identifiers of individual people in a manifest.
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
| `byTake.*.metrics` | List of `{id, name, kind, value, unit, subject, risk, note, basis, source}` |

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
| `note`, `basis`, `source` | As for metrics |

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
| `label` | No | `null` hides the take label for this shot |
| `labelExtra` | No | Text appended to the take label, for example "Year 4" |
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
| `rate` | Simulation seconds per presentation second. A number, or keyframes `[[t, rate], [t, rate, ease], ...]`. Negative rates run backwards. |
| `to` | Simulation time to arrive at when the shot ends. The player derives a constant rate. |

`rate` and `to` are mutually exclusive. When both are absent the previous shot's rate continues.

**Camera objects** always look at a target.

| Member | Meaning |
| --- | --- |
| `target` | A position (section 5) |
| `heading`, `pitch`, `range` | Interpolated values over the shot (section 5) |

When an entity target is not available at the current time, the camera holds its last position.

**`titles`** is a list of `{t, text, sub, place, until}`. `place` is `lower` (default) or `center`. A title stays until the next title, its `until` time, or the end of the shot, whichever is first.

**State between shots.** Nothing carries over from one shot to the next except:

- simulation time and rate, when the next shot does not set them;
- a widget's internal state, when the same widget is shown in consecutive shots.

## 11. Widgets, effects and style

On-screen elements come in three tiers, so a simple player can still tell the story and a full player can match the original.

| Tier | Elements | Player obligation |
| --- | --- | --- |
| Core overlays | Titles, take label, attribution | MUST show |
| Standard widgets | The six types below | SHOULD show; MAY skip |
| Effects | The seven types below | MAY ignore |

**`widgets`** is an object keyed by widget id. Shots show a widget with `"show": [{"widget": "gauge", "mode": "side"}]`. An entry in `show` may carry `t` to appear part-way through the shot.

| `type` | Shows | Members |
| --- | --- | --- |
| `gauge` | The current value of a series against a limit | `series`, `title`, `max`, `threshold`; per shot: `mode` (`side` or `big`), `alarm` |
| `clock` | Simulation time in `scene.clock.timeZone` | `format` |
| `card` | A short statement, such as a rule | `kicker`, `text` |
| `sign` | A one-line notice | `text` |
| `counter` | A running count | `title`, `unit` |
| `table` | Outcome metrics as rows | `title`, `take` or `metrics` (ids in `outcomes`) |

**`events`** change a widget during a shot: `{"t": 2.3, "widget": "falseAlarms", "add": 1}`. An event may use `"on": {"moment": "snap"}` instead of `t`, to fire when simulation time crosses a moment.

**`effects`** may appear in `style` (whole replay) or on a shot.

| `type` | What it tells the viewer | Members |
| --- | --- | --- |
| `letterbox` | This is a film; its absence marks the live view | none |
| `grade` | Colour grade | `mode`: `time-of-day` or a named look |
| `rewind` | Simulation time is running backwards | `look`, `counter` |
| `fast-forward` | Simulation time is skipping ahead | `look`, `counter` |
| `shake` | Something broke at this moment | `on` or `t` |
| `flash` | A single white flash | `on` or `t` |
| `flow` | Moving streaks driven by a series | `series`, `lanes` |

**Looks.** An effect names what it means, and may add `look`: the name of a rendering in the player's effect bank, for example `"look": "tape"` for a 1980s video-tape rewind. A player without that look uses its own default for the effect. Fonts, colours and animation belong to the player; a package carries no stylesheets or fonts.

**No facts in effects.** With every effect and widget removed, a text reader must still be able to tell the whole story.

A player MUST suppress `shake` and `flash` when the user has asked for reduced motion.

**`style`** sets defaults: `letterbox` (boolean), `hostUi` (boolean, whether the host application's interface stays visible), `ease`, `effects` and `credit` (a line of text shown throughout).

## 12. Handoff and extensions

**`handoff`** is the state a player leaves behind when the replay ends, so the viewer can explore from a sensible place.

| Member | Meaning |
| --- | --- |
| `take` | The take left visible |
| `at` | Simulation time |
| `rate` | Clock rate |
| `camera` | A camera object with constant values |
| `message` | Text shown briefly, for example "Your turn. Drag the timeline." |

When the viewer stops a replay early, the player restores the same state without the message. In both cases it restores any host interface it hid.

**`intro`** holds two optional hints in seconds: `settle` (wait for imagery before starting) and `hostUiBeat` (leave the host interface visible before hiding it). A player MAY ignore them.

**`extensions`** may appear on the manifest and on any object in it. It is an object keyed by extension name.

- A reader MUST ignore extensions it does not know.
- Vendor extensions use an `x-` prefix, for example `x-cartesive-streaks`.
- `extensionsRequired` lists extensions without which the replay would be wrong. A player that lacks one MUST refuse to play and say why.

The `terria` extension carries what TerriaJS needs and nothing else does: catalog ids and traits per asset, workbench order, which item drives the timeline, and the base map.

## 13. Conformance

There are four levels of consumer, each including the one before, so that a package is useful well short of a full player.

| Level | Name | Reads | Must do |
| --- | --- | --- | --- |
| 0 | Text reader | The manifest only | Print title, context, takes with basis, assumptions, subjects, outcomes, attributions and disclaimer. Open no assets. |
| 1 | Viewer | Level 0 plus assets and scene | Load context and takes, let the user switch takes and move the clock, show take labels and attributions. |
| 2 | Player | Level 1 plus cuts and shots | Play a cut with correct timing, clock and camera. Show core overlays. Honour `handoff` and `extensionsRequired`. |
| 3 | Full player | Level 2 plus widgets and effects | Show all standard widgets and effects, and honour reduced motion. |

A validator checks a package independently of any player:

- the manifest matches the JSON Schema for its `dtsr` version;
- every id that is referenced exists (assets, takes, moments, anchors, cameras, widgets, sources, metrics, subjects, risks);
- every packaged `href` exists, stays inside the package, and matches its `hash`;
- every file an asset references is listed as a dependency;
- no URL contains a credential;
- each cut's shots exist, and shot times fall within `scene.clock`.

**Schema.** A JSON Schema (draft 2020-12) exists for 0.1, in [`schema/dtsr-0.1.schema.json`](schema/dtsr-0.1.schema.json). It checks the shape of a manifest only: it cannot tell whether a referenced id exists or a file is present, which is why the validator checks above are separate. The schema makes five choices this document otherwise leaves open:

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

These are undecided in draft 0.1. The first two affect every manifest.

- [ ] **Simulation time notation.** Three forms are allowed. Should authored times be ISO durations or plain seconds, with moment references kept either way?
- [ ] **Titles across cuts.** A title cannot currently span two shots. Should titles be their own track on the cut's timeline instead of belonging to a shot?
- [ ] **Outcome values in titles.** Titles such as "Average wait · 7.0 → 3.7 minutes" repeat outcome figures. Is a small template syntax worth adding?
- [ ] **Flow streaks.** Is `flow` a standard effect, or should moving streaks be baked into CZML at the cost of file size?
- [ ] **Easing list.** Are `linear`, `smooth`, `in` and `out` enough? One existing shot uses a squared smoothstep.
- [ ] **Authoring queries.** Ravenhall finds its trucks by searching the data at run time. The proposal is that the build tool resolves these and keeps the query text in an ignorable `authoring` member. Ravenhall has not been transcribed to test this.
- [ ] **Series limits.** Only evenly spaced scalar series are defined. Rope colour in False Alarm appears to encode load and is not declared anywhere.
- [ ] **Interaction.** Pausing for the viewer, and choosing between takes during playback, are out of 0.1. Are they wanted in 1.0?
- [ ] **2D playback.** Is a cut meaningful in a 2D view, or is `requires.view` always `3d` when there are shots?
- [ ] **Registration.** The `.dtsr` extension and the media type are proposals only.
- [ ] **Totals.** Nothing says whether a take's cost metrics are separate components or include a total, so summing them can double-count.
- [ ] **Comparing ratings.** Likelihood and consequence levels are only comparable between scenarios that share `criteria`. Should a library be able to require one set of criteria?
- [ ] **Collection index.** `type`, `keywords`, metric kinds and `related` make a library searchable, but nothing lists the manifests in a collection. Is an index file part of this format or a separate one?

Not yet validated: no player implements this draft. The False Alarm manifest passes the JSON Schema, but there is no reusable validator for the cross-reference and file checks.
