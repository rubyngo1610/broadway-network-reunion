# Work log

Newest entries at the bottom. Record every full run, every code change that affects outputs, and every manual edit to a review file. Findings and next steps are in `../Pipeline Findings.md`.

## 2026-10-26: Pipeline built and tested

- Built steps 01–07 and 04b, plus `config.py`, `src/` and the README. Every step was tested with `--limit 20` and ran cleanly end to end.
- Bugs fixed during testing:
  - The section splitter missed headings nested in unclosed tags (*Camelot*: 4 of 25 found). Now uses a regex on heading lines.
  - A regex for stripping leading lowercase words backtracked catastrophically and hung step 04b.
  - Later Broadway columns in cast tables were flagged as the original cast.
  - "directed and choreographed by" produced only the director credit.
  - "Sir [[Name]]" was parsed as the name "Sir".
- Wikidata's query service was in outage mode during development (1 request per minute). The HTTP client honors `Retry-After`.

## 2026-10-26: First full run

- **Setup:**
  - venv at `~/venvs/broadway`
  - `BROADWAY_DATA_DIR=~/broadway-data`, which keeps the data outside Google Drive
  - contact email `hn2589@nyu.edu`, set in `config.py`
- **Results by step:**

  | Step | Result |
  |---|---|
  | 01 | 1,622 candidate shows. One 2-minute wait after an HTTP 429, then recovered. ~4 min |
  | 02 | 3,600 Wikidata credits, 1,383 people |
  | 03 | 1,509 articles, none missing |
  | 04 | 12,212 Wikipedia credit rows (4,449 infobox, 7,763 from article sentences) |
  | 04b | Cast table |
  | 05 | 12,553 credits, 1,503 shows, 5,562 people (2,956 with a Wikidata ID); 3,677 unresolved names written for review. ~2.5 min |
  | 06 | Coverage tables and heatmap |

- `~/broadway-data` is about 40 MB.

## 2026-10-26: Core show set added to step 06

- New file `src/filters.py` defines the **core show set**. It excludes:
  - pages found only in a per-show Wikipedia subcategory (166)
  - shows with a known year before `CORE_MIN_YEAR` (new in `config.py`, set to 1900): 96 shows

  Shows with an unknown year are kept (338).
- Step 06 now reports `core` (1,360 shows) and `all_candidates` side by side, with a `show_set` column in every table.
- New output `outputs/tables/show_set.csv` gives the exclusion reason for each show.
- The heatmap now shows the core set. The old all-candidates version is saved as `coverage_heatmap_all_candidates.png`.
- Step 06 was rerun on the full data.

## 2026-10-26: Findings written

- Wrote `../Pipeline Findings.md`.

## 2026-10-27: Spotcheck (step 07)

- Ran `07_spotcheck_sample.py --force` on the full data: 50 credits, seed 42.
- **Checking:**
  - An AI assistant (Claude) checked each credit against the downloaded articles. Those notes are tagged `[AI]`.
  - Ruby reviewed the results in Numbers, filled the 3 Wikidata-only rows from IBDB, and added sources in `notes`.
- **Rule:** `correct` = the person held this role on this show in any production. Problems with the original-production flag are recorded in `notes`.
- **Result: 7/50 wrong = 14.0% (95% Wilson CI 7.0–26.2%).** The answered file is `outputs/tables/spotcheck.csv`. Don't regenerate it.
- **Fix to step 07:** `--score` now skips the extra table-name line that Numbers adds above the header when it exports CSV (`read_answers()`).
- **Manual correction:** the Numbers edit had changed row 1's `person_id` (*Eubie!* / Billy Wilson) to the show's ID (`Q5405380`). It was restored to `name:billy wilson`.

## 2026-10-27: Findings updated

- `../Pipeline Findings.md` now uses core-set numbers and includes the spotcheck results.

## 2026-10-28: Version control

- Ran `git init` and made the first commit of the code, README, review tables and this log. `.gitignore` excludes `data/` and the figures.

## 2026-10-29: Planning documents

- **User study plan.** Wrote `../User Study Plan.md`, a formative study with 10 participants (feedback point 3):
  - 5 participants with theater knowledge and 5 data-literate
  - each uses the animated cohort view and the small-multiples baseline, in counterbalanced order
  - case studies: Rodgers (Hart → Hammerstein) and Lerner & Loewe; the practice case is Comden, Green & Styne
  - the plan includes the recruitment message, consent script, tasks, note-taking template and analysis plan
- **Posthumous "reunions."** Recurring partnerships with the longest gaps turned out to be posthumous shows (the Gershwins in 2015, Kern & Wodehouse in 2003). Added a note to the findings: drop credits after a person's death (now done in step 08).
- **Timeline.** Drafted the timeline up to the deadlines: Nov 3 update, Dec 1/8 presentation, Dec 14 report.
- **Prediction test design (feedback point 4).** Added section 8 to the findings: repeated time splits with cutoffs every 5 years (1925–2010), a 10-year training window and a 10-year reunion window, fixed in advance. The date a user picks in the cohort view only selects which precomputed results to display.

## 2026-10-29 to 10-31: Cleaning tasks 3–6 (Trang)

- Added rules for the original-production flag in step 05: article section, a sole credit for the role, and agreement with a Wikidata director statement.
- Recovered more years in step 04: infobox, then the article's productions section, then the first paragraphs.
- Step 05 drops credits from sentences that mention a film or TV version.
- Hand-resolved recurring names; added `utils/` helpers. `utils/resolve_via_ibdb.py` queries Wikidata only, not the IBDB site.
- Note: this rerun wrote to the project's `data/` folder in Google Drive because `BROADWAY_DATA_DIR` wasn't set.

## 2026-11-02: Years, non-stage filter, step 08, full rerun

- **Data location:**
  - Copied the Oct 29–31 data from the project's `data/` folder to `~/broadway-data`.
  - The Oct 26 data is kept in `~/broadway-data-2026-10-26`.
  - Always run with `export BROADWAY_DATA_DIR=~/broadway-data`.
- **Step 05:** the year is read from the title as a last resort ("Ziegfeld Follies of 1916"), for 23 shows (`year_source = title`).
- **Core set (`src/filters.py`):**
  - Shows with no year are now excluded (`no_year`, 59 shows).
  - Finished the Task 5 non-stage filter. It handles multi-valued Wikidata types and applies only to pages *outside* the main Wikipedia category, because Wikidata mistypes some real musicals (*The Belle of Bohemia* is typed "film").
  - Two pages are dropped by ID in `MANUAL_EXCLUDE`: the *Ziegfeld Follies* series article and *American Dance Machine*.
- **Step 02:** removed the duplicate `fetch_people` call. The death-year block there is still a no-op, because the people query doesn't request P570.
- **New step 08 (`scripts/08_build_network.py`):**
  - Builds the person–show table and fetches death years (Wikidata P570, verified) to drop posthumous credits.
  - Builds edges and reunion labels for 18 cutoffs (1925–2010, W = H = 10 years) in strict and loose modes.
  - New settings in `config.py`: `NETWORK_*` and `POSTHUMOUS_GRACE_YEARS`.
- **Reran 05 → 06 → 08 on the full data:**
  - 1,272 core shows, 10,930 credits, 4,835 people.
  - Director 73% and choreographer 56% of core shows.
  - Strict-mode baseline: 4.2% of pairs reunite within 10 years (1.8–7.2% by cutoff).
  - 181 posthumous credits dropped.
- **Known issue:** `processed/cast_credits.parquet` is still from the 20-show test (Oct 26), so step 06's cast coverage is wrong. Rerun step 04b to fix it.

## 2026-11-02: Second spotcheck (after cleaning)

- Archived the Oct 27 answered sample as `outputs/tables/spotcheck_2026-10-27.csv`.
- Ran `07_spotcheck_sample.py --force` on the current data (seed 42, 50 credits). The answers were checked by an AI assistant (Claude) against the downloaded articles and are tagged `[AI]`; 1 row is left unverified. They still need a human review.
- **Results:**

  | Credits | Errors |
  |---|---|
  | All credits | 9/49 = 18.4% (95% CI 10–31%) |
  | Core shows | 5/44 = 11.4% (5–24%) |
  | Core shows and core network roles | 2/28 = 7.1% (2–23%) |

- **Kinds of error:**
  - 4 rows are films or TV films, all outside the core set.
  - 4 are parsing errors in sentences: "Tony Awards", "Larson's", "Co" from "Dazian & Co.", and Howard Bay recorded as choreographer.
  - 1 is a wrong role in Wikidata (Spialek as musical conductor).
- **Original-production flag:** wrong in 3 rows (Irene/Stein, Cradle Will Rock/Bernstein, Babes in Toyland, whose year is wrong). It's unknown but answerable from the article in 8 more.

## 2026-11-02: Spotcheck on the network scope

- Step 07 has a new `--scope` option, with `network` as the default: core shows and `NETWORK_ROLES`, which is what step 08 uses. `core` samples core shows with all roles; `all` is the old behavior.
- The previous all-credits sample, with its answers, is archived as `outputs/tables/spotcheck_2026-11-02_all.csv`.
- **Result (network scope, 50 credits, seed 42, AI-checked with notes tagged `[AI]`): 1/50 wrong = 2.0% (95% CI 0.4–10.5%).**
  - The one error: Paul Gemignani recorded as director of *Assassins*; he conducted the cast album.
- **Other findings from the sample:**
  - 8 rows have an "unknown" original flag that the article answers.
  - 1 surname-only name ("Robbins").
  - **3 shows shouldn't be in the core set:** *Tosca* and *Ariadne auf Naxos* (operas), and *High School Musical on Stage!* (never on Broadway). They come from Wikidata's IBDB query, where operas count as "dramatico-musical works".
  - 90 core shows are neither in the Wikipedia musicals category nor typed as a musical in Wikidata. They mix operas with real revues such as the Ziegfeld Follies, so this needs a team decision.

## 2026-11-02: Dropped shows that never ran on Broadway

- New `NEVER_ON_BROADWAY` list in `src/filters.py` (reason `never_on_broadway`) with 15 shows checked by hand:
  - **West End or US tour only:** *We Will Rock You*, *Martin Guerre*, *Doctor Dolittle*, *Copacabana*, *On the Record*, *Flashdance*, *The Bodyguard*, *Little House on the Prairie*, *The 101 Dalmatians Musical*, *Happy Days*
  - **Closed out of town:** *Whistle Down the Wind* (1996)
  - **Edinburgh Fringe:** *Love Birds* (2015 Sherman; the 1921 Romberg show stays)
  - **Off-Broadway only:** *Tick, Tick... Boom!*, *And the World Goes 'Round*
  - **Licensed stage version:** *High School Musical on Stage!*
- They got in through Wikidata IBDB IDs, which also cover US tours.
- No automatic rule worked. Infobox productions, Wikidata venue, IBDB ID and article text each either missed real Broadway shows (*Passing Strange*, *The Student Prince*, *The New Moon*) or kept tour-only ones.
- Operas that did play Broadway (*The Consul*, *Regina*, *The Medium*) stay in for now. Whether to keep operas at all is a team decision.
- **Reran 06 and 08:**
  - 1,257 core shows, 10,714 credits, 4,740 people
  - director 72%, choreographer 56%
  - strict baseline 4.2% (1.6–7.2% by cutoff); 25.4% among pairs where both people stay active; 43.1% for pairs with 3+ shows together
  - 167 posthumous credits dropped

## 2026-11-02: Reunion baseline explained

The 4.2% baseline looked low, so we broke it down (strict mode, current core set):

| Pairs | Reunite within 10 years |
|---|---|
| All co-credited pairs | 4.2% |
| Shared 1 show in the training window (95% of pairs) | ~3% |
| Shared 2 shows | 16.6% |
| Shared 3+ shows | 43.1% |
| Composer + lyricist | ~8% |
| Both people work on another show in the next 10 years | 25.4% |

- **Reasons it's low:**
  - Most pairs are incidental, and revues with many writers multiply them.
  - Only ~25% of people do another original show within 10 years.
  - ~72% of people have only one original credit in the data. This is partly real and partly missing credits, so 4.2% is a lower bound.
- H1 compares against the null model, which faces the same gaps, so the low absolute rate doesn't bias the test.

## 2026-11-02: Findings doc and mid-term update

- **`../Pipeline Findings.md` next-steps table:**
  - 6 done (by Trang)
  - 7 skipped (H2 narrowed to the core roles)
  - 8 done (step 08)
  - row 4 extended with the title-year fix and the `no_year` exclusion
- **Mid-term update (`../Midterm Update/`):**
  - Built `Team15.pdf` (one page) from `update.html` and styled it like the proposal: Arial, running header, centered title, bordered tables.
  - Also made `Team15.docx` for editing in Google Docs.
  - The content covers progress, a response to each of the 7 feedback points, the central claim, scope, timeline, an even division of labor and the GitHub link.
  - Ruby and Trang then edited the docx. We reviewed it against the five requirements and only suggested changes:
    - add "Team 15" back
    - get it back to one page
    - fix the Rodgers case-study wording
    - show the GitHub URL
    - update the numbers to the 1,257-show core set
- **Tooling notes:**
  - npm's cache in `~/.npm` has root-owned files. We used a temporary cache instead; fix with `sudo chown -R 501:20 ~/.npm`.
  - LibreOffice isn't installed, so Pages was used to check the Word layout. Pages ignores centered alignment in Word files.

## 2026-11-02: GitHub

- Ruby committed everything ("upload repo to git") and added the remote `https://github.com/rubyngo1610/broadway-network-reunion`.
- `git status` and `git push` failed with "mmap failed: Operation canceled". That's Google Drive cancelling reads of files it hasn't fully downloaded. `git fsck` found nothing wrong with the repository afterwards.
- **Recommendation:** clone the repo to a folder outside Drive (e.g. `~/code/broadway-network`) and work there. Share changes through GitHub, not Drive. Until then, mark the Drive folder "Available offline".
- Also noted: `utils/resolve_via_ibdb.py` queries Wikidata only, but it uses its own User-Agent without a contact email and bypasses the shared cache.

## 2026-11-09: Team decisions on the open items

- **Step 04b (cast):** moved to extensions; not rerun. The cast coverage in step 06 stays wrong until then and isn't used.
- **Operas dropped**, including those that played Broadway.
  - New `OPERAS` list in `src/filters.py` (reason `opera`) with 23 works.
  - They were found among the ~90 core shows that are neither in the Wikipedia musicals category nor typed as a musical in Wikidata. Each was checked by hand: the article uses `{{Infobox opera}}` or its lead calls the work an opera.
  - Examples: *Tosca*, *Ariadne auf Naxos*, *Gianni Schicchi*, Menotti's *The Consul*, *The Medium*, *The Telephone*, *The Saint of Bleecker Street* and *Maria Golovin*, Blitzstein's *Regina*, *Treemonisha*, *Trouble in Tahiti*.
  - **Kept:** operettas, comic operas (Gilbert & Sullivan) and revues, which are part of musical-theatre history. Works in the musicals category (*Porgy and Bess*, *Street Scene*, *Four Saints in Three Acts*) are also kept.
- **Original-production flag:** stays an open item (below).
- **Step 02:** deleted the death-year block, which never ran. Step 08 fetches death years (P570) itself. Step 02 wasn't rerun because its outputs don't change.
- **GitHub:** Ruby confirmed the push went through.
- **Reran 06 and 08:**
  - 1,234 core shows (excluded: 166 subcategory pages, 123 before 1900, 59 no year, 23 operas, 15 never on Broadway, 2 manual)
  - 7,734 core-role credits
  - person–show table: 6,351 rows, 1,145 shows, 3,208 people
  - 163 posthumous credits dropped
  - strict baseline unchanged at 4.2% (411 of 9,736 pairs over the 18 cutoffs)

## 2026-11-09: Step 09, opening theatre for each show (NYC show map)

The show map will show where teams worked within NYC as time passes, so each show needs its opening Broadway theatre and that theatre's coordinates. Before this step the pipeline had no venue data: `wd_broadway_venue` is only a true/false flag, and it's true for 6.5% of shows.

- **New `scripts/09_show_venues.py`:**
  1. Collects wikilinks from opening sentences in the cached articles ("opened at", "premiered at", "previews began at", "played at") and from the infobox premiere, venue and productions fields.
  2. Looks up each link's Wikidata item through the MediaWiki API. Redirects are followed, so old names land on today's article (Alvin → Neil Simon, Martin Beck → Al Hirschfeld, Biltmore → Samuel J. Friedman, Uris → Gershwin).
  3. Keeps only theatre-like items with coordinates inside Manhattan.
  4. Scores each candidate. Points for an "Original Broadway production" section, the show's year in the sentence, and "Broadway" just before the link. Penalties for revival, tour, London or Off-Broadway nearby; for "transferred to" or "moved to" (the second theatre of a run); and for headings or sentences that name only years well after the opening.
  5. Drops theatres that hadn't opened yet, or were already demolished, in the show's year. Wikidata P1619 and P576 supply the dates; 45 candidates were dropped this way, mostly revival theatres.
  6. Requires a minimum score, so a missing venue is preferred to a wrong one.
  7. Never chooses a theatre on the hand-checked `NON_BROADWAY_QIDS` list: Off-Broadway houses (Playwrights Horizons, NYTW, York, Lortel, 47th Street), the Apollo, nightclubs and Radio City.
  8. Applies `VENUE_OVERRIDES`, which fixes 6 shows by hand (*Porgy and Bess*, *Anything Goes* and *Wildcat* at the Alvin; *The Last Ship*; *Bring in 'da Noise*; *Love o' Mike*).
- New Wikidata IDs, verified at run time in `src/wikidata.py`: P1619 date of official opening, P576 demolished, Q24354 theatre building.
- **Outputs:**
  - `data/processed/venues/show_venues.parquet`: one row per core show, with venue QID and name, lat/lon, how the venue was found, the evidence sentence and its score
  - `data/processed/venues/theatres.parquet`: 86 theatres, with coordinates, opening and demolition years, and number of shows
  - `outputs/tables/show_venues_review.csv` and `venue_coverage.csv`
- **Result:** 988 of 1,234 core shows (80%) have an opening theatre with coordinates. For the 1,125 shows in the strict network the figure is 942 (84%).

  | Decade | 1900s | 1910s | 1920s | 1930s–50s | 1960s–2010s | 2020s |
  |---|---|---|---|---|---|---|
  | With a venue | 55% | 63% | 70% | 86–93% | 80–93% | 82% |

  - No venue: 196 shows (no qualifying sentence) and 49 with no article.
- **Accuracy (checked by an AI assistant, Claude, from the evidence sentences and its own knowledge of Broadway history; not yet checked against IBDB or reviewed by us):**
  - The last two random samples of 30 had 29/30 correct each.
  - 25 well-known shows were all correct: *Show Boat* at the Ziegfeld, *Oklahoma!* and *The King and I* at the St. James, *South Pacific* at the Majestic, *Guys and Dolls* at the 46th Street (Richard Rodgers), and others.
  - Remaining error types: an Off-Broadway house missing from the exclusion list, and a theatre from later in the run when the article doesn't link the first one.
- **Limits:** only the opening theatre is recorded, not later transfers. A show's `year` is sometimes the world premiere, not the Broadway opening (*Memphis* 2003, *Les Misérables* 1980). The map's legend must say "shows with a known opening theatre" and note the thinner coverage before 1930.

## 2026-11-10: Theatre coordinates checked and venue fixes

