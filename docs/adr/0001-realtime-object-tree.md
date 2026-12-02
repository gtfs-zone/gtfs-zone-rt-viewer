# ADR 0001: Realtime object tree, full GTFS-RT and realtime-only loading

- Status: accepted
- Date: 2026-11-22 (decisions), 2026-12-02 (built, viewer v0.32.0, web-common v7.30.0)
- Scope: rt-viewer, rt-manager, gtfs-zone-web-common; the editor for D7

## Context

The viewer showed a schedule-first status page with stat tiles, an alerts
modal, and hand-built lists. rt-manager had its own copies of the same pages
(trip, vehicle, endpoint status) that had drifted apart. The decoder
(`gtfs-realtime-bindings` 1.1.1) predated most of the current GTFS-RT spec
(DUPLICATED/NEW trips, TripProperties, carriages, TripModifications, Shape and
Stop entities), and trip updates were keyed by bare `trip_id`, so a second
update for the same trip was silently dropped. A realtime feed could not be
opened without a scheduled feed, although about 95 of 1,125 catalog feeds with
a realtime URL had no schedule (2026-11-22).

The decisions below were made in one pass before the work started. Choices
marked "user decision" were asked; the rest were derived from the code and
remain open to revision.

## D1 Page state and URLs

**Decision.** Both realtime apps share one page union, `TreeLocation`
(`gtfs/tree-location.ts`): home, schedule, feed_info, agency, route, trip,
stop, the three realtime nodes (vehicle_positions, trip_updates,
service_alerts), vehicle, alert, and trip_modifications (added in Phase 4).
Each app's `PageLocation` is `TreeLocation` plus its own extras, and
`TREE_PAGE_SPECS` is spread into each app's codec schema.

Hash params name the page with an explicit `type=`, because keyless pages
(schedule, feed_info, the realtime nodes) cannot be told apart by sniffing.
The writer always emits `type=`.

A trip is identified by a key resolved in this order:

1. `trip_id`, plus `start_date` (always from a dated context) and `start_time`
   (frequency-based trips only). A link without a date means "as scheduled".
2. DUPLICATED: `trip_properties.trip_id`, which the spec requires to be
   unique; without it, the original trip_id plus the duplicate's start date
   and time.
3. NEW and ADDED: the trip_id the feed sends, with the page built from the
   update.
4. No trip_id: `route_id` + `direction_id` + `start_date` + `start_time`.
5. Last resort: the FeedEntity id, only when two updates share a whole
   descriptor (a feed error, reported on the Trip updates page).

`RtIndex` keys updates by this canonical key instead of the bare trip_id.

Old links keep working: the codec takes `untypedPages` (sniff order for hashes
without `type=`, rewritten on the next `replaceState`) and `migrate` (the
viewer maps `modal=alerts` to `type=service_alerts`).

rt-manager: its tracker vehicles are the vehicles of its published feed, so it
uses the shared `vehicle` page rather than a `tracker_vehicle` variant (user
decision, 2026-11-25). Its trip and alert pages are the shared ones plus hooks.

**Consequences.** One URL vocabulary across both apps; links from either app
open the same page. The codec cannot express "at least `trip`, or
`route`+`time`", so trip page validation enforces it and falls back to home.

## D2 Breadcrumbs and page contents

**Decision.** The page tree is the crumb structure; Home ("Feed") is always
the root. Cross-links (a vehicle's route, a trip's vehicle) are links in the
page body, not crumbs.

| page                 | chain after Feed                                                  |
| -------------------- | ----------------------------------------------------------------- |
| schedule             | Schedule                                                          |
| feed_info            | Schedule > Feed info                                              |
| agency               | Schedule > Agency                                                 |
| route                | Schedule > Agency > Route (Agency skipped if it does not resolve) |
| trip in schedule     | Schedule > Agency > Route > Trip                                  |
| trip not in schedule | Trip updates > Trip, or the Route chain if its route resolves     |
| stop                 | Schedule > ancestor stations > Stop                               |
| vehicle              | Vehicle positions > Vehicle                                       |
| alert                | Service alerts > Alert                                            |

- The Agency step is always shown, also for single-agency feeds (user
  decision), matching the editor.
- No Service page (user decision). The trip page shows service id, weekdays
  and date window inline.
- Stops are a lazy list on the Schedule page, not a page.
- List rule: a list that can exceed about 100 rows is a lazy list with search;
  a short bounded list is a scrollbox. No count tiles or badges; a lazy list
  keeps its "n shown of m" note.
- Diagnostics move to the node they describe: map data issues, station
  hierarchy and raw tables to Schedule; data gaps and duplicate vehicle ids to
  Vehicle positions; the schedule relationship tally and descriptor collisions
  to Trip updates. The stat tiles are removed, and the alerts modal becomes the
  Service alerts page.

