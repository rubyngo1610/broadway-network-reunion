// Career mode: up to four people's careers as transit lines from theatre to theatre, in opening
// order, on the shared map. Each person keeps one colour and dash pattern (slot) for as long as
// they are selected. Stations grow with the number of shows at a theatre; a gold halo marks a
// reunion (back with a collaborator after REUNION_GAP+ years apart). The timeline covers every
// year in the data: each line is drawn up to the chosen year, the rest of the route dotted.
//
// Starts blank. The first person chosen is the anchor: others can be added only if they worked
// with the anchor on PARTNER_MIN+ shows, so every comparison is between related people.
//
// URL: #career?p=Q269094,Q725828&year=1943  (no year = whole careers; p= empty = blank)
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { esc, showTooltip, hideTooltip } from "../tooltip.js";

const PARTNER_MIN = 2;  // shows together needed to be offered as a comparison with the anchor
const NETWORK = "strict";
const REUNION_GAP = 5;  // years apart before working together again counts as a reunion (the cutoff step)
const MAX_PEOPLE = 4;   // the palette has four validated slots (light and dark), see css --person-N
const lifespan = p => (p.born || p.died ? ` (${p.born ?? "?"}–${p.died ?? ""})` : "");
const roleText = roles => roles.map(r => r.replace(/_/g, " ")).join(", ");
const curve = d3.line().curve(d3.curveCatmullRom.alpha(0.5));

/** The person's shows in order, each with its theatre and its earlier collaborators, split into
 *  reunions (back together after REUNION_GAP or more years apart) and continuing partners. */
function buildCareer(db, personId) {
  const credits = db.career(personId, NETWORK);
  const last = new Map();   // collaborator id -> year of the most recent shared show
  const shows = [];
  for (const [year, group] of d3.groups(credits, c => c.year)) {
    const thisYear = [];
    for (const c of group) {
      const mates = [...new Set((db.creditsByShow.get(c.show) || [])
        .filter(m => m.person !== personId && m[NETWORK]).map(m => m.person))];
      const before = mates.filter(m => last.has(m) && last.get(m) < year);
      const reunited = before.filter(m => year - last.get(m) >= REUNION_GAP);
      const continuing = before.filter(m => year - last.get(m) < REUNION_GAP);
      shows.push({ ...c, showObj: db.showById.get(c.show), theatre: db.theatreOf(c.show), reunited, continuing,
        gaps: new Map(reunited.map(m => [m, year - last.get(m)])) });
      thisYear.push(...mates);
    }
    for (const m of thisYear) last.set(m, year);
  }
  const stations = d3.groups(shows.filter(s => s.theatre), s => s.theatre.id).map(([, list]) => ({
    theatre: list[0].theatre, shows: list,
  }));
  const path = [];   // { theatre, year } per stop, skipping back-to-back repeats
  for (const s of shows) if (s.theatre && path[path.length - 1]?.theatre !== s.theatre) path.push({ theatre: s.theatre, year: s.year });
  const span = shows.length ? [shows[0].year, shows[shows.length - 1].year] : null;
  // main occupations: roles held on at least a quarter of their shows (always at least the top one)
  const roleCount = d3.rollups(shows.flatMap(s => s.roles), v => v.length, r => r).sort((a, b) => b[1] - a[1]);
  const roles = roleCount.filter(([, k], i) => i === 0 || k >= shows.length / 4).slice(0, 3).map(([r]) => r);
  return { shows, stations, path, span, roles };
}

/** People who worked with personId on PARTNER_MIN+ shows: Map id -> shows together, most first. */
const partnerCache = new Map();
function partnersOf(db, personId) {
  if (partnerCache.has(personId)) return partnerCache.get(personId);
  const n = new Map();
  for (const c of db.career(personId, NETWORK))
    for (const m of new Set((db.creditsByShow.get(c.show) || []).filter(m => m[NETWORK]).map(m => m.person)))
      if (m !== personId) n.set(m, (n.get(m) || 0) + 1);
  const out = new Map([...n].filter(([, k]) => k >= PARTNER_MIN).sort((a, b) => b[1] - a[1]));
  partnerCache.set(personId, out);
  return out;
}

/** followTimeline: never move the shared timeline (the split Cohort & Career view, where the
 *  cohort drives the year); the career is drawn up to the timeline year. intro: blank-state text. */
