// Chance mode (H1): do teams reunite more often than chance? Step 10's null model reshuffles who
// worked with whom (keeping everyone's number of credits, roles, team sizes and dates) 1,000 times.
// The panel charts the observed reunion rate per network window against the shuffled range; the
// map shows the window's shows, gold where the team reunited more than in the shuffles.
//
// The timeline picks the window: the year falls in the training window [T-10, T) of cutoff T.
// Data: db.h1 (viz/data/h1.json, written by scripts/10_null_model.py).
//
// URL: #chance?year=1943
//
// No map (Trang, 2026-12-05): as on Predict, a story column covers the map (the map stays in the layout,
// invisible, so stage.js keeps sizing it). The column holds what used to be the right panel; the right
// panel is free for the "how we know" details.
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { esc, showTooltip, hideTooltip } from "../tooltip.js";
import { cutoffFor } from "../communities.js";
import { makeShuffler } from "../shuffle.js";   // Shuffle careers button

const NETWORK = "strict";
const DOT_R = 4.5, SPACING = 7;
const pct = v => `${(100 * v).toFixed(1)}%`;

export function chanceMode() {
  let root = null, offZoom = null, ctxRef = null, cutoff = null, dots = [];
  // Shuffle careers button: per window, a live shuffler, which world the map shows ("real" or
  // "shuffled"), the latest shuffle, the counts from the user's presses, and whether the stored
  // 1,000 shuffles are shown. Reset whenever the window changes.
  let shuf = null;
  let story = null;   // No map (Trang): the column over the map that holds the findings
  // Story (Trang): which step is open (0 = none) and which have been opened, as on Predict
  const guide = { open: 0, seen: new Set() };
  const host = () => story?.querySelector(".story-inner") ?? ctxRef.panel;

  // --- data for one window -------------------------------------------------------------------

  /** Every show in the training window [T-10, T), with its H1 result if its team had a reunion. */
  function windowShows(T) {
    const { db } = ctxRef;
    const h = db.h1[NETWORK];
    const shows = new Set(db.credits.filter(c => c[NETWORK] && c.year >= T - 10 && c.year < T).map(c => c.show));
    return [...shows].map(id => {
      const r = h.shows.get(`${T}|${id}`);
      const status = !r ? "none" : r.p_value < db.h1.alpha ? "above" : "reunited";
      return { id, show: db.showById.get(id), theatre: db.theatreOf(id), r, status };
    }).sort((a, b) => (a.show?.year ?? 0) - (b.show?.year ?? 0));
  }

  // --- map -----------------------------------------------------------------------------------

  const order = { above: 0, reunited: 1, none: 2 };
  function positions() {
    const pos = new Map();
    for (const [, list] of d3.groups(dots.filter(d => d.theatre), d => d.theatre.id)) {
      list.sort((a, b) => order[a.status] - order[b.status] || d3.ascending(a.id, b.id));
      const [x, y] = ctxRef.map.xy(list[0].theatre.lat, list[0].theatre.lon);
      list.forEach((d, i) => {
        const r = SPACING * Math.sqrt(i), a = i * 2.39996;
        pos.set(d.id, [x + r * Math.cos(a), y + r * Math.sin(a)]);
      });
    }
    return pos;
  }

  function place() {
    if (!root) return;
    const pos = positions();
    root.selectAll("circle.hdot").attr("cx", d => pos.get(d.id)[0]).attr("cy", d => pos.get(d.id)[1]);
  }

  function drawMap() {
    if (!root) return;   // No map (Trang)
    const sel = root.selectAll("circle.hdot").data(dots.filter(d => d.theatre), d => d.id);
    sel.exit().transition().duration(250).attr("r", 0).remove();
    const enter = sel.enter().append("circle").attr("r", 0)
      .on("pointerenter", (ev, d) => highlight(d.id))
      .on("pointermove", (ev, d) => showTooltip(ev, showTip(d)))
      .on("pointerleave", () => { highlight(null); hideTooltip(); });
    sel.merge(enter)
      .attr("class", d => `hdot ${shownStatus(d)}`)
      .transition().duration(350).attr("r", d => (shownStatus(d) === "none" ? DOT_R - 1.5 : DOT_R));
    root.selectAll("circle.hdot").filter(d => shownStatus(d) !== "none").raise();
    root.selectAll("circle.hdot").filter(d => shownStatus(d) === "above").raise();
    place();
  }

  /** Shuffle careers button: in a shuffled world, a ring marks a team with a reunion, grey none. */
  function shownStatus(d) {
    if (shuf?.view === "shuffled") return shuf.last.teams.has(d.id) ? "reunited" : "none";
    return d.status;
  }

  function highlight(id) {
    root?.selectAll("circle.hdot").classed("active", d => d.id === id);
    host().querySelectorAll(".h1-list li").forEach(li => li.classList.toggle("active", li.dataset.show === id));
  }

  function showTip(d) {
    if (shuf?.view === "shuffled")   // Shuffle careers button: the tooltip describes the made-up world
      return `<div class="t-title"><em>${esc(d.show?.title ?? d.id)}</em> (${d.show?.year ?? "?"})</div>
        <div class="t-sub">shuffled Broadway: random teammates, same team size and year</div>
        <div>${shuf.last.teams.has(d.id) ? "two of its shuffled team worked together again" : "no reunion in this shuffle"}</div>`;
    const r = d.r;
    return `<div class="t-title"><em>${esc(d.show?.title ?? d.id)}</em> (${d.show?.year ?? "?"})</div>
      <div class="t-sub">${d.theatre ? esc(d.theatre.name) : "theatre unknown"}</div>
      ${r ? `<div>${r.reunited_pairs} of ${r.team_size * (r.team_size - 1) / 2} team pairs worked together again by ${cutoff + 9}</div>
             <div>shuffled careers: ${r.null_mean.toFixed(2)} pairs on average · p = ${r.p_value.toFixed(3)}</div>
             <div>${d.status === "above" ? "<strong>more than chance</strong>" : "within what chance gives"}</div>`
          : `<div>no one from this team worked together again in ${cutoff}–${cutoff + 9}</div>`}`;
  }

  // --- panel ---------------------------------------------------------------------------------

  /** Observed reunion rate per window against the shuffled 95% range (one-axis line chart). */
  function drawChart(el) {
    const rows = ctxRef.db.h1[NETWORK].windows;
    const W = el.clientWidth || 320, H = 190, m = { t: 14, r: 64, b: 26, l: 38 };
    const x = d3.scaleLinear().domain(d3.extent(rows, d => d.cutoff)).range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, d3.max(rows, d => Math.max(d.observed_rate, d.null_hi)) * 1.1]).nice().range([H - m.b, m.t]);
    const svg = d3.select(el).append("svg").attr("class", "chart h1-chart").attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", "Observed reunion rate per window against the range from shuffled careers");
    svg.append("g").attr("class", "grid").selectAll("line").data(y.ticks(4)).join("line")
      .attr("x1", m.l).attr("x2", W - m.r).attr("y1", y).attr("y2", y);
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).ticks(5).tickFormat(d => d - 10).tickSize(0).tickPadding(8)).call(g => g.select(".domain").remove());
    svg.append("g").attr("class", "axis").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).ticks(4).tickFormat(d3.format(".0%")).tickSize(0).tickPadding(6)).call(g => g.select(".domain").remove());
    svg.append("path").attr("class", "null-band").datum(rows)
      .attr("d", d3.area().x(d => x(d.cutoff)).y0(d => y(d.null_lo)).y1(d => y(d.null_hi)));
    svg.append("path").attr("class", "null-line").datum(rows).attr("d", d3.line().x(d => x(d.cutoff)).y(d => y(d.null_mean)));
    svg.append("path").attr("class", "obs-line").datum(rows).attr("d", d3.line().x(d => x(d.cutoff)).y(d => y(d.observed_rate)));
    // (Trang) no "now" rule, dot or band marker: step 2 shows every window and doesn't follow the timeline
    svg.append("g").selectAll("circle").data(rows).join("circle").attr("class", "obs-dot")
      .attr("cx", d => x(d.cutoff)).attr("cy", d => y(d.observed_rate)).attr("r", 4);
    // direct labels at the right end
    const last = rows[rows.length - 1];
    svg.append("text").attr("class", "series-label").attr("x", W - m.r + 6).attr("y", y(last.observed_rate)).attr("dy", "0.35em").text("real");   // Trang: plain words, as in the story
    svg.append("text").attr("class", "series-label muted").attr("x", W - m.r + 6).attr("y", y(last.null_mean)).attr("dy", "0.35em").text("chance");
    // hover: one column per window, bigger than the marks
    const step = rows.length > 1 ? x(rows[1].cutoff) - x(rows[0].cutoff) : 20;
    svg.append("g").selectAll("rect").data(rows).join("rect").attr("class", "hit")
      .attr("x", d => x(d.cutoff) - step / 2).attr("width", step).attr("y", m.t).attr("height", H - m.t - m.b)
      .on("pointermove", (ev, d) => showTooltip(ev, `<div class="t-title">Teams of ${d.cutoff - 10}–${d.cutoff - 1}</div>
        <div>${d.reunited} of ${d.pairs} pairs worked together again in ${d.cutoff}–${d.cutoff + 9}: <strong>${pct(d.observed_rate)}</strong></div>
        <div>shuffled careers: ${pct(d.null_mean)} (95% of shuffles ${pct(d.null_lo)}–${pct(d.null_hi)})</div>`))
      .on("pointerleave", hideTooltip);   // no click-to-move-timeline any more (Trang)
  }

  // --- story (Trang) --------------------------------------------------------------------------
  // Left = what we found, as on Predict: a short answer, then two questions that open one at a time.
  // 1. what chance alone gives (Shuffle careers), 2. every decade (the chart), then a bridge to Predict.
  // The right panel holds the details. (A step 3, "which teams came back more than chance", was removed on
  // 2026-12-05: "who reunites" is Predict's question, and per-team tests pass 1 in 20 by luck.)

  /** Pooled real vs shuffled reunion rate over a set of windows. */
  function pooled(rows) {
    const pairs = d3.sum(rows, d => d.pairs);
    return { obs: d3.sum(rows, d => d.reunited) / pairs, exp: d3.sum(rows, d => d.null_mean * d.pairs) / pairs };
  }

  function storyHtml() {
    const { db } = ctxRef;
    const rows = db.h1[NETWORK].windows, w = rows.find(d => d.cutoff === cutoff);
    const all = pooled(rows), ratio = all.obs / all.exp;
    const win = `${cutoff - 10}–${cutoff - 1}`, next = `${cutoff}–${cutoff + 9}`;
    const above = rows.filter(d => d.observed_rate > d.null_hi).length;
    const first = rows[0].cutoff - 10;
    const early = pooled(rows.filter(d => d.cutoff - 10 < 1940)), late = pooled(rows.filter(d => d.cutoff - 10 >= 1975));
    const chanceLate = d3.max(rows.filter(d => d.cutoff - 10 >= 1970), d => d.null_mean);
    const step = (k, q, body) => `<li class="guide-step${guide.seen.has(k) ? " done" : ""}${guide.open === k ? " open" : ""}">
      <button type="button" class="guide-q" data-open="${k}" aria-expanded="${guide.open === k}"><span class="guide-n">${k}</span>
        <span class="guide-q-text">${q}</span><span class="guide-chev" aria-hidden="true">▾</span></button>
      ${guide.open === k ? `<div class="guide-body">${body}</div>` : ""}</li>`;
    const steps = [
      step(1, "What if chance alone decided who works together?", w ? `
        <p class="hint">Window: ${win}; move the timeline to change it.</p>
        <p class="guide-a"><strong>Not luck: real Broadway brings ${(w.observed_rate / w.null_mean).toFixed(1)}× as many pairs back together.</strong>
          ${w.pairs.toLocaleString()} pairs worked together in ${win}, and ${w.reunited} of them shared a show again in ${next}.
          If we shuffle who worked with whom (the same people, roles, team sizes and years, but random teammates), only about
          ${Math.round(w.null_mean * w.pairs)} share a show again.</p>
        <div class="h1-shuffle"></div>` : ""),
      step(2, "Is that true in every decade?", `
        <p class="guide-a"><strong>Yes, in all ${above} of ${rows.length} ten-year windows.</strong> The gold line (real Broadway) stays above the
          grey band (shuffled careers) every time. Over all of them, ${pct(all.obs)} of pairs work together again against ${pct(all.exp)} by chance.</p>
        <div class="h1-chart-wrap"></div>
        <p class="hint">The grey band holds the middle 95% of 1,000 shuffles (dashed line: their average), so a gold point above it
          beats chance. x axis: first year of the window; hover for the numbers.</p>
        <p class="guide-a guide-take"><strong>And the gap keeps growing:</strong> after 1970, people did fewer shows each, so chance alone
          would almost never bring two back together (${pct(chanceLate)} or less), but real reunions kept happening: from about
          ${Math.round(early.obs / early.exp)}× chance in the windows before 1940 to about ${Math.round(late.obs / late.exp)}× from 1975 on.</p>`),
    ];
    return `<h2>Do creative teams work together again more than chance?</h2>
      <p class="sub"><strong>Yes: about ${Math.round(ratio)} times as often as if teams were dealt at random, in every decade since ${first}.</strong> The two
        questions below show how we know.</p>
      <div class="guide-progress"><strong>2 questions</strong> · ${guide.seen.size} opened</div>
      <ol class="guide">${steps.join("")}</ol>
      <p class="guide-a chance-bridge"><strong>Reunions aren't random. So who reunites?</strong> <a href="#predict">Go to Predict →</a></p>`;
  }

  // --- details panel (Trang): right = how we know, one section per step; only the open step's shows ---

  /** Per window: how many people worked, and their average number of shows in the next 10 years (0 if they stopped). */
  let activityCache = null;
  function activity() {
    if (activityCache) return activityCache;
    const { db } = ctxRef, strict = db.credits.filter(c => c[NETWORK]);
    activityCache = new Map(db.h1[NETWORK].windows.map(w => {
      const T = w.cutoff;
      const people = new Set(strict.filter(c => c.year >= T - 10 && c.year < T).map(c => c.person));
      const next = strict.filter(c => c.year >= T && c.year < T + 10 && people.has(c.person));
      const showsNext = d3.sum(d3.rollups(next, v => new Set(v.map(c => c.show)).size, c => c.person), d => d[1]);
      return [T, { people: people.size, perPerson: showsNext / people.size }];
    }));
    return activityCache;
  }

  function howShuffle() {
    // open, not in a box (Trang): the panel has room
    return `<h4>How the shuffle works</h4><div class="how-open">
      <p><strong>Kept:</strong> everyone's number of shows and their roles (a composer stays a composer), and every show's year and
        team size.</p>
      <p><strong>Changed:</strong> who sits on which team. Credits are swapped only between people with the same role, so a busy
        composer is still busy, just with random teammates.</p>
      <p><strong>Why this is fair:</strong> busy people meet more often anyway. Because the shuffle keeps them just as busy, those
        meetings are already in the chance number; only the choice of teammates is left to chance.</p>
      <p><strong>Counting:</strong> a pair works together again when two people who shared a show in the 10 years share one in the
        next 10, the same rule as for real Broadway. We shuffled each window 1,000 times.</p></div>`;
  }

  function fillDetails() {
    const { db, panel } = ctxRef;
    panel.classList.remove("has-active", "none-open");   // draw with every section visible, so charts get their width
    const rows = db.h1[NETWORK].windows, w = rows.find(d => d.cutoff === cutoff);
    const win = `${cutoff - 10}–${cutoff - 1}`;
    const sec = (k, title, body) => `<section class="pred-sec" data-for="${k}"><p class="pred-sec-tag">Details · step ${k}</p><h3>${title}</h3>${body}</section>`;
    const stored = db.h1[NETWORK].draws?.get(cutoff) ?? [];
    const reached = w ? stored.filter(c => c >= w.reunited).length : 0;
    const act = activity();
    const every10 = rows.filter(d => (d.cutoff - rows[0].cutoff) % 10 === 0);
    const maxPer = d3.max(every10, d => act.get(d.cutoff).perPerson);
    const bar = (cls, v, max, label) => `<div class="tb-cell"><span class="tb-bar ${cls}" style="width:calc((100% - 3.6em) * ${(v / max).toFixed(3)})"></span><span class="tb-val">${label}</span></div>`;
    panel.innerHTML = `
      <div class="pred-intro"><h2>Details</h2><p class="sub">Open a question on the left to see how we know.</p></div>
      ${w ? sec(1, "What chance alone gives", `
        <p>In ${win}, real Broadway brought <strong>${w.reunited}</strong> pairs back together. Shuffled careers give about
          ${Math.round(w.null_mean * w.pairs)} on average, and between ${Math.round(w.null_lo * w.pairs)} and ${Math.round(w.null_hi * w.pairs)}
          in 95% of shuffles.</p>
        ${stored.length ? `<h4>${stored.length.toLocaleString()} shuffled Broadways, ${win}</h4>
        <div class="d-tally"></div>
        <p class="hint">Each bar: how many shuffles gave that many reunions. ${reached ? `${reached.toLocaleString()} of ${stored.length.toLocaleString()}`
          : "None"} reached the real ${w.reunited}.</p>` : ""}
        ${howShuffle()}`) : ""}
      ${sec(2, "Every decade", `
        <h4>Why chance reunions became rare: people did fewer shows</h4>
        <table class="team-table chance-table">
          <thead><tr><th>Window</th><th>Shows per person in the next 10 years <span class="tb-dir">↘</span></th></tr></thead>
          <tbody>${every10.map(d => `<tr title="${act.get(d.cutoff).people} people worked in this window">
            <td class="tb-team">${d.cutoff - 10}–${String(d.cutoff - 1).slice(-2)}</td>
            <td>${bar("plain", act.get(d.cutoff).perPerson, maxPer, d3.format(".2f")(act.get(d.cutoff).perPerson))}</td></tr>`).join("")}</tbody></table>
        <p class="hint">The average number of shows each person in the window did in the next 10 years (every other window shown).
          The number of people stayed about the same; they just kept working less. After 1970 it is about a quarter of a show each,
          so two random people almost never meet again.</p>
`)}`;
    const t = panel.querySelector(".d-tally");
    if (t && w) drawTally(t, stored, w.reunited);
  }

  /** Show only the open step's section (steps without one show the start text). */
  function showDetails(k) {
    const panel = ctxRef.panel, sec = k ? panel.querySelector(`.pred-sec[data-for="${k}"]`) : null;
    panel.classList.toggle("has-active", !!sec);
    panel.classList.toggle("none-open", !sec);
    panel.querySelectorAll(".pred-sec").forEach(x => x.classList.toggle("active", x === sec));
    panel.scrollTo({ top: 0 });
  }

  /** Draw the story and whatever the open step needs (shuffle, chart, list). */
  function renderStory() {
    if (!story) return;
    const inner = host(), top0 = story.scrollTop;
    inner.innerHTML = storyHtml();
    story.scrollTop = top0;
    const wrap = inner.querySelector(".h1-chart-wrap");
    if (wrap) {
      drawChart(wrap);
    }
    renderShuffle();
    inner.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => {
      const k = +b.dataset.open;
      guide.open = guide.open === k ? 0 : k;
      if (guide.open) guide.seen.add(k);
      renderStory();
      showDetails(guide.open);   // details panel (Trang)
      const el = guide.open && story.querySelectorAll(".guide-step")[k - 1];
      if (el) story.scrollTo({ top: story.scrollTop + el.getBoundingClientRect().top - story.getBoundingClientRect().top - 8, behavior: "smooth" });
    }));
  }

  // --- Shuffle careers button ----------------------------------------------------------------
  // Deal a made-up Broadway: the same people, roles, team sizes and years, but random teammates
  // (js/shuffle.js, the same rule as step 10). Each press reshuffles and the map shows the result;
  // "Shuffle 1,000x" shows step 10's stored shuffles, the ones behind the grey band and the H1 numbers.

  function resetShuffle() {
    shuf = { shuffler: null, view: "real", last: null, presses: [], many: false };
  }

  function shuffleOnce() {
    shuf.shuffler ??= makeShuffler(ctxRef.db, NETWORK, cutoff);
    shuf.last = shuf.shuffler.shuffle();
    shuf.presses.push(shuf.last.reunited);
    shuf.view = "shuffled";
    shuf.many = false;
    drawMap();
    renderShuffle();
  }

  function renderShuffle() {
    const { db } = ctxRef, panel = host();
    const el = panel.querySelector(".h1-shuffle");
    const w = db.h1[NETWORK].windows.find(d => d.cutoff === cutoff);
    if (!el || !w) return;
    const stored = db.h1[NETWORK].draws?.get(cutoff) ?? [];
    const realTeams = dots.filter(d => d.status !== "none").length;
    const counts = shuf.many ? stored : shuf.presses;
    const reached = counts.filter(c => c >= w.reunited).length;
    const plural = (k, one, many) => `${k} ${k === 1 ? one : many}`;
    // Story (Trang): inside step 1; no map, so no "Back to real"
    el.innerHTML = `
      <p class="hint">Try it: deal this decade's people into random teams and count how many pairs work together again.</p>
      <div class="shuffle-buttons">
        <button type="button" class="btn" data-sh="one">${shuf.presses.length ? "Shuffle again" : "Shuffle careers"}</button>
        ${stored.length ? `<button type="button" class="btn" data-sh="many">Shuffle ${stored.length.toLocaleString()}×</button>` : ""}
      </div>
      <p class="shuffle-count">Real Broadway: <strong>${plural(w.reunited, "pair", "pairs")}</strong> worked together again
        (${plural(realTeams, "team", "teams")})${shuf.view === "shuffled" ? ` · this shuffle: <strong>${plural(shuf.last.reunited, "pair", "pairs")}</strong>
        (${plural(shuf.last.teams.size, "team", "teams")})` : ""}</p>
      <div class="shuffle-tally"></div>
      ${counts.length ? `<p class="shuffle-verdict">${shuf.many
        ? `<strong>${reached.toLocaleString()} of ${counts.length.toLocaleString()}</strong> shuffled Broadways reached ${w.reunited} reunions.`
        : `${plural(counts.length, "shuffle", "shuffles")} so far: ${d3.min(counts)}–${d3.max(counts)} reunions;
           ${reached ? `${reached} reached` : "none reached"} the real ${w.reunited}.
           Each shuffle differs a little: that spread is what chance looks like.`}</p>` : ""}`;
    el.querySelector('[data-sh="one"]').addEventListener("click", shuffleOnce);
    el.querySelector('[data-sh="many"]')?.addEventListener("click", () => { shuf.many = true; renderShuffle(); });
    if (counts.length) drawTally(el.querySelector(".shuffle-tally"), counts, w.reunited);
  }

  /** How many shuffles gave each number of reunions (bars), with the real number marked in gold. */
  function drawTally(el, counts, real) {
    const W = el.clientWidth || 300, H = 92, m = { t: 16, r: 12, b: 22, l: 12 };
    const hi = Math.max(real, d3.max(counts));
    const freq = d3.rollup(counts, v => v.length, c => c);
    const x = d3.scaleBand().domain(d3.range(0, hi + 1)).range([m.l, W - m.r]).padding(0.15);
    const y = d3.scaleLinear().domain([0, d3.max(freq.values())]).range([H - m.b, m.t]);
    const svg = d3.select(el).append("svg").attr("class", "chart shuffle-chart").attr("width", W).attr("height", H)
      .attr("role", "img").attr("aria-label", `Reunions in ${counts.length} shuffles, against ${real} in real careers`);
    svg.append("g").selectAll("rect").data([...freq]).join("rect").attr("class", "shuffle-bar")
      .attr("x", ([k]) => x(k)).attr("width", x.bandwidth())
      .attr("y", ([, v]) => y(v)).attr("height", ([, v]) => y(0) - y(v))
      .on("pointermove", (ev, [k, v]) => showTooltip(ev, `${v.toLocaleString()} shuffle${v === 1 ? "" : "s"} with ${k} reunion${k === 1 ? "" : "s"}`))
      .on("pointerleave", hideTooltip);
    const step = Math.max(1, Math.ceil((hi + 1) / 12));
    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${H - m.b})`)
      .call(d3.axisBottom(x).tickValues(d3.range(0, hi + 1, step)).tickSize(0).tickPadding(6))
      .call(g => g.select(".domain").remove());
    const rx = x(real) + x.bandwidth() / 2;
    svg.append("line").attr("class", "shuffle-real").attr("x1", rx).attr("x2", rx).attr("y1", m.t - 4).attr("y2", H - m.b);
    svg.append("text").attr("class", "shuffle-real-label").attr("x", rx).attr("y", m.t - 6)
      .attr("text-anchor", rx > W - 60 ? "end" : "middle").text(`real: ${real}`);
  }

  /** No map (Trang): a column covers the map; the map stays in the layout, invisible, so stage.js keeps sizing it. */
  function mountStory(ctx) {
    const box = ctx.map.svg.node().closest(".stage-map");
    box.style.position = "relative";
    [...box.children].forEach(c => { c.dataset.storyVis = c.style.visibility; c.style.visibility = "hidden"; });
    story = document.createElement("div");
    story.className = "pred-story chance-story";
    story.innerHTML = `<div class="story-inner"></div>`;
    box.appendChild(story);
  }
  function unmountStory() {
    const box = story?.parentElement;
    story?.remove();
    story = null;
    box && [...box.children].forEach(c => { c.style.visibility = c.dataset.storyVis ?? ""; delete c.dataset.storyVis; });
  }

  function apply(year) {
    const T = cutoffFor(ctxRef.db, year);
    if (T === cutoff) return;
    cutoff = T;
    dots = windowShows(T);
    resetShuffle();   // Shuffle careers button: a new window starts from real careers
    fillDetails();    // details panel (Trang)
    renderStory();    // Story (Trang): replaces the panel update and draws the shuffle box
    showDetails(guide.open);
  }

  return {
    id: "chance", label: "Chance", caption: "Do reunions happen more than chance?", usesYear: true,

    enter(ctx) {
      ctxRef = ctx;
      cutoff = null;
      if (!ctx.db.h1) {
        ctx.panel.innerHTML = `<h2>More than chance?</h2><p class="hint">viz/data/h1.json is missing: run scripts/10_null_model.py.</p>`;
        return;
      }
      const cut = ctx.db.meta.network.cutoffs;
      ctx.setRange([cut[0] - 10, cut[cut.length - 1] - 1]);
      // No map (Trang): the findings go in a column over the map; the right panel holds the details
      mountStory(ctx);
      apply(ctx.state.year);
    },

    setYear(ctx, y) { if (story) apply(y); },

    exit() {
      unmountStory();   // No map (Trang)
      ctxRef?.panel.classList.remove("has-active", "none-open");   // details panel (Trang)
      offZoom?.();
      root?.transition().duration(250).attr("opacity", 0).remove();
      root = null;
      hideTooltip();
    },

    tip: t => `<div class="t-title">${esc(t.name)}</div>`,
  };
}
