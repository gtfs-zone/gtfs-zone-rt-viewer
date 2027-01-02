## v0.34.1 (2027-01-02)

### Fix

- **deps**: update gtfs-zone-web-common to v16.0.0

## v0.34.0 (2026-12-31)

### Feat

- say what the viewer does in the title, intro and share image

## v0.33.0 (2026-12-27)

### Feat

- link the gtfs.zone data pages
- **map**: show route badges, delay rings and stop alert markers

### Fix

- **deps**: update gtfs-zone-web-common to v11.1.1
- **deps**: update gtfs-zone-web-common to v11.1.0

## v0.32.0 (2026-12-02)

### Feat

- load realtime feeds without a schedule

### Fix

- **deps**: bump gtfs-zone-web-common to v7.29.0

## v0.31.0 (2026-12-02)

### Feat

- show realtime stops, shapes and trip modifications
- **map**: focus the stops of a trip the schedule lacks

## v0.30.1 (2026-12-02)

### Fix

- **deps**: update dependency gtfs-zone-web-common to v7.25.0

## v0.30.0 (2026-12-01)

### Feat

- **rt**: key trip updates by trip descriptor
- **navigation**: load a linked trip through the shared prepare hook

### Fix

- **deps**: update gtfs-zone-web-common to v7.23.1
- **deps**: update dependency gtfs-zone-web-common to v7.20.0

## v0.29.0 (2026-11-25)

### Feat

- **feed**: restore an uploaded schedule from the hash after a refresh

## v0.28.0 (2026-11-25)

### Feat

- **route,stop**: show the route and stop pages on the tree

### Fix

- **boot**: wait for the first realtime poll before reporting a missing linked focus

## v0.27.0 (2026-11-25)

### Feat

- **trip**: show the trip page
- realtime nodes, Home and Schedule pages from gtfs-zone-web-common v7.10.0
- **page-state**: adopt the shared tree locations and crumbs
- **load**: show the Realtime only toggle, on by default

### Fix

- **dev**: pre-bundle gtfs-realtime-bindings
- **vehicle**: use the spec codes for trips with no schedule entry

### Refactor

- adopt the shared realtime modules from gtfs-zone-web-common v7.9.0

### Perf

- **panel**: build the realtime index only on pages that read it

## v0.26.0 (2026-11-21)

### Feat

- **alerts**: only the alert rows scroll under a fixed count line
- **search**: grouped map search results
- **feed**: simulate scheduled vehicles for static-only feeds
- **feed**: load static-only feeds and restore stored schedules
- **feed**: load the schedule through the web-common v5.22.0 feed store

### Perf

- **feed**: fetch simulated vehicles' trips without stop_times

## v0.25.2 (2026-11-14)

### Fix

- **deps**: web-common v5.21.1 for the cors.gtfs.zone proxy text

## v0.25.1 (2026-11-14)

### Fix

- **i18n**: name cors.gtfs.zone as the CORS proxy

## v0.25.0 (2026-11-12)

### Feat

- **map**: label routes via gtfs-zone-web-common v5.21.0

## v0.24.0 (2026-11-09)

### Feat

- **i18n**: add German

## v0.23.0 (2026-11-08)

### Feat

- **help**: keep the guide's open page in the hash

## v0.22.1 (2026-11-05)

## v0.22.0 (2026-10-28)

### Feat

- link the GitHub repo from the navbar

### Fix

- **deps**: upgrade packages with published security advisories

## v0.21.2 (2026-10-19)

## v0.21.1 (2026-10-18)

## v0.21.0 (2026-10-17)

### Feat

- **seo**: lead the title and description with fast, free, and open source

## v0.20.0 (2026-10-06)

### Feat

- add the language toggle to the navbar
- translate the UI into French through t() and the fmt helpers

### Fix

- **welcome**: add a primary Get started button and skip it for feed links

### Refactor

- use RtMapController from gtfs-zone-web-common
- use route, stop and alert pages from gtfs-zone-web-common
- extend ValidatedFocusController from gtfs-zone-web-common
- extend RtPanel from gtfs-zone-web-common
- use breadcrumb helpers from gtfs-zone-web-common
- build schedule search entries with gtfs-zone-web-common
- extend FeedSessionBase from gtfs-zone-web-common
- use layer manager from gtfs-zone-web-common
- build page-state codec from gtfs-zone-web-common
- build help pages from gtfs-zone-web-common

