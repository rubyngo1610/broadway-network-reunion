// Predict mode (H3): which pairs will work together again? Step 15 scores every pair who shared a
// show in a training window [T-10, T) using only that window, and checks whether they share a show
// again in [T, T+10). This view picks one score, ranks the window's pairs by it and shows:
//   - AUC per score for this window and pooled (how often a reunited pair outranks one that didn't)
//   - reunion rate by score level over all windows (does a higher score mean more reunions?)
//   - the top-ranked pairs, hit or miss, and the reunited pairs the score ranked lowest
// On the map, each top pair is a mark at the theatre of their last shared training show; when they
// reunited, a gold arc runs to the theatre of their first show together again.
//
// Map switch "Communities": what BigCLAM learned in the window. Each person in the window's network
// sits at the theatre of their last show in it, coloured by their strongest community (plain or
// weighted BigCLAM); the panel shows how many communities are just one show's team (why H3 failed).
//
// Guided steps (Trang, 2026-12-01): the H3 story replaces the map. The map stays in the layout
// but invisible (so stage.js keeps sizing it) and a story column covers it; Ruby's charts stay in
// the right panel for exploring on your own (the map toggle buttons are gone). Three steps, each
// revealed by one click; all four are listed from the start, answered in any order:
//   1. "What kinds of groups does BigCLAM find?" A small static graph of the window (everyone, a
//      line = a shared show) is coloured by whether each person's community is one show's team,
//      spans shows, or neither; hovering lights up a community and names it. "Show me" reveals the
//      share of communities that are one show's team, two small drawings (one community that is
//      a single show's team, and the biggest that spans shows; each line coloured by its show),
//      and a table of the window's communities with the show each one matches.
//   2. "Can BigCLAM tell which pairs will work together again?" Pooled AUC: a coin flip.
//   3. "Then what does predict a reunion? Guess first." Three pairs, then their real rates.
//   4. "What if BigCLAM knew how big each team was?" (exploratory, after H3) The step-1 graph again,
//      same layout, coloured by weighted BigCLAM's communities; the pooled one-show share (plain vs
//      weighted) and AUC bars (weighted 0.64 vs plain 0.49, shows together, both still working).
// Every number is computed from db.models. Everything added for this is marked "Guided steps".
//
// Data: db.models (viz/data/models.json, scripts/17_export_model_viz.py).
// URL: #predict?score=bigclam&map=pairs|communities&method=bigclam|weighted&year=1955
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { esc, showTooltip, hideTooltip } from "../tooltip.js";
import { cutoffFor, communitiesFor, showTeamCheck, METHODS } from "../communities.js";

const NETWORK = "strict";
const TOP = 20, MISSED = 6;
const SCORE_INFO = {
  shows_together:   { label: "Shows together", fmt: d3.format("d"),
    text: "Shows the pair did together in the window. The simplest rule. Most pairs did only one show, so it can't tell them apart." },
  activity:         { label: "Both still working", fmt: d3.format("d"),
    text: "The smaller of the two people's show counts in the window: are both still active? The strongest single signal." },
  bigclam:          { label: "BigCLAM", fmt: d3.format(".2f"),
    text: "How strongly the two belong to the same BigCLAM communities. Does it beat simply counting shows together?" },
  weighted:         { label: "Weighted BigCLAM", fmt: d3.format(".3f"),
    text: "The same, but a show with a small team counts more than one with a big team (a duo's show counts more than a revue's)." },
  common_neighbors: { label: "Common collaborators", fmt: d3.format("d"),
    text: "People both of them worked with in the window. More shared collaborators, closer circle?" },
};
const pct = v => `${(100 * v).toFixed(v < 0.1 ? 1 : 0)}%`;

