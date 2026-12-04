// Cohort mode: everyone on a show that opened in the cohort year is a dot, clustered at that
// show's theatre. Playing the timeline moves each dot to the theatre of the person's latest show,
// so teams scatter; when two people from the same starting team work together again, both dots
// get a gold halo (a reunion). Dots are coloured by starting show. (Communities are in Predict.)
//
// cohortMode({ onPick }): with onPick, clicking a dot calls onPick(personId) instead of opening the
// Career tab (the split Cohort & Career view draws the career next to the cohort).
//
// URL: #cohort?from=1943&year=1950
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { esc, showTooltip, hideTooltip } from "../tooltip.js";

const NETWORK = "strict";
const SLOTS = 7;          // categorical colours (css --cat-1..7); the rest are grey "other"
const DOT_R = 4;
const SPACING = 6.5;      // sunflower layout spacing around a theatre (screen px)
const IDLE_YEARS = 10;    // no new show for this long: the dot fades
const DEFAULT_FROM = 1943;
const REUNION_GAP = 5;    // same rule as Career mode: starting teammates back together after 5+ years apart

function buildCohort(db, from) {
  // the starting teams: shows that opened in `from`, largest team first
  const teams = d3.groups(db.credits.filter(c => c[NETWORK] && c.year === from), c => c.show)
    .map(([show, cs]) => ({ show, showObj: db.showById.get(show), theatre: db.theatreOf(show), people: [...new Set(cs.map(c => c.person))] }))
    .sort((a, b) => b.people.length - a.people.length || d3.ascending(a.showObj?.title, b.showObj?.title));
  teams.forEach((t, i) => { t.slot = i < SLOTS ? i : null; });

  const members = new Map();
  for (const t of teams) for (const p of t.people) {
    if (!members.has(p)) members.set(p, { id: p, person: db.personById.get(p), team: t, teams: [t], career: db.career(p, NETWORK) });
    else members.get(p).teams.push(t);
  }
  const mates = new Set();   // "a|b" for pairs who shared a starting show
  for (const t of teams) for (const a of t.people) for (const b of t.people) if (a < b) mates.add(`${a}|${b}`);

  // later shows with 2+ cohort members. For starting teammates on the show: a reunion if they had
  // been apart REUNION_GAP+ years, else they are still together; anyone else is a new pairing.
  const lastTogether = new Map([...mates].map(k => [k, from]));
  const later = d3.groups(db.credits.filter(c => c[NETWORK] && c.year > from && members.has(c.person)), c => c.show)
    .map(([show, cs]) => ({ show, year: cs[0].year, people: [...new Set(cs.map(c => c.person))].sort() }))
    .filter(e => e.people.length > 1);
  const events = [];
  // classify a year at a time, then record who worked together that year (a pair on two shows in
  // one year is compared with their last year together before it)
  for (const [, list] of d3.groups(later, e => e.year).sort((a, b) => a[0] - b[0])) {
    const seen = [];
    for (const e of list) {
      const reunited = new Set(), still = new Set();
      for (const a of e.people) for (const b of e.people) {
        const k = `${a}|${b}`;
        if (a >= b || !mates.has(k)) continue;
        (e.year - lastTogether.get(k) >= REUNION_GAP ? reunited : still).add(a).add(b);
        seen.push(k);
      }
      events.push({ ...e, showObj: db.showById.get(e.show), theatre: db.theatreOf(e.show), reunited: [...reunited], still: [...still],
        reunion: reunited.size > 0, kind: reunited.size ? "reunion" : still.size ? "still together" : "new pairing" });
    }
    for (const k of seen) lastTogether.set(k, list[0].year);
  }
  events.sort((a, b) => a.year - b.year || b.reunion - a.reunion);
  const reunionShows = new Set(events.filter(e => e.reunion).map(e => e.show));
  const end = d3.max([...members.values()], m => d3.max(m.career, c => c.year)) ?? from;
  return { from, teams, members: [...members.values()], events, reunionShows, end };
}