export function careerMode({ followTimeline = false, intro = null, anyone = false } = {}) {
  // anyone: people named in the URL need not be the first person's partners (Cohort & Career, where
  // they are picked on the cohort map); the Compare dropdown still offers only partners
  let root = null, offZoom = null, ctxRef = null;
  let people = [];            // [{ id, slot, career, g, grow, done, current }] in selection order
  let year = Infinity;        // the timeline year
  let lastSelection = [];     // remembered when leaving the mode and coming back via the mode bar
  let strip = null;           // the career timeline strip under the maps (Cohort & Career)
  let sel = null;             // clicked item, linked across map, timeline and panel: { show } or { theatre }
  let markG = null;           // ring(s) on the map's top layer for the highlighted theatre(s)

  const ids = () => people.map(p => p.id);
  /** Reunions that count for the gold marks: with one person, every reunion; with two or more,
   *  only reunions between the people selected (so Rodgers + Hammerstein hides Rodgers-Hart). */
  const reunions = s => people.length > 1 ? s.reunited.filter(m => ids().includes(m)) : s.reunited;
  const hrefFor = list => `#career?p=${list.join(",")}`;
  const stationR = d => 4 + 2.2 * Math.sqrt(d.shows.length);
  /** Surname for compact labels, skipping suffixes ("Oscar Hammerstein II" -> "Hammerstein"). */
  const shortName = id => {
    const parts = (ctxRef.db.personById.get(id)?.name ?? id).replace(/,/g, "").split(" ");
    while (parts.length > 1 && /^(II|III|IV|Jr\.?|Sr\.?)$/i.test(parts[parts.length - 1])) parts.pop();
    return parts[parts.length - 1];
  };

  // --- map ------------------------------------------------------------------------------------

  /** Pixel offset per person so lines sharing a street run side by side, transit-map style. */
  function offset(i) {
    const k = (i - (people.length - 1) / 2) * 3.5;
    return [k, k];
  }

  function lineD(person) {
    const xy = t => ctxRef.map.xy(t.lat, t.lon);
    let pts = person.career.path.filter(p => p.year <= year).map(p => xy(p.theatre));
    if (person.grow < 1 && pts.length > 1) {   // drawing animation: a growing prefix of the line
      const t = person.grow * (pts.length - 1), k = Math.floor(t);
      const cut = pts.slice(0, k + 1);
      if (k < pts.length - 1) cut.push(d3.interpolate(pts[k], pts[k + 1])(t - k));
      pts = cut;
    }
    return curve(pts);
  }

  function place() {
    if (!root) return;
    placeMarks();
    updateStrip();
    const xy = t => ctxRef.map.xy(t.lat, t.lon);
    people.forEach((p, i) => {
      const [dx, dy] = offset(i);
      p.g.attr("transform", `translate(${dx},${dy})`);
      p.g.select("path.career-route").attr("d", curve(p.career.path.map(q => xy(q.theatre))));
      p.g.select("path.career-line").attr("d", lineD(p));
      p.g.selectAll("circle.station, circle.halo").attr("cx", d => xy(d.theatre)[0]).attr("cy", d => xy(d.theatre)[1]);
    });
  }

  function drawPerson(person, animate) {
    const g = person.g;
    g.selectAll("*").interrupt().remove();
    g.attr("class", `person s${person.slot}`);
    g.append("path").attr("class", "career-route");
    const line = g.append("path").attr("class", "career-line");
    const st = g.selectAll("g.stop").data(person.career.stations, d => d.theatre.id).join("g").attr("class", "stop");
    st.append("circle").attr("class", "halo").attr("r", d => stationR(d) + 3.5);
    st.append("circle").attr("class", "station").attr("r", animate ? 0 : stationR)
      .on("pointerenter", (ev, d) => paint({ theatre: d.theatre.id }))
      .on("pointermove", (ev, d) => showTooltip(ev, tipHtml(d.theatre)))
      .on("pointerleave", () => { paint(sel); hideTooltip(); })
      .on("click", (ev, d) => { ev.stopPropagation(); toggle({ theatre: d.theatre.id }); });

    person.grow = animate ? 0 : 1;
    if (animate) {
      line.transition().duration(Math.min(2200, 400 + 70 * person.career.path.length)).ease(d3.easeCubicInOut)
        .tween("grow", () => t => { person.grow = t; line.attr("d", lineD(person)); })
        .on("end interrupt", () => { person.grow = 1; line.attr("d", lineD(person)); });
      g.selectAll("circle.station").transition().delay((d, i) => 200 + i * 60).duration(300).attr("r", stationR);
    }
  }

  /** Show every career up to year y. */
  function applyYear(y, { scroll = true } = {}) {
    year = y;
    for (const p of people) {
      const done = p.career.shows.filter(s => s.year <= y);
      p.done = done.length;
      p.current = [...done].reverse().find(s => s.theatre)?.theatre ?? null;
      p.g.selectAll("g.stop")
        .classed("future", d => d.shows[0].year > y)
        .classed("reunion", d => d.shows.some(s => s.year <= y && reunions(s).length))
        .classed("current", d => d.theatre === p.current);
      p.g.selectAll("g.stop").filter(d => d.theatre === p.current).raise();
    }
    updateMapKey();
    place();
    updatePanelYear(scroll);
  }

  /** The box on the map: who each line is, what they do, and their latest show by the year. */
  function updateMapKey() {
    const wrap = ctxRef.map.svg.node().closest(".map-wrap");
    let box = wrap.querySelector(".career-key");
    if (!people.length) { box?.remove(); return; }
    if (!box) box = Object.assign(document.createElement("div"), { className: "career-key" });
    wrap.append(box);
    const db = ctxRef.db;
    box.innerHTML = people.map(p => {
      const s = [...p.career.shows].reverse().find(x => x.year <= year);
      return `<div class="key-row s${p.slot}">
        <svg class="chip-line" width="18" height="6" aria-hidden="true"><line x1="1" y1="3" x2="17" y2="3"></line></svg>
        <div><div class="key-name">${esc(db.personById.get(p.id)?.name ?? p.id)}${p.career.roles.length ? ` <span class="key-role">· ${esc(roleText(p.career.roles.slice(0, 1)))}</span>` : ""}</div>
          <div class="key-now">${s ? `${s.year} · <em>${esc(s.showObj?.title ?? s.show)}</em>` : "no shows yet"}</div></div>
      </div>`;
    }).join("");
  }

  // --- career timeline strip (Cohort & Career): a full-width row under both maps and panels
  // (ctx.bottom), always visible. One flat lane per person, in the same order, colour and dash as
  // the key and the panel; a dot per show. Lines join while people keep working together and split
  // back to their own lane after REUNION_GAP+ years apart (and rejoin on a reunion). The part
  // after the timeline year is faded. Fixed height (room for MAX_PEOPLE lanes), so the maps above
  // don't jump when people are added.
  const LANE = 21, STRIP_LEFT = 150, STRIP_RIGHT = 16, STRIP_TOP = 8, STRIP_AXIS = 18;
  const STRIP_H = STRIP_TOP + (MAX_PEOPLE - 1) * LANE + 8 + STRIP_AXIS;
  let stripClip = 0;

  function updateStrip() {
    const box = ctxRef?.bottom;
    if (!box) return;
    const W = Math.max(320, box.clientWidth - 32);
    const key = `${ids().join()}|${W}`;
    if (!strip || strip.key !== key) strip = people.length ? buildStrip(box, W, key) : emptyStrip(box, key);
    strip.setYear(year);
  }

  function emptyStrip(box, key) {
    box.innerHTML = `<div class="strip-head"><h3>Career timeline</h3></div>
      <div class="strip-empty" style="height:${STRIP_H}px">Click someone on the cohort map (or search on the right) to see their career over time here.
        Add collaborators to see when their lines join and split.</div>`;
    return { key, setYear() {} };
  }

  function buildStrip(box, W, key) {
    const n = people.length;
    const H = STRIP_H;
    const laneTop = STRIP_TOP + ((MAX_PEOPLE - n) * LANE) / 2;   // fewer people: lanes centred
    const laneY = i => laneTop + i * LANE;
    const x0 = d3.min(people, p => p.career.span?.[0]), x1 = d3.max(people, p => p.career.span?.[1]);
    const x = d3.scaleLinear([x0, Math.max(x1, x0 + 1)], [STRIP_LEFT, W - STRIP_RIGHT]);

    // every show of the people selected (one entry per show, listing who was on it)
    const byShow = new Map();
    people.forEach((p, i) => p.career.shows.forEach(sh => {
      if (!byShow.has(sh.show)) byShow.set(sh.show, { show: sh.show, year: sh.year, title: sh.showObj?.title ?? sh.show, who: [] });
      const m = byShow.get(sh.show);
      if (!m.who.includes(i)) m.who.push(i);
    }));
    const allShows = [...byShow.values()].sort((a, b) => a.year - b.year);
    const meetings = allShows.filter(m => m.who.length > 1);   // shows shared by 2+ selected people
    // Two people count as together from a shared show until their next one, unless REUNION_GAP+
    // years pass in between (then they split, and rejoin with a gold dot). Per year, everyone linked
    // through such partnerships forms one group, which shares a meeting line.
    const active = new Map();   // year -> [[i, j], ...] pairs together that year
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const yrs = [...new Set(meetings.filter(m => m.who.includes(i) && m.who.includes(j)).map(m => m.year))].sort((a, b) => a - b);
      yrs.forEach((yr, k) => {
        const next = yrs[k + 1];
        const until = next != null && next - yr < REUNION_GAP ? next : yr;
        for (let y = yr; y <= until; y++) { if (!active.has(y)) active.set(y, []); active.get(y).push([i, j]); }
      });
    }
    const groupCache = new Map();
    const groupOf = (i, yr) => {   // sorted members of i's group in year yr (just [i] when alone)
      if (!groupCache.has(yr)) {
        const parent = d3.range(n), find = a => parent[a] === a ? a : (parent[a] = find(parent[a]));
        for (const [a, b] of active.get(yr) ?? []) parent[find(a)] = find(b);
        groupCache.set(yr, d3.range(n).map(a => d3.range(n).filter(b => find(b) === find(a))));
      }
      return groupCache.get(yr)[i];
    };
    // a group runs on the lane of its first member in selection order (usually the person picked
    // first), so collaborators join that person's line and nobody else's lane is covered
    const centre = g => laneY(g[0]);
    const yAt = (i, yr) => {   // their own lane, or side by side (3px apart) on their group's line
      const g = groupOf(i, yr);
      return g.length < 2 ? laneY(i) : centre(g) + (g.indexOf(i) - (g.length - 1) / 2) * 3;
    };
    const line = d3.line().x(d => x(d[0])).y(d => d[1]).curve(d3.curveMonotoneX);
    const pathOf = i => {
      const span = people[i].career.span;
      if (!span) return null;
      // flat runs between changes; each change eases over the last 0.7 of a year
      const pts = [[span[0], yAt(i, span[0])]];
      for (let yr = span[0] + 1; yr <= span[1]; yr++) {
        const prev = yAt(i, yr - 1), cur = yAt(i, yr);
        if (cur !== prev) pts.push([yr - 0.7, prev], [yr, cur]);
      }
      pts.push([span[1] + 0.3, yAt(i, span[1])]);
      return line(pts);
    };
    const clipId = `strip-clip-${++stripClip}`;
    box.innerHTML = `<div class="strip-head"><h3>Career timeline</h3>
      <span class="strip-note"><span class="strip-dot"></span>a show${n > 1 ? ", joined lines = working together" : ""}</span></div>`;
    const svg = d3.select(box).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "Timeline of the selected careers and the years they worked together");
    svg.append("defs").append("clipPath").attr("id", clipId).append("rect")
      .attr("x", 0).attr("y", 0).attr("height", H).attr("width", W);
    svg.append("g").selectAll("line").data(people).join("line").attr("class", "lane-guide")
      .attr("x1", STRIP_LEFT).attr("x2", W - STRIP_RIGHT).attr("y1", (d, i) => laneY(i)).attr("y2", (d, i) => laneY(i));
    svg.append("g").selectAll("text").data(people).join("text").attr("class", "strip-name")
      .attr("x", STRIP_LEFT - 12).attr("y", (d, i) => laneY(i)).attr("dy", "0.35em").attr("text-anchor", "end")
      .text(d => ctxRef.db.personById.get(d.id)?.name ?? d.id);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - STRIP_AXIS + 2})`)
      .call(d3.axisBottom(x).ticks(Math.max(2, Math.floor((W - STRIP_LEFT) / 70))).tickFormat(d3.format("d")).tickSizeOuter(0));
    const lines = svg.append("g");
    people.forEach((p, i) => {
      const d = pathOf(i);
      if (!d) return;
      const g = lines.append("g").attr("class", `s${p.slot}`);
      g.append("path").attr("class", "story faint").attr("d", d);
      g.append("path").attr("class", "story").attr("d", d).attr("clip-path", `url(#${clipId})`);
    });
    const cursor = svg.append("line").attr("class", "cursor").attr("y1", 2).attr("y2", H - STRIP_AXIS + 2);
    svg.append("g").attr("class", "strip-glow");   // linked highlight glow, under the dots
    const dots = svg.append("g").selectAll("circle").data(allShows).join("circle")
      .attr("class", "meet").attr("r", 3)
      .attr("cx", d => x(d.year))
      .attr("cy", d => d.who.length > 1 ? centre(groupOf(d.who[0], d.year)) : yAt(d.who[0], d.year))
      .on("pointermove", (ev, d) => showTooltip(ev, `<div class="t-title">${d.year} · <em>${esc(d.title)}</em></div>
        <div>${d.who.map(i => `<span class="swatch s${people[i].slot}"></span>${esc(shortName(people[i].id))}`).join(" ")}</div>`))
      .on("pointerenter", (ev, d) => paint({ show: d.show }))
      .on("pointerleave", () => { hideTooltip(); paint(sel); })
      .on("click", (ev, d) => { ev.stopPropagation(); toggle({ show: d.show }); });
    svg.on("click", clearSel);   // empty space clears the selection
    paint(sel);

    return {
      key,
      setYear(y) {
        const cx = Math.max(STRIP_LEFT, Math.min(W - STRIP_RIGHT, x(Math.min(y, x1 + 1))));
        svg.select(`#${clipId} rect`).attr("width", cx);
        cursor.attr("x1", cx).attr("x2", cx).attr("display", y >= x1 ? "none" : null);
        dots.classed("future", d => d.year > y);
      },
    };
  }

  // --- linked highlighting: a show or a theatre, marked on the career map (its theatre), the
  // career timeline (its show dots) and the panel (its rows). Hover previews; click keeps it until
  // clicked again or empty space is clicked.
  /** The theatres and shows a target stands for: a show and its theatre, or a theatre and every
   *  show the people selected had there. */
  /** A soft radial glow (gold, fading out) defined once per svg; returns its fill url. */
  let glowSeq = 0;
  function glowFill(svgSel) {
    let id = svgSel.attr("data-glow");
    if (!id) {
      id = `career-glow-${++glowSeq}`;
      svgSel.attr("data-glow", id);
      const g = svgSel.append("defs").append("radialGradient").attr("id", id);
      g.append("stop").attr("offset", "0%").attr("class", "glow-stop").attr("stop-opacity", 1);
      g.append("stop").attr("offset", "50%").attr("class", "glow-stop").attr("stop-opacity", 0.55);
      g.append("stop").attr("offset", "100%").attr("class", "glow-stop").attr("stop-opacity", 0);
    }
    return `url(#${id})`;
  }

  function matches(target) {
    if (!target) return null;
    const all = people.flatMap(p => p.career.shows);
    if (target.show) {
      const t = all.find(x => x.show === target.show)?.theatre;
      return { shows: new Set([target.show]), theatres: new Set(t ? [t.id] : []) };
    }
    return { theatres: new Set([target.theatre]), shows: new Set(all.filter(x => x.theatre?.id === target.theatre).map(x => x.show)) };
  }

  function paint(target) {
    if (!ctxRef) return;
    const m = matches(target);
    root?.selectAll("g.stop").classed("active", d => !!m && m.theatres.has(d.theatre.id));
    // one soft glow per theatre, under the lines and stations (so nothing gets a second outline)
    const ts = m ? [...m.theatres].map(id => ctxRef.db.theatres.find(t => t.id === id)).filter(Boolean) : [];
    if (markG) markG.selectAll("circle").data(ts, t => t.id).join("circle").attr("class", "career-glow").attr("r", 30)
      .attr("fill", glowFill(ctxRef.map.svg));
    placeMarks();
    ctxRef.panel.querySelectorAll(".career-list li").forEach(li => li.classList.toggle("active", !!m && m.shows.has(li.dataset.show)));
    if (ctxRef.bottom) {
      const dots = d3.select(ctxRef.bottom).selectAll("circle.meet").classed("active", d => !!m && m.shows.has(d.show));
      const svg = d3.select(ctxRef.bottom).select("svg");
      const lit = dots.filter(d => !!m && m.shows.has(d.show)).nodes().map(n => ({ x: +n.getAttribute("cx"), y: +n.getAttribute("cy") }));
      if (!svg.empty()) svg.select("g.strip-glow").selectAll("circle").data(lit).join("circle").attr("class", "career-glow")
        .attr("r", 11).attr("cx", d => d.x).attr("cy", d => d.y).attr("fill", glowFill(svg));
    }
  }

  /** Centre each glow on the station as drawn: each person's line is shifted by offset(i), so use
   *  the mean shift of the people with a station at that theatre. */
  function placeMarks() {
    markG?.selectAll("circle").each(function (t) {
      const shifts = people.map((p, i) => p.career.stations.some(st => st.theatre.id === t.id) ? offset(i) : null).filter(Boolean);
      const dx = d3.mean(shifts, d => d[0]) ?? 0, dy = d3.mean(shifts, d => d[1]) ?? 0;
      const [x, y] = ctxRef.map.xy(t.lat, t.lon);
      d3.select(this).attr("cx", x + dx).attr("cy", y + dy);
    });
  }

  const sameTarget = (a, b) => !!a && !!b && a.show === b.show && a.theatre === b.theatre;
  function toggle(target) {
    sel = sameTarget(sel, target) ? null : target;
    paint(sel);
    if (!sel) return;
    // bring the first matching row into view (scrolling only the panel)
    const panel = ctxRef.panel, li = panel.querySelector(".career-list li.active");
    if (li) panel.scrollTo({ top: li.offsetTop - panel.clientHeight / 3, behavior: "smooth" });
  }
  function clearSel() { if (sel) { sel = null; paint(null); } }

  function tipHtml(t) {
    const rows = people.flatMap(p => p.career.shows.filter(s => s.theatre?.id === t.id)
      .map(s => `<div><span class="swatch s${p.slot}"></span>${s.year} · <em>${esc(s.showObj?.title)}</em>${people.length > 1 ? ` · ${esc(shortName(p.id))}` : ""}${reunions(s).length ? " · reunion" : ""}</div>`));
    return `<div class="t-title">${esc(t.name)}</div>` + (rows.length ? rows.join("") : `<div class="t-sub">No show here by the people selected</div>`);
  }

  // --- panel ----------------------------------------------------------------------------------

  function fillPanel(ctx) {
    const { db, panel } = ctx;
    const nameOf = id => db.personById.get(id)?.name ?? id;
    const multi = people.length > 1;
    // collaborator names add that person when they worked with the anchor on PARTNER_MIN+ shows
    const partners = people.length ? partnersOf(db, people[0].id) : new Map();
    const full = people.length >= MAX_PEOPLE;
    const linkTo = id => {
      if (ids().includes(id)) return `<span class="selected">${esc(nameOf(id))}</span>`;
      if (!partners.has(id) || full) return esc(nameOf(id));
      return `<a href="${hrefFor([...ids(), id])}" title="Add to the comparison">${esc(nameOf(id))}</a>`;
    };
    const names = (list, extra = () => "", max = 5) => list.slice(0, max).map(id => linkTo(id) + extra(id)).join(", ")
      + (list.length > max ? ` and ${list.length - max} more` : "");

    // pairs of selected people who share shows
    const together = [];
    for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) {
      const a = new Set(people[i].career.shows.map(s => s.show));
      const n = people[j].career.shows.filter(s => a.has(s.show)).length;
      if (n) together.push(`${esc(shortName(people[i].id))} and ${esc(shortName(people[j].id))}: <strong>${n}</strong> show${n === 1 ? "" : "s"} together`);
    }

    // one row per show, listing every selected person on it
    const rows = d3.groups(people.flatMap(p => p.career.shows.map(s => ({ p, s }))), d => d.s.show)
      .map(([, list]) => list)
      .sort((a, b) => a[0].s.year - b[0].s.year || people.indexOf(a[0].p) - people.indexOf(b[0].p));

    if (!people.length) return fillBlank(ctx);
    const anchor = shortName(people[0].id);
    const reunitedWith = new Set(people[0].career.shows.flatMap(s => s.reunited));
    const choices = [...partners].filter(([id]) => !ids().includes(id));
    const compare = !partners.size
      ? `<p class="hint">${esc(nameOf(people[0].id))} never worked with anyone on ${PARTNER_MIN}+ shows in our data, so there is no one to compare with.</p>`
      : `<label class="picker"><span>Compare with</span>
          <select ${full || !choices.length ? "disabled" : ""}>
            <option value="">${full ? `Up to ${MAX_PEOPLE} people: remove someone first`
              : choices.length ? `Add a collaborator (${choices.length})` : "Everyone is already on the map"}</option>
            ${choices.map(([id, k]) => `<option value="${id}">${esc(nameOf(id))} · ${k} shows together${reunitedWith.has(id) ? " · reunion" : ""}</option>`).join("")}
          </select>
        </label>
        <p class="hint">People ${esc(anchor)} worked with on ${PARTNER_MIN}+ shows, most shows first.</p>`;
    panel.innerHTML = `
      <div class="people-chips">
        ${people.map(p => {
          const q = db.personById.get(p.id), c = p.career;
          const nRe = c.shows.filter(s => reunions(s).length).length;
          return `<div class="chip s${p.slot}">
            <svg class="chip-line" width="28" height="8" aria-hidden="true"><line x1="1" y1="4" x2="27" y2="4"></line></svg>
            <div class="chip-body">
              <div class="chip-name">${esc(q?.name ?? p.id)}</div>
              <div class="chip-sub">${q?.born ? `${q.born}–${q.died ?? ""}` : ""}${q?.birthplace ? ` · born in ${esc(q.birthplace)}` : ""}</div>
              <div class="chip-stats">${c.shows.length} shows · ${c.stations.length} theatres · ${nRe} reunion${nRe === 1 ? "" : "s"}
                <span class="career-progress" data-id="${p.id}"></span></div>
            </div>
            <a class="chip-remove" href="${hrefFor(ids().filter(x => x !== p.id))}" aria-label="Remove ${esc(q?.name ?? p.id)}" title="Remove">×</a>
          </div>`;
        }).join("")}
      </div>
      ${compare}
      ${together.length ? `<p class="together">${together.join("<br>")}</p>` : ""}
      <div class="legend">
        <span><span class="key station"></span>theatre</span>
        <span><span class="key current"></span>latest show by the timeline year</span>
        <span><span class="key reunion"></span>reunion: back with ${multi ? "someone selected" : "a collaborator"} after ${REUNION_GAP}+ years apart</span>
      </div>
      <ol class="career-list">
        ${rows.map(list => {
          const { s } = list[0];
          return `<li data-show="${s.show}" data-theatre="${s.theatre?.id ?? ""}" data-year="${s.year}" class="${list.some(d => reunions(d.s).length) ? "reunion" : ""} ${s.theatre ? "" : "no-venue"}">
            <span class="yr">${s.year}</span>
            <div><strong>${esc(s.showObj?.title ?? s.show)}</strong>${multi ? "" : ` <span class="roles">${esc(roleText(s.roles))}</span>`}
              <div class="where">${s.theatre ? esc(s.theatre.name) : "theatre unknown"}</div>
              ${list.map(({ p, s: c }) => `
                ${multi ? `<div class="who"><span class="swatch s${p.slot}"></span>${esc(shortName(p.id))} <span class="roles">${esc(roleText(c.roles))}</span></div>` : ""}
                ${reunions(c).length ? `<div class="again">reunited with ${names(reunions(c), m => ` after ${c.gaps.get(m)} yrs`)}</div>` : ""}
                ${!multi && c.continuing.length ? `<div class="still">still with ${names(c.continuing)}</div>` : ""}`).join("")}
            </div>
          </li>`;
        }).join("")}
      </ol>
      ${rows.length ? "" : `<p class="hint">No credits in the ${NETWORK} network for this selection.</p>`}`;

    panel.querySelector(".picker select")?.addEventListener("change", ev => {
      if (ev.target.value) location.hash = hrefFor([...ids(), ev.target.value]);
    });
    panel.querySelectorAll(".career-list li").forEach(li => {
      li.addEventListener("pointerenter", () => paint({ show: li.dataset.show }));
      li.addEventListener("pointerleave", () => paint(sel));
      li.addEventListener("click", ev => { if (!ev.target.closest("a, select")) toggle({ show: li.dataset.show }); });
    });
    paint(sel);
  }

  /** Blank state: search everyone with credits, plus a few prolific people to start from. */
  function fillBlank(ctx) {
    const { db, panel } = ctx;
    const withCredits = db.people.filter(q => db.career(q.id, NETWORK).length);
    const top = [...withCredits].sort((a, b) => db.career(b.id, NETWORK).length - db.career(a.id, NETWORK).length).slice(0, 8);
    panel.innerHTML = `
      <h2>Career paths</h2>
      <p class="sub">${intro ?? "Choose a person to draw their career from theatre to theatre."} Then compare it with
        up to ${MAX_PEOPLE - 1} people they worked with again.</p>
      <label class="picker"><span>Person</span>
        <input type="search" list="career-people" placeholder="Type a name…" autocomplete="off">
      </label>
      <datalist id="career-people">${withCredits.map(q => `<option value="${esc(q.name + lifespan(q))}"></option>`).join("")}</datalist>
      <p class="hint">Or start with one of the most prolific:</p>
      <ul class="suggestions">${top.map(q => `<li><a href="${hrefFor([q.id])}">${esc(q.name)}</a>
        <span class="roles">${db.career(q.id, NETWORK).length} shows</span></li>`).join("")}</ul>`;
    const byLabel = new Map(withCredits.map(q => [q.name + lifespan(q), q.id]));
    const input = panel.querySelector(".picker input");
    input.addEventListener("change", () => {
      const id = byLabel.get(input.value) ?? withCredits.find(q => q.name.toLowerCase() === input.value.trim().toLowerCase())?.id;
      if (id) location.hash = hrefFor([id]);
    });
  }

  function updatePanelYear(scroll) {
    const panel = ctxRef.panel;
    for (const p of people) {
      const el = panel.querySelector(`.career-progress[data-id="${p.id}"]`);
      if (el) el.textContent = p.career.span && year < p.career.span[1] ? `By ${year}: ${p.done} of ${p.career.shows.length}` : "";
    }
    const atEnd = people.every(p => !p.career.span || year >= p.career.span[1]);
    const latest = d3.max(people.flatMap(p => p.career.shows.filter(s => s.year <= year).map(s => s.year)));
    let first = null;
    panel.querySelectorAll(".career-list li").forEach(li => {
      const ly = +li.dataset.year;
      li.classList.toggle("future", ly > year);
      const cur = !atEnd && ly === latest;
      li.classList.toggle("current", cur);
      if (cur && !first) first = li;
    });
    // scroll only the panel (scrollIntoView would also move the page)
    if (scroll && first) panel.scrollTo({ top: first.offsetTop - panel.clientHeight / 2 + first.offsetHeight / 2, behavior: "smooth" });
  }

  // --- selection ------------------------------------------------------------------------------

  /** Make the selection match `wanted` (list of ids): keep existing people (and their colours),
   *  add new ones in free slots with a drawing animation, fade out the rest. */
  function select(ctx, wanted, { keepYear = false } = {}) {
    const before = people;
    sel = null;
    const keep = before.filter(p => wanted.includes(p.id));
    for (const p of before) if (!keep.includes(p)) p.g.transition().duration(250).attr("opacity", 0).remove();
    const added = [];
    for (const id of wanted) {
      if (keep.some(p => p.id === id)) continue;
      const used = new Set(keep.map(p => p.slot));
      const slot = [0, 1, 2, 3].find(s => !used.has(s));
      const person = { id, slot, career: buildCareer(ctx.db, id), g: root.append("g") };
      keep.push(person);
      added.push(person);
    }
    // if the timeline was showing whole careers, keep doing so for the new selection
    const endOf = list => d3.max(list, p => p.career.span?.[1]);
    // (from a blank slate, a newly chosen person also starts with their whole career)
    const wasAtEnd = followTimeline ? false : before.length ? year >= endOf(before) : !keepYear;
    people = wanted.map(id => keep.find(p => p.id === id));
    if (wasAtEnd && endOf(people) > year) { year = endOf(people); ctx.state.year = year; ctx.setYear(year); }
    for (const p of added) drawPerson(p, true);
    fillPanel(ctx);
    applyYear(year, { scroll: false });
    const pts = people.flatMap(p => p.career.stations.map(s => [s.theatre.lat, s.theatre.lon]));
    ctx.map.zoomTo(pts, { pad: 120, duration: 900 });
    lastSelection = ids();
    if (before.length) ctx.panel.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 250 });
  }

  /** The selection named in the URL: the first person is the anchor; anyone else who isn't one
   *  of the anchor's partners is dropped (e.g. after the anchor was removed). No p = last time. */
  function wantedFromUrl(ctx) {
    if (!ctx.state.params.has("p")) return lastSelection;
    const raw = ctx.state.params.get("p").split(",").map(s => s.trim()).filter(id => ctx.db.personById.has(id));
    const [anchor, ...rest] = [...new Set(raw)];
    if (!anchor) return [];
    const partners = partnersOf(ctx.db, anchor);
    return [anchor, ...rest.filter(id => anyone || partners.has(id))].slice(0, MAX_PEOPLE);
  }

  return {
    id: "career", label: "Career", caption: "compare careers", usesYear: true,

    enter(ctx) {
      ctxRef = ctx;
      ctx.theatres.dots.attr("class", "t theatre faint")
        .transition("mode").duration(500).attr("r", 3).attr("opacity", 0.35);
      root = ctx.map.layer("overlay").append("g").attr("class", "mode-career");
      offZoom = ctx.map.onZoom(place);
      ctx.map.svg.on("click.careerSel", clearSel);   // empty map space clears the linked selection
      markG = ctx.map.layer("theatres").append("g").attr("class", "career-marks");   // glow under the career lines
      people = [];
      const wanted = wantedFromUrl(ctx);
      // whole careers unless the link names a year
      if (!followTimeline && !ctx.state.params.get("year")) {
        const end = d3.max(wanted, id => d3.max(ctx.db.career(id, NETWORK), c => c.year));
        if (end) ctx.setYear(end);
      }
      year = ctx.state.year;
      select(ctx, wanted, { keepYear: true });
    },

    /** Same mode, new URL: people added or removed, or the year changed (back/forward). */
    onParams(ctx) {
      const wanted = wantedFromUrl(ctx);
      if (wanted.join() !== ids().join()) select(ctx, wanted);
      else applyYear(ctx.state.year);
    },

    setYear(ctx, y) { if (root) applyYear(y); },

    exit() {
      offZoom?.();
      ctxRef?.map.svg.on("click.careerSel", null);
      markG?.remove(); markG = null;
      sel = null;
      ctxRef?.map.svg.node().closest(".map-wrap")?.querySelector(".career-key")?.remove();
      if (ctxRef?.bottom) ctxRef.bottom.innerHTML = "";
      strip = null;
      root?.transition().duration(250).attr("opacity", 0).remove();
      root = null;
      people = [];
    },

    params: () => ({ p: ids().join(",") }),
    /** id -> colour slot of each person shown. */
    slots: () => new Map(people.map(p => [p.id, p.slot])),
    maxPeople: MAX_PEOPLE,
    tip: t => tipHtml(t),
  };
}