## v0.19.4 (2026-10-02)

## v0.19.3 (2026-10-01)

### Fix

- **vendor**: re-record the vendored SHAs after the history rewrite and re-vendor vendor-check

## v0.19.2 (2026-10-01)

### Fix

- link the About page to the renamed GitHub repo

## v0.19.1 (2026-10-01)

## v0.19.0 (2026-10-01)

### Feat

- **map**: move to interlocking v4.0.0 and maplibre-gl 6

### Fix

- load the maplibre worker from a Vite-built URL

## v0.18.1 (2026-09-30)

### Fix

- **map**: highlight the selected vehicle's route

## v0.18.0 (2026-09-30)

### Feat

- **search**: place search in the map search box

## v0.17.0 (2026-09-29)

### Feat

- **about**: credit the feed catalogs and their licenses

## v0.16.0 (2026-09-27)

### Feat

- **map**: bump interlocking to v3.5.0, fit route lines with the feed, pad fits below the map controls, cap max zoom

### Fix

- **navbar**: name the schedule editor edit.gtfs.zone

## v0.15.1 (2026-09-27)

## v0.15.0 (2026-09-27)

### Feat

- **seo**: static intro, structured data, and a PNG social card

### Fix

- **map**: keep booting when WebGL is unavailable
- **nginx**: return 404 for unknown paths instead of the app

## v0.14.0 (2026-09-25)

### Feat

- **pages**: show predictions as shared Sched, Pred and Delay cells

## v0.13.0 (2026-09-24)

### Feat

- read the feed catalog and examples from data.gtfs.zone

### Fix

- **map**: make the focused-vehicle halo a top-level zoom interpolate

### Refactor

- build the shell on interlocking's shared modules

## v0.12.0 (2026-09-21)

### Feat

- stack every route direction instead of tabbing between them

### Refactor

- read the realtime half from interlocking
- move seven modules into interlocking v2.1.0

## v0.11.1 (2026-09-16)

### Fix

- **css**: scan the interlocking package for Tailwind classes

## v0.11.0 (2026-09-16)

### Feat

- **load**: keep a link's feed when it fails, and make custom URLs visible

### Refactor

- consume the 35 shared modules from interlocking

## v0.10.0 (2026-09-14)

### Feat

- **modals**: hash-route the alerts and help modals, and bind keyboard shortcuts
- **map**: add the auto-zoom-to-selection toggle
- **help**: re-vendor the modal foundation and the help viewer
- **shell**: re-vendor the shell and adopt the mobile dock

### Refactor

- **navbar**: render the navbar action row from a descriptor list
- **map**: re-vendor the basemap control and go globe-only
- **map**: re-vendor the map layer stack and adopt layer-manager
- **load**: drop the cafe-car feed catalog from the load modal

## v0.9.0 (2026-08-28)

### Feat

- **help**: add a Map Key page to Reference

## v0.8.0 (2026-08-27)

### Feat

- **help**: vendor coloring-book's help modal, replacing the About modal
- **status**: roll up schedule_relationship counts on the status page
- **vehicle-page**: show schedule_relationship on the trip, route and predictions
- **render-utils**: add labels and a feed-reported badge for schedule_relationship
- **rt**: capture TripDescriptor and StopTimeUpdate schedule_relationship
- **status**: rewrite the empty state around picking a feed
- **nav**: two-line breadcrumbs, page titles and shared headers
- **nav**: drop the clear feed button
- **boot**: open the load modal when no feed is in the link

### Fix

- **breadcrumbs**: truncate long crumb labels and use full text in alert tab titles
- **route-page**: restate added-trip vehicles as feed statements, not gaps
- **vehicle-page**: widen Stop column and narrow Seq in predictions table
- **nav**: stack breadcrumb crumbs and standardize page headers

### Refactor

- **vocab**: call a static feed a scheduled feed

## v0.7.1 (2026-08-21)

### Perf

- **load**: re-vendor the feed downloader with coalesced progress

## v0.7.0 (2026-08-20)

### Feat

- **nav**: match edit's navbar, add a Clear feed button, and polish About
- **about**: restructure the About modal onto the shared blocks and add SEO metadata
- **load**: cancel a static feed download from the progress bar
- **load**: vendor the shared feed downloader
- **map**: resolve the map accent from the active theme