export function cohortMode({ onPick = null, endAtLeast = null } = {}) {
  const MAX_PICK = 4;   // as many as the career side can show
  // endAtLeast(): a later year the timeline must reach (Cohort & Career: the end of the careers shown)
  const endOf = () => Math.max(from, cohort.end, endAtLeast?.() ?? 0);
  let root = null, pen = null, labelG = null, offZoom = null, ctxRef = null;
  let cohort = null, from = null, year = null, focus = null;
  // coming back from a career: the person clicked, and the map zoom and panel scroll when we left
  // picked: the people shown on the career side (in its order); pickSlots: id -> their career colour slot
  let picked = [], pickSlots = new Map(), saved = null;
  /** The picked people and the cohort members they shared a later show with. */
  const pickedGroup = () => {
    if (!picked.length || !cohort) return null;
    const ids = new Set(picked);
    for (const e of cohort.events) if (e.people.some(id => picked.includes(id))) e.people.forEach(id => ids.add(id));
    return ids;
  };
  let seats = new Map();   // member id -> { key: theatre id or "pen", i: seat number in that theatre's sunflower }

  // --- state at a year --------------------------------------------------------------------------

  /** The member's latest show by year y (preferring a reunion show, then one with a known theatre). */
  function lastShow(m, y) {
    const done = m.career.filter(c => c.year <= y);
    if (!done.length) return null;
    const ly = done[done.length - 1].year;
    const same = done.filter(c => c.year === ly);
    return same.find(c => cohort.reunionShows.has(c.show)) ?? same.find(c => ctxRef.db.theatreOf(c.show)) ?? same[0];
  }

  function statusAt(m, y) {
    const c = lastShow(m, y);
    const theatre = c ? ctxRef.db.theatreOf(c.show) : null;
    const died = m.person?.died;
    const faded = !c || y - c.year > IDLE_YEARS || (died != null && died < y);
    return { credit: c, theatre, working: c?.year === y, faded };
  }

  const colourSlot = m => m.team.slot;

  // --- map --------------------------------------------------------------------------------------

  /** Seats are sticky: a member keeps their seat while their theatre stays the same, so a dot only
   *  moves when that person's latest show (and so their theatre) changes. Newcomers take the lowest
   *  free seat; seats of people who left are freed. (Fading or recolouring never moves a dot.) */
  function assignSeats() {
    const keyOf = m => m.st.theatre?.id ?? "pen";
    const taken = new Map();   // key -> Set of seat numbers
    const newcomers = [];
    for (const m of cohort.members) {
      const old = seats.get(m.id), key = keyOf(m);
      if (old && old.key === key) {
        if (!taken.has(key)) taken.set(key, new Set());
        taken.get(key).add(old.i);
      } else newcomers.push(m);
    }
    newcomers.sort((a, b) => ((colourSlot(a) ?? 99) - (colourSlot(b) ?? 99)) || d3.ascending(a.id, b.id));
    for (const m of newcomers) {
      const key = keyOf(m);
      if (!taken.has(key)) taken.set(key, new Set());
      const used = taken.get(key);
      let i = 0;
      while (used.has(i)) i++;
      used.add(i);
      seats.set(m.id, { key, i });
    }
  }

  /** Screen positions: dots sharing a theatre are laid out in a sunflower around it. */
  function positions() {
    const { map } = ctxRef;
    const pos = new Map();
    for (const m of cohort.members) {
      const { key, i } = seats.get(m.id);
      if (key === "pen") { pos.set(m.id, [26 + (i % 12) * 10, map.height - 62 - Math.floor(i / 12) * 10]); continue; }
      const [x, y] = map.xy(m.st.theatre.lat, m.st.theatre.lon);
      const r = SPACING * Math.sqrt(i), a = i * 2.39996;   // golden angle
      pos.set(m.id, [x + r * Math.cos(a), y + r * Math.sin(a)]);
    }
    return pos;
  }

  function place(animate = false) {
    if (!root || !cohort) return;
    const pos = positions();
    const sel = root.selectAll("circle.cdot");
    const target = animate ? sel.transition("move").duration(550).ease(d3.easeCubicInOut) : sel;
    target.attr("cx", m => pos.get(m.id)[0]).attr("cy", m => pos.get(m.id)[1]);
    const halo = root.selectAll("circle.chalo");
    (animate ? halo.transition("move").duration(550).ease(d3.easeCubicInOut) : halo)
      .attr("cx", m => pos.get(m.id)[0]).attr("cy", m => pos.get(m.id)[1]);
    const inPen = d3.max(cohort.members.filter(m => !m.st.theatre), m => seats.get(m.id).i + 1) ?? 0;
    pen.attr("display", inPen ? null : "none")
      .select("text").attr("x", 21).attr("y", ctxRef.map.height - 74 - Math.floor((inPen - 1) / 12) * 10);
    placeLabels();
  }

  function placeLabels() {
    labelG.selectAll("text").attr("x", d => ctxRef.map.xy(d.theatre.lat, d.theatre.lon)[0])
      .attr("y", d => ctxRef.map.xy(d.theatre.lat, d.theatre.lon)[1] - 14);
  }

  function update(y, animate = true) {
    year = y;
    for (const m of cohort.members) m.st = statusAt(m, y);
    assignSeats();
    const group = pickedGroup();
    const nowReunited = new Set(cohort.events.filter(e => e.year === y && e.reunion).flatMap(e => e.reunited));
    root.selectAll("circle.cdot")
      .attr("class", m => `cdot ${slotClass(m)}${m.st.working ? " working" : ""}${m.st.faded ? " faded" : ""}${
        (focus ? !focus(m) : group && !group.has(m.id)) ? " dim" : ""}${picked.includes(m.id) ? ` picked s${pickSlots.get(m.id) ?? 0}` : ""}`);
    root.selectAll("circle.cdot").filter(m => picked.includes(m.id)).raise();
    root.selectAll("circle.chalo").classed("on", m => nowReunited.has(m.id));
    // labels: the starting shows in the cohort year, reunion shows afterwards
    const labels = y === from
      ? cohort.teams.filter(t => t.theatre).map(t => ({ key: t.show, theatre: t.theatre, text: t.showObj?.title ?? "", kind: "start" }))
      : cohort.events.filter(e => e.year === y && e.reunion && e.theatre).map(e => ({ key: e.show, theatre: e.theatre, text: `Reunion: ${e.showObj?.title ?? ""}`, kind: "reunion" }));
    labelG.selectAll("text").data(labels, d => d.key).join("text")
      .attr("class", d => `cohort-label ${d.kind}`).attr("text-anchor", "middle").text(d => d.text);
    place(animate);
    updatePanelYear();
  }

  const slotClass = m => { const s = colourSlot(m); return s == null ? "kother" : `k${s}`; };

  function tipHtml(m) {
    const c = m.st.credit, s = c && ctxRef.db.showById.get(c.show);
    return `<div class="t-title">${esc(m.person?.name ?? m.id)}</div>
      <div class="t-sub">started on <em>${esc(m.team.showObj?.title)}</em> (${from})</div>
      ${c && c.year > from ? `<div>${c.year === year ? "now" : `last, ${c.year}`}: <em>${esc(s?.title)}</em>${m.st.theatre ? ` · ${esc(m.st.theatre.name)}` : ""}</div>` : ""}
      ${m.st.faded ? `<div class="t-sub">${m.person?.died != null && m.person.died < year ? `died ${m.person.died}` : `no new show since ${c?.year ?? from}`}</div>` : ""}`;
  }

  // --- panel ------------------------------------------------------------------------------------

  function legendRows() {
    const rows = cohort.teams.filter(t => t.slot != null).map(t => `<li data-key="s${t.show}"><span class="swatch k${t.slot}"></span><div><strong>${esc(t.showObj?.title)}</strong>
      <span class="roles">${t.people.length} people</span><div class="where">${t.theatre ? esc(t.theatre.name) : "theatre unknown"}</div></div></li>`);
    const others = cohort.teams.filter(t => t.slot == null);
    if (others.length) rows.push(`<li data-key="sother"><span class="swatch kother"></span><div>${others.length} other show${others.length === 1 ? "" : "s"}
      <span class="roles">${d3.sum(others, t => t.people.length)} people</span><div class="where">${others.map(t => esc(t.showObj?.title)).join(", ")}</div></div></li>`);
    return `<ul class="cohort-legend">${rows.join("")}</ul>`;
  }

  /** The people picked on the map (shown on the career side): who each worked with again. */
  function pickedBlock() {
    const ms = picked.map(id => cohort.members.find(x => x.id === id)).filter(Boolean);
    if (!ms.length) return "";
    const nameOf = id => ctxRef.db.personById.get(id)?.name ?? id;
    const one = m => {
      const mine = cohort.events.filter(e => e.people.includes(m.id));
      return `<div class="picked-person s${pickSlots.get(m.id) ?? 0}">
        <div class="picked-head"><span><svg class="chip-line" width="18" height="6" aria-hidden="true"><line x1="1" y1="3" x2="17" y2="3"></line></svg>
          <strong>${esc(m.person?.name ?? m.id)}</strong> · started on <em>${esc(m.team.showObj?.title)}</em></span>
          ${onPick ? `<button type="button" class="link-btn unpick" data-id="${m.id}" aria-label="Remove ${esc(m.person?.name ?? m.id)}">×</button>`
            : `<a href="#career?p=${m.id}">career</a>`}</div>
        ${mine.length ? `<ol class="event-list">${mine.map(e => `<li data-year="${e.year}" class="${e.reunion ? "reunion" : ""}">
            <span class="yr">${e.year}</span>
            <div><strong>${esc(e.showObj?.title ?? e.show)}</strong> <span class="roles">${e.reunited.includes(m.id) ? "reunion" : e.still.includes(m.id) ? "still together" : "new pairing"}</span>
              <div class="where">with ${e.people.filter(id => id !== m.id).map(id => esc(nameOf(id))).join(", ")}</div></div></li>`).join("")}</ol>`
          : `<p class="hint">Never on a later show with another member of this cohort.</p>`}
      </div>`;
    };
    return `<div class="picked-box">
      ${ms.map(one).join("")}
      <p class="hint">On the map: the people picked (ringed in their career colour) and the cohort members they worked with again; the rest are dimmed.
        ${onPick ? `Click up to ${MAX_PICK} people; click again to remove. <button type="button" class="link-btn clear">clear all</button>` : ""}</p>
    </div>`;
  }

  /** The box on the cohort map: where the cohort is this year, and what the dot styles mean. */
  function mapKey() {
    const wrap = ctxRef.map.svg.node().closest(".map-wrap");
    let box = wrap.querySelector(".cohort-key");
    if (!box) {
      box = Object.assign(document.createElement("div"), { className: "cohort-key" });
      box.innerHTML = `<p class="cohort-now"></p>
        <div class="legend">
          <span title="has a show opening this year"><span class="key dot-working"></span>opening</span>
          <span title="no show this year: at the theatre of their latest show"><span class="key dot-idle"></span>at latest theatre</span>
          <span><span class="key dot-halo"></span>reunion this year after ${REUNION_GAP}+ years apart</span>
        </div>`;
      wrap.append(box);
    }
    return box;
  }

  function fillPanel() {
    const { db, panel } = ctxRef;
    const nameOf = id => db.personById.get(id)?.name ?? id;
    const nRe = cohort.events.filter(e => e.reunion).length;
    panel.innerHTML = `
      <h2>Shows that opened in ${from}: ${cohort.teams.length} show${cohort.teams.length === 1 ? "" : "s"}</h2>
      <div class="cohort-controls">
        <label>Cohort year
          <button type="button" class="btn step" data-step="-1" aria-label="Previous year">◀</button>
          <input type="number" class="from" min="${ctxRef.years[0]}" max="${ctxRef.years[1]}" value="${from}">
          <button type="button" class="btn step" data-step="1" aria-label="Next year">▶</button>
        </label>
      </div>
      ${pickedBlock()}
      ${legendRows()}
      <h3 class="list-title">Working together again (${nRe} reunion${nRe === 1 ? "" : "s"})</h3>
      <ol class="event-list">
        ${cohort.events.map(e => `<li data-year="${e.year}" class="${e.reunion ? "reunion" : ""}${e.people.some(id => picked.includes(id)) ? " picked" : ""}">
          <span class="yr">${e.year}</span>
          <div><strong>${esc(e.showObj?.title ?? e.show)}</strong> <span class="roles">${e.kind}</span>
            <div class="where">${e.people.map(id => `${e.reunited.includes(id) ? "<b>" : ""}${esc(nameOf(id))}${e.reunited.includes(id) ? "</b>" : ""}`).join(", ")}</div>
          </div></li>`).join("") || `<li class="none">No two members of this cohort worked together again in our data.</li>`}
      </ol>`;

    const goFrom = f => { location.hash = `#cohort?from=${f}`; };
    panel.querySelectorAll("button.step").forEach(b => b.addEventListener("click", () => goFrom(from + +b.dataset.step)));
    panel.querySelector("input.from").addEventListener("change", ev => { if (+ev.target.value) goFrom(+ev.target.value); });
    panel.querySelectorAll(".event-list li[data-year]").forEach(li => li.addEventListener("click", () => ctxRef.setYear(+li.dataset.year)));
    panel.querySelector(".picked-box .clear")?.addEventListener("click", () => onPick ? onPick(null) : (picked = [], fillPanel(), update(year, false)));
    panel.querySelectorAll(".picked-box .unpick").forEach(b => b.addEventListener("click", () => onPick(b.dataset.id)));
    panel.querySelectorAll(".picked-box li[data-year]").forEach(li => li.addEventListener("click", () => ctxRef.setYear(+li.dataset.year)));
    panel.querySelectorAll(".cohort-legend li").forEach(li => {
      const key = li.dataset.key;
      const test = key === "sother" ? m => colourSlot(m) == null : m => m.teams.some(t => t.show === key.slice(1));
      li.addEventListener("pointerenter", () => { focus = test; update(year, false); });
      li.addEventListener("pointerleave", () => { focus = null; update(year, false); });
    });
  }

  function updatePanelYear() {
    const panel = ctxRef.panel;
    const working = cohort.members.filter(m => m.st.working).length;
    const scattered = new Set(cohort.members.filter(m => !m.st.faded && m.st.theatre).map(m => m.st.theatre.id)).size;
    const reunionsSoFar = cohort.events.filter(e => e.reunion && e.year <= year).length;
    const now = mapKey().querySelector(".cohort-now");
    if (now) now.innerHTML = year === from
      ? `In <strong>${year}</strong>: ${cohort.members.length} people at ${new Set(cohort.teams.filter(t => t.theatre).map(t => t.theatre.id)).size} theatres.`
      : `In <strong>${year}</strong>: ${working} of ${cohort.members.length} from ${from} with a show opening · ${scattered} theatre${scattered === 1 ? "" : "s"} active · ${reunionsSoFar} reunion${reunionsSoFar === 1 ? "" : "s"} so far.`;
    panel.querySelectorAll(".event-list li[data-year]").forEach(li => {
      li.classList.toggle("future", +li.dataset.year > year);
      li.classList.toggle("current", +li.dataset.year === year);
    });
  }

  // --- building ---------------------------------------------------------------------------------

  /** Click on a dot: ring that person and their later partners, then show their career
   *  (next to the cohort with onPick, else in the Career tab). */
  function pick(id) {
    if (!onPick) { picked = [id]; location.hash = `#career?p=${id}`; return; }
    onPick(id);   // the split view adds or removes them on the career side, then calls setPicked
  }

  function build(ctx, { yearFromUrl, restore = false } = {}) {
    cohort = buildCohort(ctx.db, from);
    seats = new Map();
    root.selectAll("*").remove();
    labelG.selectAll("*").remove();
    root.selectAll("circle.chalo").data(cohort.members, m => m.id).join("circle").attr("class", "chalo").attr("r", DOT_R + 4);
    root.selectAll("circle.cdot").data(cohort.members, m => m.id).join("circle").attr("class", "cdot").attr("r", DOT_R)
      .on("pointermove", (ev, m) => showTooltip(ev, tipHtml(m)))
      .on("pointerleave", hideTooltip)
      .on("click", (ev, m) => pick(m.id));
    fillPanel();
    ctx.setRange([from, endOf()]);
    const y = yearFromUrl && yearFromUrl >= from && yearFromUrl <= endOf() ? yearFromUrl : from;
    for (const m of cohort.members) m.st = statusAt(m, y);
    // start every dot at its starting theatre, then zoom to the cohort
    update(y, false);
    ctx.setYear(y);
    if (restore && saved) {   // back from a career: same zoom and panel scroll as when we left
      ctx.map.restore(saved.transform);
      ctx.panel.scrollTop = saved.scroll;
      return;
    }
    const pts = cohort.teams.filter(t => t.theatre).map(t => [t.theatre.lat, t.theatre.lon]);
    if (pts.length) ctx.map.zoomTo(pts, { pad: 160, duration: 900 });
  }

  return {
    id: "cohort", label: "Cohort", caption: "teams scatter and reunite", usesYear: true,

    enter(ctx) {
      ctxRef = ctx;
      const p = ctx.state.params;
      // a link's cohort year, else the last cohort, else the year the timeline is on
      const lastFrom = from;
      from = +p.get("from") || from || ctx.state.year || DEFAULT_FROM;
      const returning = saved && from === saved.from && from === lastFrom;
      if (!returning) picked = [];
      ctx.theatres.dots.attr("class", "t theatre faint").transition("mode").duration(500).attr("r", 3).attr("opacity", 0.3);
      pen = ctx.map.layer("overlay").append("g").attr("class", "cohort-pen");
      pen.append("text").text("theatre unknown");
      root = ctx.map.layer("overlay").append("g").attr("class", "mode-cohort");
      labelG = ctx.map.layer("top").append("g").attr("class", "cohort-labels");
      offZoom = ctx.map.onZoom(() => place(false));
      build(ctx, { yearFromUrl: +p.get("year") || (returning ? saved.year : 0), restore: returning });
    },

    onParams(ctx) {
      const p = ctx.state.params;
      const nextFrom = +p.get("from") || from;
      if (nextFrom !== from) { from = nextFrom; build(ctx, { yearFromUrl: +p.get("year") }); return; }
      update(ctx.state.year, false);
    },

    setYear(ctx, y) { if (cohort && y !== year) update(y, true); },

    exit(ctx) {
      offZoom?.();
      if (cohort) saved = { from, year, transform: { ...ctx.map.transform }, scroll: ctx.panel.scrollTop };
      ctx.map.svg.node().closest(".map-wrap")?.querySelector(".cohort-key")?.remove();
      for (const g of [root, pen, labelG]) g?.transition().duration(250).attr("opacity", 0).remove();
      root = pen = labelG = null;
      cohort = null;
      year = null;
    },

    params: () => ({ from }),
    /** The picked people (the split view keeps them in sync with the career side). */
    get picked() { return picked; },
    /** Re-set the timeline range (after the careers shown changed, see endAtLeast). */
    refreshRange() { if (cohort && ctxRef) ctxRef.setRange([from, endOf()]); },
    /** ids: the people on the career side, in order; slots: id -> their career colour slot. */
    setPicked(ids, slots = new Map()) {
      const same = ids.join() === picked.join() && [...slots].join() === [...pickSlots].join();
      picked = ids; pickSlots = slots;
      if (cohort && !same) {
        const scroll = ctxRef.panel.scrollTop;
        fillPanel(); ctxRef.panel.scrollTop = scroll;
        update(year, false);
      }
    },
    tip: t => `<div class="t-title">${esc(t.name)}</div>`,
  };
}