- **Every theatre has a location.** All 86 theatres in `venues/theatres.parquet` have latitude/longitude from Wikidata (P625). No street addresses are stored; Wikidata's street address (P6375) could be added to step 09 for map tooltips. The columns are documented in the README data dictionary.
- **All points are in Midtown Manhattan,** between about 28th and 65th Street (lat 40.746–40.774, lon −73.999 to −73.979).
  - 66 theatres are in the Theater District core (40th–54th Street, Sixth to Eighth Avenue).
  - The other 20 are real locations, and they show Broadway's move north:
    - early houses around Herald Square and lower Broadway: Daly's, Weber and Fields', the 1878 Bijou, Garrick, Herald Square, Knickerbocker, Casino, Princess, Maxine Elliott's, the Grand Opera House on 23rd Street
    - Columbus Circle and Lincoln Center: Century, New Century, International, Circle, Colonial, Vivian Beaumont
    - the Ziegfeld on Sixth Avenue
- **Precision is good enough for a street-level map.**
  - Most coordinates are given to the arcsecond, about 30 m. Values such as 40.76 or 40.7625 look rounded but are exact arcsecond values (40°45′36″, 40°45′45″).
  - Only the Center Theatre (−73.98) and possibly the Central and Victoria are rounded to about 100 m.