### Fix

- **nav**: icon-only editor link and navbar spacing
- **map**: always frame the feed on static load

## v0.6.3 (2026-08-18)

## v0.6.2 (2026-08-18)

### Fix

- **load**: do not block an http feed URL that goes through the proxy

## v0.6.1 (2026-08-15)

### Fix

- **modal**: match coloring-book's modal width and re-vendor load-modal

### Refactor

- **icons**: replace glyph characters with svg icons
- **load**: vendor the unified load modal from coloring-book

## v0.6.0 (2026-08-15)

### Feat

- **map**: adopt shared stop focus halo styles
- **map**: light a stop while its route-strip row is hovered
- **route-page**: scale a stop's dot when its strip row is hovered

### Refactor

- **status**: source the issue card from coloring-book

## v0.5.2 (2026-08-05)

### Refactor

- source the route engine from coloring-book

## v0.5.1 (2026-08-04)

## v0.5.0 (2026-08-04)

### Feat

- **load**: one modal for every way of choosing a feed
- **examples**: add nine verified agency feeds
- **static**: support a zip nested inside the static feed zip

### Refactor

- **status**: make the right panel read-only

## v0.4.0 (2026-08-03)

### Feat

- **map**: draw focused-route vehicles above the rest
- **map**: fade stations by zoom on a gentler band than plain stops
- **map**: vendor route coloring from coloring-book
- **map**: dim vehicles that are not on the focused route
- **map**: order route lines by mode, trip count, and focus
- **search**: prioritize stations, then routes, then stops/vehicles
- **search**: wire up the map search box

## v0.3.3 (2026-08-02)

### Fix

- overhaul feed URL inputs and support localhost endpoints

## v0.3.2 (2026-08-02)

### Fix

- fix version slug

## v0.3.1 (2026-08-02)

## v0.3.0 (2026-08-02)

### Feat

- zoom to full feed on unfocus
- **nav**: add editor link for the loaded feed
- **route**: place vehicles from their reported stop_id
- **status**: report vehicles missing current_stop_sequence
- **rt**: derive current_stop_sequence from trip updates
- **route**: draw genuine branches as a multi-lane rail
- **dev**: proxy the local music-student stack through vite
- **nav**: reload feed button and RT refresh-rate dropdown
- **map**: vehicle styling and camera focus/follow
- **stops**: aggregate platforms on the station page
- **object-pages**: route strip, stop, vehicle and alert pages
- **map**: layer stack, selection, and basemap/projection control
- **state**: raw-row static model, page state, and feed URLs in the hash
- **feed-loading**: require static + realtime, fix atlas data, add status page
- **shell**: rebuild app shell on coloring-book's two-column layout
- **feed-config**: replace inline inputs with Load dropdown wiring all three modals
- **manual-load-modal**: add showManualLoadModal with URL/file inputs and CORS toggle
- **examples**: add examples module with showExamplesModal
- **atlas-search**: add atlas-search module with fuzzy search and RT badges
- **scripts**: add generate-atlas-data script with RT feed support
- **modal-utils**: sync from coloring-book

### Fix

- **rt**: treat absent numeric fields as absent, not zero
- **route**: keep branch legs contiguous and merges unbroken
- **stops**: inherit coordinates from parent station when a stop's own are missing
- **route**: topological stop ordering and station collapse
- **rt**: filter stop predictions by direction
- **nav**: use the real heroicons arrow-path for reload
- **rt**: distinguish absent protobuf fields from proto2 defaults
- **time**: render transit times in the feed's timezone
- **feeds**: Columbia County URL and honest network errors
- **map**: readiness gate, click-away, focus hygiene, vehicle identity
- **scs**: re-vendor pairwise-fold SCS

## v0.2.0 (2026-05-04)

### Feat

- show app version as supertext in navbar
- add About button to navbar and wire up about modal
- add modal-utils and about-modal module
- inject __APP_VERSION__ at build time via vite define

## v0.1.0 (2026-04-29)

### Feat

- add CORS proxy checkbox to feed config card
- add GTFS-RT polling and full UI wiring for phase 4
- add GTFSStatic parser and MapController for static feed rendering
- add static HTML shell with navbar, feed config card, stop sheet, and alerts modal
- scaffold Vite + Tailwind v4 + DaisyUI v5 toolchain

### Fix

- fix opacity
- update template src path to absolute
