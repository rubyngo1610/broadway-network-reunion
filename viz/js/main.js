// Entry point: load the data once, build the one shared map (the stage), then switch modes as the
// URL hash changes. Hashes look like "#shows?year=1927" or "#career?p=Q269094". The map is never
// rebuilt: changing the hash only changes the mode, so zoom and year carry over.
// "#data" is the developer data check, shown in place of the stage.
import { loadData } from "./data.js";
import { createStage } from "./stage.js";
import { showsMode } from "./modes/shows.js";
import { cohortCareerMode } from "./modes/cohortCareer.js";
import { chanceMode } from "./modes/chance.js";
import { predictMode } from "./modes/predict.js";
import { graphMode } from "./modes/graph.js";   // Collaboration graph tab (prototype)
import { renderDataCheck } from "./views/dataCheck.js";

// Tab order and groups (Trang, 2026-12-01): free exploration first (Shows, Cohort & Career,
// Collaboration graph), then the guided findings (Chance = H1, Predict = H3). The tab bar
// (stage.js) shows each group under its label.
const inGroup = (group, ...modes) => modes.map(m => Object.assign(m, { group }));
const MODES = [
  ...inGroup("Explore",
    showsMode(),
    cohortCareerMode(),   // cohort map and career map side by side; click a cohort member to follow them
    graphMode()),         // Collaboration graph tab (prototype): people linked by shared shows, no map
  ...inGroup("Findings",
    chanceMode(),
    predictMode()),
];
// One line per tab, shown above the timeline: how to interact with it (stage.js, ".mode-howto").
// {play} is drawn as a small copy of the Play button.
const HOWTO = {
  shows: "Drag the year slider or press {play} to watch each year's new musicals open. Hover a theatre to see its shows.",
  cohort: "Pick a cohort year, then press {play} to watch its teams scatter. Click up to 4 people on the left map to compare their careers on the right; click someone again to remove them.",
  // graph: only the Years switch is left (Trang: size and colour switches removed)
  graph: "Each dot is a person, each line a shared show. Press {play} to watch the network change; click a person to focus on them, drag dots to rearrange, and use the switch to show only this 10-year window or everything up to the timeline year.",
  // Chance: no map; a story of two questions, as on Predict (Trang)
  chance: "Open the questions on the left to see what we found. Move the timeline to change the decade.",
  // Findings tabs (Trang): left = what we found, right = how we know
  predict: "Open the questions on the left to see what we found. The panel on the right shows how we know. Move the timeline to change the decade.",
};
for (const m of MODES) m.howto ??= HOWTO[m.id] || "";

// old page names still work
const ALIASES = { showmap: "shows", trajectory: "cohort", career: "cohort" };

const stageEl = document.getElementById("stage");
const dataEl = document.getElementById("data-view");
let db = null, stage = null;

function parseHash() {
  const [raw, query = ""] = location.hash.replace(/^#/, "").split("?");
  return { name: ALIASES[raw] || raw, params: new URLSearchParams(query) };
}

function route() {
  const { name, params } = parseHash();
  if (name === "data") {
    stageEl.hidden = true;
    dataEl.hidden = false;
    dataEl.innerHTML = `<p><a href="#${stage?.mode || "shows"}">← Back to the map</a></p><div></div>`;
    renderDataCheck(dataEl.lastElementChild, db, params);
    return;
  }
  dataEl.hidden = true;
  stageEl.hidden = false;
  if (!stage) stage = createStage(stageEl, db, MODES);  // built once, while visible, so its width is known
  stage.go(name, params);
}

async function start() {
  try {
    db = await loadData();
  } catch (err) {
    stageEl.innerHTML = `<p class="error">${err.message}. Serve this folder over HTTP (see viz/README.md); opening index.html directly from disk does not work.</p>`;
    return;
  }
  document.getElementById("meta-line").textContent = `Data exported ${db.meta.generated}`;
  window.addEventListener("hashchange", route);
  window.db = db;  // handy in the browser console while developing
  route();
}

start();