**Consequences.** Every object has one place in the tree and one URL. Home
becomes four node rows (Schedule and the three realtime endpoints), each with
a one-line state.

## D3 Shared abstractions

**Decision.** The tree pages and their building blocks move to web-common
(moved, not copied): `tree-location`, tree crumbs and validation
(`gtfs/breadcrumbs.ts`), `ui/list-box.ts` (picks scrollbox or lazy list by the
D2 rule), the `gtfs/tree-page.ts` scaffold with a per-page app hook, the
schedule, feed info, agency, trip, realtime node and vehicle pages, the
prediction table, vehicle props, endpoint status, routed help, the shortcut
and navbar action lists, and `formatSpeed`. Speed is km/h everywhere (user
decision); the raw dump keeps the spec's m/s.

**Consequences.** rt-manager and the viewer render the same pages; app
differences go through hooks (rt-manager's trackers on Home, assignments on
the trip page, managed alerts on the alert pages). A page change is a
web-common release plus a bump in each consumer.

## D4 Decoder

**Decision.** Use `gtfs-realtime-bindings` ^2.2.0, the current MobilityData
release (protobufjs 8, current proto). The viewer's 1.1.1 was a scaffold
leftover, not a pin. Decoding moves to web-common as `gtfs/rt-poller.ts`;
the bindings stay an optional peer dependency there, imported as a value only
by the poller.

Rejected:

- a generated protobufjs static module: that is what 2.2.0 already is, plus a
  codegen step to maintain;
- `pbf`: smaller, but no TypeScript types, so the realtime types would be
  hand-written;
- `@bufbuild/protobuf`: a codegen pipeline and a runtime of its own for no
  gain.

**Consequences.** `rt-types.ts` stays the single type source. protobufjs 8
keeps prototype defaults, so the presence helpers are unchanged. rt-manager
can poll its own published endpoints with the same code.

## D5 Realtime-only loading

**Decision.** An app opts in with `{ allowRealtimeOnly }` on
`isComplete`/`describeMissing` and the load modal; a selection is then
complete with a schedule or any realtime URL. The viewer opts in; the editor
never does, and rt-manager does not use the load modal.

- Loading without a schedule calls `FeedSession.clearSchedule()` and starts
  the poller. There is no simulation, since it reads the timetable.
- The map draws vehicles in a neutral color, labelled by route_id, and fits to
  them once per load rather than on every poll. Shape, TripModifications and
  Stop entities are drawn when present.
- The Schedule node shows "No schedule loaded" with an "Add a schedule" button
  that opens the load modal with the realtime URLs kept.
- Route and stop pages validate from ids the realtime data names, with a "Not
  in the loaded schedule" note, then the vehicles, trip updates and alerts for
  them. Agency and feed info do not validate without a schedule.
- A hash with `rt_*` params and no `scheduled` loads directly.
- In the catalog, "Realtime only" and "Show all" are independent filters. A
  row without a schedule URL passes the default filter when any of its
  realtime roles with a usable URL is up.

**Consequences.** Schedule-less feeds open directly from the catalog or a
link. Every page must cope with `scheduledFeed === null`.

## D6 Abbreviations and icons

**Decision.**

- Unit symbols (km/h, m) and proper names (GTFS, GTFS-RT) stay. Other
  abbreviations a rider would not know are spelled out.
- Spec values and field names (`SKIPPED`, `trip_id`) are secondary monospace
  or tooltip text, never the primary label.
- Feed roles use Heroicons with the full role name as title: scheduled
  `calendar-days`, vehicles `map-pin`, trip updates `clock`, alerts the
  existing warning icon, realtime `signal`. They replace the GTFS/VP/TU/SA/RT
  chips.
- Prediction tables say "Scheduled" and "Expected", with arrival and departure
  icons; relative times use `Intl.RelativeTimeFormat`.
- All user-facing text goes through `t()` with en/fr/de, including the strings
  web-common used to hard-code in English.

**Consequences.** Labels read the same in all three languages and across
apps; the spec vocabulary stays available to readers who know it.

## D7 Editor alignment

**Decision (user decision).** The editor shares the primitives and matches the
crumbs, but keeps its own `PageLocation` and edit pages:

- it uses `ui/list-box.ts` for its agencies, routes, stops and services lists;
- its crumbs use the shared builders where the structure overlaps (root crumb,
  Agency > Route, stop crumbs). It has no Schedule node, since its home plays
  that part, and no Feed info page.

**Consequences.** The three apps look and navigate alike, without forcing the
editor's edit flows into the realtime tree.
