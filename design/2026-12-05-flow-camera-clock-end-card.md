# Design note: flow as data, two-point camera, starting clock, end card

5 December 2026 · changes to DTSR draft 0.2 · applied

## Why

Three loose ends from comparing the False Alarm manifest with its hand-built director, plus a check that the format can carry a plain walk-through of a static place (for example an Expo site).

## Goals

- Nothing that shows a fact is an effect.
- A camera can walk a path and look where it is going, using only data.
- A replay never shows a jump in time before its first shot.
- A shot means the same thing in every cut that uses it.

## Not in this change

- Interaction of any kind. A replay plays through and never waits for the viewer.
- A fifth basis word for designs. A proposed place is `illustrative`; the detail goes in `basisNote`.
- Changes to `dtwin`. Its build script and director are follow-up work, listed at the end.

## Approaches considered

| Topic | Rejected | Chosen |
| --- | --- | --- |
| Flow streaks | Keep `flow` as a standard effect, or move it to a vendor effect. Either way the player calculates motion from a series, and a fact sits in an effect. | Streaks are ordinary CZML, moved by the authoring tool. |
| Walking camera | A multi-point path as a target plus a heading relative to travel. Two new concepts. | A camera given by two positions, `eye` and `target`. The path lives in the data. |
| Starting clock | Default rate of paused. An author who sets nothing gets a frozen world for the whole replay. | Hold time still until the first shot begins; the first shot defaults to the epoch at real time. |
| Teaser end card | An "inherit the take" marker, or per-cut overrides of a shot. | The end card is a context shot with its own clock time. |

## Design

### 1. Flow is data

- The `flow` effect is removed, with its `series` and `lanes` members. Nine standard effects remain.
- Moving water, wind and similar are assets like any other: the authoring tool works out the motion and writes it as CZML.
- The "Flow streaks" open question closes.

In False Alarm:

- A new asset `flood-flow` (`czml`, role `context`, `data/brisbane/flow.czml`, basis `illustrative`) joins `context.assets`. It declares an encoding: streak speed and length follow the `current` series.
- The streaks get their own file so that `scene` stays `reconstructed`. If they sat in `scene.czml`, Take A would lose its "PARTLY".
- `streaks.json` is no longer referenced.
- Size: an estimate from the real current curve is 6 to 12 MB for 56 streaks over six days, against the 20 MB recommendation. Not yet built or measured.

### 2. Two-point camera

A camera object takes one of two forms.

| Form | Members | Use |
| --- | --- | --- |
| Orbit (as now) | `target`, `heading`, `pitch`, `range` | Look at a point from a compass direction and distance |
| Two-point (new) | `eye`, `target` | Stand at one position and look at another |

- `eye` and `target` are positions in any form from section 5, including an entity and a `from`/`to` pair.
- The two forms do not mix: a camera with `eye` has no `heading`, `pitch` or `range`.
- An entity with a position and no graphics is a valid `eye` or `target`. A walk is two such entities on one path, the second a few seconds ahead of the first.
- The camera's up is always world up. When `eye` and `target` coincide, or an entity is unavailable, the camera holds its last view.
- Named cameras and the `handoff` camera accept both forms.

### 3. Starting clock

- **Hold before the start.** While assets load and during the intro, a player MUST hold simulation time still at the first shot's starting time. Time first moves on the first frame of the first shot.
- **First-shot defaults.** A first shot that sets no time starts at the epoch. One that sets no rate runs at real time (rate 1).
- **Opening without a replay.** A viewer that opens a package without playing a cut opens paused, at `handoff.at` when there is one and at the epoch otherwise.

### 4. Interaction is a non-goal

- The "Interaction" open question is removed.
- The out-of-scope list says: a replay plays through and never waits for the viewer; pause points and choices during playback are not supported.

### 5. End card and shots shared between cuts

- False Alarm's `end-card` becomes a context shot: no `take`, no `label`, and its own `clock.at` (Sunday 10:30 pm, `P5DT22H30M`), keeping rate 120.
- Both cuts then end on the same picture: the wharf with no ship and no take label. In the hero cut this matches what plays now. The teaser no longer ends with the tanker at the wharf.
- New guidance: a shot used in more than one cut SHOULD set `clock.at`, unless it is meant to continue from whatever precedes it.
- New validator warning: a shot that sets no `clock.at` and follows different shots in different cuts. *(My call: False Alarm's `rewind` shot will draw this warning, correctly; in the teaser it starts about three simulation seconds earlier than in the hero cut. No tool implements cross-cut checks yet, so this is spec text only.)*

## Files this touches

- `README.md`: sections 1, 5, 7, 10, 11, 12, 13, 15 and 16.
- `schema/dtsr-0.2.schema.json`: effect types and members; the camera forms.
- `examples/false-alarm/manifest.json`: `flood-flow` asset, style effects, `end-card`.
- `tests/test_schema.py`: cases for the removed effect and the two camera forms.
- `tools/basis.py` is unchanged; False Alarm's tags must stay as they are (A partly illustrative; B and C illustrative).

## Follow-up in `dtwin`, not part of this change

- `build.py` writes `flow.czml` with the streak motion worked out, and `current.json` as a series file.
- `build.py` stops writing placeholder streak entities into `scene.czml`; the director stops moving them.
- The director holds the clock still before the first shot.