export function predictMode() {
  let root = null, offZoom = null, ctxRef = null, cutoff = null, score = "bigclam";
  let ranked = [], top = [], missed = [];
  let mapView = "pairs", method = "bigclam", comm = null, commFocus = null;
  const COMM_SLOTS = 7;   // categorical colours --cat-1..7, validated in this order; the rest grey
  // Guided steps: which answers are shown, the step-3 guess, whether "All the charts" is open, and
  // the all-windows one-show-team count (computed once)
  const guide = { shown: new Set(), guess: null, allRows: false, pooledCheck: null, open: 0 };   // open: the expanded step (0 = none)
  let story = null;   // Guided steps: the story column that covers the map
  let active = false;  // Guided steps: the tab is open (replaces the hidden map layer as the "is open" check)
  const layouts = new Map();   // Guided steps: "cutoff|drawing" -> Map(id -> [x, y]): each layout is computed once

  const nameOf = id => ctxRef.db.personById.get(id)?.name ?? id;
  const short = id => { const p = nameOf(id).replace(/,/g, "").split(" "); while (p.length > 1 && /^(II|III|IV|Jr\.?|Sr\.?)$/i.test(p.at(-1))) p.pop(); return p.at(-1); };

  /** Shows the two shared, from their credits: last in the training window, first in the outcome window. */
  function sharedShows(a, b) {
    const { db } = ctxRef;
    const mine = new Set(db.career(a, NETWORK).map(c => c.show));
    const both = db.career(b, NETWORK).filter(c => mine.has(c.show));
    const before = both.filter(c => c.year >= cutoff - 10 && c.year < cutoff);
    const after = both.filter(c => c.year >= cutoff && c.year < cutoff + 10);
    const pick = c => c && { show: db.showById.get(c.show), year: c.year, theatre: db.theatreOf(c.show) };
    return { met: pick(before.at(-1)), again: pick(after.find(c => db.theatreOf(c.show)) ?? after[0]), total: both.length };
  }

  // --- ranking ---------------------------------------------------------------------------------

  function rank() {
    const rows = ctxRef.db.models.pairs.filter(p => p.cutoff === cutoff);
    // ties broken by pair id, so the order is stable; ties are reported in the panel
    ranked = [...rows].sort((p, q) => q[score] - p[score] || d3.ascending(p.person_a + p.person_b, q.person_a + q.person_b));
    ranked.forEach((p, i) => { p.rank = i + 1; });
    top = ranked.slice(0, TOP).map(p => ({ ...p, ...sharedShows(p.person_a, p.person_b) }));
    missed = ranked.filter(p => p.reunion_shows > 0).slice(-MISSED).reverse().map(p => ({ ...p, ...sharedShows(p.person_a, p.person_b) }));
  }

  // --- map -------------------------------------------------------------------------------------

  function place() {
    if (!root) return;
    if (mapView === "communities") return comm && placeComm();   // onZoom fires before the first window is set up
    const xy = t => ctxRef.map.xy(t.lat, t.lon);
    // pairs meeting at the same theatre fan out around it
    const seat = new Map();
    const at = d => {
      const k = d.met.theatre.id, i = seat.get(k) ?? 0;
      seat.set(k, i + 1);
      const [x, y] = xy(d.met.theatre), r = 7 * Math.sqrt(i), a = i * 2.39996;
      return [x + r * Math.cos(a), y + r * Math.sin(a)];
    };
    const pos = new Map(top.filter(d => d.met?.theatre).map(d => [d, at(d)]));
    root.selectAll("path.arc").attr("d", d => {
      const [x0, y0] = pos.get(d), [x1, y1] = xy(d.again.theatre);
      const dx = x1 - x0, dy = y1 - y0, bend = 0.3;
      return `M${x0},${y0} Q${(x0 + x1) / 2 - dy * bend},${(y0 + y1) / 2 + dx * bend} ${x1},${y1}`;
    });
    root.selectAll("circle.pmark").attr("cx", d => pos.get(d)[0]).attr("cy", d => pos.get(d)[1]);
    root.selectAll("circle.pend").attr("cx", d => xy(d.again.theatre)[0]).attr("cy", d => xy(d.again.theatre)[1]);
  }

  function drawMap() {
    root.selectAll("*").remove();
    if (mapView === "communities") return drawComm();
    const onMap = top.filter(d => d.met?.theatre);
    const hits = onMap.filter(d => d.reunion_shows > 0 && d.again?.theatre);
    root.selectAll("path.arc").data(hits).join("path").attr("class", "arc");
    root.selectAll("circle.pend").data(hits).join("circle").attr("class", "pend").attr("r", 3.5);
    root.selectAll("circle.pmark").data(onMap).join("circle")
      .attr("class", d => `pmark ${d.reunion_shows > 0 ? "hit" : "miss"}`).attr("r", 5.5)
      .on("pointerenter", (ev, d) => highlight(d))
      .on("pointermove", (ev, d) => showTooltip(ev, pairTip(d)))
      .on("pointerleave", () => { highlight(null); hideTooltip(); })
      .on("click", (ev, d) => openCareers(d));
    place();
    root.selectAll("path.arc").each(function () {
      const len = this.getTotalLength();
      d3.select(this).attr("stroke-dasharray", `${len} ${len}`).attr("stroke-dashoffset", len)
        .transition().duration(900).delay(200).attr("stroke-dashoffset", 0)
        .on("end", function () { d3.select(this).attr("stroke-dasharray", null); });
    });
  }

  // --- communities ---------------------------------------------------------------------------------

  /** The window's communities (plain or weighted BigCLAM) and its people placed at their last theatre. */
  function setupComm() {
    const { db } = ctxRef;
    const c = communitiesFor(db, NETWORK, cutoff, method);
    const list = [...c.members].map(([id, members]) => ({ id, members }))
      .sort((a, b) => b.members.length - a.members.length || a.id - b.id);
    const slotOf = new Map(list.slice(0, COMM_SLOTS).map((r, i) => [r.id, i]));
    const people = new Set(ranked.flatMap(p => [p.person_a, p.person_b]));
    const dots = [...people].map(id => {
      const inWin = db.career(id, NETWORK).filter(x => x.year >= cutoff - 10 && x.year < cutoff);
      const last = [...inWin].reverse().find(x => db.theatreOf(x.show));
      const mine = c.byPerson.get(id) || [];
      return { id, last, theatre: last ? db.theatreOf(last.show) : null, cid: mine[0]?.id ?? null, n: mine.length,
        slot: slotOf.get(mine[0]?.id) ?? null };
    });
    comm = { ...c, list, slotOf, dots, check: showTeamCheck(db, NETWORK, cutoff, method) };
  }

  const commClass = d => (d.slot == null ? "kother" : `k${d.slot}`);

  function placeComm() {
    const pos = new Map();
    for (const [, list] of d3.groups(comm.dots.filter(d => d.theatre), d => d.theatre.id)) {
      list.sort((a, b) => ((a.slot ?? 99) - (b.slot ?? 99)) || d3.ascending(a.id, b.id));
      const [x, y] = ctxRef.map.xy(list[0].theatre.lat, list[0].theatre.lon);
      list.forEach((d, i) => { const r = 6 * Math.sqrt(i), a = i * 2.39996; pos.set(d.id, [x + r * Math.cos(a), y + r * Math.sin(a)]); });
    }
    root.selectAll("circle.cdot").attr("cx", d => pos.get(d.id)[0]).attr("cy", d => pos.get(d.id)[1]);
  }

  function drawComm() {
    const nameOf = id => ctxRef.db.personById.get(id)?.name ?? id;
    root.selectAll("circle.cdot").data(comm.dots.filter(d => d.theatre), d => d.id).join("circle")
      .attr("r", 4).attr("class", d => `cdot working ${commClass(d)}`)
      .on("pointermove", (ev, d) => showTooltip(ev, `<div class="t-title">${esc(nameOf(d.id))}</div>
        <div class="t-sub">last show in ${cutoff - 10}–${cutoff - 1}: <em>${esc(ctxRef.db.showById.get(d.last.show)?.title)}</em> (${d.last.year})</div>
        <div>${d.cid == null ? `in no ${esc(METHODS[method])} community` : `${esc(METHODS[method])} community ${d.cid} (${comm.members.get(d.cid).length} people)${d.n > 1 ? `, and ${d.n - 1} more` : ""}`}</div>`))
      .on("pointerleave", hideTooltip)
      .on("click", (ev, d) => { location.hash = `#career?p=${d.id}`; });
    root.selectAll("circle.cdot").filter(d => d.slot != null).raise();
    focusComm(commFocus);
    placeComm();
  }

  function focusComm(cid) {
    commFocus = cid;
    root?.selectAll("circle.cdot").classed("dim", d => cid != null && (cid === "other" ? d.slot != null : d.cid !== cid));
  }

  /** Panel section: method switch, the show-team check and the largest communities. */
  function commBlock() {
    const nameOf = id => ctxRef.db.personById.get(id)?.name ?? id;
    const chk = comm.check, share = chk.communities ? Math.round(100 * chk.single / chk.communities) : 0;
    const about = {
      bigclam: "BigCLAM learns overlapping groups from who worked with whom; every link counts the same.",
      weighted: "Weighted BigCLAM counts a link by team size: a duo's show counts 1, a 20-person revue 1/19.",
    }[method] ?? "";
    const rows = comm.list.slice(0, COMM_SLOTS).map((c, i) => `<li data-cid="${c.id}"><div>${"" /* No map (Trang): no colour dot */}
        <strong>Community ${c.id}</strong> <span class="roles">${c.members.length} people</span>
        <div class="where">${c.members.slice(0, 4).map(id => esc(nameOf(id))).join(", ")}${c.members.length > 4 ? ` and ${c.members.length - 4} more` : ""}</div></div></li>`);
    if (comm.list.length > COMM_SLOTS) rows.push(`<li data-cid="other"><div>${comm.list.length - COMM_SLOTS} smaller communities, and people in none</div></li>`);
    return `<h3>What BigCLAM learned, ${cutoff - 10}–${cutoff - 1}</h3>
      <div class="seg method-seg" role="group" aria-label="Community method">
        ${["bigclam", "weighted"].map(k => `<button type="button" data-method="${k}" aria-pressed="${k === method}">${esc(METHODS[k])}</button>`).join("")}
      </div>
      <p class="hint">${about}</p>${"" /* Guided steps: no map on this tab, so no "show on the map" button */}
      <p class="comm-check"><strong>${chk.single} of ${chk.communities}</strong> communities (${share}%) are just one show's team.
        ${method === "bigclam" ? "A community that is one show's team can't tell apart people who already shared that show, so it can't predict who works together again." : ""}
        ${method === "weighted" ? "Weighting by team size gives fewer show teams: communities reach across shows, and the score recovers some signal." : ""}</p>
      <ul class="cohort-legend comm-legend">${rows.join("")}</ul>`;
  }

  function highlight(d) {
    const key = d && d.person_a + d.person_b;
    root?.selectAll("circle.pmark, path.arc").classed("active", x => key && x.person_a + x.person_b === key)
      .classed("dim", x => key && x.person_a + x.person_b !== key);
    ctxRef.panel.querySelectorAll(".pair-list li").forEach(li => li.classList.toggle("active", li.dataset.key === key));
  }

  function openCareers(d) {
    // the career view compares people who did 2+ shows together; otherwise open the first person
    location.hash = d.total >= 2 ? `#career?p=${d.person_a},${d.person_b}` : `#career?p=${d.person_a}`;
  }

  function pairTip(d) {
    const info = SCORE_INFO[score];
    return `<div class="t-title">${esc(nameOf(d.person_a))} & ${esc(nameOf(d.person_b))}</div>
      <div class="t-sub">rank ${d.rank} of ${ranked.length} by ${esc(info.label.toLowerCase())} (${info.fmt(d[score])})</div>
      ${d.met ? `<div>last together: <em>${esc(d.met.show?.title)}</em> (${d.met.year})${d.met.theatre ? ` · ${esc(d.met.theatre.name)}` : ""}</div>` : ""}
      <div>${d.reunion_shows > 0
        ? `<strong>worked together again</strong>${d.again ? `: <em>${esc(d.again.show?.title)}</em> (${d.again.year})${d.again.theatre ? ` · ${esc(d.again.theatre.name)}` : ""}` : ""}`
        : `no show together in ${cutoff}–${cutoff + 9}`}</div>`;
  }

  // --- panel -----------------------------------------------------------------------------------

  /** AUC per score: bars for this window, a tick for all windows pooled, a rule at 0.5 (chance). */
  function drawAuc(el) {
    const m = ctxRef.db.models;
    const w = m.auc.windows.find(d => d.cutoff === cutoff);
    const rows = m.scores.map(k => ({ k, win: w?.[k], pooled: m.auc.pooled[k] }));
    const W = el.clientWidth || 320, rowH = 24, mg = { t: 18, r: 44, b: 22, l: 132 };
    const H = mg.t + rows.length * rowH + mg.b;
    const x = d3.scaleLinear().domain([0.3, 0.8]).range([mg.l, W - mg.r]).clamp(true);
    const y = d3.scaleBand().domain(rows.map(r => r.k)).range([mg.t, H - mg.b]).padding(0.3);
    const svg = d3.select(el).html("").append("svg").attr("class", "chart auc-chart").attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "AUC per score");
    svg.append("g").attr("class", "grid").selectAll("line").data([0.4, 0.6, 0.7]).join("line")
      .attr("x1", x).attr("x2", x).attr("y1", mg.t - 4).attr("y2", H - mg.b);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - mg.b})`)
      .call(d3.axisBottom(x).tickValues([0.4, 0.5, 0.6, 0.7]).tickSize(0).tickPadding(6)).call(g => g.select(".domain").remove());
    svg.append("line").attr("class", "chance-rule").attr("x1", x(0.5)).attr("x2", x(0.5)).attr("y1", mg.t - 8).attr("y2", H - mg.b);
    svg.append("text").attr("class", "series-label muted").attr("x", x(0.5)).attr("y", mg.t - 10).attr("text-anchor", "middle").text("chance");
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("class", d => `auc-row${d.k === score ? " sel" : ""}`)
      .attr("transform", d => `translate(0,${y(d.k)})`);
    g.append("text").attr("class", "row-label").attr("x", mg.l - 8).attr("y", y.bandwidth() / 2).attr("dy", "0.35em")
      .attr("text-anchor", "end").text(d => SCORE_INFO[d.k].label);
    // bar from 0.5 to the window's AUC, so below-chance scores point left
    g.append("rect").attr("class", "auc-bar").attr("y", 0).attr("height", y.bandwidth()).attr("rx", 2)
      .attr("x", d => x(Math.min(0.5, d.win ?? 0.5))).attr("width", d => Math.abs(x(d.win ?? 0.5) - x(0.5)));
    g.append("line").attr("class", "pooled-tick").attr("x1", d => x(d.pooled)).attr("x2", d => x(d.pooled))
      .attr("y1", -3).attr("y2", y.bandwidth() + 3);
    g.append("text").attr("class", "auc-val").attr("x", W - mg.r + 6).attr("y", y.bandwidth() / 2).attr("dy", "0.35em")
      .text(d => (d.win == null ? "–" : d.win.toFixed(2)));
    g.append("rect").attr("class", "hit").attr("x", 0).attr("width", W).attr("y", -3).attr("height", y.bandwidth() + 6)
      .on("pointermove", (ev, d) => showTooltip(ev, `<div class="t-title">${esc(SCORE_INFO[d.k].label)}</div>
        <div>AUC in ${cutoff - 10}–${cutoff - 1}: <strong>${d.win?.toFixed(3) ?? "–"}</strong></div>
        <div>all windows pooled: ${d.pooled.toFixed(3)}</div>
        <div class="t-sub">${esc(SCORE_INFO[d.k].text)}</div>`))
      .on("pointerleave", hideTooltip)
      .on("click", (ev, d) => setScore(d.k));
  }

  /** Details, step 2 (Trang): the ranked strip. For each score, this window's pairs lined up from
   *  highest score (left) to lowest (right); a gold tick is a pair who worked together again. A
   *  score that predicts reunions bunches the gold on the left. Pairs with the same score can't be
   *  told apart, so a tied run is shaded and its reunions are spread evenly across it (where they
   *  would land on average). */
  function drawStrip(el) {
    const css = getComputedStyle(document.documentElement), tok = n => css.getPropertyValue(n).trim();
    const rows = ctxRef.db.models.pairs.filter(p => p.cutoff === cutoff);
    const n = rows.length, nRe = rows.filter(p => p.reunion_shows > 0).length;
    const keys = ctxRef.db.models.scores;
    const W = el.clientWidth || 320, m = { l: 4, r: 44 }, rowH = 46, stripH = 16;
    const x = d3.scaleLinear().domain([0, n]).range([m.l, W - m.r]);
    const svg = d3.select(el).html("").append("svg").attr("width", W).attr("height", keys.length * rowH + 22)
      .attr("role", "img").attr("aria-label", "Pairs ranked by each score, with the pairs who reunited marked");
    const win = ctxRef.db.models.auc.windows.find(d => d.cutoff === cutoff) ?? {};
    keys.forEach((k, r) => {
      const sorted = [...rows].sort((a, b) => b[k] - a[k]);
      const y0 = r * rowH + 18, g = svg.append("g").style("cursor", "pointer").on("click", () => setScore(k));
      g.append("text").attr("x", m.l).attr("y", y0 - 6).attr("font-size", 11).attr("font-weight", k === score ? 700 : 400)
        .attr("fill", tok(k === score ? "--text-primary" : "--text-secondary")).text(SCORE_INFO[k].label);
      g.append("rect").attr("x", x(0)).attr("y", y0).attr("width", x(n) - x(0)).attr("height", stripH)
        .attr("fill", tok("--grid")).attr("stroke", k === score ? tok("--text-muted") : "none");
      // tied runs: shade the big ones, spread their reunions evenly
      const ticks = [];
      for (let i = 0; i < n;) {
        let j = i; while (j < n && sorted[j][k] === sorted[i][k]) j++;
        const re = sorted.slice(i, j).filter(p => p.reunion_shows > 0);
        if (j - i >= Math.max(5, n * 0.03)) g.append("rect").attr("x", x(i)).attr("y", y0).attr("width", x(j) - x(i)).attr("height", stripH)
          .attr("fill", tok("--text-muted")).attr("opacity", 0.5)
          .append("title").text(`${j - i} pairs tied at ${SCORE_INFO[k].fmt(sorted[i][k])}: the score can't order them`);
        re.forEach((p, t) => ticks.push({ p, pos: j - i > 1 ? i + (t + 0.5) * (j - i) / re.length : i + 0.5 }));
        i = j;
      }
      g.append("g").selectAll("rect").data(ticks).join("rect")
        .attr("x", d => x(d.pos) - 1).attr("y", y0 - 1).attr("width", 2).attr("height", stripH + 2).attr("fill", tok("--accent"))
        .on("pointermove", (ev, d) => showTooltip(ev, `<div class="t-title">${esc(nameOf(d.p.person_a))} & ${esc(nameOf(d.p.person_b))}</div>
          <div>${esc(SCORE_INFO[k].label)}: ${SCORE_INFO[k].fmt(d.p[k])} · ranked about ${Math.round(d.pos) + 1} of ${n}</div><div>✓ worked together again</div>`))
        .on("pointerleave", hideTooltip);
      if (win[k] != null) g.append("text").attr("x", W - m.r + 6).attr("y", y0 + stripH - 3).attr("font-size", 11)
        .attr("fill", tok("--text-secondary")).text(win[k].toFixed(2));
    });
    const yb = keys.length * rowH + 12;
    svg.append("text").attr("x", m.l).attr("y", yb).attr("font-size", 10).attr("fill", tok("--text-muted")).text("← highest score");
    svg.append("text").attr("x", W - m.r).attr("y", yb).attr("text-anchor", "end").attr("font-size", 10).attr("fill", tok("--text-muted")).text("lowest →");
    svg.append("text").attr("x", W - 2).attr("y", yb).attr("text-anchor", "end").attr("font-size", 10).attr("fill", tok("--text-muted")).text("AUC");
    return { n, nRe };
  }

  /** Reunion rate by score level, all windows: distinct values when few, else five equal groups. */
  function drawLevels(el) {
    const pairs = ctxRef.db.models.pairs;
    const vals = [...new Set(pairs.map(p => p[score]))].sort(d3.ascending);
    let bins;
    if (vals.length <= 6) {
      bins = vals.map(v => ({ label: SCORE_INFO[score].fmt(v), list: pairs.filter(p => p[score] === v) }));
    } else {
      const sorted = [...pairs].sort((a, b) => a[score] - b[score]);
      const q = 5;
      bins = d3.range(q).map(i => ({ label: ["lowest", "low", "middle", "high", "highest"][i], list: sorted.slice(Math.floor(i * sorted.length / q), Math.floor((i + 1) * sorted.length / q)) }));
    }
    // merge tiny groups at the top so every bar has enough pairs to mean something
    while (bins.length > 1 && bins.at(-1).list.length < 30) { const last = bins.pop(); bins.at(-1).list.push(...last.list); bins.at(-1).label += "+"; }
    for (const b of bins) { b.n = b.list.length; b.rate = d3.mean(b.list, p => +(p.reunion_shows > 0)); }
    const W = el.clientWidth || 320, H = 150, mg = { t: 16, r: 8, b: 34, l: 38 };
    const x = d3.scaleBand().domain(bins.map(b => b.label)).range([mg.l, W - mg.r]).padding(0.25);
    const y = d3.scaleLinear().domain([0, Math.max(0.1, d3.max(bins, b => b.rate))]).nice().range([H - mg.b, mg.t]);
    const svg = d3.select(el).html("").append("svg").attr("class", "chart level-chart").attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "Share of pairs who reunited, by score level");
    svg.append("g").attr("class", "grid").selectAll("line").data(y.ticks(3)).join("line").attr("x1", mg.l).attr("x2", W - mg.r).attr("y1", y).attr("y2", y);
    svg.append("g").attr("class", "axis").attr("transform", `translate(${mg.l},0)`)
      .call(d3.axisLeft(y).ticks(3).tickFormat(d3.format(".0%")).tickSize(0).tickPadding(6)).call(g => g.select(".domain").remove());
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - mg.b})`)
      .call(d3.axisBottom(x).tickSize(0).tickPadding(6)).call(g => g.select(".domain").remove());
    svg.append("text").attr("class", "series-label muted").attr("x", (mg.l + W - mg.r) / 2).attr("y", H - 4).attr("text-anchor", "middle")
      .text(vals.length <= 6 ? SCORE_INFO[score].label.toLowerCase() : `${SCORE_INFO[score].label} score, five equal groups of pairs`);
    svg.append("g").selectAll("path").data(bins).join("path").attr("class", "level-bar")
      .attr("d", b => { const x0 = x(b.label), w = x.bandwidth(), y0 = y(0), y1 = y(b.rate), r = Math.min(4, (y0 - y1) / 2);
        return `M${x0},${y0}V${y1 + r}Q${x0},${y1} ${x0 + r},${y1}H${x0 + w - r}Q${x0 + w},${y1} ${x0 + w},${y1 + r}V${y0}Z`; });
    svg.append("g").selectAll("rect").data(bins).join("rect").attr("class", "hit")
      .attr("x", b => x(b.label)).attr("width", x.bandwidth()).attr("y", mg.t).attr("height", H - mg.t - mg.b)
      .on("pointermove", (ev, b) => showTooltip(ev, `<div class="t-title">${esc(b.label)}</div>
        <div><strong>${pct(b.rate)}</strong> of ${b.n.toLocaleString()} pairs worked together again</div>`))
      .on("pointerleave", hideTooltip);
  }

  // --- pair, not team ----------------------------------------------------------------------------
  // The pair's team size is the smallest team among the shows they shared in the training window
  // (team = everyone credited on the show in this network mode). Bands as in step 16.

  const BANDS = [["2–3", 2, 3], ["4–5", 4, 5], ["6–8", 6, 8], ["9+", 9, Infinity]];
  let teamCache = null;
  function withTeams() {
    if (teamCache) return teamCache;
    const { db } = ctxRef;
    const size = new Map();
    for (const [show, rows] of db.creditsByShow) size.set(show, new Set(rows.filter(r => r[NETWORK]).map(r => r.person)).size);
    const showsIn = (p, T) => new Set(db.career(p, NETWORK).filter(c => c.year >= T - 10 && c.year < T).map(c => c.show));
    teamCache = db.models.pairs.map(p => {
      const a = showsIn(p.person_a, p.cutoff);
      const shared = db.career(p.person_b, NETWORK).filter(c => a.has(c.show) && c.year >= p.cutoff - 10 && c.year < p.cutoff);
      const team = d3.min(shared, c => size.get(c.show)) ?? 2;
      return { p, team, band: BANDS.findIndex(([, lo, hi]) => team >= lo && team <= hi) };
    });
    return teamCache;
  }

  /** Two small charts on the same team-size bands: the score's average (left) and the share of pairs
   *  who reunited (right). Separate y axes, so each reads on its own scale. */
  function drawTeamSize(el) {
    const rows = withTeams();
    const by = BANDS.map(([label], i) => {
      const list = rows.filter(r => r.band === i);
      return { label, n: list.length, score: d3.mean(list, r => r.p[score]), rate: d3.mean(list, r => +(r.p.reunion_shows > 0)) };
    });
    const W = el.clientWidth || 320, gap = 18, w = (W - gap) / 2, H = 150, mg = { t: 22, r: 4, b: 30, l: 34 };
    const svg = d3.select(el).html("").append("svg").attr("class", "chart team-chart").attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "Average score and reunion rate by team size");
    const panelChart = (x0, key, title, fmt, cls) => {
      const g = svg.append("g").attr("transform", `translate(${x0},0)`);
      const x = d3.scaleBand().domain(by.map(b => b.label)).range([mg.l, w - mg.r]).padding(0.25);
      const y = d3.scaleLinear().domain([0, d3.max(by, b => b[key]) || 1]).nice().range([H - mg.b, mg.t]);
      g.append("g").attr("class", "grid").selectAll("line").data(y.ticks(3)).join("line").attr("x1", mg.l).attr("x2", w - mg.r).attr("y1", y).attr("y2", y);
      g.append("g").attr("class", "axis").attr("transform", `translate(${mg.l},0)`)
        .call(d3.axisLeft(y).ticks(3).tickFormat(fmt).tickSize(0).tickPadding(4)).call(a => a.select(".domain").remove());
      g.append("g").attr("class", "axis").attr("transform", `translate(0,${H - mg.b})`)
        .call(d3.axisBottom(x).tickSize(0).tickPadding(6)).call(a => a.select(".domain").remove());
      g.append("text").attr("class", "series-label").attr("x", mg.l).attr("y", 10).text(title);
      g.append("g").selectAll("path").data(by).join("path").attr("class", cls)
        .attr("d", b => { const bx = x(b.label), bw = x.bandwidth(), y0 = y(0), y1 = y(b[key] || 0), r = Math.min(4, (y0 - y1) / 2);
          return `M${bx},${y0}V${y1 + r}Q${bx},${y1} ${bx + r},${y1}H${bx + bw - r}Q${bx + bw},${y1} ${bx + bw},${y1 + r}V${y0}Z`; });
      g.append("g").selectAll("rect").data(by).join("rect").attr("class", "hit")
        .attr("x", b => x(b.label)).attr("width", x.bandwidth()).attr("y", mg.t).attr("height", H - mg.t - mg.b)
        .on("pointermove", (ev, b) => showTooltip(ev, `<div class="t-title">Team of ${esc(b.label)}</div>
          <div>${b.n.toLocaleString()} pairs</div><div>average ${esc(SCORE_INFO[score].label.toLowerCase())}: ${SCORE_INFO[score].fmt(b.score)}</div>
          <div>worked together again: <strong>${pct(b.rate)}</strong></div>`))
        .on("pointerleave", hideTooltip);
    };
    panelChart(0, "score", `${SCORE_INFO[score].label} (average)`, d3.format(".2~f"), "team-bar score");
    panelChart(w + gap, "rate", "Worked together again", d3.format(".0%"), "team-bar rate");
    svg.append("text").attr("class", "series-label muted").attr("x", W / 2).attr("y", H - 4).attr("text-anchor", "middle").text("team size");
    return by;
  }

  /** Reunion rate by team size x shows together in the window: the partnership table. */
  function drawHeat(el) {
    const rows = withTeams();
    const COLS = [["1 show", 1, 1], ["2 shows", 2, 2], ["3+ shows", 3, Infinity]];
    const cells = [];
    BANDS.forEach((b, i) => COLS.forEach(([c, lo, hi], j) => {
      const list = rows.filter(r => r.band === i && r.p.shows_together >= lo && r.p.shows_together <= hi);
      cells.push({ i, j, row: b[0], col: c, n: list.length, rate: list.length ? d3.mean(list, r => +(r.p.reunion_shows > 0)) : null });
    }));
    const MIN_N = 15;
    const max = d3.max(cells.filter(c => c.n >= MIN_N), c => c.rate) || 1;
    const W = el.clientWidth || 320, mg = { t: 22, l: 54, r: 4, b: 4 }, cw = (W - mg.l - mg.r) / COLS.length, ch = 34;
    const H = mg.t + BANDS.length * ch + mg.b;
    const svg = d3.select(el).html("").append("svg").attr("class", "chart heat-chart").attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "Share of pairs who reunited by team size and shows together");
    svg.append("g").selectAll("text").data(COLS).join("text").attr("class", "series-label muted").attr("text-anchor", "middle")
      .attr("x", (d, j) => mg.l + j * cw + cw / 2).attr("y", 14).text(d => `${d[0]} together`);
    svg.append("g").selectAll("text").data(BANDS).join("text").attr("class", "row-label").attr("text-anchor", "end")
      .attr("x", mg.l - 8).attr("y", (d, i) => mg.t + i * ch + ch / 2).attr("dy", "0.35em").text(d => `team ${d[0]}`);
    const g = svg.append("g").selectAll("g").data(cells).join("g")
      .attr("transform", c => `translate(${mg.l + c.j * cw},${mg.t + c.i * ch})`);
    const level = c => (c.n >= MIN_N && c.rate != null ? Math.round(10 + 80 * Math.sqrt(c.rate / max)) : 0);
    g.append("rect").attr("class", c => `heat-cell${c.n < MIN_N ? " few" : ""}`).attr("x", 1).attr("y", 1).attr("width", cw - 2).attr("height", ch - 2).attr("rx", 3)
      .style("fill", c => (c.n < MIN_N ? null : `color-mix(in srgb, var(--accent) ${level(c)}%, var(--surface-1))`));
    g.append("text").attr("class", c => `heat-val${level(c) > 55 ? " on-dark" : ""}`).attr("x", cw / 2).attr("y", ch / 2).attr("dy", "0.35em")
      .attr("text-anchor", "middle").text(c => (c.n < MIN_N ? (c.n ? `few (${c.n})` : "–") : pct(c.rate)));
    g.append("rect").attr("class", "hit").attr("width", cw).attr("height", ch)
      .on("pointermove", (ev, c) => showTooltip(ev, `<div class="t-title">Team of ${esc(c.row)}, ${esc(c.col)} together</div>
        <div>${c.n.toLocaleString()} pair${c.n === 1 ? "" : "s"}${c.rate != null ? ` · <strong>${pct(c.rate)}</strong> worked together again` : ""}</div>
        ${c.n < MIN_N ? `<div class="t-sub">fewer than ${MIN_N} pairs: not coloured</div>` : ""}`))
      .on("pointerleave", hideTooltip);
    return cells;
  }

  // --- Guided steps (Trang) ---------------------------------------------------------------------

  /** Guided steps: one-show-team communities over all windows, for "bigclam" or "weighted". */
  function pooledCheck(method = "bigclam") {
    guide.pooledCheck ??= {};
    if (guide.pooledCheck[method]) return guide.pooledCheck[method];
    const { db } = ctxRef;
    let single = 0, communities = 0;
    for (const T of db.meta.network.cutoffs) {
      const c = showTeamCheck(db, NETWORK, T, method);
      single += c.single;
      communities += c.communities;
    }
    return (guide.pooledCheck[method] = { single, communities });
  }

  /** Guided steps: pooled AUC bars for the given scores (the first one highlighted), chance at 0.5. */
  function aucBars(keys) {
    const P = ctxRef.db.models.auc.pooled;
    return keys.map((k, i) => {
      const v = P[k], w = Math.max(0, Math.min(100, ((v - 0.3) / 0.5) * 100));
      return `<div class="guide-bar${i === 0 ? " sel" : ""}"><span class="guide-bar-label">${esc(SCORE_INFO[k].label)}</span>
        <span class="guide-bar-track"><span class="guide-bar-fill" style="width:${w}%"></span><span class="guide-bar-chance" style="left:40%"></span></span>
        <span class="guide-bar-val">${v.toFixed(2)}</span></div>`;
    }).join("");
  }

  /** Guided steps: the three pairs of step 3, with their real reunion rates (all windows). */
  function guessOptions() {
    const rows = withTeams();
    const rate = (band, lo, hi) => {
      const list = rows.filter(r => r.band === band && r.p.shows_together >= lo && r.p.shows_together <= hi);
      return { n: list.length, rate: d3.mean(list, r => +(r.p.reunion_shows > 0)) ?? 0 };
    };
    return [
      // the same pairs and outcome as steps 2 and 4: shows together are counted inside one 10-year
      // window, the outcome is a shared show in the next 10 years (step 16's report table counts
      // shows before each show instead, so its rates differ; see WORKLOG 2026-12-01)
      { key: "big", label: "Two people on a big team (9+ people); it was their only show together in the 10 years", ...rate(3, 1, 1) },
      { key: "small", label: "Two people on a small team (2–3 people); it was their only show together in the 10 years", ...rate(0, 1, 1) },
      { key: "partners", label: "Two people on a small team (2–3) who did 3 or more shows together in the 10 years", ...rate(0, 3, Infinity) },
    ];
  }

  /** Guided steps: the window's BigCLAM communities, each with the show team it matches (if any),
   *  the shows its members came from, and the colour the Collaboration graph tab gives it. */
  function windowCommunities(method = "bigclam") {
    const { db } = ctxRef;
    const rows = db.models.communities[method].filter(r => r.cutoff === cutoff);
    const teams = new Map();
    for (const c of db.credits) {
      if (!c[NETWORK] || c.year < cutoff - 10 || c.year >= cutoff) continue;
      if (!teams.has(c.show)) teams.set(c.show, new Set());
      teams.get(c.show).add(c.person);
    }
    // colours as in the graph tab (graph.js): strongest community per person, largest first
    const best = new Map();
    for (const r of rows) if (!best.has(r.person_id) || best.get(r.person_id).strength < r.strength) best.set(r.person_id, r);
    const order = [...d3.rollup([...best.values()], v => v.length, r => r.community_id)].sort((a, b) => b[1] - a[1]).map(d => d[0]);
    const slot = new Map(order.map((c, i) => [c, i]));
    const list = [...d3.group(rows, r => r.community_id)].map(([cid, rs]) => {
      const ids = rs.sort((a, b) => b.strength - a.strength).map(r => r.person_id);
      const str = new Map(rs.map(r => [r.person_id, r.strength]));   // Details panel: membership strength
      const exact = [...teams].find(([, t]) => ids.every(p => t.has(p)))?.[0];
      const shows = [...teams].map(([s, t]) => [s, ids.filter(p => t.has(p)).length]).filter(d => d[1] >= 2).sort((a, b) => b[1] - a[1]);
      return { cid, ids, str, exact, shows, slot: slot.get(cid) };
    }).sort((a, b) => b.ids.length - a.ids.length);
    const byId = new Map(list.map(c => [c.cid, c]));
    const of = new Map([...best].map(([p, r]) => [p, byId.get(r.community_id)]));   // person -> strongest community
    // person -> every community they belong to, strongest first (BigCLAM communities overlap)
    const all = new Map([...d3.group(rows, r => r.person_id)].map(([p, rs]) =>
      [p, rs.sort((a, b) => b.strength - a.strength).map(r => byId.get(r.community_id))]));
    return { list, teams, of, all };
  }

  /** Guided steps: a small drawing of one community: its members, a line for each pair who shared a
   *  show in the window, coloured by that show (the show most of them were on first). */
  function miniGraph(el, c, teams) {
    const css = getComputedStyle(document.documentElement), tok = n => css.getPropertyValue(n).trim();
    const showColour = new Map(c.shows.map(([s], i) => [s, i < 6 ? tok(`--cat-${i + 1}`) : tok("--text-muted")]));
    const links = [], seen = new Set();
    for (const [s] of c.shows) {
      const on = c.ids.filter(p => teams.get(s).has(p));
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
        const k = [on[i], on[j]].sort().join("|");
        if (!seen.has(k)) { seen.add(k); links.push({ source: on[i], target: on[j], show: s }); }
      }
    }
    const nodes = c.ids.map(id => ({ id }));
    const sim = d3.forceSimulation(nodes).force("link", d3.forceLink(links).id(d => d.id).distance(40))
      .force("charge", d3.forceManyBody().strength(-110)).force("center", d3.forceCenter(0, 0))
      .force("collide", d3.forceCollide(12)).stop();
    settle(sim, nodes, `${cutoff}|${c.cid}`);   // static layout, computed once per window
    // fit the drawing, but never smaller than 280 x 180 units, so a small community isn't blown up
    const [x0, x1] = d3.extent(nodes, d => d.x), [y0, y1] = d3.extent(nodes, d => d.y), pad = 30;
    const vw = Math.max(280, x1 - x0 + 2 * pad), vh = Math.max(180, y1 - y0 + 2 * pad);
    const svg = d3.select(el).append("svg").attr("class", "mini-graph")
      .attr("viewBox", [(x0 + x1) / 2 - vw / 2, (y0 + y1) / 2 - vh / 2, vw, vh])
      .attr("role", "img").attr("aria-label", "Members of one community, linked by the shows they shared");
    svg.append("g").selectAll("line").data(links).join("line")
      .attr("x1", l => l.source.x).attr("y1", l => l.source.y).attr("x2", l => l.target.x).attr("y2", l => l.target.y)
      .attr("stroke", l => showColour.get(l.show)).attr("stroke-width", 1.8).attr("stroke-opacity", 0.85);
    svg.append("g").selectAll("circle").data(nodes).join("circle").attr("cx", d => d.x).attr("cy", d => d.y).attr("r", 4.5)
      .attr("fill", tok("--text-secondary")).attr("stroke", tok("--page")).attr("stroke-width", 1.5)
      .on("pointermove", (ev, d) => showTooltip(ev, `<div class="t-title">${esc(nameOf(d.id))}</div>`)).on("pointerleave", hideTooltip);
    if (nodes.length <= 16) svg.append("g").selectAll("text").data(nodes).join("text").attr("x", d => d.x).attr("y", d => d.y - 8)
      .attr("text-anchor", "middle").attr("font-size", 10).attr("fill", tok("--text-primary"))
      .attr("stroke", tok("--page")).attr("stroke-width", 3).attr("paint-order", "stroke").text(d => short(d.id));
    const used = c.shows.filter(([s]) => links.some(l => l.show === s));   // only shows that colour a line
    const key = used.slice(0, 4).map(([s, n]) => `<span><i style="background:${showColour.get(s)}"></i><em>${esc(ctxRef.db.showById.get(s)?.title ?? s)}</em> (${n})</span>`).join("");
    d3.select(el).append("div").attr("class", "mini-key")
      .html(key + (used.length > 4 ? `<span>and ${used.length - 4} more shows</span>` : ""));
  }

  /** Guided steps: a static layout, computed the first time and reused after (saves recomputing on redraws). */
  function settle(sim, nodes, key) {
    const saved = layouts.get(key);
    if (saved) nodes.forEach(d => { [d.x, d.y] = saved.get(d.id) ?? [0, 0]; });
    else {
      for (let i = 0; i < 300; i++) sim.tick();
      layouts.set(key, new Map(nodes.map(d => [d.id, [d.x, d.y]])));
    }
  }

  /** Guided steps: the whole window's collaboration network, small and static (a line = a shared
   *  show in the window, as in the Collaboration graph tab). Every BigCLAM community gets its own
   *  colour (each person shows their strongest one; grey = none): hues spread evenly around the
   *  wheel at one lightness and chroma, so no group of colours reads as a category. Hovering a
   *  person lights up their community and names it underneath. Communities overlap: every member of
   *  the hovered community gets a ring in its colour (a member's fill shows their strongest
   *  community), and the caption counts members who show another colour and the hovered person's
   *  other communities. */
  function overviewGraph(el, wc, label = "BigCLAM", onPick = null) {
    const css = getComputedStyle(document.documentElement), tok = n => css.getPropertyValue(n).trim();
    const dark = d3.hcl(tok("--surface-1")).l < 50;
    const colourOf = new Map(wc.list.map((c, i) => [c.cid, d3.hcl((i * 137.508) % 360, 55, dark ? 70 : 58).formatHex()]));
    const NONE = tok("--map-theatre");
    const fill = id => { const c = wc.of.get(id); return c ? colourOf.get(c.cid) : NONE; };
    const links = [], seen = new Set();
    for (const team of wc.teams.values()) {
      const t = [...team];
      for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) {
        const k = [t[i], t[j]].sort().join("|");
        if (!seen.has(k)) { seen.add(k); links.push({ source: t[i], target: t[j] }); }
      }
    }
    const nodes = [...new Set([...wc.teams.values()].flatMap(t => [...t]))].map(id => ({ id }));
    const sim = d3.forceSimulation(nodes).force("link", d3.forceLink(links).id(d => d.id).distance(22).strength(0.7))
      .force("charge", d3.forceManyBody().strength(-22).distanceMax(200))
      .force("x", d3.forceX().strength(0.07)).force("y", d3.forceY().strength(0.07))
      .force("collide", d3.forceCollide(4.5)).stop();
    settle(sim, nodes, `${cutoff}|overview`);   // static layout, computed once per window
    const [x0, x1] = d3.extent(nodes, d => d.x), [y0, y1] = d3.extent(nodes, d => d.y), pad = 14;
    const svg = d3.select(el).append("svg").attr("class", "overview-graph")
      .attr("viewBox", [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad])
      .attr("role", "img").attr("aria-label", "Everyone in the window, linked by shared shows, coloured by their BigCLAM community");
    const line = svg.append("g").selectAll("line").data(links).join("line")
      .attr("x1", l => l.source.x).attr("y1", l => l.source.y).attr("x2", l => l.target.x).attr("y2", l => l.target.y)
      .attr("stroke", tok("--text-muted")).attr("stroke-opacity", 0.35).attr("stroke-width", 0.8);
    const dot = svg.append("g").selectAll("circle").data(nodes).join("circle").attr("cx", d => d.x).attr("cy", d => d.y).attr("r", 3.6)
      .attr("fill", d => fill(d.id)).attr("stroke", tok("--surface-1")).attr("stroke-width", 0.8).style("cursor", "pointer");
    const none = nodes.filter(d => !wc.of.get(d.id)).length;
    const cap = d3.select(el).append("figcaption").attr("class", "overview-cap");
    const idle = `<span>${label} found <strong>${wc.list.length} communities</strong> among these ${nodes.length} people.
      Each colour is one community${none ? `; <i style="background:${NONE}"></i>grey = in none (${none})` : ""}. <strong>Click the graph</strong> to turn on hover mode.</span>`;
    const idleOn = `<span>Hover mode on: hover over anyone to light up their community. Click outside the graph to turn it off.</span>`;
    cap.html(idle);
    const title = s => esc(ctxRef.db.showById.get(s)?.title ?? s);
    // Hover mode (Trang): a click anywhere in the graph's box turns hover mode on: hovering a person
    // lights up their community (the rest fades) and fills the card on the right; the last one stays
    // lit. A click outside the box turns it off and makes every colour vibrant again.
    let on = false;
    function select(d) {
      const c = wc.of.get(d.id), members = new Set(c?.ids ?? [d.id]);
      onPick?.(c, d.id, c ? colourOf.get(c.cid) : NONE);   // Details panel: show this community on the right
      // Overlaps: a member whose strongest community is another one keeps that colour as its fill,
      // so every member gets a ring in this community's colour; the caption says how many.
      const ring = c ? colourOf.get(c.cid) : null;
      dot.attr("opacity", x => (members.has(x.id) ? 1 : 0.15)).attr("r", x => (members.has(x.id) ? 5 : 3.6))
        .attr("stroke", x => (ring && members.has(x.id) ? ring : tok("--surface-1")))
        .attr("stroke-width", x => (ring && members.has(x.id) ? 2.2 : 0.8));
      dot.filter(x => members.has(x.id)).raise();
      line.attr("stroke-opacity", l => (members.has(l.source.id) && members.has(l.target.id) ? 0.9 : 0.06));
      const otherFill = c ? c.ids.filter(id => wc.of.get(id)?.cid !== c.cid).length : 0;
      const alsoIn = (wc.all.get(d.id) ?? []).filter(x => x.cid !== c?.cid).map(x => x.cid);
      cap.html(`<span>${c   /* one span, so the caption's flex layout keeps it one sentence */
        ? `<strong>${esc(nameOf(d.id))}</strong> is in community ${c.cid}, ${c.ids.length} people:
           ${c.exact ? `<strong>✓ exactly the team of <em>${title(c.exact)}</em></strong>` : `its ${c.ids.length} members are spread over ${c.shows.length} shows (the most, ${c.shows[0]?.[1] ?? 0}, on <em>${title(c.shows[0]?.[0])}</em>)`}.
           ${alsoIn.length ? `${esc(nameOf(d.id))} is also in ${alsoIn.length > 1 ? `communities ${alsoIn.slice(0, -1).join(", ")} and ${alsoIn.at(-1)}` : `community ${alsoIn[0]}`}.` : ""}
           ${otherFill ? `<span class="overview-note">Communities overlap: ${otherFill} of these ${c.ids.length} ${otherFill === 1 ? "belongs" : "belong"} more strongly to another
             community, so ${otherFill === 1 ? "that dot shows" : "their dots show"} that colour. The ring marks everyone in community ${c.cid}.</span>` : ""}`
        : `<strong>${esc(nameOf(d.id))}</strong> is in no community.`}</span>`);
    }
    function reset() {
      dot.attr("opacity", 1).attr("r", 3.6).attr("stroke", tok("--surface-1")).attr("stroke-width", 0.8);
      line.attr("stroke-opacity", 0.35);
      cap.html(idle);
    }
    const setOn = v => { on = v; el.classList.toggle("hover-on", v); if (!v) reset(); };
    dot.on("pointerenter", (ev, d) => { if (on) select(d); })
      .on("click", (ev, d) => select(d));   // the click that turns hover mode on also picks this person
    el.addEventListener("click", () => { if (!on) { setOn(true); cap.html(idleOn); } });
    const away = ev => {
      if (!el.isConnected) return document.removeEventListener("click", away);   // graph was redrawn
      if (on && !el.contains(ev.target)) setOn(false);
    };
    document.addEventListener("click", away);
  }

  /** Guided steps: the two drawn examples: the one-show community whose members have the most
   *  shows in their whole careers (better-known names), and the biggest community that spans shows. */
  function examples(wc) {
    const career = id => ctxRef.db.career(id, NETWORK).length;
    const exEx = d3.greatest(wc.list.filter(c => c.exact && c.ids.length >= 4), c => d3.mean(c.ids, career));
    return { exEx, exMix: wc.list.find(c => !c.exact) };
  }

  /** Guided steps: a community's three busiest members: [id, shows in their career up to the end of the window]. */
  function busiest(c) {
    const by = id => ctxRef.db.career(id, NETWORK).filter(x => x.year < cutoff).length;
    return c.ids.map(id => [id, by(id)]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  }

  /** Guided steps: one table row per community: id, size, first members, what it really is. */
  function commRow(c) {
    const db = ctxRef.db, title = s => esc(db.showById.get(s)?.title ?? s);
    return `<tr><td>${c.cid}</td><td>${c.ids.length}</td>
      <td>${c.ids.slice(0, 4).map(id => esc(nameOf(id))).join(", ")}${c.ids.length > 4 ? `, +${c.ids.length - 4}` : ""}</td>
      <td>${c.exact ? `✓ the team of <em>${title(c.exact)}</em> (${db.showById.get(c.exact)?.year ?? ""})`
        : `spread over ${c.shows.length} shows (the most, ${c.shows[0]?.[1] ?? 0} of ${c.ids.length}, on <em>${title(c.shows[0]?.[0])}</em>)`}</td></tr>`;
  }

  /** Details for step 4: AUC per window, plain vs weighted BigCLAM, with chance at 0.5 and this window marked. */
  function drawWindowAuc(el) {
    const css = getComputedStyle(document.documentElement), tok = n => css.getPropertyValue(n).trim();
    const rows = ctxRef.db.models.auc.windows;
    const W = el.clientWidth || 320, H = 170, m = { t: 12, r: 70, b: 24, l: 34 };
    const x = d3.scaleLinear().domain(d3.extent(rows, d => d.cutoff - 10)).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0.3, 0.8]).range([H - m.b, m.t]);
    const svg = d3.select(el).append("svg").attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "AUC per window for plain and weighted BigCLAM");
    for (const v of [0.4, 0.5, 0.6, 0.7]) {
      svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(v)).attr("y2", y(v))
        .attr("stroke", v === 0.5 ? tok("--text-muted") : tok("--grid")).attr("stroke-dasharray", v === 0.5 ? "3 3" : null);
      svg.append("text").attr("x", m.l - 6).attr("y", y(v) + 3).attr("text-anchor", "end").attr("font-size", 10)
        .attr("fill", tok("--text-muted")).text(v.toFixed(1));
      if (v === 0.5) svg.append("text").attr("x", m.l + 4).attr("y", y(v) - 4).attr("font-size", 10)
        .attr("fill", tok("--text-muted")).text("chance");
    }
    for (const t of x.ticks(5)) svg.append("text").attr("x", x(t)).attr("y", H - 6).attr("text-anchor", "middle")
      .attr("font-size", 10).attr("fill", tok("--text-muted")).text(t);
    const series = [["bigclam", tok("--text-muted"), "plain"], ["weighted", tok("--series-1"), "weighted"]];
    for (const [k, colour, label] of series) {
      const pts = rows.filter(d => d[k] != null);
      svg.append("path").datum(pts).attr("fill", "none").attr("stroke", colour).attr("stroke-width", 2)
        .attr("d", d3.line().x(d => x(d.cutoff - 10)).y(d => y(d[k])));
      const last = pts.at(-1);
      svg.append("text").attr("x", W - m.r + 6).attr("y", y(last[k]) + 4).attr("font-size", 11).attr("fill", colour).text(label);
    }
    const now = rows.find(d => d.cutoff === cutoff);
    if (now) svg.append("line").attr("x1", x(cutoff - 10)).attr("x2", x(cutoff - 10)).attr("y1", m.t).attr("y2", H - m.b)
      .attr("stroke", tok("--accent")).attr("stroke-width", 1.5);
  }

  /** Details panel, step 1: the community of the person hovered in the step 1 graph (hover mode): its number, what
   *  it really is, and every member (strongest first) with a bar for how strongly BigCLAM ties them
   *  to it, their shows in the window and the other communities they are in. Stays until the next hover. */
  function commCard(c, personId, colour, wc) {
    const el = ctxRef.panel.querySelector(".comm-card");
    if (!el) return;
    const { db } = ctxRef, title = s => esc(db.showById.get(s)?.title ?? s);
    if (!c) {
      el.innerHTML = `<p class="comm-card-head"><i style="background:${colour}"></i><strong>${esc(nameOf(personId))}</strong> is in no community
        in ${cutoff - 10}–${cutoff - 1}.</p><p class="hint">BigCLAM didn't tie them strongly enough to any group.</p>`;
      return;
    }
    const showsOf = id => [...wc.teams].filter(([, t]) => t.has(id)).map(([s]) => s);
    const max = d3.max(c.ids, id => c.str.get(id)) || 1;
    el.innerHTML = `<p class="comm-card-head"><i style="background:${colour}"></i><strong>Community ${c.cid}</strong>
        <span class="roles">${c.ids.length} people · ${cutoff - 10}–${cutoff - 1}</span></p>
      <p class="sub">${c.exact ? `Exactly the team of <em>${title(c.exact)}</em> (${db.showById.get(c.exact)?.year ?? ""}).`
        : `Spread over ${c.shows.length} shows; the most members (${c.shows[0]?.[1] ?? 0}) were on <em>${title(c.shows[0]?.[0])}</em>.`}</p>
      <p class="hint">Equal bars: one tight team, everyone worked with everyone. A few longer bars: a core team who kept
        working together, plus people who passed through.</p>
      <ol class="comm-members">${c.ids.map(id => {
        const other = (wc.all.get(id) ?? []).filter(x => x.cid !== c.cid).map(x => x.cid), sh = showsOf(id);
        return `<li class="${id === personId ? "on" : ""}"><span class="cm-bar"><b style="width:${Math.max(4, 100 * c.str.get(id) / max)}%;background:${colour}"></b></span>
          <div><strong>${esc(nameOf(id))}</strong>
            <div class="where">${sh.slice(0, 3).map(s => `<em>${title(s)}</em>`).join(", ")}${sh.length > 3 ? ` and ${sh.length - 3} more` : ""}</div>
            ${other.length ? `<div class="where">also in ${other.length > 1 ? "communities" : "community"} ${other.join(", ")}</div>` : ""}</div></li>`;
      }).join("")}</ol>`;
  }

  /** Details panel follows the open step (Trang): the step opened on the left picks the matching
   *  section on the right, which scrolls into view and is marked; with no step open, nothing is dimmed. */
  function showDetails(n, smooth = true) {
    const panel = ctxRef.panel, sec = n ? panel.querySelector(`.pred-sec[data-for="${n}"]`) : null;
    panel.classList.toggle("has-active", !!sec);
    panel.querySelectorAll(".pred-sec").forEach(x => x.classList.toggle("active", x === sec));
    panel.scrollTo({ top: sec ? sec.offsetTop - 8 : 0, behavior: smooth ? "smooth" : "auto" });
  }

  /** Guided steps: the story column (covers the map). */
  function storyHtml(wc) {
    const { db } = ctxRef;
    const done = k => guide.shown.has(k) || (k === 3 && guide.guess != null);
    // Collapsed steps (Trang): each step shows only its question and a toggle; one step is open at a
    // time, and opening it shows that step's details on the right
    const step = (n, q, body) => `<li class="guide-step${done(n) ? " done" : ""}${guide.open === n ? " open" : ""}">
      <button type="button" class="guide-q" data-open="${n}" aria-expanded="${guide.open === n}"><span class="guide-n">${n}</span>
        <span class="guide-q-text">${q}</span><span class="guide-chev" aria-hidden="true">▾</span></button>
      ${guide.open === n ? `<div class="guide-body">${body}</div>` : ""}</li>`;
    const steps = [];
    const win = `${cutoff - 10}–${cutoff - 1}`;
    const title = s => esc(db.showById.get(s)?.title ?? s), yearOf = s => db.showById.get(s)?.year ?? "";

    // 1. communities = show teams
    const pc = pooledCheck(), single = wc.list.filter(c => c.exact).length;
    const { exEx, exMix } = examples(wc);
    const ordered = [...wc.list.filter(c => c.exact), ...wc.list.filter(c => !c.exact)];
    const rowsShown = guide.allRows ? ordered : [...wc.list.filter(c => c.exact).slice(0, 4), ...wc.list.filter(c => !c.exact).slice(0, 2)];
    const row = commRow;
    steps.push(step(1, "What kinds of groups does BigCLAM find?", `
      <p class="guide-a">BigCLAM learns overlapping groups of people (communities) from who worked with whom in ${win}.
        Below, everyone from those years: a line means two people shared a show. <strong>Click the graph</strong>, then hover over
        people to light up their community (click outside it to stop). What do you notice about the groups it finds?</p>
      <figure class="overview" data-overview></figure>
      ${done(1) ? `
        <p class="guide-a"><strong>Most communities that BigCLAM found are just one show's team.</strong> Across all windows, <strong>${pc.single} of ${pc.communities}</strong>
          communities (${pct(pc.single / pc.communities)}) are exactly the creative team of a single show; in ${win}, ${single} of ${wc.list.length}.</p>
        <div class="mini-figs">
          ${exEx ? `<figure class="mini" data-mini="exact"><figcaption><strong>Community ${exEx.cid} (${win}): one show.</strong> Every line is the same colour:
            all ${exEx.ids.length} people were on <em>${title(exEx.exact)}</em>.</figcaption></figure>` : ""}
          ${exMix ? `<figure class="mini" data-mini="mixed"><figcaption><strong>Community ${exMix.cid} (${win}): the exception.</strong> Lines of many colours:
            ${exMix.ids.length} people across ${exMix.shows.length} shows. Its busiest members, with their Broadway shows by ${cutoff - 1}:
            ${busiest(exMix).map(([id, n]) => `${esc(nameOf(id))} (${n})`).join(", ")}.</figcaption></figure>` : ""}
        </div>
        <table class="comm-table"><thead><tr><th>Community</th><th>People</th><th>Who's in it</th><th>What it really is</th></tr></thead>
          <tbody>${rowsShown.map(row).join("")}</tbody></table>
        <p class="hint">✓ = every member was on that one show. In the drawings, each line is coloured by the show the two shared.
          ${wc.list.length > rowsShown.length || guide.allRows ? `<button type="button" class="link-btn guide-rows">${guide.allRows ? "show fewer" : `show all ${wc.list.length}`}</button>` : ""}</p>
        <p class="guide-a guide-take">A community that is just one show's team can't tell apart people who already worked together,
          so it can't say who will work together again. The few that reach across shows are usually bigger groups around busier people.</p>`
      : `<button type="button" class="btn guide-btn" data-guide="1">What did you notice? Show me</button>`}`));

    // 2. AUC: coin flip. All four steps are always listed, so users see how many there are and can
    // skip; each answer stays hidden until that step's own button is clicked (Guided steps)
    {
      const bars = aucBars(["bigclam", "shows_together", "activity"]);
      // no button (Trang): the result shows as soon as the step is opened, which counts as answered
      steps.push(step(2, "Can BigCLAM tell which pairs will work together again?",
        `<p class="guide-a">No better than a coin flip. AUC is how often a pair who reunited is ranked above one who didn't;
            0.5 (the line) is chance. Over all ${db.models.auc.windows.length} windows:</p>${bars}
          <p class="guide-a">Simply counting shows together, or checking that both are still working, does better. BigCLAM's communities don't predict who works together again.</p>`));
    }

    // 3. guess: partnerships, not communities
    {
      const opts = guessOptions(), best = d3.greatest(opts, o => o.rate);
      const by = BANDS.map((b, i) => d3.mean(withTeams().filter(r => r.band === i), r => r.p.bigclam));
      steps.push(step(3, "Then what does predict a reunion?",
        `<p class="guide-a"><strong>Guess first: which pair is most likely to work together again?</strong> Take any 10 years, say ${win}, and a pair who worked together in them. Which pair is most likely to share
          a show again in the following 10 years (${cutoff}–${cutoff + 9})?</p>` +
        (guide.guess == null
          ? `<div class="guide-opts">${opts.map(o => `<button type="button" class="btn guide-opt" data-guess="${o.key}">${esc(o.label)}</button>`).join("")}</div>`
          : `<div class="guide-opts answered">${opts.map(o => `<div class="guide-res${o.key === best.key ? " best" : ""}${o.key === guide.guess ? " picked" : ""}">
                <span class="guide-res-rate">${pct(o.rate)}</span><span>${esc(o.label)}${o.key === guide.guess ? " <em>(your guess)</em>" : ""}</span></div>`).join("")}</div>
            <p class="guide-a">${guide.guess === best.key ? "Right." : "Not quite."} Having already worked together matters most, and huge teams
              almost never reunite. BigCLAM points the other way: its average score is ${d3.format(".2f")(by[3])} for pairs from 9+ teams
              and ${d3.format(".2f")(by[0])} for pairs from 2–3 teams.</p>
            <p class="hint">Rates over all ${ctxRef.db.models.auc.windows.length} windows, ${ctxRef.db.models.pairs.length.toLocaleString()} pairs.</p>`)));
    }

    // 4. what if: weighted BigCLAM (exploratory, after H3)
    {
      const pw = pooledCheck("weighted"), wcw = done(4) ? windowCommunities("weighted") : null;
      steps.push(step(4, `What if BigCLAM knew how big each team was? <span class="guide-tag">exploratory</span>`, `
        <p class="guide-a">Big teams rarely work together again (step 3), yet plain BigCLAM treats every shared show the same.
          The <strong>weighted</strong> version counts a link by team size: a show shared by a duo counts 1, by a 20-person revue only 1/19.</p>
        ${done(4) ? `
          <figure class="overview" data-overview-w></figure>
          <p class="guide-a">Same people in the same places as in step 1; only the colours (communities) changed. Click it and hover to compare:
            <strong>${pct(pw.single / pw.communities)}</strong> of weighted communities are one show's team over all windows
            (${pw.single} of ${pw.communities}), against <strong>${pct(pc.single / pc.communities)}</strong> for plain BigCLAM;
            in ${win}, ${wcw.list.filter(c => c.exact).length} of ${wcw.list.length}. More of its groups reach across shows.</p>
          <p class="guide-a">And it predicts better (AUC over all ${db.models.auc.windows.length} windows; 0.5 is chance):</p>
          ${aucBars(["weighted", "bigclam", "shows_together", "activity"])}
          <p class="guide-a guide-take">Weighting by team size turns BigCLAM from a coin flip into something as good as counting shows
            together, but still not as good as "both still working". Treat it as a promising lead, not a settled answer.</p>`
        : `<button type="button" class="btn guide-btn" data-guide="4">Show me the weighted version</button>`}`));
    }
    const answered = [1, 2, 3, 4].filter(done).length;
    return `<div class="story-inner">
      <h2>Do BigCLAM's communities predict who works together again?</h2>
      <p class="sub">Three questions and a what-if; open them in any order, and each one's details appear on the right.
        Window: ${win}; move the timeline to change it.</p>
      <div class="guide-progress"><strong>4 questions</strong> · ${answered} answered</div>
      <ol class="guide">${steps.join("")}</ol>
      <p class="guide-a">Now explore on your own: every chart is in the panel on the right.
        ${answered ? `<button type="button" class="link-btn guide-reset">Start over</button>` : ""}</p></div>`;
  }

  /** Guided steps: draw the story column and wire its buttons. */
  function renderStory() {
    if (!story) return;
    const wc = windowCommunities(), top0 = story.scrollTop;
    story.innerHTML = storyHtml(wc);
    story.scrollTop = top0;
    const { exEx, exMix } = examples(wc);
    const fig = story.querySelector('[data-mini="exact"]'), fig2 = story.querySelector('[data-mini="mixed"]');
    if (fig && exEx) miniGraph(fig, exEx, wc.teams);
    if (fig2 && exMix) miniGraph(fig2, exMix, wc.teams);
    const ov = story.querySelector("[data-overview]");
    if (ov) overviewGraph(ov, wc, "BigCLAM", (c, id, colour) => commCard(c, id, colour, wc));
    const ovw = story.querySelector("[data-overview-w]");   // step 4: same layout, weighted communities
    if (ovw) overviewGraph(ovw, windowCommunities("weighted"), "Weighted BigCLAM");
    // scroll only the story column to step n (scrollIntoView would also scroll the page)
    const toStep = n => { const el = story.querySelectorAll(".guide-step")[n - 1];
      if (el) story.scrollTo({ top: story.scrollTop + el.getBoundingClientRect().top - story.getBoundingClientRect().top - 8, behavior: "smooth" }); };
    const redraw = n => { renderStory(); toStep(n); };
    // open / close a step: the right panel shows the open step's details
    story.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => {
      const n = +b.dataset.open;
      guide.open = guide.open === n ? 0 : n;
      if (guide.open === 2) guide.shown.add(2);   // step 2 has no button: opening it answers it
      renderStory();
      if (guide.open) toStep(n);
      showDetails(guide.open);
    }));
    story.querySelectorAll("[data-guide]").forEach(b => b.addEventListener("click", () => { guide.shown.add(+b.dataset.guide); redraw(+b.dataset.guide); }));
    story.querySelectorAll("[data-guess]").forEach(b => b.addEventListener("click", () => { guide.guess = b.dataset.guess; redraw(3); }));
    story.querySelector(".guide-rows")?.addEventListener("click", () => { guide.allRows = !guide.allRows; renderStory(); });
    story.querySelector(".guide-reset")?.addEventListener("click", () => { guide.shown.clear(); guide.guess = null; guide.allRows = false; guide.open = 0; renderStory(); story.scrollTop = 0; showDetails(0); });
  }

  /** Guided steps: the story covers the map; the map stays in the layout, invisible, so stage.js keeps sizing it. */
  function mountStory(ctx) {
    const box = ctx.map.svg.node().closest(".stage-map");
    box.style.position = "relative";
    [...box.children].forEach(c => { c.dataset.storyVis = c.style.visibility; c.style.visibility = "hidden"; });
    story = document.createElement("div");
    story.className = "pred-story";
    box.appendChild(story);
  }
  function unmountStory() {
    const box = story?.parentElement;
    story?.remove();
    story = null;
    box && [...box.children].forEach(c => { c.style.visibility = c.dataset.storyVis ?? ""; delete c.dataset.storyVis; });
  }

  const pairRow = d => `<li data-key="${d.person_a + d.person_b}" class="${d.reunion_shows > 0 ? "reunion" : ""}">
    <span class="yr">#${d.rank}</span>
    <div><strong>${esc(nameOf(d.person_a))} & ${esc(nameOf(d.person_b))}</strong>
      <span class="roles">${SCORE_INFO[score].fmt(d[score])}</span>
      <div class="where">${d.met ? `last together on <em>${esc(d.met.show?.title)}</em> (${d.met.year})` : ""}${d.shows_together > 1 ? ` · ${d.shows_together} shows together` : ""}</div>
      <div class="${d.reunion_shows > 0 ? "again" : "still"}">${d.reunion_shows > 0
        ? `✓ again${d.again ? `: <em>${esc(d.again.show?.title)}</em> (${d.again.year})` : ""}`
        : "✗ no show together in the next 10 years"}</div>
    </div></li>`;

  function fillPanel() {
    const { db, panel } = ctxRef;
    const info = SCORE_INFO[score];
    const w = db.models.auc.windows.find(d => d.cutoff === cutoff);
    const hits = top.filter(d => d.reunion_shows > 0).length;
    const base = w ? w.reunited / w.pairs : 0;
    const tieTop = ranked.filter(p => p[score] === ranked[0]?.[score]).length;
    const tieMost = d3.greatest(d3.rollups(ranked, v => v.length, p => p[score]), d => d[1]);
    // Details panel (Trang): four sections, one per story step, in the story's order; the panel
    // scrolls to the section of the open step (showDetails). Ruby's charts and lists are
    // unchanged, only grouped; step 4 adds AUC per window (plain vs weighted) and the weighted communities.
    const wcw = windowCommunities("weighted");
    const sec = (n, title, body) => `<section class="pred-sec" data-for="${n}"><p class="pred-sec-tag">Details · step ${n}</p><h3>${title}</h3>${body}</section>`;
    panel.innerHTML = `
      <h2>Details</h2>
      <p class="sub">This panel follows the story on the left: as you read a step, its details appear here.
        Window: ${cutoff - 10}–${cutoff - 1}; each pair is scored from these years and checked against ${cutoff}–${cutoff + 9}.</p>
      ${sec(1, "Who is in this community?", `<div class="comm-card"><p class="hint">Click the graph on the left, then hover over anyone:
        their community's number and everyone in it appear here, and stay until you hover over someone else.</p></div>`)}
      ${sec(2, "How well each score ranks the pairs", `
        <div class="seg score-seg" role="group" aria-label="Score">
          ${db.models.scores.map(k => `<button type="button" data-score="${k}" aria-pressed="${k === score}">${esc(SCORE_INFO[k].label)}</button>`).join("")}
        </div>
        <p class="hint">${esc(info.text)}</p>
        <h4>Where the reunions land, ${cutoff - 10}–${cutoff - 1}</h4>
        <div class="strip-wrap"></div>
        <p class="strip-read hint"></p>
        <h4>AUC</h4>
        <div class="auc-wrap"></div>
        <p class="hint">Bar: this window. Tick: all ${db.models.auc.windows.length} windows pooled. AUC is how often a pair who reunited
          outranks one who didn't; 0.5 is a coin flip. Click a row to switch score.</p>
        <h4>Does a higher score mean more reunions?</h4>
        <div class="level-wrap"></div>
        <p class="hint">All windows, ${db.models.pairs.length.toLocaleString()} pairs; ${pct(d3.mean(db.models.pairs, p => +(p.reunion_shows > 0)))} reunite overall.</p>`)}
      ${sec(3, "What predicts a reunion", `
        <h4>It's the pair, not the team</h4>
        <p class="sub">Why communities miss: big teams (revues, many writers) make dense communities, so BigCLAM scores
          their pairs high, but those pairs rarely work together again. Compare the two charts for each score.</p>
        <div class="team-wrap"></div>
        <p class="team-read hint"></p>
        <h4>Partnerships predict reunions</h4>
        <div class="heat-wrap"></div>
        <p class="heat-read hint"></p>
        <h4>Top ${TOP} pairs, ${cutoff - 10}–${cutoff - 1}, by ${esc(info.label.toLowerCase())}</h4>
        <p class="pred-sum"><strong>${hits} of ${TOP}</strong> worked together again, against ${pct(base)} of all
          ${w?.pairs ?? ranked.length} pairs in this window${base ? ` (${(hits / TOP / base).toFixed(1)}×)` : ""}.
          ${tieTop > TOP ? `<br>${tieTop} pairs tie at the top score, so this top ${TOP} is partly arbitrary.` : ""}
          ${tieMost && tieMost[1] > ranked.length / 2 ? `<br>${pct(tieMost[1] / ranked.length)} of pairs have the same score (${info.fmt(tieMost[0])}): the score can't tell them apart.` : ""}</p>
        <p class="hint">✓ = worked together again in ${cutoff}–${cutoff + 9}, with the show; ✗ = did not. Click a pair to open both careers.</p>
        <ol class="pair-list event-list">${top.map(pairRow).join("")}</ol>
        <h4>Missed: reunited, but ranked low</h4>
        <ol class="pair-list event-list missed">${missed.map(pairRow).join("") || `<li class="none">No pair reunited in this window.</li>`}</ol>`)}
      ${sec(4, "Weighted BigCLAM", `
        <p class="sub">A link from a show counts 1 ÷ (team size − 1): 1 for a duo, 1/19 for a 20-person revue.</p>
        <h4>AUC in every window</h4>
        <div class="wauc-wrap"></div>
        <p class="hint">${(() => {   // counted from the data, not assumed
          const ws = db.models.auc.windows.filter(d => d.bigclam != null && d.weighted != null);
          const better = ws.filter(d => d.weighted > d.bigclam).length, above = ws.filter(d => d.weighted > 0.5).length;
          const plainAbove = ws.filter(d => d.bigclam > 0.5).length;
          return `Weighted (red) beats plain (grey) in ${better} of ${ws.length} windows and is above chance in ${above}; plain is above chance in ${plainAbove}.`;
        })()} Gold line: this window.</p>
        <h4>Weighted communities, ${cutoff - 10}–${cutoff - 1}</h4>
        <p class="hint">${wcw.list.filter(c => c.exact).length} of ${wcw.list.length} are one show's team (plain BigCLAM: ${comm?.check ? `${comm.check.single} of ${comm.check.communities}` : "–"}).</p>
        <table class="comm-table"><thead><tr><th>Community</th><th>People</th><th>Who's in it</th><th>What it really is</th></tr></thead>
          <tbody>${wcw.list.slice(0, 8).map(commRow).join("")}</tbody></table>
        ${wcw.list.length > 8 ? `<p class="hint">The 8 largest of ${wcw.list.length}.</p>` : ""}`)}`;
    drawWindowAuc(panel.querySelector(".wauc-wrap"));
    const st = drawStrip(panel.querySelector(".strip-wrap"));
    panel.querySelector(".strip-read").innerHTML = `Each row lines up this window's ${st.n} pairs from highest score (left) to lowest (right).
      <strong>Gold = one of the ${st.nRe} pairs who worked together again</strong> in ${cutoff}–${cutoff + 9}. A score that predicts
      reunions bunches the gold on the left; gold spread evenly is a coin flip. Grey shading = pairs tied on the same score (the score
      can't order them, so their gold is spread evenly). Number on the right: this window's AUC. Click a row to pick that score.`;
    drawAuc(panel.querySelector(".auc-wrap"));
    drawLevels(panel.querySelector(".level-wrap"));
    const by = drawTeamSize(panel.querySelector(".team-wrap"));
    const first = by[0], last = by.at(-1);
    const up = last.score > first.score, avg = d3.format(".2~f");
    panel.querySelector(".team-read").innerHTML = `All windows. Pairs from teams of ${first.label} reunite ${pct(first.rate)}, teams of ${last.label} ${pct(last.rate)}.
      ${esc(SCORE_INFO[score].label)} ${up ? `<strong>rises</strong> with team size (${avg(first.score)} → ${avg(last.score)}): it points the wrong way.`
        : `falls with team size (${avg(first.score)} → ${avg(last.score)}), the same way as reunions${score === "weighted" ? " (by design: its weights shrink big teams)" : ""}.`}
      A pair's team is the smallest show they shared in the window.`;
    const cells = drawHeat(panel.querySelector(".heat-wrap"));
    const c = (i, j) => cells.find(x => x.i === i && x.j === j);
    panel.querySelector(".heat-read").innerHTML = `Share of pairs who worked together again in the next 10 years, all windows.
      Doing more shows together matters most (small teams: ${pct(c(0, 0).rate)} after one show, ${pct(c(0, 2).rate ?? 0)} after 3+);
      among first-time pairs, small teams still beat big ones (${pct(c(0, 0).rate)} vs ${pct(c(3, 0).rate)}).
      Pale or "few" cells have fewer than 15 pairs.`;
    panel.querySelectorAll(".seg button[data-score]").forEach(b => b.addEventListener("click", () => setScore(b.dataset.score)));
    panel.querySelectorAll(".seg button[data-method]").forEach(b => b.addEventListener("click", () => go({ method: b.dataset.method })));
    // No map (Trang): hovering the communities list used to highlight them on the map; nothing to do now
    renderStory();   // Guided steps: the story follows the window
    requestAnimationFrame(() => showDetails(guide.open, false));   // Details panel: line up with the open step
    const all = [...top, ...missed];
    panel.querySelectorAll(".pair-list li[data-key]").forEach(li => {
      const d = all.find(x => x.person_a + x.person_b === li.dataset.key);
      li.addEventListener("click", () => openCareers(d));   // No map (Trang): no hover highlight on the map
    });
  }

  /** Change score / map / method through the URL (Back works, the tab remembers it). Picking a
   *  BigCLAM score also shows that method's communities. */
  function go(over) {
    const next = { score, map: mapView, method, year: ctxRef.state.year, ...over };
    if (over.score === "bigclam" || over.score === "weighted") next.method = over.score;
    location.hash = `#predict?${new URLSearchParams(next)}`;
  }
  function setScore(k) { if (k !== score) go({ score: k }); }

  function readParams(p) {
    const s = p.get("score");
    if (s && SCORE_INFO[s] && ctxRef.db.models.scores.includes(s)) score = s;
    if (["pairs", "communities"].includes(p.get("map"))) mapView = p.get("map");
    if (["bigclam", "weighted"].includes(p.get("method"))) method = p.get("method");
    else if (score === "bigclam" || score === "weighted") method = score;
  }

  function apply(year, force = false) {
    const T = cutoffFor(ctxRef.db, year);
    if (T === cutoff && !force) return;
    cutoff = T;
    rank();
    setupComm();
    // Guided steps: no drawMap(): the map is hidden on this tab, so nothing is drawn on it
    const scrollTop = ctxRef.panel.scrollTop;
    fillPanel();
    ctxRef.panel.scrollTop = scrollTop;
  }

  return {
    id: "predict", label: "Predict", caption: "Who reunites?", usesYear: true,

    enter(ctx) {
      ctxRef = ctx;
      cutoff = null;
      if (!ctx.db.models) {
        ctx.panel.innerHTML = `<h2>Who works together again?</h2><p class="hint">viz/data/models.json is missing: run scripts/17_export_model_viz.py.</p>`;
        return;
      }
      readParams(ctx.state.params);
      mountStory(ctx);   // Guided steps
      const cut = ctx.db.meta.network.cutoffs;
      ctx.setRange([cut[0] - 10, cut[cut.length - 1] - 1]);
      // Guided steps: the map is hidden, so no map layer, theatre restyle, zoom listener or zoom-to
      active = true;
      apply(ctx.state.year);
    },

    onParams(ctx) {
      const before = [score, mapView, method].join();
      readParams(ctx.state.params);
      apply(ctx.state.year, [score, mapView, method].join() !== before);
    },

    setYear(ctx, y) { if (active) apply(y); },   // Guided steps: was `if (root)`

    exit() {
      unmountStory();   // Guided steps
      active = false;   // Guided steps: no map layer or zoom listener to remove any more
      hideTooltip();
    },

    params: () => ({ score, map: mapView, method }),
    tip: t => `<div class="t-title">${esc(t.name)}</div>`,
  };
}
