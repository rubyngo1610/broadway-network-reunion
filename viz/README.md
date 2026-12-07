# Web views (`viz/`)

A static web page built with D3 v7: no build step and no npm install. D3 is loaded from the jsDelivr CDN at a pinned version (`d3@7.9.0`).

## Run it locally

The page loads JSON with `fetch`, so it has to be served over HTTP. Opening `index.html` straight from disk doesn't work.

```bash
cd viz
python3 -m http.server 8000
# open http://localhost:8000
```

After any rerun of pipeline steps 05, 08 or 09, refresh the data:

```bash
export BROADWAY_DATA_DIR=~/broadway-data
python scripts/13_export_viz_data.py      # writes viz/data/*.json
```

The basemap only needs rebuilding if you change its area or style rules (`python scripts/14_build_basemap.py`). Its sources are downloaded once into `data/raw/basemap/`.

## Publish (GitHub Pages)

`.github/workflows/pages.yml` publishes this folder on every push to `main` that touches `viz/`. It can also be run by hand from the Actions tab.

One-time setup on GitHub:

1. Open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Merge to `main`, or run the workflow from the **Actions** tab.

Live at **https://rubyngo1610.github.io/broadway-network-reunion/** (Pages source set to GitHub Actions on 2026-11-13). Every push to `main` that changes `viz/` republishes it, so whatever is merged to `main` is public. Free GitHub Pages needs a public repository.


**Before pushing a change to `js/` or `css/`, run `python3 viz/bump_version.py`.** It stamps a new version on every script and the stylesheet (an import map in `index.html`), so browsers never mix an old cached file with new ones. Without it, a browser can show new tab names with old layout code.

## Layout

| Path | What it is |
|---|---|
| `index.html` | Page shell: the `<main>` the views render into, the site-info "i" button (data date, sources, Data check link; replaces the footer) and a shared tooltip |
| `css/style.css` | Design tokens (colours, type) as CSS custom properties for light and dark mode, then layout. Restyle the project by changing the tokens, not the views |
| `js/main.js` | Loads the data once, builds the stage, then switches mode when the URL hash changes (`#shows?year=1927`, `#cohort`, …; old names like `#showmap` and `#career` still work). Defines the tabs and their groups (**Explore**: Shows, Cohort & Career, Collaboration graph; **Findings**: Chance, Predict) and `HOWTO`, each tab's one-line how-to shown above the timeline |
| `js/stage.js` | **One stage for every view**: the tab bar (with the title badge), the how-to line, the shared timeline, the map and the side panel, built once; switching modes keeps zoom and year. The comment at the top defines the mode interface. A mode with `split: true` (Cohort & Career) gets two maps with their own panels, plus a full-width row underneath (`ctx.split.right.bottom`), sized to fill the screen |
| `js/communities.js` | `communitiesFor(db, mode, cutoff, method)` returns communities in step 11's format. Methods: `bigclam` and `weighted` (step 11, from `models.json`, strict mode only) and `stand-in` (label propagation computed in the browser; used for loose mode or when `models.json` is missing). `showTeamCheck` counts the communities that are just one show's team |
| `js/modes/*.js` | One file per mode: `shows.js`, `cohort.js` and `career.js` (run side by side by `cohortCareer.js`), `graph.js`, `chance.js` (H1), `predict.js` (H3) |
| `js/data.js` | `loadData()` returns a `db` object: the raw tables, lookup maps (`showById`, `personById`, `theatreById`, `creditsByPerson`, `creditsByShow`, `showsByTheatre`) and helpers (`theatreOf`, `standing`, `career`) |
| `js/manhattanMap.js` | **The shared zoomable map.** `createManhattanMap(container, db)` draws the Manhattan basemap (shoreline, parks, streets, squares), rotated to grid north. It handles zoom and pan (drag, scroll, or the + / − / ⌂ buttons) and returns `xy(lat, lon)`, `layer(name)`, `onZoom(fn)` and `zoomTo(points)`. Basemap lines keep their screen width; views re-place their dots on every zoom, so dots keep their size and spread apart as you zoom in. `drawTheatres(map, db)` adds every theatre |
| `js/grid.js` | `toGrid(lat, lon)` converts to Manhattan grid units (street number, avenue number). Used by the data-check plot; could also be used for the small multiples |
| `js/tooltip.js` | One shared tooltip |
| `js/views/dataCheck.js` | The data check (`#data`), shown in place of the stage |
| `data/*.json` | Written by `scripts/13_export_viz_data.py` (`h1.json` by step 10, `models.json` by step 17). Don't edit by hand |

## Data files