- **Fixes in step 09** (checked against each item's Wikidata description and street address):
  - **Bijou (1917–1982) had the wrong coordinates in Wikidata.**
    - There are two separate Bijou items: Q45103687 for the 1878–1915 theatre at 1239 Broadway, and Q4907254 for the 1917–1982 theatre at 209 W. 45th Street.
    - Q4907254 carried the 1878 theatre's point, about 1.3 km too far south.
    - New `VENUE_COORD_OVERRIDES` sets Q4907254 to 40.7584, −73.9862, on 45th Street just east of the Morosco (the Marquis is on the site today). This affects *A Kurt Weill Cabaret* (1979).
    - The Wikidata item itself isn't corrected; that would be a public edit.
  - **The Westside Theatre (Q7989720, Off-Broadway)** was added to `NON_BROADWAY_QIDS`. It had been chosen for 2 shows:
    - *Pump Boys and Dinettes* (1982) is now at the Princess Theatre, the Latin Quarter building, by override.
    - *Lady Day at Emerson's Bar and Grill*: its article year (1986) is the Off-Broadway run, and it reached Broadway only in 2014. **Team decision: keep it in the core set as a 2014 Broadway show.**
      - New `BROADWAY_YEAR_OVERRIDES` in `src/filters.py`, applied in step 05: year 2014, `year_source = manual`.
      - New `ORIGINAL_TEAM_OVERRIDES`, applied in step 05 with `original_basis = manual_team`: Lonny Price is the only original director. The 1986 directors (André Ernotte, Woodie King Jr., Reenie Upchurch, Lonette McKee) are now not original, so they drop out of the strict network. The designers (ESosa, Wierzel, Noone) were already the 2014 team, and the playwright (Lanie Robertson) stays original.
      - Venue override: Circle in the Square Theatre (Q2973328).
  - **The Latin Quarter (Q11983435) is no longer excluded.** At 200 W. 48th Street it was a Broadway house from 1979 to 1989, under the names 22 Steps, Princess Theatre and Latin Quarter.
    - *Mayor* (1985) and *My Old Friends* (1979) now get it automatically.
    - *The Madwoman of Central Park West* (1979) gets it by override, because its article says "transferred to … 22 Steps".
  - **No fix needed:** the 1903 Lyric (Q6710003) and the Apollo share one point, and the Times Square Theater is 4 m away. They stood side by side on W. 42nd Street, so the error is only 10–20 m.
- **Reran 05 → 06 → 08 → 09:**
  - 1,234 core shows (unchanged), 6,351 person–show rows, 164 posthumous credits dropped (Ernotte, who died in 1999, is now dated 2014)
  - strict baseline 4.2% (411 of 9,730 pairs)
  - 991 of 1,234 core shows (80%) have a venue, with 10 hand venue overrides in total
- **For the map:**
  - **Crowding:** 41 of 86 theatres have a neighbour within 40 m, because they're adjacent houses on the same block, e.g. Golden and Jacobs (21 m), Shubert and 44th Street (22 m). The 42nd Street trio is 14 shows on one point. Use small offsets, clustering, or one marker per block with a list.
  - **Historical names:** `venue_name` is today's name (the Alvin appears as Neil Simon). A historical map needs a small name-by-year table (for example Alvin 1927–1983, then Neil Simon).

## 2026-11-10: Web views set up (Ruby, views track)

- **Plan correction (from the proposal's "Linked views"):**
  - The NYC map is the **base layer** of the cohort view and the trajectory view, not a separate view. One map component serves three views.
  - The cohort view colours dots **by the show a person worked on at the start date**, not by community, so it doesn't depend on BigCLAM. It depends on the **null model** (step 10): only reunions above the randomized baseline glow. BigCLAM adds an optional "colour by community" mode and the deferred embedding view.
  - **Data gap:** shows have an opening year but **no closing date**, so "musicals running at a date" can't be computed yet. Stand-in: a show is active in its opening year. Closing dates could be read from the articles ("closed on … after N performances"), much like step 09.
- **Stack:** D3 v7 (pinned at `d3@7.9.0`, from jsDelivr) on a static page, with no build step. It's served locally with `python3 -m http.server` and published on GitHub Pages.
- **New `scripts/13_export_viz_data.py`** writes `viz/data/*.json` (2.6 MB in total) from steps 05, 08 and 09:
  - `meta.json` and `theatres.json` (86)
  - `shows.json` (1,234)
  - `people.json` (3,208; 1,531 with birthplace coordinates)
  - `credits.json` (6,351)
  - `reunions.json` (strict 9,730 and loose 17,059 pair rows)

  The views never read parquet. Rerun it after any rerun of 05, 08 or 09. Step numbers 10–12 stay reserved for the methods track.
- **New `viz/` folder** (structure and data contract in `viz/README.md`):
  - page shell and view navigation by URL hash
  - design tokens as CSS custom properties, with light and dark modes
  - `data.js`: one loader with lookup maps and helpers (`career`, `theatreOf`, `standing`)
  - `grid.js`: converts lat/lon to Manhattan grid units, so north is up and avenues are straight. This is the base of the stylized Theater District map. Checked on known theatres: within half a block in streets and about a quarter avenue in avenues.
  - a shared tooltip
  - placeholder pages for the five planned views
- **Data check view (`#data`):** counts and coverage notes, plus every theatre on the grid with a year slider (filled = standing). Checked by screenshot at desktop, phone and dark-mode widths. The Bijou fix shows: the 1917 Bijou now sits on 45th Street.
  - **Limit:** a theatre with no Wikidata opening date counts as standing from the year of its first show in our data. That's an upper bound; for example, the Adelphi opened in 1928, but our first show there is from 1939.
- **GitHub Pages:** `.github/workflows/pages.yml` publishes `viz/` on pushes to `main`. One-time step on GitHub: Settings → Pages → Source: **GitHub Actions**. Free Pages needs a public repository.

## 2026-11-10: Trang's name fixes restored; permanent fix file

- **Problem:** Trang's hand fixes from Oct 30 weren't in any file. The `unresolved_names.csv` committed on Nov 2 already had zero manual entries.
  - Step 05 rewrites that file on every run and keeps only names that are still unresolved. A name fixed by hand drops out of the file, so on the run after that the fix itself is lost.
- **Found:** her decisions survive in the Oct 31 run, which wrote to the project's own `data/interim/credit_mentions.parquet` in Drive. There are 51 decisions:
  - 10 linked to the right Wikidata entry (Pasek, Paul, Stroman ×2, Bennett, Spielberg, Anthony, Abbott, …)
  - 12 surname-only names completed (Alford → Larry Alford, Aborn → Milton Aborn, …)
  - 29 junk "names" removed ("Choreography", "Broadway's", "Disney", "Tony", "Boston", …)
- **Fix:** a new permanent file, `outputs/tables/manual_name_resolutions.csv` (show_id, person_name, resolved_qid_manual, resolved_name_manual, note). Step 05 reads it but never writes it, and its entries win over `unresolved_names.csv`.
  - All 51 of Trang's decisions are restored there. One correction: for "Anderson" a QID was typed into the name column, so it's recorded as QID Q7167225.
  - **Hammerstein fix:** *Wildflower* (1923) credited a name-only "Oscar Hammerstein II", which split him into two people and would have broken the Rodgers & Hammerstein case study. It now points to Q319693, so he has 26 credits.
- **Trang, please confirm:** a few of the removed names are real surnames ("Ashford", "Barry", "Sweeney", "Botelho", "Ariel"). Were those mentions fragments, not people?
- **Reran 05 → 06 → 08 → 09 → 13:**
  - 64 hand-resolved mentions applied
  - 6,335 person–show rows; 3,189 people in the network
  - strict baseline 4.3% (416 of 9,681 pairs)
  - venues unchanged at 991 of 1,234
- **Union Square:** almost absent from the data, because the core set starts in 1900 and the district had moved uptown by then. Only *The Errand Boy* (1904, Fourteenth Street Theatre) links a 14th Street house, and step 09 didn't select it.
  - Wallack's (Broadway and 30th) is named in 3 articles but not chosen. *The Sultan of Sulu* (1902) opened there but is placed at the Grand Opera House. **To check in step 09.**

## 2026-11-10: Zoomable Manhattan map, visual style, show map; community plan

- **Team decision (Ruby): BigCLAM communities get their own layer**, without changing the encodings of the trajectory or show map. There is only one colour meaning at a time:
  - **Cohort view: "Colour by: Show | Community" toggle.** Same dots, positions and animation; only the colour changes.
    - Community colours come from BigCLAM trained on [T−10, T).
    - People in two or more communities get a second colour as a ring.
    - Reunion links are solid if the pair shared a community before reuniting, dashed if not. This is H3 made visible.
    - Show colours stay the default, so the study tasks don't change.
  - **Community timeline panel** beside the cohort map: one band per tracked community (step 12) across the 5-year steps, showing continue, split and merge, with reunions marked on the bands.
    - Linked to the map: hovering a band highlights its members, and picking a year moves the map.
    - Includes a small within- vs across-community reunion bar against the null model. This takes over the deferred embedding view's question.
  - **Trajectory:** an optional thin grey strip under the career line shows the person's community memberships per window. No extra colours.
  - **Small multiples:** the same toggle, so the comparison with the animated view stays fair.
  - **Limits:** at most ~6 community colours per window, with the rest grey ("Other"). The panel needs step 11/12 outputs; until then it runs on stand-in communities in the agreed format.
- **Visual style (Ruby's choice: a blend of the three directions):**
  - Playbill / marquee for the page: cream paper, Playfair Display headings, Source Sans 3 text, a gold accent.
  - Vintage atlas for the map.
  - Transit-diagram lines for careers.
  - Tokens in `viz/css/style.css`, with a dark "marquee at night" mode.
- **Zoomable map (Ruby's choice: a D3 vector basemap, not historical tiles or the schematic grid):**
  - **New `scripts/14_build_basemap.py`** writes `viz/data/basemap.json` (530 KB), covering the Battery to about 100th St:
    - Manhattan shoreline and neighbouring boroughs, from NYC Open Data Borough Boundaries (gthc-hcne)
    - 249 named parks and about 6,700 street lines, from OpenStreetMap via Overpass
    - hand-placed labels for the squares and rivers

    Sources are cached in `data/raw/basemap/`. Lines are simplified with Ramer-Douglas-Peucker; park outlines stored in pieces are joined into closed shapes, and 40 that came back without geometry are fetched again by id. Attribution: OpenStreetMap (ODbL) and NYC DCP.
  - **New `viz/js/manhattanMap.js`**, shared by the show map, trajectory and cohort views:
    - rotated 29° to grid north, so avenues are vertical
    - zoom from 1× to 16× with drag, scroll or buttons
    - basemap strokes keep their width; views re-place their points on zoom, so dots keep their size and spread apart when zoomed in
    - default view from Union Square to Lincoln Center
  - **Show map (`#showmap`, now the start page):**
    - a year slider and a Play button
    - theatres with an opening that year are filled red, standing theatres are rings, and others are faint
    - the year's openings are listed with their theatre, or "theatre unknown"
    - theatre names appear when zoomed in

    Checked by screenshot: 1927 shows *Show Boat* and *Rio Rita* at the Ziegfeld, and Broadway's diagonal through the squares.
- **Next:** the trajectory view on the shared map (Rodgers as the test case), then the birthplace map, then the cohort view and small multiples on stand-in data.

## 2026-11-12: Step 11 (BigCLAM) started on credits.json; two-window check (Trang)

- **Setup on Trang's machine:**
  - The repo is a clone outside Google Drive.
  - The venv is at `~/venvs/broadway` and uses Homebrew Python 3.11 (the system Python is 3.9, too old for `src/`).
  - `BROADWAY_DATA_DIR=~/broadway-data`.
  - **No pipeline data yet:** `data/` is gitignored, so the parquet files exist only on Ruby's machine. Asked Ruby for her `~/broadway-data` folder.
- **Using `viz/data/credits.json` instead.** It holds the same 6,335 rows and `strict`/`loose` flags as step 08's `person_show.parquet` (Nov 10 run). Rebuilding the window graphs from it reproduces `outputs/tables/network_windows.csv` exactly: the edge and reunited-pair counts match for all 36 (mode, cutoff) windows.
- **New `scripts/11_bigclam.py`:**
  - BigCLAM in NumPy (dense matrices, since each window has ≤ ~400 people).
  - Fitted by projected gradient ascent with backtracking. The gradient was checked numerically.
  - Seeds are locally minimal ego networks.
  - K is chosen per window by held-out likelihood (20% of edges plus as many non-edges hidden, 3 folds; K from 2 to 130, capped at n/2).
  - Members have `F ≥ δ`, where δ = √(−log(1−density)).
  - Communities with identical members are merged by summing their F columns.
  - `--source auto|parquet|json` reads `person_show.parquet` when it exists, otherwise `credits.json`.
  - Edges are binary: the number of shared shows is not used.
  - **Outputs:**
    - `processed/communities/communities.parquet`, in the agreed format: mode, cutoff, community_id, person_id, strength
    - `affiliations.parquet` (full F, for H3)
    - `outputs/tables/bigclam_windows.csv`, `bigclam_k_selection.csv`, `bigclam_case_studies.csv`
- **Two-window check (strict, 1950 and 1980): BigCLAM mostly recovers single show teams.**

  | | 1950 | 1980 |
  |---|---|---|
  | people / edges / shows in window | 177 / 463 / 73 | 297 / 908 / 100 |
  | K chosen | 80 (the largest tried) | 130 (the largest tried) |
  | distinct communities after merging duplicates | 64 | 96 |
  | communities that fit inside one show's team | 92% | 98% |
  | people in 2+ communities | 26% | 21% |

  - Held-out likelihood rises almost steadily with K up to about one community per show. The optimiser converges (checked to 3,000 iterations), so this comes from the data: the co-credit graph is a union of cliques, one per show, and few people link them (only 21–28% of people have 2+ shows in a window).
  - **Case studies:** Rodgers falls in 5 communities in 1950. Each is one show's team (the *Oklahoma!* team, the *Pal Joey* team, …), not a "Rodgers & Hart" or "Rodgers & Hammerstein" group. Lerner & Loewe are the same. The one community that spans many shows (1980, 20 people, 9 shows) is a revue roster with many writers (Comden & Green, Sondheim, Kander & Ebb, …).
  - So, as written, the communities add little beyond "shared a show", which is the risk noted in the Nov 9 plan.
- **Junk names seen in communities**, to add to `manual_name_resolutions.csv`: "revue", "Gentlemen Prefer Blondes", "Sherrin", "Kidd".
- **Not yet run:** the full 36 windows (the outputs currently hold only strict 1950 and 1980). Decide on the open question below first.
- **Open question for the team:** how to get communities that reach beyond one show. Options:
  1. Fit on a graph of repeat collaborations (pairs with 2+ shared shows)
  2. Fit on the person–show bipartite graph, so communities group shows that share people
  3. Fix K below the number of shows (for example by AIC/BIC) instead of choosing it by held-out likelihood
  4. Accept show-level communities and use the overlap structure

## 2026-11-12: Step 11, K chosen by BIC (Trang)

- **Decision: option 3**, compared against the proposal and the Nov 3 update.
  - Every pair H3 scores already shared a show, so communities have to separate pairs within that group.
  - Show-level communities (option 4) can't add anything beyond the shared-shows baseline.
  - Option 1 builds the graph from the baseline feature itself and drops most people.
  - Option 2 changes the method the proposal and update describe.
- **Change to `scripts/11_bigclam.py`:** `--k-method bic` is now the default. For each K, the best of 5 seeded fits (`--restarts`) is kept, and K minimises BIC = −2 LL + p·log(number of pairs).
  - p counts the non-zero entries of F, because entries held at the F ≥ 0 boundary aren't free parameters.
  - Counting all n×K entries instead picks K = 2 in both windows, splitting the whole window into two halves of 40–90 people that span 25–30 shows each.
  - `--k-method heldout` is kept for comparison.
  - **This rule is fixed before any H3 result.**
- **Two-window check (strict):**

  | | 1950 held-out | 1950 BIC | 1980 held-out | 1980 BIC |
  |---|---|---|---|---|
  | K chosen | 80 | 50 | 130 | 65 |
  | distinct communities | 64 | 49 | 96 | 64 |
  | communities that fit inside one show's team | 92% | 80% | 98% | 72% |

  - **Better, not solved:** most communities are still one show's team.
  - **The BIC curve is noisy between neighbouring K values** (1980: 14,359 at K = 13, 6,804 at K = 16), because fits land in different local optima. Its minimum lies in a broad band (1950: K ≈ 30–65; 1980: K ≈ 30–80). An earlier exploratory run with different seeds picked K = 40 and 30.
  - **Case studies (1950):**
    - Rodgers's communities now separate the Hart circle (Hart, Alton, Logan, Abbott, O'Hara) from the Hammerstein circle (Hammerstein, de Mille, Mamoulian, Logan).
    - Lerner & Loewe share two communities that span 3 shows each.
    - Comden & Green share one community with Bernstein, Abbott and Robbins (4 shows).
  - **Case studies (1980):** Lerner's communities are single shows. The Comden & Green communities are revues and large multi-writer shows.
- **Reading:** the data has little multi-show structure. About 72% of people have one original credit, and only 21–28% have two or more shows in a window. Communities can only reach beyond a show through those repeat people, so mostly show-level communities partly reflect the data, not just the model.
- **Next:**
  1. Run all 36 windows.
  2. Raise `--restarts` if BIC stays this noisy.
  3. Let H3 decide whether F_u·F_v adds to the shared-shows count.
  4. Report the single-show share per window as a limitation.

## 2026-11-12: Step 11 full run, all 36 windows (Trang)

- Ran `python scripts/11_bigclam.py` with the defaults (BIC, 5 restarts) on `viz/data/credits.json`. It took about 2 minutes. No window chose the largest K on the grid.
- **Outputs:**
  - `~/broadway-data/processed/communities/communities.parquet` and `affiliations.parquet`
  - `outputs/tables/bigclam_windows.csv`, `bigclam_k_selection.csv`, `bigclam_case_studies.csv`
- **Results:**

  | | strict | loose |
  |---|---|---|
  | K chosen | 30–65 | 40–100 |
  | communities that fit inside one show's team | 53–84% | 58–94% |
  | people in 2+ communities | 6–23% | 9–29% |

- **The trend over time:**
  - Communities are most multi-show before WWII. In strict mode, 1925–1940 has 53–68% single-show communities, and the median community spans 2 shows.
  - They become more show-level after 1990: 77–84% single-show, and only 6–9% of people in 2+ communities.
  - This fits fewer repeat collaborators in later decades. Check it against step 08's per-window counts before stating it as a finding.
- **Checked against step 08 (same data, `credits.json`): repeat collaboration really does fall over time.**

  | strict, training window ending | 1925–1935 | 1950–1970 | 1990–2010 |
  |---|---|---|---|
  | people with 2+ shows in the window | 33–36% | 26–31% | 13–17% |
  | co-worker pairs who shared 2+ shows | 7–12% | 4–5% | 1–2% |
  | single-show BigCLAM communities | 52–68% | 72–80% | 77–84% |

  - Loose mode shows the same pattern.
  - Across the 18 windows, the share of single-show communities tracks the share of repeat pairs (correlation −0.70 strict, −0.84 loose). So the communities reflect a real feature of the data, not a fitting artefact.
  - **Not explained by role mix.** Early shows mostly list writers (staging roles are 21% of credits in the 1925 window, about 30% later), and writing teams repeat more. But the decline also appears within writers alone (2+ shows: 37% → 13%) and within directors and choreographers alone (30–38% → 9–13%).
  - **Not explained by the number of shows:** each window holds 64–111 shows throughout. Average team size is also stable, about 3–4 people in strict mode.
  - **Caveats before calling it a finding:**
    - The scope is original Broadway productions only. Since the 1980s, repeat work may happen in revivals, Off-Broadway, London or regional development, none of which is in the data.
    - Credits are thinner before 1930 (about 2–3 people per show, and 18–30% of shows with no confirmed original credit).
    - The reunion rate (step 08) doesn't fall steadily: it dips in the 1980s–1990s windows (1.7–2.6%) and recovers to 4–6% in 2000–2010.
- **Next (written before H3 was run):** step 12 (community tracking) and the H3 prediction test can read `communities.parquet` / `affiliations.parquet` now. When Ruby's data arrives, rerun with `--source parquet` to confirm the results are identical.

## 2026-11-12: H3 prediction test, step 15 (Trang)

- **New `scripts/15_h3_prediction.py`** (number 15 because 13 and 14 are taken).
  - Uses the same time splits as step 08. Candidates are the pairs who shared a show in [T−10, T); the label is whether they share a show again in [T, T+10).
  - Every score uses only the training window. The pair and reunion counts match `network_windows.csv` in all 36 windows.
  - **Scores:**
    - shows together (the heuristic H3 has to beat)
    - BigCLAM F_a·F_b (step 11)
    - shared communities
    - common neighbours and Adamic–Adar
    - activity: min(shows of a, shows of b) in the window
  - **Fixed before looking at results:**
    - primary test: strict mode, AUC pooled over the 18 cutoffs, BigCLAM vs shows together
    - secondary test: the same among pairs who shared exactly one show
    - 95% intervals by bootstrap over pairs within each cutoff. These are somewhat too narrow, because pairs share people and windows overlap.
  - Also new: `src/network.py`, the person-show loader and window graphs shared by steps 11 and 15. Step 11 now imports it; its outputs are unchanged.
- **Result: H3 is not supported.**

  | strict mode, AUC (0.5 = chance) | all 9,681 pairs (416 reunite) | 9,214 one-show pairs (302 reunite) |
  |---|---|---|
  | shows together | **0.620** | 0.500 (can't rank) |
  | BigCLAM F_a·F_b | 0.492 (CI 0.458–0.524) | **0.402** (CI 0.371–0.437) |
  | shared communities | 0.537 | 0.481 |
  | common neighbours | 0.450 | 0.348 |
  | activity (both still working) | **0.679** | **0.602** |

  - BigCLAM minus shows together: −0.128 (CI −0.155 to −0.096).
  - BigCLAM beats shows together in 0 of 18 strict windows and 5 of 18 loose windows. Loose mode is similar overall: BigCLAM 0.525 vs shows together 0.610.
- **Why BigCLAM is below chance on one-show pairs: team size.**
  - Pairs from small teams reunite far more often: 5.9% for teams of 2–3, 4.5% for 4–5, 1.5% for 6–8, 0.7% for 9+.
  - Larger teams also give a higher BigCLAM score (rank correlation 0.48) and more common neighbours (0.99).
  - Within each team-size band, BigCLAM is near chance (AUC 0.46–0.55). Activity stays informative in every band (0.56–0.68).
- **Reading:** in this data, who reunites is predicted by:
  1. having worked together more than once
  2. both people still working on Broadway
  3. having been on a small team

  Membership in a wider learned community adds nothing. This fits the step 11 finding that most communities are single show teams. It also fits H1's expectation that composer–lyricist pairs, the smallest teams, reunite most.
- **Why H3 failed:**
  - **In the data (the finding):**
    1. **Little group structure.** About 72% of people have one original credit, so few people link show teams, and most communities are a single show's team.
    2. **Every tested pair already shared a show.** A community that is basically a show team can't separate them.
    3. **Team size points the wrong way.** Big teams (revues, many writers) form dense communities and score high, but rarely reunite.
    4. **Reunions are pair-level.** They come from repeat partners who both stay active, in small teams. Communities blur those pairs into bigger groups.
  - **In the method and data (limitations):**
    5. **Edges are unweighted.** BigCLAM ignores how many shows a pair shared (the strongest predictor) and their roles.
    6. **K selection is unstable.** BIC is noisy between neighbouring K.
    7. **BigCLAM suits large social networks,** not a network that is mostly small, separate show teams.
    8. **Original Broadway only.** Recurring circles may sit in Off-Broadway, revivals, London or regional work.
    9. **Data gaps.** Missing credits (especially before 1930) and junk or split names remove links.
- **Caveats:**
  - BigCLAM uses unweighted edges.
  - K is chosen by BIC, and the curve is noisy.
  - The data covers original Broadway productions only.
  - Other community methods (Leiden, weighted BigCLAM) could do better. Any variant tried now is exploratory, because the primary test was fixed before results and has been run.

## 2026-11-12: H1 null model, step 10 (Trang)

- **New `scripts/10_null_model.py`**, following the null model in the Nov 3 update (feedback 5).
  - For each mode and cutoff, people are reassigned at random across the role slots of shows, separately in the training window [T−10, T) and the reunion window [T, T+10).
  - A slot is one person-show credit, and people only swap with others who held the same role set on their show (e.g. "composer|lyricist").
  - This keeps each person's credits per window and their roles, every show's team size and date. A person placed twice on one show is swapped away.
  - Checked on 21,600 shuffles across all windows: none changed a person's role credits or put anyone twice on a show.
  - The observed counts match `network_windows.csv` in all 36 windows.
  - It runs in about 16 s (1,000 shuffles per window) on `credits.json`.
  - `src/network.py` now also loads each credit's roles.
- **Fixed before results:**
  - primary test: strict mode, reunion rate pooled over the 18 cutoffs, against 1,000 shuffles, one-sided
  - secondary tests: by pair type (from the roles on the shared show), loose mode, each cutoff on its own
- **Result: H1 is supported.**

  | strict | pairs | observed | null mean (95%) | ratio |
  |---|---|---|---|---|
  | all pairs | 9,681 | **4.3%** | 1.2% (1.0–1.4%) | 3.6× |
  | composer–lyricist | 1,483 | **9.2%** | 2.4% (1.7–3.1%) | 3.9× |
  | other writer–writer | 3,802 | 4.6% | 1.1% | 4.2× |
  | writer–staging | 3,811 | 2.4% | 0.9% | 2.7× |
  | staging–staging | 585 | 2.6% | 0.6% | 4.6× |

  - p = 0.001 for every row, the smallest value 1,000 shuffles can give. The one exception is loose-mode staging–staging pairs: 0.8% vs 0.6%, p = 0.035.
  - The observed rate is above the null's 95% interval in all 18 cutoffs, in both modes.
  - Loose mode overall: 3.2% vs 1.0% (3.1×).
- **"Strongest for composer–lyricist pairs":** true for the reunion rate (9.2%, twice any other type) and for the excess over chance (+6.9 points, against +3.5 for other writer pairs). It's not true for the ratio: other writer pairs (4.2×) and staging pairs (4.6×, only 585 pairs) are similar or higher. Say which measure the claim uses.
- **For the views:** `processed/h1/show_reunions.parquet` gives, per training-window show, its reunited pairs against the null. In strict mode, 412 of 1,582 (show, cutoff) entries have any reunion, and 210 are above chance (p < 0.05). The cohort view can use this for "only reunions above the randomized baseline glow". Many small p-values are expected by chance across 1,582 tests, so treat this as a highlight, not a test.
- **Where the project stands:**
  - H1 (reunions beat chance): supported.
  - H3 (communities predict who reunites): not supported. Reunions are predicted by repeat work, both people staying active, and small teams.

## 2026-11-12: H1 flags exported for the cohort view (Trang)

- Step 10 now also writes **`viz/data/h1.json`** (32 KB). It contains:
  - per mode, the training-window shows whose team had a reunion, with their p-value against the null
  - the observed vs null reunion rate per cutoff, for the reunions-over-time chart in the proposal
- **`viz/js/data.js`:**
  - loads `h1.json` if it exists (`db.h1`; the page works without it)
  - adds `db.aboveChance(mode, cutoff, show)` and `db.glows(mode, reunionRow)`
- Checked: the JavaScript parses, and a Python version of the glow rule gives the counts below.
- **Glow counts:** 342 of 416 strict reunions glow (415 of 542 loose).
  - Reunions are rare by chance, so one reunited pair from a small team already beats the null. The filter mostly drops reunions from large teams.
  - **For Ruby to decide:** whether the cohort view glows on that, or on a stricter rule (e.g. p < 0.01, or teams with 2+ reunited pairs).

## 2026-11-12: Sanity check on well-known duos (Trang)

- Checked whether step 11's communities recover 20 well-known partnerships, across all strict windows where both people shared a show (105 duo-windows). The duos:
  - Rodgers & Hart, Rodgers & Hammerstein, Kern & Hammerstein
  - Lerner & Loewe, Comden & Green, Kander & Ebb, Bock & Harnick, Schwartz & Dietz, Strouse & Adams, Adler & Ross
  - Lloyd Webber & Rice, Boublil & Schönberg, Flaherty & Ahrens, the Gershwins, Coleman & Fields, Schmidt & Jones
  - Shaiman & Wittman, Lane & Harburg, Arlen & Harburg, Styne & Cahn
- **Duos share a community in 102 of 105 windows.**
  - The one clear miss is Kern & Hammerstein: separate communities in 3 of 4 windows.
  - In 1950, Rodgers's communities separate the Hart circle from the Hammerstein circle.
- **But this alone isn't evidence:** 98% of all co-worker pairs share a community.
- **A fairer test** is whether the shared community spans 2+ shows (a recurring circle, not one show's team):
  - famous duos: 82% (84 of 102)
  - ordinary pairs: 57%
  - ordinary pairs who shared 2+ shows: 99%
- **Reading:** BigCLAM does recover the famous partnerships as multi-show circles. But it does so because they shared several shows, which the shows-together count already shows. It adds no information beyond that, which is the H3 result again.
- **For the report:** the sanity check passes, so communities are a valid *descriptive* layer (the case studies look right), while H3 shows they're not *predictive* beyond repeat work.

## 2026-11-12: One map for every view (Ruby, views track)

- **Change:** the views are now modes of one page instead of separate pages. The Manhattan map is built once and stays on screen, and a mode bar above it switches between Shows, Career, Cohort, Birthplaces and Compare. Switching animates the theatre dots and swaps the side panel. The zoom and the year on the shared timeline carry over between modes.
- **Why:** jumping to a new page lost the context (zoom, year), and the views are about the same places and the same people.
- **How it works:** `viz/js/stage.js` holds the map, the timeline and the panel. Each view is a mode in `viz/js/modes/` with `enter`, `setYear` and `exit`. Links still work (`#cohort?year=1943`, and old ones such as `#showmap`), and the data check moved to a link in the footer.
- **Still to decide:** Birthplaces needs a US/world basemap; the plan is for the map to zoom out from Manhattan when that mode is entered. Compare (small multiples) will split the map into a grid of small copies.

## 2026-11-13: Career mode (trajectory view)

- **What:** the Career mode draws one person's strict-network credits as a transit line from theatre to theatre, in opening order, and zooms the map to fit. Stations grow with the number of shows at a theatre. The panel lists every show with role and theatre; hovering a row lights up its station. Collaborator names open that person's career on the same map.
- **Reunion in this view:** a show counts as a reunion when the person works again with a collaborator after **5 or more years apart** (the step between cutoffs). Collaborators from the last 5 years are shown as "still with" instead. Counting every repeat collaborator made almost every show gold (29 of Rodgers' 35, nearly all Hart).
- **Rodgers check:** 35 shows, 16 theatres, 5 reunions: Hart in 1925 (after *Poor Little Ritz Girl*, 1920), Joshua Logan on *South Pacific* (9 years after *Higher and Higher*), Sondheim in 1977 (12 years after *Do I Hear a Waltz?*), Martin Charnin in 1979 (9 years after *Two by Two*). All match the history.
- **Timeline in Career:** the year slider now works here too, limited to the person's career (1920–1979 for Rodgers). The line is drawn up to the chosen year with the rest dashed, theatres not reached yet are faded, the latest show's theatre is filled and labelled, and the list scrolls to it. Entering the mode shows the whole career unless the link names a year. Checked: 1935 = *Jumbo* at the Hippodrome, 1943 = *Oklahoma!* at the St. James, 1947 = *Allegro* at the Majestic.
- **Known limits:** most theatres sit within a few blocks of Times Square, so the line knots there until you zoom in (theatre names appear from zoom 4). 4 of Rodgers' 35 shows have no known theatre and are listed but not mapped.

## 2026-11-13: Compare careers (Career mode, up to 4 people)

- **What:** Career mode now shows up to four people at once on the shared map, each a transit line in their own colour and dash pattern. Lines share streets side by side (a small offset per person). The panel has a card per person (dates, birthplace, shows, theatres, reunions), a search box to add someone, a "shows together" summary for the selected people, and one list of shows in order with the people on each. Collaborator names add that person (when full, they replace the last one); × removes a person, and the others keep their colours.
- **Timeline:** back to the full range of the data (1900–2027), as Ruby asked, so careers line up on one calendar. Entering the mode, or adding someone while whole careers are shown, sets the year to the latest career end.
- **Colours:** validated with the dataviz palette script against the map land colour, all pairs, light and dark. Light: #9b2335 red, #2a78d6 blue, #0b7f63 teal, #b8459f magenta. Dark: #e8584a, #3987e5, #14907a, #c158b8. A fifth hue could not be separated from these even for normal vision, hence the cap of 4. The closest pair (red/teal, colour-blind ΔE 7.9) is in the band where a second cue is required: each person also has a dash pattern and is named in labels and the list. Gold stays reserved for reunions, now a halo around the station so the person's colour still shows.
- **Checked:** Rodgers and Hart 20 shows together, Rodgers and Hammerstein 9 (Oklahoma! to The Sound of Music), Rodgers and Sondheim 2. In 1943 Rodgers and Hammerstein are both at the St. James (Oklahoma!), shown as one label.

## 2026-11-13: Career comparisons limited to related people

- **Change (Ruby's request):** Career mode starts blank instead of on Rodgers. The first person chosen is the anchor; the "Compare with" dropdown lists only people who worked with the anchor on **2+ shows**, most shows first, tagged "reunion" when there was also a 5+ year reunion. Every person card has ×. Removing the anchor makes the next person the anchor and drops anyone unrelated to them; removing everyone returns to the blank state. Old links that mix unrelated people drop the unrelated ones.
- **Why 2+ shows rather than the 5-year reunion rule:** under the 5-year rule Rodgers' list would be Hart, Logan, Sondheim and Charnin only; Hammerstein (9 shows, one continuous partnership) would be missing.
- **Data note:** 1,666 of the 1,997 people with credits never worked with anyone on 2 shows, so for most people the dropdown is empty (the panel says so). The largest list is 13 (Sondheim). The first-person search lists only the 1,997 people with credits.

## 2026-11-13: Cohort mode on stand-in communities (Ruby, views track)

- **What:** the Cohort mode. Pick a cohort year; everyone on a show that opened then is a dot clustered at its theatre. Playing the timeline moves each dot to the theatre of the person's latest show (hollow when idle that year, faded after 10 idle years or after death; unknown theatres sit in a corner area). The panel lists every later show with 2+ cohort members as a **reunion** (starting teammates back together after 5+ years apart, the Career-mode rule), **still together**, or a **new pairing**; a gold halo marks reunion people in that year. Colour by starting show or by community. Clicking a dot opens the person's career.
- **Why 5+ years here too:** counting any later show with starting teammates made 22 of the 1943 cohort's 25 later shows "reunions" (Rodgers & Hammerstein's whole run). With the rule: Weill & Kazan on *Love Life* (1948), Lerner & Loewe on *My Fair Lady* (1956, 5 years after *Paint Your Wagon*) and *Gigi* (1973), Dorothy & Herbert Fields on *Redhead* (1959).
- **Stand-in communities:** `viz/js/communities.js` computes them in the browser, per step 08 window, by weighted label propagation (edge weight = shows shared; ties keep the current label so one shared person doesn't chain teams together). Same row format as step 11 (mode, cutoff, community_id, person_id, strength). When step 11's rows are exported as `db.communityRows`, the module uses them and the view is unchanged. Like BigCLAM, the stand-in separates Rodgers (Hart-era circle) from Hammerstein (*Oklahoma!*/*Carmen Jones* people) in 1935–1944.
- **Colours:** seven categorical slots (blue, orange, aqua, violet, magenta, green, red) plus grey for the rest, validated with the dataviz script on the map land colour in light and dark, in that order. Yellow was left out (too close to the reunion gold). A year has a median of 8 shows (max 17), so the 7 largest teams get colours.
- **Not built yet:** the community timeline panel (needs step 12's links between windows); H1 "above chance" glow (Trang's `h1.json` / `db.glows()` are on `bigclam-h3`, not merged into this branch yet).
- **Data problem found (for the team):** `outputs/tables/suspect_strict_credits.csv` lists 35 strict credits on 31 shows where the person was under 16 or not yet born. Mostly revival or rewrite credits marked original (Aaron Sorkin on *Camelot* 1960, Thomas Kail on *Sweeney Todd* 1979, John Weidman on *Anything Goes* 1934); *Operation Mincemeat* dated 1943 (its subject's year, not its opening); and a few wrong people or placeholder birth years (b. 2000). These also enter steps 08, 10 and 11. Not fixed yet.

## 2026-11-13: Web views published on GitHub Pages (Ruby)

- **Live site:** https://rubyngo1610.github.io/broadway-network-reunion/ (Shows, Career and Cohort modes; Birthplaces and Compare are placeholders).
- **How:** `main` was fast-forwarded to `single-map` (the six commits from "one map for every view" to "Cohort mode on stand-in communities") and pushed. The publish workflow (`.github/workflows/pages.yml`) ran on that push and succeeded; the deployed page was checked in headless Chrome (Cohort 1943 loads and plays, no console errors).
- **Why the Nov 10 run failed:** `actions/configure-pages` stopped with "Get Pages site failed": the repository's Pages source was not yet set to GitHub Actions. It is set now (Settings → Pages → Source: GitHub Actions). Every push to `main` that changes `viz/` now republishes the site in about a minute, so anything merged to `main` is public.
- **Not on the site yet:** Trang's `bigclam-h3` branch (H1 null model, BigCLAM, H3 test, `viz/data/h1.json`, `db.glows()`). It merges into `main` with one conflict, in `WORKLOG.md` (both branches added entries in the same place).

**For the Nov 13 team meeting:**

1. **Communities for the views:** who exports step 11's `communities.parquet` to `viz/data` (step 13), and whether step 12 (tracking communities across windows, `community_links.parquet`) is being built. The Cohort mode uses stand-in communities until then; `viz/js/communities.js` switches to the real rows without view changes. The community timeline panel waits on step 12.
2. **Glow rule for reunions (H1):** with `h1.json`, p < 0.05 makes 342 of 416 strict reunions glow (82%), which singles little out; p < 0.01 gives 237 (57%), p < 0.05 with 2+ reunited pairs 273 (66%), p < 0.05 with a team of 4 or fewer 204 (49%). Ruby's suggestion: p < 0.01.
3. **Suspect credits:** `outputs/tables/suspect_strict_credits.csv` (35 strict credits on 31 shows where the person was under 16 or not yet born). They also feed steps 08, 10, 11 and 15. Decide who fixes them (year and team overrides in `src/filters.py`, or a rule in step 05) and rerun 05 → 06 → 08 → 09 → 13 and Trang's steps afterwards.
4. **Merging `bigclam-h3`** into `main`, which also publishes it.

## 2026-11-13: Weighted BigCLAM, exploratory (Trang)

- **Why:** plain BigCLAM finds mostly single show teams (see "Why H3 failed"). The aim is communities that reach beyond one show. This is option 1 of the plan; option 4 (clustering shows into circles) is next.
- **Change to `scripts/11_bigclam.py`:**
  - New flag `--weights newman` selects weighted BigCLAM, the Poisson form (Ball, Karrer & Newman 2011): the link weight between u and v has mean F_u·F_v.
  - Weight = the sum over shared shows of 1 / (team size − 1) (Newman's collaboration weight). A duo's show counts 1, a 20-person revue 1/19, and repeat partners add up.
  - Membership: F ≥ √(mean link weight).
  - K is chosen by BIC, as before.
  - Outputs go to `processed/communities_weighted/` and `outputs/tables/bigclam_weighted_*.csv`. The default (unweighted) results are unchanged: refitting strict 1950 gives identical communities. The Poisson gradient was checked numerically.
  - Ran strict mode only, all 18 windows, in about 30 s.
- **Results (strict):**

  | | BigCLAM | weighted |
  |---|---|---|
  | communities that fit inside one show's team | 53–84% per window | **0–72%**; 1950: 80% → 40%; 1980: 72% → 37% |
  | people in 2+ communities | 6–23% | 2–23% (lower after 1990) |
  | famous duos in the same community (20 duos, 105 duo-windows) | 102 / 105 | **105 / 105** |
  | …and that community spans 2+ shows | 80% (ordinary pairs 57%) | **96%** (ordinary pairs 80%) |
  | AUC for reunions, all pairs (shows together 0.620) | 0.492 | **0.636** (CI 0.606–0.664) |
  | AUC for reunions, one-show pairs (chance 0.5) | 0.402 | **0.565** (CI 0.530–0.596) |

- **Reading:**
  - The weighted communities are real circles that span shows, not show teams, and every famous duo lands together.
  - **Exploratory H3:**
    - Over all pairs, the weighted score ties shows together. The difference is −0.010 to +0.043, and it's ahead in 10 of 18 windows.
    - Among pairs who shared one show, it predicts reunions above chance and above shows together (+0.033 to +0.098). That signal is absent in plain BigCLAM.
    - It's still below activity (both people still working).
  - The primary H3 result stands. This is a post-hoc variant, but it shows that weighting by team size recovers some community signal.
- **Trade-off:** the weighted communities are broader.
  - In 1950, Rodgers is in one 18-person circle with both Hart and Hammerstein (11 shows), where plain BigCLAM separated the Hart and Hammerstein circles.
  - Some windows collapse into a few large communities (1925: 6 communities of about 23 people; 1965: 16). BIC is still noisy.
- **Data error found:** Thomas Kail (director) and Steven Hoggett (choreographer) are credited on *Sweeney Todd* (1979) as original production. They did the 2023 revival.
  - Kail also has revival credits on *The Wiz* (1975) and *Once on This Island* (1990), though those aren't flagged as original.
  - Fix in step 05 once Ruby's data is here. It affects every analysis (step 08 onward).
- **Next:**
  - Loose mode.
  - Option 4: show clustering with Leiden on team-size-weighted show–show links. Compare with the same checks.

## 2026-11-13: Team size and partner threads on the cohort map: tried, dropped (Trang)

- Tried colouring Cohort-mode dots by starting team size and drawing threads between past partners. **Dropped:** the theatres sit so close together that the map became one moving bundle of lines and dots. A static chart is next. Ruby's Cohort mode is unchanged.
- **Kept, the numbers (strict, all cohort years 1900–2015 pooled, starting-teammate *pairs*, "again" = any later show together):**
  - teams of 2–3: 17.0% of 895 pairs
  - teams of 4–5: 14.2%
  - teams of 6–8: 9.2%
  - teams of 9+: 2.4% of 710 pairs
  - past partners: 44.5% of 722
  - first-time pairs: 7.6% of 5,649
- Counted per *person* the pattern disappears (teams of 2–3 23.5%, 4–5 30%, 9+ 21%), because a person on a big team has more teammates who might return. Count pairs.

## 2026-11-13: Table, partnership history and team size (Trang)

- **New `scripts/16_partnership_table.py`** writes:
  - `outputs/tables/reunion_by_team_size_history.md`, the readable table
  - `outputs/tables/reunion_by_team_size_history.csv`, long form with 95% Wilson intervals

  It reads `credits.json` (or `person_show.parquet`) and takes `--mode strict|loose`.
- **What it counts:** every pair of teammates on a show that opened 1900–2015 (strict, 6,371 pairs; a pair on several shows counts once per show). Did they share another show within 10 years? Pairs are grouped by team size and by shows done together before.
- **Results:**

  | team size | first time | 1 show before | 2+ shows before |
  |---|---|---|---|
  | 2–3 | 7% (745) | 22% (90) | 68% (60) |
  | 4–5 | 8% (2,507) | 26% (204) | 54% (179) |
  | 6–8 | 5% (1,714) | 32% (93) | 55% (69) |
  | 9+ | 1% (683) | 18% (17) | 30% (10) |

- **Reading:** past partnership is the big effect. Team size matters most among first-time pairs (7–8% vs 1%).
- **A dot plot was tried first and dropped.** The table is easier to read, and the plot and its script were deleted.

## 2026-11-14 to 11-15: Career and Cohort fixes (Ruby)

- **Career:** with 2+ people selected, gold reunion marks count only reunions between the selected people (one person: all reunions). Station text labels were dropped; a key box on the map shows each person's line, main roles (held on 25%+ of their shows) and latest show by the timeline year.
- **Timeline:** play runs one year per second (was 0.45 s).
- **Cohort:** dots keep their place at a theatre; a dot moves only when the person's latest show is at another theatre. Fading or recolouring no longer reshuffles a cluster.
- Merged `bigclam-h3` into `main` (fast-forward; Trang had already merged `main` into it).

## 2026-11-22: Model views: Chance (H1), Predict (H3), BigCLAM in Cohort (Ruby)

- **Why:** the project's goal is to make the models understandable, and the views so far only showed the data. The three new pieces show what the null model, BigCLAM and the H3 scores found, using the models' own outputs.
- **Reran Trang's steps locally** (no code changes): 11 (plain, both modes, 4 min), 11 `--weights newman` (both modes, 2 min), 15.
  - Results match hers exactly: strict pooled AUC shows together 0.620, BigCLAM 0.492, activity 0.679.
  - Her strict rows in the `bigclam_weighted_*` tables are identical; my run also fitted loose mode, so I restored her tables rather than commit the extra rows.
- **New `scripts/17_export_model_viz.py` → `viz/data/models.json`** (755 KB, strict only). Nothing is refitted.
  - communities from plain and weighted BigCLAM (4,663 and 4,367 member rows)
  - the 9,681 candidate pairs with their scores (plus weighted BigCLAM F_a·F_b) and outcome
  - AUC per window and pooled. Weighted BigCLAM: 0.636 (one-show pairs 0.565), matching Trang's entry of 11-13.
- **`#chance` (H1):** observed reunion rate per window against the shuffled-careers band (pooled 4.3% vs 1.2%), and the window's shows on the map: gold above chance (p < 0.05), gold ring reunited within chance, grey none. The panel lists reunited teams by p-value and warns that about 1 in 20 pass by luck.
- **`#predict` (H3):** pick a score; for the window on the timeline, AUC per score (window bar, pooled tick, chance at 0.5), reunion rate by score level over all windows, the top 20 pairs hit or miss, and reunited pairs ranked lowest ("missed"). Map: each top pair at the theatre of their last show together, with a gold arc to where they reunited. The panel says when a score ties most pairs (shows together: 95% of pairs have 1).
- **Cohort, colour by community:** real BigCLAM communities (stand-in only for loose mode or without `models.json`), a switch between plain and weighted, and a check of how many communities are one show's team (1943 cohort, 1935–1944 network: plain 31 of 39, weighted 6 of 16). This is the H3 explanation made visible.
- **Data problems these views exposed** (for the data fixes, with `outputs/tables/suspect_strict_credits.csv`):
  - *Merrily We Roll Along* (1981) has the director as "Prince" and the choreographer as "Fuller", not linked to Harold Prince and Larry Fuller, so Sondheim–Prince shows as not reuniting after *Sweeney Todd*.
  - *Operation Mincemeat* dated 1943 puts its 2023 team in a 1935–1944 weighted community.
- **Predict: two charts for "partnerships, not circles"** (all windows, strict; a pair's team = the smallest show they shared in the window, bands as in step 16):
  - *It's the pair, not the team:* plain BigCLAM's average score rises with team size (3.65 for teams of 2–3 → 7.99 for 9+) while the reunion rate falls (9.1% → 0.7%). Weighted BigCLAM falls with team size, by design.
  - *Partnerships predict reunions:* reunion rate by team size × shows together in the window. Teams of 2–3: 5.9% after one show, 21% after two, 51% after 3+; teams of 4–5: 4.5%, 15%, 41%. Among first-time pairs, 5.9% (teams of 2–3) vs 0.7% (9+). Same pattern as Trang's step 16 table, which counts per show over 1900–2015.
- **Story ideas (Ruby, to discuss; not decided):**
  - Lead insight: **Broadway runs on partnerships, not circles.** Plain BigCLAM fails because its communities are show teams; weighting by team size moves it towards pairs and recovers some signal. Weighted BigCLAM is post-hoc and only ties shows together, so it supports the story, not H3.
  - Fun views on the same models: "the reunions nobody saw coming" (reunited pairs every score ranked low), "partnerships that should have lasted" (top-ranked pairs who never reunited, e.g. Herbert Fields & Cole Porter), a "would they work together again?" quiz with the model's odds, and "who's the glue" (people linking teams).
- **Not done:** the supervised "what predicts a reunion" model (the explorer's score switch can take it as one more score once it exists); loose mode in the model views.

## 2026-11-22: Tab order, Cohort keeps its state, Birthplaces and Compare removed (Ruby)

- **Tabs:** Shows, Cohort, Career, Chance, Predict. Cohort comes before Career for the flow "find a reunion in a cohort, click a person, read their career, come back".
- **Every tab returns to its view as last left** (the link carries the last URL: cohort year and colouring, Career people, Predict score, year).
- **Cohort on return** (tab or browser Back): same cohort, year, colouring and method, the same map zoom and panel scroll. The person you clicked is ringed, the cohort members they shared a later show with stay lit and the rest are dimmed; a box in the panel lists those shows (reunion, still together or new pairing) with a link back to the career and a "clear" button.
- **Removed** the Birthplaces and Compare placeholders (`comingSoon.js` deleted). The small-multiples baseline for the user study is dropped with them; revisit if the study needs it.

## 2026-11-22: Cohort & Career side by side; communities moved to Predict (Ruby)

- **One "Cohort & Career" tab** replaces the separate Cohort and Career tabs: cohort panel | cohort map | career map | career panel, on a page widened to 1,760 px for this tab (narrower screens: each panel under its map). Manhattan is tall and narrow, so two maps side by side still read well (about 450 px wide each on a laptop).
  - Clicking a cohort member draws their career on the right map, up to the shared timeline year (the career no longer jumps the timeline to its end). The left side rings that person and dims everyone they never worked with again.
  - The right side keeps all of Career mode (compare with up to 3 partners, remove, search). Its first person stays ringed on the left when they are in the cohort.
  - The URL holds both sides (`#cohort?from=1943&p=Q269094,Q319693&year=1956`), so Back and shared links work. Old `#career?p=` links open this view.
  - Built from the two existing modes, each on its own map: `js/modes/cohortCareer.js`; the stage gained a split layout (`split: true`, `ctx.split.left/right`).
- **Communities moved from Cohort to Predict.** Cohort colours by starting show only. Predict has a "Map: communities" switch: each person in the window's network at the theatre of their last show in it, coloured by their strongest community, with the plain/weighted switch, the one-show-team check (1940–1949: plain 39 of 49, weighted 10 of 25) and a legend of the largest communities (hover to highlight). Choosing the BigCLAM or weighted score switches the communities to match.

## 2026-11-22: Stale browser cache fix (Ruby)

- Ruby saw the Cohort & Career tab selected with Predict's content: her browser had loaded the new `main.js` with an old cached `stage.js` (no split layout). In a clean browser the same steps worked.
- New `viz/bump_version.py` adds `?v=<timestamp>` to every module (import map in `index.html`), the stylesheet and the entry script. Run it before pushing any JS/CSS change.
- Also fixed: opening Predict directly with the communities map crashed (the map placed dots before the communities were computed).

## 2026-11-22: Shuffle careers button on the Chance tab (Trang)

- **Why:** the Chance tab told users the H1 answer ("3.7× chance"). The button lets them build the chance baseline themselves and see that real Broadway beats it.
- **`viz/js/shuffle.js` (new):** a browser version of step 10's null model for one window.
  - People swap only among credits with the same role set, separately in the training and reunion windows. Team sizes and years stay fixed, and nobody lands twice on one show.
  - **Checked:** with real careers it reproduces all 36 published window counts (strict and loose).
  - Over 150 shuffles per window its mean rate matches step 10's (e.g. 1980s 0.27% vs 0.27%).
  - 5,400 shuffles ran in under 3 s, so presses are instant.
- **`viz/js/modes/chance.js` (Ruby's tab; every addition is commented as part of the Shuffle careers button):**
  - Buttons **Shuffle careers / Shuffle again**, **Shuffle 1,000×** and **Back to real**.
  - While shuffled, the map shows the made-up Broadway (ring = a team with a reunion, grey = none), with a note saying so.
  - A tally of reunions per shuffle, with the real number in gold, and a plain verdict (e.g. 1930s: "0 of 1,000 shuffled Broadways reached 28 reunions").
  - The line chart marks the window's slice of the grey band.
  - Everything resets when the window changes.
- **`scripts/10_null_model.py`:**
  - `h1.json` now also stores every shuffle's reunion count per window (`draws`; 119 KB in total, up from 32 KB).
  - New `--viz-only` rewrites `h1.json` from saved results without reshuffling. Rewriting it this way left every existing field identical.
- **`viz/js/data.js`:** loads `draws` into `db.h1[mode].draws`.
- Styles in `style.css` under "Shuffle careers button".
- Checked in headless Chrome, light and dark, for the 1930s and 1980s windows.

## 2026-11-23: Feedback from the professor (Monday meeting)

1. **Talk about getting the data.** Building the dataset from Wikidata and Wikipedia ended up being a big part of the project, so the presentation and report should cover it (sources, credit parsing, person resolution, the clean-up of errors).
2. **Cohort view: add a collaboration graph that isn't drawn on the map.** With the map underneath it's hard to see what's going on. A graph where people are nodes and a line means they worked together, offered as a mode to toggle to. → Built the same day as the **Collaboration graph** tab (next entry); still open whether it becomes a toggle inside Cohort & Career.
3. **Idea: a tag cloud of names over time**, depending on the data. Left open; to explore.
4. **User study is not necessary.** If we want, show the tool to a few people and ask "What would you like to see?" to get ideas for how users want to interact with the data. → Plan: do these informal sessions instead of a formal user study, to save time.
5. **Future work:** consider [autark](https://autarkjs.org/) (built by the professor) as the geographic base instead of our own D3 map.
6. **A failed H3 is enough to report.** More exploratory work (e.g. what does predict reunion) can go under future work. Guided questions for users ("Try this…") and story cards ("Did you know?") are fine, including for insights we found in the data itself rather than through the visualization.
7. Overall reaction to the project was positive.

## 2026-11-23: Collaboration graph tab, prototype (Trang)

- **Why:** the professor suggested a collaboration graph independent of the map. On the map most theatres sit close together, so teams pile up in Midtown. A graph shows who is linked to whom, which is what H1 and H3 actually test.
- **Where:** a new tab, **Collaboration graph** (`#graph`), in `viz/js/modes/graph.js`. It draws its graph in place of the map (the map comes back when you leave the tab) and uses the shared timeline. Additions to `main.js` and `style.css` are commented "Collaboration graph tab".
- **What is drawn:** each dot is a person and each line joins two people who shared a show (strict credits). The timeline year Y shows the 10-year window Y−9 to Y (W = 10, as in the models), or every show up to Y ("everything so far"). Play moves one year at a time: people already on screen keep their place, and newcomers appear next to a collaborator.
- **What decides the sizes:**

  | Mark | Size or colour set by |
  |---|---|
  | Dot size, "shows" (default) | The person's number of shows in the window. Radius = 2.5 + 2.2 × √shows, so area grows with shows: big = prolific |
  | Dot size, "collaborators" | The person's number of distinct collaborators (lines) in the window. Radius = 2.5 + 2.2 × √(lines ÷ 2). One 15-person team gives everyone 14 lines from a single show, so this mostly measures team size, the confound that hurt BigCLAM |
  | Line width | Shows the pair did together **inside the window**: 0.9 px for one show, +1.4 px for each extra show (+0.8 px when gold) |
  | Line colour | Gold when the pair had done 2+ shows together by year Y, also counting shows before the window (repeat collaborators). Grey otherwise |
  | Dashed ring | The person's first Broadway credit in our data is in year Y |
  | Dot colour | None, or the person's strongest BigCLAM community in the model window nearest to Y−9 to Y (`models.json`, step 11). The 7 largest communities get colours, the rest grey. Each colour is mostly one show's team: the H3 failure made visible |

- **Position:** a force layout. Linked people pull together and everyone pushes everyone apart, so each show's team forms a tight cluster and people who bridge teams sit between clusters. Distances are only roughly meaningful. The motion after each change is the layout settling (about 2 s), not data.
- **Interaction:** hover for names. Click a line to list both careers (shared shows in bold) with a link that opens both on the Cohort & Career maps; click a person for their career. Drag to rearrange, scroll to zoom. Labels mark the 8 people with the most shows in the window.
- **Focus view:** clicking a person (or a line) pauses the layout and glides, in 0.65 s with an ease-in-out and no bounce, the selection to the centre (a pair side by side) and everyone they worked with in the window to evenly spaced spots on a ring around them, in the order they already sat, so nobody crosses over. A big ring alternates two radii. Everyone else stays where they were but fades to 6% and can't be hovered or clicked, and only the selection's own lines are drawn; lines between people on the ring are hidden. The user can then only (1) hover or click one of those lines, (2) click someone on the ring to glide them into the centre, or (3) click anywhere else (or "clear") to glide everyone back to where they were in the full graph. The view pans back to the centre on each change. Example: Sondheim in 1969–1978 has 20 collaborators on the ring; only those 20 lines and 21 people respond to the mouse (of 279 people).
- **URL:** `#graph?year=1960&span=window|all&size=shows|lines&colour=none|comm&pair=Q1,Q2&person=Q1`, e.g. `#graph?year=1960&pair=Q175078,Q329849` (Comden & Green).
- **Sizes seen:** a 10-year window has about 160–250 people and 400–750 lines, readable. "Everything so far" by 1990 is 1,374 people and 4,547 lines, one tangle, so the 10-year window is the default.
- **Drawing without the stylesheet:** in one browser the graph rules of `style.css` didn't apply, so lines had no stroke colour (invisible) and the panel controls lost their layout. `graph.js` now also sets line, dot and label colours as SVG attributes (resolved from the theme tokens each render) and the control layout inline, so the graph draws either way; the CSS rules set the same values and win where they apply.
- **Open:** whether it replaces or sits beside the cohort map in Cohort & Career (decide with Ruby). Checked in headless Chrome (dark mode) for 1934–43, 1950–59 with communities, and 1951–60 with a pair selected.

## 2026-11-23: "Various Artists" removed (data error, Trang)

- **Error:** three placeholder credits were parsed as people: **Various Artists** (15 strict credits as composer or lyricist), **Various Composers** and **Various Lyricists** (1 each). They come from jukebox and revue musicals whose songs have many writers: *Oh! Calcutta!*, *The 1940's Radio Hour*, *Swinging on a Star*, *Marlene*, *Come Fly Away*, *Everyday Rapture*, *Million Dollar Quartet*, *Baby It's You!*, *Priscilla, Queen of the Desert*, *After Midnight*, *Motown: The Musical*, *Beautiful*, *The Cher Show*, *A Wonderful World*, *Buena Vista Social Club* and *Dirty Dancing*. "Various Artists" became a fake hub in the collaboration graph, linking every team on those shows.
- **Why it got through:** `looks_like_name` in `src/wikitext.py` rejected a name only when it was exactly "various".
- **Fixed in the pipeline:** `looks_like_name` now rejects any name starting with "Various", so step 04 marks these as implausible and step 05 keeps them out of `credits` (as it does for other implausible names). Takes effect on the next rerun from step 04.
- **Fixed in the site now:** `viz/js/data.js` drops people whose name starts with "Various" on load, along with their credits, reunion rows, model pairs and community rows, so every tab (Collaboration graph, Cohort & Career, Chance, Predict) leaves them out: 3,186 people instead of 3,189.
- **Not yet fixed:** the exported files and the H1/H3 results still include them: 20 of 9,681 strict reunion rows, 20 of 9,681 model pairs, and 9 BigCLAM (8 weighted) community rows. A rerun of steps 04→17 removes them there; the effect on the H1 and H3 numbers should be small, but it isn't measured yet. The other suspect credits (`outputs/tables/suspect_strict_credits.csv`, plus loose-only junk such as "Artistic Director") are still open.

## 2026-11-23: Other junk "people" removed from the site (Trang)

- **Error:** 11 entries in the strict credits aren't people (13 credits, 84 of 9,681 strict reunion rows):
  - **"revue"** (`Q918727`): Wikidata's item for the *revue* genre, linked as book writer of *Don't Bother Me, I Can't Cope* (1972), *Side by Side by Sondheim* (1977) and *Eubie!* (1978). Because it sits on three shows it made fake reunions: most of the 84 rows, and it showed up on Sondheim's ring in the collaboration graph.
  - **Pieces of titles or text parsed as names:** "Filipino", "If", "Earth", "Wind", "Panama", "He", "Act", "Warriors", "The Ham Tree", "Gentlemen Prefer Blondes".
- **Fixed in the site:** `JUNK_IDS` in `viz/js/data.js` drops them on load with the "Various …" placeholders (same code path: credits, reunion rows, model pairs and community rows). 3,175 people now instead of 3,189.
- **Not fixed yet:** the pipeline still produces them, and the H1/H3 numbers include them. Mark them EXCLUDE in step 05's manual review and rerun 05→17. The fake "revue" reunions slightly inflate the observed reunion counts for the 1965–1975 windows.
- **Kept on purpose (need merging, not removal):** surname-only entries that are real people already in the data under their full name, e.g. "Robbins" (Fiddler, Forum), "Prince" and "Fuller" (Merrily), "Sherrin" (Side by Side by Sondheim), "Kidd", "Logan", "Tharp", "Ockrent", "Greif"; and "Additional Lyrics Betty Comden" / "Additional Music Jule Styne" (Peter Pan), which should map to Comden and Styne. Until merged, each of these is a second, separate dot for the same person.

## 2026-11-23: Insight: Broadway's network breaks into islands after the 1960s (Trang)

- **Seen first in the collaboration graph:** playing the timeline, the graph is one tight bunch until about the 1960s and then falls apart into many small separate pieces.
- **Checked in the data:** `scripts/18_network_fragmentation.py` (new step 18) measures, per 10-year window, the **big bunch** (share of the window's people in the largest connected piece, i.e. connected through some chain of collaborators). Table: `outputs/tables/network_fragmentation.{csv,md}`.

  | Windows | Big bunch | Separate pieces | Pairs who repeat in the window | People with 3+ shows |
  |---|---|---|---|---|
  | 1910–1964 | 69–84% (peak 84%, 1955–64) | 12–20 | 4–12% | 12–21% |
  | 1965–1984 | 50–58% | 33–38 | 2.4–3.5% | 7–12% |
  | 1980–2009 | **10–22%** | 32–57 | 1–2% | 2–5% |
  | 2005–2019 | 38–61% | 34–48 | ~2% | 5–8% |
  | 2015–2024 | 24% | 42 | 1.5% | 4% |

- **Not team size:** average team size stays at 3–4 people in every window.
- **The glue disappears:** the prolific core, people with 3+ shows in a window, shrinks from about 20% of creators (1910s–1930s) to 2–5% (1980s–2000s), and each show brings more new faces (people per show 1.7 → 2.9). Repeat pairs fall from about 12% (1920s) to 1–2%, the same decline as in steps 08 and 16.
- **Who glues it together:** the people whose removal shrinks the big bunch the most. Early on these are prolific writers (Cole Porter, Guy Bolton, Kurt Weill, Jule Styne, Abe Burrows); from the 1950s more often directors and choreographers who work across teams (Onna White, Herbert Ross, Joe Layton, Susan Stroman, Casey Nicholaw). After 1980 single bridges matter a lot: the 2010–2019 rebound to 61% rests largely on Casey Nicholaw (removing him alone drops it 8 points), so the rebound is fragile.
- **Caveats:**
  - The measure is sensitive to a single bridge.
  - Surname-only duplicate people (see the junk-names entry) split one person's links across two dots and can make the network look more broken than it is.
  - It's worth checking whether recent shows have fewer strict credits recorded.
  - This is correlation. Explanations to test: the end of the producer-run studio era, more revivals and jukebox musicals, more creators from outside Broadway (film, pop music).
- **Why it matters for the project:** it explains why reunions are rare and getting rarer, and it gives the collaboration graph a guided question.
- **In the collaboration graph tab:** the panel now shows the big-bunch share for the current graph and a small line of it for every 10-year window (dot = current window; clicking the line jumps the timeline there), with the prompt "Play from 1940 to 2010: what happens to the big bunch?". It computes the same measure in the browser (`giantShare` in `graph.js`), and gives 84% for 1955–1964 and 13% for 1980–1989, matching step 18.

## 2026-11-26: Cohort & Career layout tweaks (Ruby)

- The two maps and both panels now fill the screen height below the timeline (no gap under the maps; 767 px tall on a 1536×1020 screen).
- Cohort panel heading: "Shows that opened in 1943: 10 shows"; the long description is gone.
- The year summary and the dot legend moved from the panel into a compact box on the cohort map: "In 1966: 1 of 35 from 1944 with a show opening · 9 theatres active · 10 reunions so far", legend "opening · at latest theatre · reunion this year after 5+ years apart". "Theatres active" counts where non-faded cohort members sit (latest show within 10 years).
- The "theatre unknown" dots moved up, clear of the map credits.

## 2026-11-26: Layout fits big screens (Ruby)

- Every map fills the screen height below the timeline and the side panels end level with it (Shows, Chance and Predict too, not only Cohort & Career). On a laptop (1536×1020) the maps are 772 px tall; on a 2560×1440 monitor 1,192 px.
- Above 1,700 px wide the page uses up to 96% of the window (max 2,400 px; was 1,200 px, or 1,760 px for Cohort & Career), with wider panels.
- Resizing the window, or moving it to another screen, refits the maps without a reload (`map.resize()` in `manhattanMap.js`, `refit()` in `stage.js`); the zoom and marks stay. Text size is unchanged; browser zoom works on top.

## 2026-12-01: Collaboration graph fits the full-height layout (Trang)

- Merged Ruby's layout changes (full-height maps, refit on resize) into `test-collab-graph`. Conflicts were only add-ons: `WORKLOG.md` and `style.css` keep both sides; `index.html` re-stamped with `bump_version.py`.
- The graph tab used to hide the map (`display: none`) and take the map's height once. With the new refit in `stage.js`, a resize or tab switch on the graph tab would then measure the hidden map as 0 px wide. The graph now leaves the map in place but invisible and covers the same box (`position: absolute`), so the stage keeps sizing the map and the graph follows: 757 × 754 px, the same as the map, on a 1400 × 1000 window. A `ResizeObserver` keeps the graph centred when the box changes. Checked in Chrome: resize on the graph tab leaves the map at full size, and switching back to Shows shows the map intact.

## 2026-12-01: Predict becomes a guided H3 story (Trang)

- **Why:** the professor endorsed guided questions (Nov 23 feedback). The Predict tab had all the H3 evidence but read like a results report, and its map didn't help: where a pair met doesn't matter for H3, and communities on the map pile up in Midtown.
- **Layout:** the map is gone from Predict. It stays in the layout but invisible (so `stage.js` keeps sizing it), and a story column covers it. Ruby's charts stay in the right panel, unchanged, for exploring on your own; only the "Map: top pairs / communities" switch and the "show on the map" button are removed. All changes in `viz/js/modes/predict.js` (Ruby's file) are marked "Guided steps".
- **The story**, three steps; each answer appears after one click, and the next step after the previous is answered:
  1. **"What kinds of groups does BigCLAM find?"** A small static graph of everyone in the window (a line = a shared show, as in the Collaboration graph tab), with every BigCLAM community in its own colour (each person shows their strongest community; grey = none) and the count in the caption (1950s: 50 communities among 233 people, 9 in none). Hues are spread evenly around the colour wheel at one lightness, so no group of colours reads as a category (a first version used two colours, one-show vs spans-shows, which looked like a clustering result). Hovering a person lights up their whole community and names it ("✓ exactly the team of *…*" or "its 19 members are spread over 9 shows (the most, 8, on *Peter Pan*)"). This replaced a link to the Collaboration graph tab: the tabs stay separate, and the graph tab's community colouring shows only the 7 largest communities, which are mostly the cross-show exceptions (only 3 of 7 are one show's team in the 1950s), so it hid the point. "Show me" then reveals:
     - **73%** of communities over all windows (**673 of 919**) are exactly one show's team (1950s: 38 of 50).
     - Two small drawings, lines coloured by the show the two people shared. One one-show community, picked as the one whose members have the longest careers (1950s: *The Sound of Music*, all one colour). And the biggest community that spans shows, with its three busiest members and their Broadway shows by the end of the window (1950s: 19 people across 9 shows). Both captions name the window.
     - A table of the window's communities and what each one really is ("✓ the team of *Candide*", or "spread over 9 shows (the most, 8 of 19, on *Peter Pan*)"): 4 one-show and 2 spanning examples, or all with "show all".
  2. **"Can BigCLAM tell which pairs will work together again?"** Pooled AUC bars: **BigCLAM 0.49** (chance 0.5) vs shows together 0.62 and both still working 0.68. H3 rejected.
  3. **"Then what does predict a reunion? Guess first."** Three pairs, then their real reunion rates over all windows: met on a 9+ team, only show together **0.7%**; 2–3 team, only show together **6.0%**; 2–3 team with 3+ shows together in the window **51%**. BigCLAM's average score is higher for 9+ teams (8.11) than for 2–3 teams (3.66), the wrong way round.
- All numbers are computed in the browser from `models.json`. The step-3 rates count shows together inside the 10-year window, so they differ a little from step 16's table, which counts shows before.
- Checked in Chrome (light), 1950–1959: the embedded graph and hovering, the reveal, both drawings, the table (6 rows / all 50), steps 2–3, and leaving the tab (the map comes back on Shows); no errors.

## 2026-12-01: Status summary (Trang)

**Done since Nov 22** (details in the entries above):
- **Chance (H1):** Shuffle careers button. Merged.
- **Collaboration graph tab:** people and shared shows over time, click to focus, a "big bunch" line. PR #6, waiting for Ruby's review; Ruby's full-height layout already merged in.
- **Data clean-up:** "Various Artists", "revue" and title fragments dropped on the site; parser fixed.
- **Insight (step 18):** one connected network until the 1960s, islands from the 1980s; prolific "glue" people disappear.
- **Predict (H3):** now a guided three-step story without a map. Not committed yet; Ruby's file, marked "Guided steps".
- **Professor's feedback (Nov 23):** recorded.

**Next:**
- Commit and push the Predict story.
- Ask Ruby to review PR #6 and the Predict change.
- "Did you know?" cards.
- The data story for the presentation and report.
- Informal "What would you like to see?" sessions.

**Later:**
- Rerun steps 04→17 so H1/H3 drop the junk names.
- Merge surname-only duplicate people.

## 2026-12-01: Predict tab: to do (Trang)

- **Review the right panel** ("explore on your own", Ruby's charts) now that the story carries the argument: what to keep, cut or reorder.
- ~~**Leftover map text in the right panel**~~ Done:
  - **Top-pairs legend:** the map legend (gold and grey dots, "arc: from their last show together…") is now "✓ = worked together again in [next 10 years], with the show; ✗ = did not. Click a pair to open both careers."
  - **Communities list:** the colour dots are gone (they matched the map's colours).
  - **Hover:** hovering the pairs or communities lists no longer tries to highlight map marks.

  Edits in `predict.js` are marked "No map". The panel text now has no mention of a map, arcs or dots.
- ~~**Step 3 definition**~~ Decided: **keep step 3 as it is**, so the whole Predict story uses one test, the same pairs and outcome as the AUC bars (steps 2 and 4).
  - **The two definitions:**
    - **Step 3:** shows together counted *inside* one 10-year window; outcome = a shared show in the *next* 10 years.
    - **Step 16's report table:** shows together *before* each show; outcome = a shared show within 10 years *after that show*.
  - **Why step 3 is lower** (51% for 2–3 teams with 3+ shows vs 68% for 2+ before): its follow-up starts at the end of the window, up to ~16 years after a pair's last show, while step 16's starts right after their latest show.
  - **Wording in step 3:** now says "Take any 10 years, say 1950–1959… share a show again in the following 10 years (1960–1969)?"; the options say "in the 10 years"; the rates are labelled "over all 18 windows, 9,577 pairs" (the site drops the pairs with junk names; the raw file has 9,681).
  - **TODO (report):** footnote both numbers with this explanation wherever the story's 51% and the table's 68% appear together.
- ~~**Step-1 graph jumps on redraw**~~ Checked: it didn't jump (d3's starting layout is deterministic). Each drawing's layout is now still computed once per window and reused.
- **Hover only:** the step-1 graph and the drawings don't work on touch screens or with a keyboard. Add tap or click.
- ~~**Overlapping communities**~~ Done: on hover every member of the community is ringed in its colour (a member's fill shows their strongest community), and the caption says how many members show another colour and which other communities the hovered person is in (16% of people are in 2+ plain BigCLAM communities).
- **50 colours:** some communities look alike; an outline around the hovered community would help.
- **Default window:** the story opens on whatever year the timeline is at. Consider starting on a clear decade (the 1950s).
- **Checks:** dark mode, a narrow (phone) layout.
- **Ruby:** tell her the map is gone from her tab, and have her review the "Guided steps" changes.
- ~~**Weighted BigCLAM epilogue**~~ Done: step 4, "What if BigCLAM knew how big each team was?" (tagged exploratory, tried after H3). It shows:
  - **The step-1 graph again,** same positions, coloured by weighted communities (1950s: 30 communities instead of 50). Lillian Hellman goes from "exactly the team of *Candide*" (11 people) to a 22-person community spread over 8 shows.
  - **One-show share:** weighted 52% (302 of 581) vs plain 73%.
  - **AUC bars:** weighted 0.64, plain 0.49, shows together 0.62, both still working 0.68.
  - **A takeaway:** as good as counting shows together, still below "both still working", and it doesn't change H3's answer.

  "Start over" moved to the end of step 4.
- ~~**Hidden map still drawing**~~ Done: Predict no longer creates its map layer, zoom listener or zoom-to (`drawMap()` is no longer called); the story still follows the timeline.

## 2026-12-01: Insight: the glue people, and BigCLAM finds them as a side effect (Trang)

- **How glue is measured (step 18):** per 10-year window, the "big bunch" is the largest group of people all connected through chains of shared shows. Each person in it is removed alone (their teammates stay linked to each other), the big bunch is measured again, and the three biggest drops are the glue: people who are the only link between parts of the network. Table: `outputs/tables/network_fragmentation.md`.
- **Who:**
  - **Repeat glue:** Cole Porter (three windows, 1920s–30s), Onna White (three, 1955–1974), George Abbott, Joe Layton, Will Holt, Richard Maltby Jr., Susan Stroman, Thomas Meehan, James Lapine.
  - **Largest single drops:** Michael Korie (−11.3 points, 2015–2024), Thomas Meehan (−11.2, 1995–2004), Susan Stroman (−10.2 / −9.4), John La Touche (−9.0, 1935–1944), Casey Nicholaw (−8.1, 2010–2019).
- **Patterns:**
  - **Who the glue is shifts:** from writers (Porter, Bolton, Weill, Styne) to directors and choreographers who move between teams (Onna White, Herbert Ross, Joe Layton, Stroman, Nicholaw, Trujillo).
  - **Single bridges matter more after 1990:** top drops of 8–11 points vs 2–7 before 1980, because there are fewer connectors.
  - **Glue doesn't need many shows:** Meehan held 1995–2004 together with 3 shows, Maltby the 1980s with 2.
- **BigCLAM side effect:** BigCLAM puts a person in several communities when one group can't explain all their collaborations, i.e. when they worked with separate teams. So its multi-community people are the busy connectors.
  - **Most communities in one window:** Jerome Kern and Guy Bolton (1915–24), Cole Porter (1935–44), Abe Burrows (1950–59) and George Abbott (1960–69), each in 6.
  - **Overlap with the glue:** 51 of the 54 step-18 glue people are in 2+ BigCLAM communities in that window.
  - **The lists differ a little:** BigCLAM counts teams someone is linked to (connectors); step 18 counts whether they are the *only* link (bridges). Sondheim, Comden and Green in the 1970s are in many communities but aren't bridges.
  - **Same decline as the islands:** before 1980 the top people are in 4–6 communities; after 1980 at most 3–4; in 2000–2009 nobody is in 3+.
  - 16% of people are in 2+ plain BigCLAM communities (10% weighted); most are in one.
- **TODO (Trang): verify these names before putting any on a "Did you know?" card.** Possible data quirks:
  - Frank Smithson's 8 shows in the 1910s.
  - Surname-only duplicate people that split one person's links.
  - "revue" still in the raw `models.json` (the site filters it).

  Spot-check each name's shows in the data and on Wikipedia.

## 2026-12-01: Tab order (Trang)

- Tabs now run Shows, Cohort & Career, Collaboration graph, Chance, Predict (`MODES` in `viz/js/main.js`): the three free-exploration tabs sit together, then the two guided findings (H1, then H3).
- The tab bar shows the two groups under small labels, **Explore** and **Findings**, with a thin divider between them. Each mode gets a `group` in `main.js`; `stage.js` (Ruby's) draws the labels (marked "Tab groups"); styles in `style.css`.

## 2026-12-01: No hypothesis labels on the site (Trang)

- The site no longer shows "H1", "H3" or "hypothesis". It reads as an explore-and-findings tool; the hypotheses stay in the report.
- **Tab captions:**
  - Chance: "Do reunions happen more than chance?" (was "H1: more than luck?")
  - Predict: "Who reunites?" (was "H3: who reunites?")
- **Panel text reworded:**
  - **Panel subtitles:** "H1." and "H3." removed.
  - **Score notes:** "Does it beat simply counting shows together?"; "Exploratory, tried afterwards".
  - **Step 2:** "BigCLAM's communities don't predict who works together again".
  - **Step 4:** tag "exploratory"; it "doesn't change the answer above".
  - **Story subtitle:** "In three steps and a what-if".
- Edits are in `chance.js` and `predict.js`, both Ruby's files. Code comments and internal names (e.g. `expandH1`) keep the H1/H3 names.

## 2026-12-01: Predict: all four steps visible from the start (Trang)

- **Why:** users should see how long the walk-through is and be able to skip.
- **What changed:**
  - **All four questions are listed at once.** Each answer still stays hidden until that step's own button (or, for step 3, a guess) is clicked, in any order, so the guess still comes before its reveal.
  - **An outline at the top:** "4 questions · N answered" and the four questions as links that jump to each step, with a ✓ when answered.
  - **Unanswered steps look quieter** (grey left border; gold once answered).
  - **Scrolling:** a click scrolls to that step's answer.
  - **"Start over"** moved below the steps and shows once anything is answered.
  - **Step 4** no longer assumes step 3 was read ("Big teams rarely work together again (step 3)…").
- Checked in Chrome: skipping straight to step 4, then the guess, then "Start over"; the outline's ✓ and jump links; no errors.

## 2026-12-01: Predict: the details panel follows the story (Trang)

- **Why:** the left column carries the upshots; the right panel should add detail to whichever step is being read, not be a separate report.
- **Layout:** the right panel is now four sections, "Details · step 1" to "step 4", in the story's order:
  1. **Who is in this community?** *(replaced the same day: was the one-show check, the plain/weighted switch and the largest communities.)* Hovering anyone in step 1's graph shows their community on the right: its number and colour, what it really is (one show's team, or spread over N shows), and every member, strongest first. Each member gets a bar for how strongly BigCLAM ties them to the community (scaled so the strongest member is full length, so bars compare members within one community only; near-equal bars mean a tight team where everyone worked with everyone); the card's note now reads: "Equal bars: one tight team, everyone worked with everyone. A few longer bars: a core team who kept working together, plus people who passed through.", their shows in the window and their other communities. The card stays until the next hover. It notes that community numbers are per window: BigCLAM runs again on each 10-year window (18 windows, every 5 years, so neighbouring windows overlap), so "community 29" in one window is unrelated to "community 29" in another. Code: `commCard()`. **Hover mode** (same day): the graph starts with every colour vibrant and hovering does nothing. A click anywhere in the graph's box turns hover mode on (gold outline): hovering a person lights up their community (the rest fades) and fills the card, and the last one stays lit. A click outside the box turns hover mode off and makes every colour vibrant again; the card keeps the last community. The same applies to step 4's weighted graph.
  2. **How well each score ranks the pairs:** score picker, AUC chart, reunion rate by score level.
     **Ranked strip** (added the same day, above the AUC chart; `drawStrip()`): one row per score. Each row lines up the window's pairs from highest score (left) to lowest (right), and a gold tick marks each pair who worked together again in the next 10 years. Gold bunched on the left means the score predicts reunions; gold spread evenly is a coin flip. Runs of pairs tied on the same score (at least 3% of pairs) are shaded, and their gold is spread evenly across the run, because the score can't order them. The window's AUC is printed at the right of each row. Hovering a tick names the pair; clicking a row picks that score. In 1950–59 (712 pairs, 30 reunited): "both still working" bunches gold on the left; "shows together" ties almost every pair; "common collaborators" pushes gold to the right.
  3. **What predicts a reunion:** "It's the pair, not the team", the partnership heatmap, top 20 and missed pairs.
  4. **Weighted BigCLAM (new):** AUC in every window, plain vs weighted (weighted beats plain in 17 of 18 windows and is above chance in 16; plain is above chance in 8; computed from the data). Also the weighted communities with what each really is.

  Ruby's charts and lists are unchanged, only grouped.
- **Following:** ~~as the story column scrolls, the step past a "reading line" becomes active~~ *(replaced the same day: steps 2–4 are short, so the scroll position couldn't tell them apart)*. **Collapsed steps:** each step on the left shows only its question and a ▾ toggle. Opening a step closes the others and scrolls the story column (not the page) to it. The right panel then scrolls to that step's section and dims the rest, and the open step gets a faint gold outline. With no step open, nothing is dimmed and the panel sits at the top. The outline list at the top was removed, since every question is now visible; the "4 questions · N answered" line stays. Step 3's header is now "Then what does predict a reunion?", with "Guess first…" moved into its body. Step 2 has no "Compare BigCLAM with simple rules" button any more: opening it shows the result straight away and counts as answered.
- **Plain wording, no research references** (same day): the site should stand on its own for any visitor, so the score descriptions no longer mention pipeline steps, formulas or research jargon. BigCLAM: "How strongly the two belong to the same BigCLAM communities…" (was "F_a · F_b from BigCLAM (step 11)…"). Shows together: "The simplest rule…" (was "the simple heuristic every model has to beat"). Common collaborators: "More shared collaborators, closer circle?" (was "a classic link-prediction baseline"). Weighted BigCLAM loses "Exploratory, tried afterwards" (the step 4 tag "exploratory" stays). Step 4's closing line is "Treat it as a promising lead, not a settled answer." (was "We tried it after plain BigCLAM failed…"). Code: `showDetails()` replaces `syncDetails()`; `guide.open` holds the open step.
- The bar note sits at the top of the community card (above the member list), so it shows without scrolling in big communities.
- **Data problems spotted** (not fixed yet): "Additional Music Jule Styne" and "Additional Lyrics Betty Comden" are credit labels parsed as people (1950–59, community 0), and Amy Sherman-Palladino (2024 revival book) appears in the 1959 *Once Upon a Mattress* team. TODO: add to the junk list / fix the credit and rerun.
- **Ideas for the Findings tabs, for a general audience** (discussed, not built): left = "What we found" in plain words, right = "How we know"; AUC as "out of 100 matchups, it picks the right pair 49 times"; a "beat the algorithm" game for step 2 (which of two real pairs worked together again?); a one-line answer at the top of the tab; lead with real names; open on the 1950s with step 1 open; try it on someone outside data science.
- Code: `showDetails()`, `commCard()`, `drawStrip()`, `drawWindowAuc()` and `commRow()` in `predict.js`, marked "Details panel" / "Trang"; styles in `style.css`.
- Checked in Chrome: opening steps 3, 2 and 1 moves the panel to sections 3, 2 and 1; answering step 2 keeps it open; closing it undims the panel; the page itself doesn't scroll; no errors.

## Open items (as of 2026-11-09)

- **Original-production flag:** in the spotchecks, about 8 of 50 credits had an "unknown" flag the article answers. Surname-only names remain ("Kidd", "Robbins", "Hamlin").
- **Human review** of the AI-checked answers before quoting them:
  - the network-scope spotcheck (2%, `[AI]` notes)
  - the venue accuracy above
- **Optional venue review:** a quick pass over `show_venues_review.csv` (sort by `score`; the lowest scores are least certain) to add `VENUE_OVERRIDES` before the demo.

## Next steps (plan for Nov 9–22)

Milestones from the mid-term update: Nov 3–15 BigCLAM per window, community tracking and H1 against the null model; Nov 9–22 the cohort view (animated) and its small-multiples baseline, the trajectory view and the map. As of Nov 9 none of the method steps exist yet. Step 09 is now venues, so the method steps are numbered 10–12.

**How the views depend on each other:**

| View | Needs | Can start now? |
|---|---|---|
| Trajectory view (one person's career) | `network/person_show.parquet` + `shows.parquet` | ✅ Yes |
| Birthplace map | `people.parquet` (birthplace lat/lon: 84% of people with a Wikidata ID, 41% of all people) | ✅ Yes |
| **NYC show map** (new, for the demo) | `venues/show_venues.parquet` + `theatres.parquet` + `person_show.parquet` | ✅ Yes, data ready as of today |
| Cohort view (animated) + small multiples | communities per window (step 11) + links between windows (step 12) | ⚠️ Build the frame on stand-in data; plug in BigCLAM when ready |

**Methods track:**

1. **Step 10: H1 null model.**
   - Needs only `person_show.parquet`, so it can start now and run in parallel with BigCLAM.
   - Within each 10-year window and role, reassign people across role slots of shows. This keeps career length, role, team size and show timing, and breaks who works with whom.
   - Run 1,000 shuffles and compare the observed reunion rate with them, in both strict and loose modes.
2. **Step 11: BigCLAM per window.**
   - One person–person graph per cutoff from `edges_by_window.parquet` (about 150–400 people and 300–1,800 edges each, so it's cheap).
   - A small NumPy implementation instead of `karateclub` or `cdlib`, which pin old dependencies.
   - Choose K per window by held-out edge likelihood. Save the F matrices and memberships per (mode, cutoff).
   - **Sanity check first on two windows (1950, 1980):** do the communities span several shows, or is each one just a single show? Do they match the case studies (Rodgers with Hart, then Hammerstein; Lerner & Loewe)? A "one community per show" result would add nothing beyond the "number of past shows together" baseline H3 has to beat.
3. **Step 12: community tracking.**
   - The windows overlap by 5 years. Match communities between neighbouring cutoffs by Jaccard overlap of members, and label each step continue, split, merge, birth or death.
   - This is the data the cohort view uses.
4. H3 (prediction with time splits) stays in Nov 16–Dec 1. It reuses step 11's F matrices: the score for a pair is F_u · F_v, learned only from [T−10, T).

**Views track:**

1. **Agree on the data format today**, so both tracks build against the same columns:
   - `communities.parquet`: mode, cutoff, community_id, person_id, strength
   - `community_links.parquet`: from_cutoff, from_id, to_cutoff, to_id, jaccard, event
2. **Stand-in communities:** connected components or Louvain per window, written in that format. The animation, timeline slider and small-multiples grid get built on these, then the real step 11 file is swapped in.
3. **One data layer for both cohort views.** The animated view and the small multiples share one data loader and one encoding (colour = community, position = window), and differ only in layout, so the user-study comparison is fair.
4. **NYC show map:**
   - Theatre District at street level. Each show is a point at its opening theatre, and a time slider moves through the years.
   - Selecting a person or a community highlights the theatres their shows opened in, which shows where a team moved over time.
   - Demolished theatres (Ziegfeld, Center, Hippodrome, …) appear only while they stood (`opened_year`, `demolished_year`).
   - Link it to the trajectory view: clicking a person on the map opens their career, and the reverse.

**Suggested split:**

| | Nov 9–15 | Nov 15–22 |
|---|---|---|
| **Person A (methods)** | Step 10 (null model, H1); step 11 (BigCLAM) with the two-window check | Step 12 (tracking); deliver the real `communities.parquet` by about Nov 17 |
| **Person B (views)** | Trajectory view; birthplace map; NYC show map | Cohort view + small multiples on stand-in data (Nov 14–19); swap in the real BigCLAM output by Nov 22 |

**Extensions (after Nov 22):** step 04b cast; node2vec and aligning embeddings across windows; the Leiden comparison; later theatres in a run (transfers) on the show map.

## To do (added 2026-12-01)

- [ ] Story cards: things we found from the data, e.g. glue people
- [x] Add a description to each of the tab describing how users can interact with them (brief) right above the year timeline Done 2026-12-01: one line per tab above the timeline (`HOWTO` in `viz/js/main.js`, `.mode-howto`), with Play drawn as a small button.
- [x] On laptop screen: currently headers (with tabs) expand to full horizontal width in cohort and career only. Done 2026-12-01: every tab now uses the wide layout (`.view` max-width 1760px), so the tab bar no longer changes width or wraps when switching tabs; below 1450px the tabs are tightened to stay on one row.
- [x] Trang: findings tab: both panels should be concurrent, and the right panel (small) should add details to the “upshots” on the left. *(Predict done 2026-12-01: the details panel follows the story. Chance not yet.)*
- [x] Remove banner to make more space - make small title on upper right/left corner instead Done 2026-12-01: the header banner is gone from `index.html`; a small playbill-style badge ("Broadway Reunions", tagline on hover) sits at the left of the tab bar (`stage.js`, `.brand-mini` in `style.css`). The maps gain the freed height automatically.
- [x] Cohort and career: on the bottom of the career map, a career/reunion timeline showing individual trajectory as flat lines, lines connect when the reunite and split back to their original position. Lines only appear when we add people to the collab group that we want to look at. The order of the lines should be consistent across all places. Done 2026-12-01: the "Career timeline" row under both maps and panels (`career.js`, `.split-bottom`): one lane per person in selection order, lines join while working together and split after 5+ years apart; always visible (also with one person).
- [x] Ruby: linked highlighting within a tab: clicking a point on the career trajectory map (or any map/chart in the same tab) highlights the matching point in the other maps/charts, e.g. a show dot on the career timeline lights up its theatre on the career map and its row in the panel, and the reverse. Done 2026-12-04 (Cohort & Career, `career.js`): clicking a show dot on the career timeline, a row in the career panel or a theatre on the career map marks the same show/theatre in the other two (dark ring on the map's top layer, dark dot, shaded row scrolled into view); hover previews it; click again or click empty space to clear.

## 2026-12-04: Layout and Cohort & Career updates (Ruby)

- **Page layout:**
  - **Header and footer:** the banner is replaced by a small title badge in the tab bar, and the footer by an "i" button (hover shows the data date, sources, team and the Data check link).
  - **Tab bar:** every tab uses the wide layout, so the tab bar stays on one row.
  - **How-to line:** each tab has a one-line description of how to use it above the timeline (`HOWTO` in `js/main.js`).
- **Cohort & Career:**
  - **Picking:** up to 4 people can be picked on the cohort map (click again to remove); each is ringed in their career colour. People picked there don't have to be partners of the first person; the Compare dropdown still offers only 2+-show partners.
  - **Career timeline:** a full-width row under both maps and panels, always visible. One lane per person in selection order; lines join while people keep working together and split after 5+ years apart. No gold reunion dots in the timeline.
  - **Linked highlighting:** a show or theatre clicked on the career map, the timeline or the panel is marked in the other two with a soft gold glow; click again or click empty space to clear.
  - **Map key:** compact (name · main role, latest show) and sized to fit its text.
  - **Person cards:** the Wikipedia link is gone.
  - **Timeline range:** runs to the later of the cohort's last show and the last show of anyone on the career side.
  - **Map size:** the maps fill the screen when scrolled to the line under the tabs, and the page stops there.
- Details in `viz/README.md` (Views, `#cohort`).

## 2026-12-05: Predict tab (Trang)

- **Plan for both Findings tabs:** the left side tells the upshot of the findings, illustrated; the panel on the right gives the details, technical and otherwise.

### Layout and intro

- **Predict's how-to line** (`HOWTO` in `viz/js/main.js`) is now: "Open the questions on the left to see what we found. The panel on the right shows how we know. Move the timeline to change the decade." (was "Answer the questions on the left one at a time…"). Chance keeps its current line until it gets the same story layout.
- **Predict's intro** (under the title) now gives the answer up front and says what the steps do: "Can an algorithm that finds "communities" in Broadway's network predict who works together again? Not really: what predicts a reunion is having worked together a lot, not being in the same crowd. The four questions below walk you through why the communities miss, and what works better." (was "Three questions and a what-if; open them in any order…", which the how-to line now covers). The window line stays.
- **No "Show me" buttons in steps 1 and 4:** a tester said "What did you notice? Show me" was too small and they skipped it. Opening step 1 or 4 now shows the answer straight away and counts as answered, as step 2 already did. "What do you notice…?" stays in step 1's text, before the graph, so readers can still look first. Step 3 keeps its guess (a real choice, not a reveal).
- **Predict details panel, start state:** with no step open, the panel shows only the title **Details** and "Open a question on the left to see how we know." Opening a step replaces both with that step's section ("Details · step N"); closing it brings them back. The old window line is gone; each section names its own years.
- **Removed the footer** under Predict's steps ("Now explore on your own: every chart is in the panel on the right"). Only "Start over" stays, once something is answered.

### Step 1: What does BigCLAM think a community is?

- **Step 1's question** is now "What does BigCLAM think a community is?" (was "What kinds of groups does BigCLAM find?"): it hints at the first reason BigCLAM misses (its communities are mostly one show's team) without giving the answer away.
- **Predict details panel, step 1:**
  - **Only the open step's details show** (the other sections are hidden, not dimmed), so the step 2 charts no longer fill the space under step 1's card. With no step open, all four sections show. The panel's charts are drawn with every section visible, so they still get their full width.
  - **The card never starts empty:** opening step 1 shows the left side's "exception" community (1950–59: community 0, Styne, Comden, Green, Robbins…), marked "Example…", until the first hover. Code: `commCard(…, note)`; `overviewGraph()` now returns its colours.
  - **"How BigCLAM decides"** (`howBigclam()`): a closed box above the card. In plain words: what BigCLAM sees (only who shared a show, not which show, team size or role), strengths and the membership cut-off, and why people can be in several communities. It adds this window's counts: 1950–59 has 48 of 233 people (21%) in 2+ communities, the most is 6 (Abe Burrows), and 9 people are in none.
- **Community card, "worked with":** each member now shows "worked with X of N", the other members they shared a show with in the window, next to the strength bar. The count makes the bar concrete; where the two disagree, the member's other communities explain why. In 1950–59, community 0 has Styne, Comden and Green at 18 of 18, Robbins at 10 and most others at 7 (the *Peter Pan* team). Abe Burrows also worked with 7 but has a short bar, because he is in 6 other communities. The bar note adds: "'Worked with': the other members they shared a show with in these years."
- **Community card, no bars:** the strength bars and their note ("Equal bars…") are gone. Members are still listed strongest first, each with "worked with X of N", their shows and their other communities. A one-line note replaces the old one: "Listed from the most to the least strongly tied to this community. 'Worked with': the other members they shared a show with in these years."
- **"How BigCLAM decides":** shortened to "…chosen so that two people who are strong in the same community are likely to have worked together." (dropped "and two who aren't are likely not to have").
- **Community card as a table:** the member list is now a table with a line between rows. Columns: Member (name, with their shows in the window underneath), Worked with ("18 of 18"), and Also in (their other communities, or "–"). The hovered person's row is shaded. The short note above it explains both columns.

### Step 2: Can BigCLAM tell which pairs will work together again?

- **Step 2, left side, in plain words:** no "AUC" in the story. It now reads: "**No better than a coin flip!** Take a pair who worked together again and a pair who didn't: BigCLAM gives the higher score to the right one only 49 times out of 100. Two simple rules do better: Shows together (62 of 100): bet on the pair who did more shows together in these 10 years. Both still working (68 of 100): bet on the pair who are both still busy." The bars show "49 / 100" etc., with the line at 50 (a coin flip); step 4's bars use the same format. The numbers are computed from the pooled AUC, not typed in. The word "AUC" stays in the right panel only.
- **Step 2 details, rebuilt** (`drawCatch()`, `howMeasured()`; `drawWindowAuc()` now takes its series and labels "out of 100"):
  - **Bridge line:** "In 1950–1959, BigCLAM ranks the right pair 57 times out of 100, better than usual. Over all 18 windows it's 49, as on the left." This fixes the apparent clash between the window's number and the left side's pooled one.
  - **Catch curve** (replaces the ranked strip and the AUC chart): "If you bet on the top pairs, how many reunions do you catch?" For the window, one line each for BigCLAM, shows together and both still working, with a dashed diagonal for random guessing. Ties count as their expected catch. In 1950–59 (712 pairs, 30 reunited), betting on the top 50 catches about 9 with BigCLAM, 10 with shows together, 7 with both still working and 2 by guessing. BigCLAM rises early (a few real repeat teams), then runs close to the diagonal.
  - **Every decade:** BigCLAM vs both still working in each of the 18 windows, out of 100, with the coin-flip line and the current window in gold. BigCLAM crosses the coin-flip line back and forth; both still working stays above it.
  - **"How we measured"** (closed box): pairs and outcome; "right N times out of 100" is the AUC, with ties counting half; the test was fixed in advance; 9,577 pairs, 4.3% (about 1 in 23) reunite.
  - **Removed from step 2:** the ranked strip (`drawStrip()` deleted), the AUC chart and "Does a higher score mean more reunions?" (Ruby's `drawAuc()`/`drawLevels()` are kept but no longer drawn). The **score buttons moved to step 3**, above the Top 20 pairs list they control.
- **"Every decade" chart: uncertainty bands.** Each line gets a shaded 95% range per window, from the Hanley & McNeil (1982) formula for the uncertainty of an AUC (from the window's numbers of reunited and other pairs; `aucHalfWidth()`, computed in the browser). Windows have only 6–35 reunions, so the bands are wide and BigCLAM's covers the coin-flip line in almost every window. The caption says single ups and downs are mostly noise.
- **Catch curve, clearer wording:** "top pairs" didn't say that each score ranks the pairs first. The title is now "If you bet on the pairs each score likes best, how many reunions do you catch?". The x-axis reads "pairs you bet on, starting with each score's favourites (of 712)", and a y-axis label was added: "reunions caught (of 30)". The caption explains the ranking and the left-to-right reading, then gives a real example from the window: the first reunited pair among BigCLAM's first 10 bets (1950–59: Betty Comden & Adolph Green). It ends "after its first few bets it usually does no better than random", or "does worse than random in this window" when the window's BigCLAM score is below 45.
- **Pair lists moved from step 3 to step 2, in a closed box:** "Top 20 pairs" is each score's first 20 bets, i.e. the names behind the start of the catch curve, so it belongs with step 2. The box "See the pairs: each score's first 20 bets, 1950–1959" sits under "Every decade", before "How we measured", and holds the score buttons, the score's description, the "N of 20 worked together again" summary, the Top 20 list and the "Missed: reunited, but ranked low" list. The heading now uses the score's name as written ("by BigCLAM", not "by bigclam"). The box stays open, at the same scroll place, when a score button re-renders the panel; "Start over" closes it. Step 3's details now hold only the team-size chart and the heatmap.
- **Pairs box: a "Rank by" drop-down instead of five score buttons.** Five buttons wrapped into an uneven 3 + 2 grid that looked like a broken table, and two of the scores (common collaborators, weighted BigCLAM) aren't part of step 2. The drop-down lists step 2's three scores in the catch curve's order (BigCLAM, Shows together, Both still working); BigCLAM is the default. A score set through the URL is added to the list so the drop-down always shows the current one.

### Step 3: Then what does predict a reunion?

- **Step 3, left side, clearer:** the question was asked twice ("Guess first: which pair is most likely…? … Which pair is most likely…?"); it is now one: "**Guess first:** take a pair who worked together in 1950–1959. Which kind of pair is most likely to share a show again in 1960–1969?". The answer no longer quotes raw BigCLAM averages (8.11 vs 3.66); it says BigCLAM scores pairs from big teams (9+) "more than twice as high" as pairs from small teams (2–3), with the wording computed from the ratio. A bold takeaway closes the step like steps 1 and 2: "**It's the pair, not the team:** people who keep working together keep working together; big one-off teams scatter."
- **Step 3 details: heatmap first, team-size chart rebuilt.** The heatmap ("Partnerships predict reunions") now opens the section, since it answers the guess on the left. The team-size pair of charts was unclear: raw BigCLAM scores (0–8) mean nothing to a visitor, the point (bars sloping opposite ways) was only in a small caption, the intro said "compare the two charts for each score" although the score drop-down now lives in step 2, and "team size" was defined only at the end. Now:
  - Heading states the finding: "BigCLAM is most sure about the pairs least likely to reunite". The old "It's the pair, not the team" heading and intro are gone (the left side's takeaway says it).
  - Always BigCLAM, whatever the step-2 drop-down says.
  - Left chart "How sure BigCLAM is ↗ / rises with team size": BigCLAM's average score relative to teams of 2–3 (1.0×, 1.3×, 1.5×, 2.2×), no y-axis. Right chart "Worked together again ↘ / falls with team size": 9.1%, 5.5%, 1.7%, 0.7% written on the bars. X-axis "people on the team".
  - Caption in plain words, numbers from the data: "Big teams look like tight communities to BigCLAM, so it is 2.2× as sure about pairs from teams of 9+ as about pairs from teams of 2–3. But only 0.7% of big-team pairs worked together again, against 9.1% of small-team pairs. A pair's team is the smallest show they shared in the 10 years; all 18 windows."
- **Step 3 heatmap: counts next to the percentages, new heading.** "15%" for teams of 6–8 with 2 shows together sounded high but is 6 of 40 pairs, so each square now shows the percentage with "k of n" underneath (e.g. "6 of 40", "67 of 1,117"); squares with fewer than 15 pairs show "few" and their counts. Cells are taller to fit two lines. Heading changed from "Partnerships predict reunions" to "What matters is the pair, not the crowd around them". The long caption was replaced by a short key: "Each square: the share of pairs who worked together again in the next 10 years, and how many of how many pairs that is. All 18 windows. Dashed squares: fewer than 15 pairs, too few to colour; "–": no pairs."
- **Step 3 heatmap: click a square to see its pairs; rows say "pairs of team 2–3" etc.** The rows used to say "team 2–3", which read as whole teams; each square counts pairs (two people whose smallest shared show in the window had that many creatives). Clicking a square outlines it and fills a box underneath, e.g. "Pairs of team 4–5, 3+ shows together: 41 pairs". The windows overlap, so the square's 74 counts are 41 different pairs; each pair is listed once with a mark per window ("1920–29 ✓", "1925–34 ✗"; ✓ = a show together again in the next 10 years). Pairs who came back at least once are listed first, then by first window; 25 are shown, with "show all". Clicking a pair opens both careers. The pick stays when the panel redraws and is cleared by "Start over". Example (team 4–5, 3+ shows): the Gershwins (1920–29 ✓, 1925–34 ✓, 1930–39 ✗, George died 1937), Comden & Green (✓ in all four windows), Kander & Ebb, Sondheim & Prince, Adler & Ross (1950–59 ✗, Ross died 1955).
- **Heatmap box order:** pairs who came back in the most windows come first (most ✓, then fewest ✗, then earliest). Team 4–5, 3+ shows now opens with Comden & Green (4 ✓), Green & Styne, Comden & Styne (3 ✓ each), Herbert & Dorothy Fields (3 ✓, 1 ✗), then Strouse & Adams, Kander & Ebb (2 ✓). The hint says "the pairs who came back most often are listed first".
- **Heatmap box: each person's role.** After each name, the roles they held on the shows the two shared in the pair's windows, most frequent first, up to two (composer, lyricist, book writer, director, choreographer), so the kind of partnership shows at a glance: "Betty Comden (lyricist, book writer) & Adolph Green (lyricist, book writer)", "Charles Strouse (composer) & Lee Adams (lyricist)". Possible credit quirks to check: Ira Gershwin shows as "book writer" in 1930–39, Joseph McCarthy as "composer" in 1915–24.
- **Heatmap box roles: a second role only if it covers at least half the pair's shared shows.** Showing the top two let a one-off credit look equal: Ira Gershwin read "lyricist, book writer" from one or two shows, Joseph McCarthy "lyricist, composer" from one. Now: George Gershwin (composer) & Ira Gershwin (lyricist), Harry Tierney (composer) & Joseph McCarthy (lyricist), Fred Ebb (lyricist) & John Kander (composer); Comden & Green still read "lyricist, book writer".
- **Heatmap key shortened; the pair list can be closed.** The key now reads: "Each square: the share of pairs who worked together again in the next 10 years, and the raw counts, over all 18 windows. "–": no pairs." (no note on dashed squares). The pair list under the heatmap has a "Close ✕" link in its header; it clears the picked square and brings back "Click a square to see who's in it."
- **Step 3 team-size chart → a table with a bar per measure.** Two bar charts side by side suggested a shared y-axis, although one is "× teams of 2–3" and the other a percentage. (A one-chart version with both lines measured against teams of 2–3 was tried and dropped.) Now a table: one row per team size (2–3, 4–5, 6–8, 9+) and two bar columns with their own headings, "How sure BigCLAM is ↗" (1.0×, 1.3×, 1.5×, 2.2×) and "Worked together again ↘" (9.1%, 5.5%, 1.7%, 0.7%); each column scales to its own maximum. Hovering a row gives its number of pairs. The caption is unchanged apart from "(1×)" after "teams of 2–3".
- **Team-size caption, plainer definition:** "A pair's team size is that of the smallest show they did together in those 10 years (who counts: composer, lyricist, book writer, director, choreographer). Pooled over all 18 ten-year windows, 1915–2009." (the years are computed from the windows). Why the smallest: it is where the two worked most closely; using the largest would push real partnerships (e.g. Rodgers & Hammerstein, whose smallest 1950–59 show is *Me and Juliet*) into the big-team rows.
- **Team-size table wording: "score", not "sure".** Heading: "BigCLAM gives higher scores to pairs from bigger teams, who are less likely to work together again" (was "BigCLAM is most sure about the pairs least likely to reunite", which didn't say sure of what). Column: "BigCLAM's score ↗". Caption: "…so it scores pairs from teams of 9+ 2.2× as high as pairs from teams of 2–3 (1×)."

### Step 4: What if BigCLAM knew how big each team was?

- **Step 4, left side, rewritten:**
  - Opens with the result in bold, like steps 1–3: "**Better: from a coin flip to 64 times out of 100.**"
  - Tied to step 3: "Step 3 showed that BigCLAM gives higher scores to pairs from bigger teams, who rarely work together again. So what if a big team counted for less?", then the weighting (duo = 1, 20-person revue = 1/19).
  - The bars (Weighted 64, BigCLAM 49, Shows together 62, Both still working 68) now come right after, with the step-2 hint "Over all 18 windows; the line marks 50, a coin flip."
  - Shares in words instead of "52% … (302 of 581) against 73%": "Fewer of its communities are just one show's team: about half of them, against three in four for plain BigCLAM." (words picked from the nearest of a quarter, a third, half, two in three, three in four, four in five).
  - The weighted communities graph moved into a closed box, "See the new communities (1950–1959)"; it is drawn when the box first opens and stays open across re-renders; "Start over" closes it.
  - Takeaway: "**Weighting fixes part of the problem:** it is as good as counting shows together, but still not as good as "both still working"." Then, in plain words for the "exploratory" tag: "Exploratory: we tried this after seeing the results above, so it's a lead to test, not a proven answer."
- **Step 4 intro, clearer weighting:** "So what if a big team counted for less?" was vague (counted in what?). Now: "**So we made big shows count for less.** BigCLAM finds communities from who worked with whom: every show links each pair on its team. Normally all those links weigh the same. In the weighted version, two people who did a show as a duo get a full link (1), while two people on a 20-person revue get only 1/19 of one. Big one-off teams stop looking like tight communities."
- **Step 4 details: "Every decade" with shading, and the team-size table with weighted BigCLAM.**
  - "AUC in every window" is now "Every decade", drawn like step 2's: values out of 100 with the 95% shading (Hanley–McNeil) for plain (grey) and weighted (red). Caption: "Right this many times out of 100, in each 10-year window. Weighted (red) beats plain BigCLAM (grey) in 17 of 18 windows and is above a coin flip in 16; plain is above it in 8. Shading: … Gold line: this window."
  - New: "Weighted BigCLAM's scores now fall with team size, like actual reunions", step 3's table with a column per score (`drawTeamSize(el, cols)`; the score columns share one scale, since both are "× teams of 2–3"). Team 2–3 / 4–5 / 6–8 / 9+: plain 1.0× / 1.3× / 1.5× / 2.2×, weighted 1.0× / 0.5× / 0.3× / 0.2×, worked together again 9.1% / 5.5% / 1.7% / 0.7%. This is the direct evidence the weighting fixed what step 3 found. Caption computed from the data.
- **Step 4 details: community card instead of the long table; "How the weighting works" box.**
  - The "Weighted communities" table (8 rows of names) is replaced by step 1's community card, "Who is in a weighted community?": it starts with the window's largest weighted community ("Example: community 0, the largest. Open "See the new communities" on the left, click the graph and hover over anyone to see theirs."), and hovering the step 4 graph fills it with that person's community (members, worked with, also in). `commCard()` takes which card to fill; `commColour()` gives the same colours as the graphs.
  - The formula line at the top ("A link from a show counts 1 ÷ (team size − 1)…") became a closed box, "How the weighting works": every show links each pair on its team, so a 20-person revue adds 190 equally strong links in plain BigCLAM; in the weighted version each person's links from one show add up to 1 (duo 1, team of 3 1/2 each, 20-person revue 1/19 each); everything else is the same; tried after seeing step 3, so a lead to test on new data.
- **Step 4: weighted community card removed (not interpretable).** Asked "what kind of communities does weighted BigCLAM find?" before keeping a way to browse them. Over all windows (581 weighted vs 919 plain communities): mean size 7.5 vs 5.1; 52% vs 73% are exactly one show's team; the share of member pairs who shared any show in the window is 0.75 vs 0.90 on average, and who shared 2+ shows 1.6% vs 3.7%. The ones that aren't one show's team are a well-known partnership plus a loose ring of people who worked with one of them once (1950–59: Styne/Comden/Green with 26 others over 27 shows, only 114 of 435 member pairs ever shared a show; Stein/Bock; Adler/Ross; Rodgers & Hammerstein with Lindsay & Crouse; 1980–89: Lloyd Webber; Sondheim/Lapine; Kander/Ebb). Most members never worked with each other, and weighted communities hold fewer repeat pairs than plain ones, so its better score comes from down-weighting big teams, not from finding meaningful groups. No clean plain-words description, so the "Who is in a weighted community?" card is gone; step 4's panel keeps "How the weighting works", "Every decade" and the team-size table. The left side's closed graph box stays for now (colours only).
- **Step 4, left: communities graph box removed; the "fewer one-show communities" line replaced.** Following the check above, the closed "See the new communities" box is gone (it only showed colours and invited the same question), and "Fewer of its communities are just one show's team: about half…" now reads: "The gain comes from making big teams count less, not from finding better groups: its scores now drop for pairs from bigger teams, just as real reunions do." (the team-size table in the details shows it).

### Checks for the report (not on the site)

- **Era check (for the report; not on the site).** Windows pooled into eras, AUC with a bootstrap range (300 resamples of pair rows; windows overlap, so the ranges are somewhat too narrow). Computed from `viz/data/models.json`:

  | Era (windows starting) | Pair rows | Reunited | BigCLAM | Both still working | Shows together | Weighted |
  |---|---|---|---|---|---|---|
  | 1915–1935 | 2,503 | 141 | 0.45 (0.39–0.51) | 0.69 (0.64–0.74) | 0.65 (0.60–0.69) | 0.62 (0.57–0.67) |
  | 1940–1965 | 3,617 | 169 | **0.57 (0.52–0.62)** | 0.69 (0.65–0.73) | 0.63 (0.59–0.66) | 0.67 (0.63–0.72) |
  | 1970–1985 | 2,535 | 53 | 0.45 (0.37–0.52) | 0.63 (0.57–0.70) | 0.61 (0.55–0.68) | 0.70 (0.63–0.77) |
  | 1990–2000 | 1,026 | 53 | **0.36 (0.29–0.46)** | 0.61 (0.56–0.67) | 0.52 (0.50–0.56) | 0.46 (0.38–0.56) |

  - **The "Golden Age bump" holds:** BigCLAM is above chance only for windows starting 1940–65, when the same teams made show after show.
  - **After 1990 it is below chance:** its range excludes 0.5, so high scores point to pairs who *don't* reunite, as the network splits into islands and nearly every pair did a single show (99%).
  - "Both still working" is above chance in every era.
  - Possible explanation, not tested: stable repeat teams in the 1940s–60s; revues with many writers early on; fragmentation after 1975 (see the islands insight). TODO: test it against the share of repeat pairs per window in `outputs/tables/network_fragmentation.csv`.
- **Checked, not added to the site:** BigCLAM's hits come from repeat pairs. Of its top 20 bets in every window (360 pairs), those who did 2+ shows together reunited 36% of the time, those who did 1 show 1.7% (below the 4.3% average). Within groups (right N times out of 100): 1 show together (96% of pairs) 40, worse than a coin flip; 2+ shows 63; 2+ shows and both busy (3+ shows each) 68, where counting shows together scores 72. BigCLAM's score correlates 0.46 with shows together. Useful for the report: BigCLAM adds nothing beyond counting shows, and points the wrong way for first-time pairs.

### Data TODOs

- **Credit errors confirmed by hand (Trang), not fixed in the data yet:** Ira Gershwin is listed as book writer on *Porgy and Bess* (1935; the libretto is DuBose Heyward's) and *Ziegfeld Follies of 1936* (sketches by David Freedman); Joseph McCarthy as composer on *Ziegfeld Follies of 1920* (he wrote lyrics). *The Firebrand of Florence* (1945, Ira as co-author of the book) is probably right. TODO: find which source gives these roles (Wikidata or infobox/prose parsing, steps 02/04) and fix them in the pipeline, then rerun 05 → 13.
- **Data TODO, team sizes can be undercounted:** team size counts only the credits we have. *Me and Juliet* (1953) has 2 (Rodgers, Hammerstein), but George Abbott directed and Robert Alton choreographed, so the real team was 4. Check how often directors/choreographers are missing from strict credits.

## 2026-12-05: Chance tab (Trang)

- **Same plan as Predict:** left = what we found, right = how we know.
- **No map; the old right panel is now the left column.** As on Predict, a story column covers the map (the map stays in the layout, invisible, so `stage.js` keeps sizing it; `mountStory()`/`unmountStory()` in `chance.js`). The column holds what was the right panel: "More than chance?", the pooled headline (4.3% vs 1.2%, 3.7× chance), the chart per window, "Teams of …", Shuffle careers and the list of teams with a reunion. The right panel shows "Details / How we know: coming next." until we design it.
- Map-only text removed: the dot legend became the list's key ("Teams with a reunion. Most unusual first. Gold: the team reunited more than chance…"), and "N have no known theatre and are not on the map" and "The map now shows this shuffled Broadway…" are gone. Shuffle careers still counts reunions in each shuffle and draws the tally.
- How-to line (`HOWTO.chance` in `main.js`): "hover the chart or map" → "hover the chart".

- **Left side is now a story of three questions, as on Predict** (no guess-first step; `storyHtml()`/`renderStory()` in `chance.js` replace the old panel fill):
  - **Title and intro:** "Do creative teams work together again more than chance?" / "Yes: about 4 times as often as if teams were dealt at random, in every decade since 1915. The three questions below show how we know, and which teams stand out." Then "3 questions · N opened".
  - **1. What if chance alone decided who works together?** "**Not luck: real Broadway brings 3.6× as many pairs back together.** 712 pairs worked together in 1950–1959, and 30 of them shared a show again in 1960–1969. If we shuffle who worked with whom (the same people, roles, team sizes and years, but random teammates), only about 8 do (4–13 in 95% of shuffles)." Then the Shuffle careers buttons, count and tally ("Back to real" removed: there is no map to switch back).
  - **2. Is that true in every decade?** "**Yes, in all 18 of 18 ten-year windows.** …4.3% of pairs work together again against 1.2% by chance." The chart (lines labelled "real" and "chance"), then "**And the gap keeps growing:** after 1970, people did fewer shows each, so chance alone would almost never bring two back together (0.4% or less), but real reunions kept happening: from about 2× chance in the windows before 1940 to about 13× from 1975 on." (First version said "as Broadway got bigger"; that was wrong, see below.)
  - **3. Which teams came back more than chance?** "**Mostly small teams.** Over all decades, 182 of the 210 teams that reunited more than chance (87%) had 5 or fewer people." plus the window's counts, the 1-in-20 caveat and the list of teams with a reunion (gold = above chance).
  - **Bridge:** "**Reunions aren't random. So who reunites?** Go to Predict →".
  - All numbers are computed from `h1.json`. "Teams of 1950–1959" as its own block is gone (its numbers are in steps 1 and 3).
- How-to line, matching Predict: "Open the questions on the left to see what we found. Move the timeline to change the decade."
- Right panel: still "Details / How we know: coming next."; to decide whether it needs details at all.

- **Text edits:** the intro's first sentence is bold ("**Yes: about 4 times as often as if teams were dealt at random, in every decade since 1915.**"); step 1 now ends "…only about 8 share a show again." (the 95% range moved to the details).
- **Why the chance rate falls (checked; corrects the first wording):** the pool of people did not grow; it stays at 153–299 people per window. What fell is how much they kept working: the average number of shows in the next 10 years of everyone who worked in a window (0 if they stopped) went from 1.10 (1915–24) and about 0.8 (1935–54) to 0.51 (1955–64) and 0.26–0.28 (1975–94), back to 0.37 (1995–2004); the share still working the next decade fell from about 30% to 16–19% in the 1970s–80s. The chance rate follows it (2.9% → 0.2%).
- **Details panel for steps 1 and 2** (as on Predict: start state "Details / Open a question on the left to see how we know."; only the open step's section shows; step 3 has none yet):
  - **Step 1, "What chance alone gives":** "In 1950–1959, real Broadway brought 30 pairs back together. Shuffled careers give about 8 on average, and between 4 and 13 in 95% of shuffles." Then "1,000 shuffled Broadways, 1950–1959", the tally of step 10's stored shuffles with the real number marked ("None reached the real 30."), and a closed box "How the shuffle works": kept (everyone's number of shows and roles; every show's year and team size), changed (who sits on which team; swaps only within a role), why that is fair (busy people stay busy, so their extra meetings are already in the chance number), counting (same reunion rule; 1,000 shuffles per window).
  - **Step 2, "Every decade":** "Why chance reunions became rare: people did fewer shows", a table for every other window: shows per person in the next 10 years (bar), by chance (bar), real (with × chance). Caption explains the measure and that the number of people stayed about the same. Closed box "How the grey band is made" (1,000 chance rates per window, middle 95%, dashed average; windows overlap by 5 years).

- **Step 1 details: "How the shuffle works" is no longer in a closed box;** it is a heading with the four paragraphs shown, since the panel has room.

- **Step 2 details table, clearer "real vs chance":** the "By chance" (bar) and "Real" (text) columns had no noun and looked different although they are the same measure. Now one column, "Pairs who worked together again", with two bars per window on one scale (shares of the window's pairs): gold = real, labelled "27 of 447"; grey = by chance, labelled "~13" (average of 1,000 shuffles). Percentages and × chance are in the row's tooltip. "Shows per person, next 10 years" stays on the left, as the reason the grey bar shrinks.
- **Step 2 details table, real/chance column removed:** it repeated the chart on the left. The table now shows only "Shows per person in the next 10 years" per window, with a short caption (people stayed about as many but kept working less; after 1970 about a quarter of a show each, so two random people almost never meet again).
- **Step 3 removed; the Chance tab is now two questions.** Step 3 ("Which teams came back more than chance?", the list of teams with a reunion per window) went. Reasons: (1) "who reunites" is Predict's question, and the small-teams finding belongs there; (2) its claim "182 of 210 above-chance teams had 5 or fewer people" mostly reflected that most teams are small (342 of 412 teams with a reunion, 83%); (3) each team is tested on its own, so about 1 in 20 pass by luck. Intro now says "The two questions below show how we know"; progress "2 questions"; the bridge to Predict follows step 2. For the record, share of teams with a reunion that beat chance, by team size: 2–3: 68/112 (61%), 4–5: 114/230 (50%), 6–8: 25/60 (42%), 9+: 3/10 (30%). h1.json only stores teams with at least one reunion.
- **"How the grey band is made" box removed** from the step 2 details. The band is the middle 95% of the 1,000 shuffles for each window (a 95% range of the chance distribution); this is now one sentence under the chart on the left: "The grey band holds the middle 95% of 1,000 shuffles (dashed line: their average), so a gold point above it beats chance."
- **Chance chart: no click-to-move-timeline.** Clicking a point used to move the timeline to that window (it only changed step 1's numbers, which is hidden while step 2 is open). Removed; hover still shows each window's numbers, and the caption says "hover for the numbers". The timeline slider is the one way to change the window.
- **Step 2 no longer follows the timeline.** Both step 2 visuals show every window, so the timeline only added highlights. Removed: the dashed "now" line and bigger dot on the chart, the gold marker on the grey band while shuffling, and the highlighted row in the details table (plus their CSS). The timeline still drives step 1.
- **Window line moved into step 1.** "Window: 1950–1959; move the timeline to change it." left the intro and is now a small note at the top of step 1, the only step that follows the timeline.

## 2026-12-05: Collaboration graph (Trang)

- **Collaboration graph: colour switch removed (no BigCLAM in the free-explore graph).** The "Colour: none / BigCLAM community" switch, its hint and the BigCLAM lookup in `graph.js` are gone; every dot has one colour, and an old `colour=comm` URL is ignored. BigCLAM now appears only in the Predict tab. The graph's how-to line now says "use the switch to show the last 10 years or everything so far" (it still mentioned size and colour switches); `viz/README.md` updated.
- **Vertical career timelines in the graph panel.** Clicking a line used to list both careers as two lists of titles (shared ones in bold), so overlaps, roles and gaps were hard to read. Now the panel shows one vertical timeline: years down the middle, each person's own shows on their side, and shared shows across both sides in gold with each person's role on their side. A note marks the first show together and each time they come back together after 5+ years apart (the same gap as Career and Cohort). One row per show, not a year scale, so long careers stay short. Clicking a person shows their career the same way, in one column, with roles and how many people from the ring were on each show, in the same style as the pair view (name header, a year line down the side). Shows after the timeline year are faded. The hover idea (highlight a shared show's team on the graph) was dropped: the ring only holds the current window's collaborators, so most rows would light up nothing. In `graph.js` (Ruby's file), marked "(Trang)"; Ruby's career timeline in `career.js` is untouched.
- **Data check noticed:** Oscar Hammerstein II is credited as director on *The Sound of Music* (1959); he wasn't (Vincent J. Donehue directed). To check with the other role errors (Ira Gershwin, Joseph McCarthy).
- **From a pair back to one person.** With a line selected, the two people at the centre couldn't be clicked, so there was no way back to one person except "clear". Now clicking either of them on the graph, or their name at the top of the side-by-side timeline, focuses on just that person.
- **Data check: "book writer" for lyricists.** In this dataset `book_writer` comes from Wikidata's "librettist" (P87) or the infobox "book"/"libretto" fields (`src/roles.py`). Tim Rice is a librettist on Wikidata for six shows. For the sung-through ones (Jesus Christ Superstar, Evita, Joseph, King David) that's fair: the lyrics are the whole script. For two it's wrong: Beauty and the Beast (book: Linda Woolverton) and Chess on Broadway (book: Richard Nelson). Wikidata lists Rice as librettist; the real book writers are in our credits too, from the infoboxes (correction: an earlier note here said they were missing). To fix with the other role errors (Ira Gershwin, Joseph McCarthy, Hammerstein as director of The Sound of Music).
- **Graph panel: Cohort & Career links removed; "clear" renamed.** "Open both careers on the map →" and "Open their career on the map →" are gone: the vertical timeline now shows how careers overlap, and the theatre map isn't what the graph is for (Cohort & Career is still in the top bar). "clear" is now "← Back to the full graph (or click empty space on the graph)"; it does the same as clicking empty space.
- **Tim Rice's wrong book-writer roles fixed in the views (not in the data).** New `ROLE_FIXES` in `viz/js/data.js` (Ruby's file, marked "(Trang)") drops `book_writer` from Rice on *Beauty and the Beast* (1994) and *Chess* (1988) when the data loads, the same way `JUNK_IDS` drops junk names. Every view now shows him as lyricist on those two. Roles don't decide who worked with whom, so the network, H1 and H3 numbers don't change. One small side effect: the Chance tab's live "Shuffle careers" swaps credits within the same set of roles, so Rice's two credits now swap with other lyricists' (the stored 1,000 shuffles come from the pipeline and are unchanged). `viz/data/credits.json` still has the roles until the pipeline is fixed and rerun.
- **Known credit errors listed in the README** ("Known limitations"), with the spot-check error rates, so the report can cite them in one place.

## 2026-12-07: Predict tab touch-ups (Trang)

- **Step 2 details, "Every decade": insights as bullets.** The caption under the chart read as a description; it is now four bullets with what the chart shows (counted from `models.json`), then one short line on how to read it:
  - "Both still active" beats BigCLAM in every window (68 vs 49 out of 100 over all of them).
  - It is better than a coin flip in 18 of 18 windows; BigCLAM only in 8, so BigCLAM's coin flip isn't one bad decade: it holds across the century.
  - Single ups and downs are mostly noise: each window has only 6 to 35 reunions, so the shading is wide.
- **"Both still working" renamed "Both still active"** everywhere on the Predict tab (score name, catch-curve legend, step 2 and 4 text, the "Every decade" chart label "both active"). Same score (`activity`: the smaller of the two people's show counts in the window); earlier WORKLOG entries keep the old name.

## 2026-12-07: Collaboration graph insights (Trang)

- **Checked "big bunch → small islands" against the credits (strict, per decade).** Shows per decade (64–111) and people per show (3.1–4.4) stayed about the same; the number of people per window too (145–302). What fell is **shows per person per decade**: 1.8–2.0 in the 1910s–20s, 1.55 in the 1950s, 1.15–1.23 in the 1980s–2000s, 1.33 in the 2010s; people with 3+ shows in a window fell from about 20% to 2–5%. So the network broke apart because the regulars who linked teams disappeared, not because Broadway shrank. Not a straight decline: big bunch 75–84% to the mid-1960s, 10–22% in 1980–2009, back to 38–61% in 2005–2019, 24% in 2015–24 (that window is incomplete).
- **Why the 2010s rebound:** with writers only (composers, lyricists, book writers) the big bunch stays an island pattern (2000–09: 6%, 2010–19: 13%, 2015–24: 8%), against 61% with everyone in 2010–19. The bridges are busy directors and choreographers who stage many writing teams' shows: Casey Nicholaw, Christopher Gattelli, Sergio Trujillo (5 shows each in 2010–19), Alex Timbers. Part of the jump is likely data: shows with a director or choreographer in our credits rise from 58% (2000–09) to 79% (2010–19), so older windows miss bridges. The 1950s regulars were writers too (writers-only bunch 54%): Abe Burrows, Jule Styne, Comden & Green.
- **One story for the report and presentation:** Broadway went from a company of regulars to one-off project teams. This explains the islands (graph), why chance reunions vanished while real ones stayed 13× chance after 1975 (Chance; the shuffle keeps everyone's number of shows), and why "both busy" is the best predictor of who reunites (Predict).
- **Graph panel, under the big-bunch chart:** two insight bullets (crowd → islands, with the partial reconnection after 2005 through a few busy directors and choreographers; why: people stopped doing many shows each) and, set apart in a dashed box, a call to action: a "▶ Play from 1940" button (jumps the timeline to 1940 and starts Play) "and watch the crowd break into islands." The old prompt "Play from 1940 to 2010: what happens to the big bunch?" is gone.
- **Graph legend spelled out.** Each entry now says what it is and which years it counts: "**Dot: a person** (composer, lyricist, book writer, director or choreographer). Bigger = more shows in 1950–1959." / "**Line: two people who worked on the same show** in 1950–1959. Thicker = more shows together in 1950–1959." / "**Gold line:** they had done 2+ shows together by 1959, counting earlier years too." (the gold rule already counted their whole careers up to the year, unlike thickness; now it says so) / first Broadway credit in 1959 / the 8 people with the most shows in 1950–1959. With "everything" on, "in 1950–1959" reads "up to 1959".
- **Years switch relabelled:** "last 10 years / everything so far" is now "1950–1959 only / everything up to 1959", following the timeline year. The tab's how-to line and `viz/README.md` say the same.
- **Graph panel: the window in numbers.** The big-bunch line now reads e.g. "**1950–1959:** 82 shows · 233 people · **1.55 shows each** · **78%** in one big bunch" (1980–1989: 86 shows · 254 people · 1.19 shows each · 13%), so visitors see shows and people barely move while shows each and the bunch fall together. The small chart has a second, dashed line for shows each (right-hand scale, `--cat-2`), with the key in its caption. Bullet 2 now says why more precisely: "Broadway made about as many shows and teams didn't shrink, but the work was spread over more different people, so each did fewer shows…" (1920s: 111 shows, 201 people; 2010s: 110 shows, 303 people).
- **Checked against published research (for the report):**
  - Guimerà, Uzzi, Spiro & Amaral (2005), *Science* 308: 697–702: Broadway's network 1940–1985 has 70% of people in its largest connected piece (Table 1; our windows in those years: 50–84%), and it sits "very close to the 'tipping' line" where the connected crowd appears, so fewer returning people (incumbents) can break it into islands, which is our mechanism. Their teams (about 7 people) count more roles than our five, so team sizes don't compare directly.
  - Uzzi & Spiro (2005), *American Journal of Sociology* 111(2): Broadway's small-world measure Q fell from the 1950s to the early 1970s; they link this to Hollywood and television, which made it "less likely for the same creative artists to work on multiple shows". That matches our mechanism (fewer shows each → less connected). **Disagreement:** they find Q recovering in the 1980s (Times Square revival), while our big bunch collapses in 1980–89. Different measures and data: Q is small-worldness, not the largest piece; they count more roles (producers, ~500 active artists a year) and keep ties for 7 years after a person's last show, so their giant component stays above 94%. Say so in the report instead of claiming they agree.
  - New musicals per season (Ken Davenport's counts, rough): 14.9 (1940s), 11.6 (1950s), 14.6 (1960s), 13.6 (1970s), 10.1 (1980s), 7.5 (1990s), 9.3 (2000s). Same shape as our shows per decade (high 1960s, low 1990s), so "about as many shows" holds only roughly: the 1990s were lower.
- **Window numbers moved onto the graph; dashed line removed.** The line "2012–2021: 96 shows · 268 people · 1.28 shows each" is now a small box in the graph's upper-left corner (`.g-stats`, follows the timeline and the Years switch), not in the panel. The panel's big-bunch sentence is back to "59% of these people are in one big bunch: …", and the small chart again shows only the big bunch (the dashed "shows each" line and its right-hand scale are gone).
- **Predict step 3 takeaway reworded (2026-12-07):** "people who keep working together keep working together" → "the best sign of another show together is a history of shows together; big one-off teams scatter."
- **"Both still active" renamed "Both busy" (2026-12-07, Predict).** Everywhere in `predict.js`: step 2 list, bar and catch-chart labels, step 4, the Every decade bullets and chart label. Step 2 now says what it counts: "bet on the pair whose less busy person did more shows (with anyone) in these 10 years", and the bar tooltip reads "How many shows the less busy of the two did in the window, with anyone. High only if both are busy."
- **Collaboration graph opens at 1940 (2026-12-07).** When the tab is opened without a year in the link (e.g. from the tab bar the first time), the timeline jumps to 1940, where "▶ Play from 1940" starts. Links with `?year=` and returning to the tab keep their year.
- **Collaboration graph spread out; dragged dots stay put (2026-12-07).** Layout forces in `graph.js`: links 34 → 42 px and strength 0.6 → 0.35, push −45 → −85 (reach 260 → 400), centring 0.05 → 0.07 so the islands still fit the box. A dragged dot now stays where it is dropped (it used to spring back), so a dense cluster can be pulled apart one dot at a time; all pins are released when the year changes. The "Why" bullet no longer says "about as many shows": "Broadway made only a few more shows … but the number of people grew much faster (1940s: 77 shows, 180 people; 1980s: 86 shows, 254 people)".

## 2026-12-13: Why BigCLAM fails at H3: team size (Trang)

- **New `scripts/19_h3_team_size.py`** (reads step 15's `pair_scores.parquet` and the credits; run after 15). For every pair it finds the team size of their shared training-window show (the largest, for the ~5% who shared several) and writes `outputs/tables/h3_team_size.csv` (reunion rate and median BigCLAM score per team-size bin), `outputs/tables/h3_bigclam_deciles.csv` (reunion rate, share with 2+ shows together and median team size per BigCLAM score decile) and `outputs/tables/h3_team_size.md`, both modes. No change to any other output.
- **Result (strict, pooled over the 18 windows):** bigger teams get higher BigCLAM scores but reunite less. Teams of 2–3: 1,136 pairs, 6.4% reunite, median score 2.4; 4–5: 5.3%, 4.6; 6–7: 3.0%, 5.7; 8–9: 3.8%, 5.6; 10+: 1,022 pairs, 1.0% reunite, median score 6.6. 73% of BigCLAM's 919 communities lie within one show's team (weighted BigCLAM: 52% of 581). The top score decile still reunites at 9.2% (a quarter of it shared 2+ shows, which shows together already captures); deciles 4–9 are 1.8–4.3%, at or below the 4.3% base rate. This is the "why" for the paper's section 5 (BigCLAM AUC 0.49, 0.40 for one-show pairs).

## 2026-12-14: Paper figures script (Trang)

- **New `scripts/20_paper_figures.py`** draws the two data figures of the final paper into `outputs/figures/`: `chance.pdf` (Fig. 3: real reunion rate per window against the shuffled average and 95% range, from `h1_by_window.csv`, strict, all pair types) and `islands_col.pdf` (Fig. 4: the 1950–1959 and 1980–1989 networks with the largest connected group in dark, and the largest-group share for every window from `network_fragmentation.csv`). Credits and names come from `viz/data/credits.json` and `people.json` (strict, junk names dropped as in step 18), so it runs without the pipeline data. Times New Roman with embedded TrueType fonts, to match the IEEE VGTC template. Asserts stop it if the numbers quoted in the paper change (all 18 windows above their range, lowest window 1.7% in 1995; 78% vs 13%, 49 groups, Abe Burrows 9 shows).
- **The network layout is seeded and the drawing order sorted**, so every run draws the same picture (Python's set order changes between runs, which had moved the dots). The PDFs are committed; the PNG previews stay ignored. The README points to the script.