| File | One entry per | Fields |
|---|---|---|
| `meta.json` | — | export date, counts, network settings (roles, window, horizon, cutoffs), coverage notes |
| `theatres.json` | theatre (86) | `id` (Wikidata QID), `name` (current name), `lat`, `lon`, `opened`, `demolished`, `first_show`, `last_show`, `n_shows` |
| `shows.json` | core show (1,234) | `id`, `title`, `year` (opening), `venue` (theatre id or null), `venue_basis`, `wiki` |
| `people.json` | person in the network (3,189) | `id`, `name`, `born`, `died`, `birthplace`, `lat`, `lon` (birthplace), `wiki` |
| `credits.json` | person–show pair (6,335) | `person`, `show`, `year`, `roles` (list), `original` (true/false/null), `strict`, `loose`, `posthumous` |
| `basemap.json` | — | Manhattan from the Battery to about 100th St: `land` (borough outlines), `parks`, `streets.major` / `streets.minor` (lines of [lon, lat]), `labels` (squares, landmarks, rivers), `attribution`. Written by `scripts/14_build_basemap.py` (OpenStreetMap + NYC Open Data), 530 KB |
| `reunions.json` | pair per cutoff, by mode | compact rows `[cutoff, person_a, person_b, shows_together, reunion_shows, first_reunion_year]`; `data.js` expands them to objects |
| `h1.json` | by mode | Written by `scripts/10_null_model.py`, not step 13. `shows`: training-window shows whose team had a reunion, `[cutoff, show, team_size, reunited_pairs, null_mean, p_value]`. `windows`: observed vs null reunion rate per cutoff, `[cutoff, pairs, reunited, observed_rate, null_mean, null_lo, null_hi]`, for the reunions-over-time chart. Optional: `db.h1` is null if the file is missing. `db.glows(mode, reunionRow)` says whether a reunion should glow (the pair shared a show whose team reunited above chance, p < 0.05). In strict mode 342 of 416 reunions glow, so the filter mainly drops reunions from large teams. `draws`: every shuffle's number of reunited pairs per cutoff (1,000 each), for the Shuffle careers button; `scripts/10_null_model.py --viz-only` rewrites the file from saved results without reshuffling |
| `models.json` | strict mode | Written by `scripts/17_export_model_viz.py` from steps 11 and 15 (nothing refitted). `communities.bigclam` / `communities.weighted`: `[cutoff, community_id, person_id, strength]`, members only. `pairs.rows`: every candidate pair per cutoff (shared a show in [T−10, T)), `[cutoff, person_a, person_b, shows_together, activity, common_neighbors, bigclam, weighted, reunion_shows]`; `weighted` is F_a·F_b from the weighted affiliations. `auc`: AUC per window and pooled for each score. 755 KB. Optional: `db.models` is null if missing |

**`strict` and `loose`** match the network modes of step 08. `strict` keeps credits confirmed as part of the original production; `loose` also keeps unknowns. Both drop posthumous credits. Views default to `strict`.

## Views (tabs)

Each tab is a mode of one stage: most restyle the same map; the graph and Predict draw in its place. Nothing reloads.

| Hash | Mode | Status |
|---|---|---|
| `#shows` (default) | Where each year's new musicals opened: theatres with an opening are filled, and the openings are listed. `#shows?year=1927` opens a year | working |
| `#cohort` | **Cohort & Career.** Left: a cohort year's people move to the theatre of their latest show as the timeline plays (gold halo = teammates back together after 5+ years). Click up to 4 of them to draw their careers on the right map (or search anyone). Underneath, the career timeline: one lane per person, lines join while they work together. Clicking a show or theatre in the map, timeline or panel highlights it in the other two. `#cohort?from=1943&p=Q269094,Q319693&year=1956` | working |
| `#graph` | **Collaboration graph** (prototype): people linked by shared shows in the 10 years up to the timeline year, as a force layout in place of the map; a switch for the years (this 10-year window only, or everything up to the timeline year); click a person or a line to focus, and the panel shows their career (or both careers side by side, shared shows and roles across the middle) as a vertical timeline | working |
| `#chance` | **Chance (H1).** Observed reunion rate per 10-year window against step 10's shuffled careers, and the window's teams with a reunion (gold = reunited more than chance). No map: the findings fill the left column, the right panel is for details. **Shuffle careers** (`js/shuffle.js`) deals the window into random teams live, to compare with the real number. `#chance?year=1945` | working |
| `#predict` | **Predict (H3).** A guided story in four collapsible steps (what BigCLAM's communities are, whether they predict reunions, what does, and weighted BigCLAM), with a details panel per step on the right; no map. `#predict?year=1955` | working |
| `#data` | Data check: counts, coverage notes, theatres on the street grid. Linked from the "i" button | working |

## Style

Playbill / marquee for the page (cream paper, Playfair Display headings, Source Sans 3 text, a gold accent), a vintage atlas look for the map (tan blocks, sage parks, faded water, streets as paper showing through), and transit-diagram lines for careers. Colours are CSS custom properties in `css/style.css`, with a dark "marquee at night" mode. The four Career-mode colours (`--person-1` … `--person-4`) were checked with a colour-blindness validator in both modes; each also has a dash pattern, so colour is never the only cue. The Cohort dots use seven categorical colours (`--cat-1` … `--cat-7`, validated in this fixed order in both modes) plus grey for "other". Gold marks reunions and highlights and is never used for body text (`--accent-ink` is the text-safe gold).
