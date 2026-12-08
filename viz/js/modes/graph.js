// Collaboration graph tab (prototype, Trang): Broadway's collaboration network over time, without
// the map. People are nodes; a line joins two people who shared a show. Strict credits, like the
// other views.
//
// The timeline year Y shows the 10-year window [Y-9, Y] (W = 10, the models' window), or every
// show up to Y ("everything so far"). Playing moves one year at a time: people already on screen
// keep their place, newcomers appear next to a collaborator who is already there.
//
// Encodings (what decides the sizes):
//   node area   the person's shows in the window, so big = prolific: radius = 2.5 + 2.2 * sqrt(shows).
//               (A "collaborators" option was dropped on 2026-12-04: it mostly measured team size.)
//   line width  shows the pair did together inside the window: 0.9 px for one, +1.4 px per extra
//               show (+0.8 px if gold).
//   line colour gold when the pair had done 2+ shows together by year Y (also counting shows
//               before the window): repeat collaborators. Grey otherwise.
//   dashed ring the person's first Broadway credit (in our data) is in year Y.
//   node colour one colour for everyone. (The "BigCLAM community" colour switch was removed on
//               2026-12-05 (Trang): this is the free-explore graph; BigCLAM lives in the Predict tab.)
//
// Position: a force layout (linked people attract, everyone repels), so teams form clusters and
// people who bridge teams sit between them. Distances are only roughly meaningful, and the motion
// after a change is the layout settling.
//
// Focus view: clicking a person (or a line) pauses the layout and glides, without bounce, the
// selection to the centre and their collaborators to evenly spaced spots on a ring around it.
// Everyone else stays where they were but fades almost out and can't be hovered or clicked, and
// only the selection's own lines are drawn. From there the user can only (1) hover or click one
// of those lines, (2) click someone on the ring to re-centre on them, or (3) click anywhere else
// to glide everyone back to where they were in the full graph.
//
// Clicking a line shows both careers as one vertical timeline (shared shows across the middle, with
// each person's role; Trang, 2026-12-05); clicking a person shows their career the same way. (The links
// to Cohort & Career were removed then: the timeline shows the overlap.)
//
// Big bunch: the panel shows the share of people in the largest connected piece, and a small line
// of that share for every 10-year window (scripts/18_network_fragmentation.py has the same measure
// and who glues the network together). Clicking the line moves the timeline there.
//
// URL: #graph?year=1959&span=window|all&pair=Q1,Q2&person=Q1
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
import { esc, showTooltip, hideTooltip } from "../tooltip.js";

const NETWORK = "strict";
const W = 10;
const RING = 130;   // focus view: radius of the collaborators ring (px)
const GLIDE = 650;  // focus view: ms to glide into or out of it

export function graphMode() {
  let ctxRef = null, host = null, svg = null, zoomG = null, zoom = null, sim = null;
  let lay = null, lastSelKey = "";                   // focus view: anchors, ring, target spots
  let home = null, tween = null, resizeObs = null;                     // positions before the focus view; the running glide
  let data = null;                                   // built once from db
  let span = "window", selected = null;
  const nodeById = new Map();                        // persistent nodes: positions survive between years

  // --- data (once) ---------------------------------------------------------------------------

  function build(db) {
    const strict = db.credits.filter(c => c[NETWORK]);
    const teams = d3.rollup(strict, cs => ({ year: cs[0].year, people: [...new Set(cs.map(c => c.person))].sort() }), c => c.show);
    const careerOf = d3.group(strict, c => c.person);
    for (const list of careerOf.values()) list.sort((a, b) => a.year - b.year || d3.ascending(a.show, b.show));
    const debut = new Map([...careerOf].map(([p, cs]) => [p, cs[0].year]));
    return { teams: [...teams], teamOf: teams, careerOf, debut };   // no BigCLAM colours any more (Trang); teamOf: show -> team (Trang)
  }

  const nameOf = id => ctxRef.db.personById.get(id)?.name ?? id;
  const lastName = id => {   // "Oscar Hammerstein II" -> "Hammerstein"
    const p = nameOf(id).replace(/,/g, "").split(" ");
    while (p.length > 1 && /^(II|III|IV|Jr\.?|Sr\.?)$/i.test(p.at(-1))) p.pop();
    return p.at(-1);
  };

  /** The graph for the timeline year: links (with shows inside the window) and per-person counts. */
  function graphFor(year) {
    const lo = span === "all" ? 0 : year - W + 1;
    const inWin = data.teams.filter(([, t]) => t.year >= lo && t.year <= year);
    const links = new Map(), showsIn = new Map();
    for (const [show, t] of inWin) {
      for (const p of t.people) showsIn.set(p, (showsIn.get(p) || 0) + 1);
      for (let i = 0; i < t.people.length; i++) for (let j = i + 1; j < t.people.length; j++) {
        const k = `${t.people[i]}|${t.people[j]}`;
        if (!links.has(k)) links.set(k, { a: t.people[i], b: t.people[j], shows: [] });
        links.get(k).shows.push(show);
      }
    }
    for (const l of links.values()) {   // shows together by `year`, including before the window
      const mine = new Set(data.careerOf.get(l.a).filter(c => c.year <= year).map(c => c.show));
      l.byNow = data.careerOf.get(l.b).filter(c => c.year <= year && mine.has(c.show)).length;
    }
    const lines = new Map();
    for (const l of links.values()) for (const p of [l.a, l.b]) lines.set(p, (lines.get(p) || 0) + 1);
    return { links: [...links.values()], showsIn, lines, nShows: inWin.length, lo };
  }

  // --- graph ---------------------------------------------------------------------------------

  function setup(ctx) {
    const box = ctx.map.svg.node().closest(".stage-map");
    // The map stays in the layout but invisible, and the graph covers the same box: the stage's
    // refit (stage.js) keeps measuring and sizing the map, so the graph follows the full-height
    // layout and window resizes. (Hiding the map with display:none made refit measure 0 px.)
    box.style.position = "relative";
    [...box.children].forEach(c => { c.dataset.graphVis = c.style.visibility; c.style.visibility = "hidden"; });
    host = document.createElement("div");
    host.className = "graph-host";
    Object.assign(host.style, { position: "absolute", inset: "0", zIndex: "1" });
    box.appendChild(host);
    resizeObs = new ResizeObserver(() => {   // keep the graph centred in the box when it changes size
      const w = host?.clientWidth, h = host?.clientHeight;
      if (w && h) svg.attr("viewBox", [-w / 2, -h / 2, w, h]);
    });
    resizeObs.observe(host);
    svg = d3.select(host).append("svg").attr("class", "graph-svg").attr("role", "img")
      .attr("aria-label", "Collaboration graph: people linked by shared shows");
    // (Trang) the window in numbers, in the graph's upper-left corner; filled by panel()
    d3.select(host).append("div").attr("class", "g-stats");
    zoomG = svg.append("g");
    ["edges", "hits", "nodes", "labels"].forEach(c => zoomG.append("g").attr("class", `g-${c}`));
    zoom = d3.zoom().scaleExtent([0.3, 6]).on("zoom", e => zoomG.attr("transform", e.transform));
    svg.call(zoom);
    svg.on("click", e => { if (e.target === svg.node()) select(null); });
    // Layout: linked people pull together, everyone pushes everyone apart, so a show's team ends up
    // as a tight cluster and people who bridge teams sit between clusters. The motion after a change
    // is only the layout settling; alphaDecay makes it settle in about 2 s. Paused in the focus view.
    sim = d3.forceSimulation()
      .alphaDecay(0.035).velocityDecay(0.45)
      // more spread (Trang): longer, looser links and a stronger push, so a busy decade is less of a hairball
      .force("link", d3.forceLink().id(d => d.id).distance(42).strength(0.35))
      .force("charge", d3.forceManyBody().strength(-85).distanceMax(400))
      .force("x", d3.forceX().strength(0.07)).force("y", d3.forceY().strength(0.07))
      .force("collide", d3.forceCollide(d => d.r + 1.5))
      .on("tick", ticked);
  }

  /** Glide the people in `targets` (id -> [x, y]) to their spots with an ease-in-out, no bounce. */
  function glide(targets, ms, done) {
    tween?.stop();
    const moving = sim.nodes().filter(n => targets.has(n.id)).map(n => ({ n, x0: n.x, y0: n.y, to: targets.get(n.id) }));
    tween = d3.timer(elapsed => {
      const k = d3.easeCubicInOut(Math.min(1, elapsed / ms));
      for (const m of moving) {
        m.n.x = m.x0 + (m.to[0] - m.x0) * k;
        m.n.y = m.y0 + (m.to[1] - m.y0) * k;
        m.n.vx = m.n.vy = 0;
      }
      ticked();
      if (elapsed >= ms) { tween.stop(); tween = null; done?.(); }
    });
  }

  function render() {
    if (!host) return;
    const year = ctxRef.state.year;
    const g = graphFor(year);
    const w = host.clientWidth || 600, h = host.clientHeight || 500;
    svg.attr("viewBox", [-w / 2, -h / 2, w, h]);

    const nodes = [...g.showsIn.keys()].map(id => {
      let n = nodeById.get(id);
      if (!n) {
        const l = g.links.find(l => (l.a === id && nodeById.has(l.b)) || (l.b === id && nodeById.has(l.a)));
        const at = l ? nodeById.get(l.a === id ? l.b : l.a) : null;
        n = { id, x: (at?.x ?? (Math.random() - 0.5) * w * 0.5) + (Math.random() - 0.5) * 20,
                  y: (at?.y ?? (Math.random() - 0.5) * h * 0.5) + (Math.random() - 0.5) * 20 };
        nodeById.set(id, n);
      }
      n.shows = g.showsIn.get(id);
      n.lines = g.lines.get(id) || 0;
      n.r = 2.5 + 2.2 * Math.sqrt(n.shows);   // dot area = shows in the window
      n.isNew = data.debut.get(id) === year;
      return n;
    });
    const links = g.links.map(l => ({ ...l, source: l.a, target: l.b }));

    const fill = "var(--text-secondary)";   // one colour for everyone (Trang: no BigCLAM colours)

    // focus view for a selected person or line: they go to the centre, their collaborators to a ring
    const anchorIds = (selected?.pair ?? (selected ? [selected.person] : [])).filter(id => g.showsIn.has(id));
    const anchors = new Map(anchorIds.length === 2 ? [[anchorIds[0], [-45, 0]], [anchorIds[1], [45, 0]]]
      : anchorIds.map(id => [id, [0, 0]]));
    const ring = new Set(g.links.filter(l => anchors.has(l.a) || anchors.has(l.b)).flatMap(l => [l.a, l.b]).filter(id => !anchors.has(id)));
    lay = null;
    if (anchors.size) {
      // ring spots: evenly spaced angles, in the order people already sit around the centre (so
      // nobody crosses over); a big ring alternates between two radii so neighbours don't touch
      const R = RING + (anchors.size === 2 ? 30 : 0) + Math.max(0, ring.size - 24) * 2;
      const around = [...ring].sort((a, b) => {
        const pa = nodeById.get(a), pb = nodeById.get(b);
        return Math.atan2(pa?.y ?? 0, pa?.x ?? 0) - Math.atan2(pb?.y ?? 0, pb?.x ?? 0);
      });
      const targets = new Map(anchors);
      around.forEach((id, i) => {
        const a = (2 * Math.PI * i) / around.length - Math.PI / 2, r = R + (around.length > 24 && i % 2 ? 40 : 0);
        targets.set(id, [r * Math.cos(a), r * Math.sin(a)]);
      });
      lay = { anchors, ring, targets };
    }
    const focus = lay ? new Set([...anchors.keys(), ...ring]) : null;
    const key = l => `${l.a}|${l.b}`;
    const isSel = l => selected?.pair && key(l) === selected.pair.join("|");
    const live = d => !focus || focus.has(d.id);                       // in the focus view: drawn and clickable
    const liveLine = l => !lay || anchors.has(l.a) || anchors.has(l.b); // only the selection's own lines

    // Colours are also set as SVG attributes (resolved from the theme tokens), so the graph draws
    // even where the stylesheet's graph rules don't apply: a line with no stroke is invisible.
    // The CSS rules in style.css set the same values and win where they apply.
    const css = getComputedStyle(document.documentElement), tok = n => css.getPropertyValue(n).trim();
    const C = { muted: tok("--text-muted"), accent: tok("--accent"), red: tok("--series-1"), ink: tok("--text-primary"), bg: tok("--surface-1") };
    host.style.background = C.bg;
    zoomG.select(".g-edges").selectAll("line").data(links, key).join("line")
      .attr("class", l => `g-edge${l.byNow >= 2 ? " repeat" : ""}${isSel(l) ? " sel" : ""}`)
      .attr("stroke", l => (isSel(l) ? C.red : l.byNow >= 2 ? C.accent : C.muted))
      .attr("stroke-opacity", l => (isSel(l) || l.byNow >= 2 ? 1 : 0.55))
      .attr("opacity", l => (liveLine(l) ? 1 : 0))
      .attr("stroke-width", l => 0.9 + 1.4 * (l.shows.length - 1) + (l.byNow >= 2 ? 0.8 : 0));
    zoomG.select(".g-hits").selectAll("line").data(links, key).join("line").attr("class", "g-hit")
      .attr("stroke", "transparent").attr("stroke-width", 9).style("cursor", "pointer")
      .style("pointer-events", l => (liveLine(l) ? "stroke" : "none"))
      .on("pointermove", (e, l) => showTooltip(e, `<div class="t-title">${esc(nameOf(l.a))} &amp; ${esc(nameOf(l.b))}</div>
        <div>${l.shows.length} show${l.shows.length > 1 ? "s" : ""} together in this window; ${l.byNow} by ${year}</div>`))
      .on("pointerleave", hideTooltip)
      .on("click", (e, l) => { e.stopPropagation(); select({ pair: [l.a, l.b] }); });
    zoomG.select(".g-nodes").selectAll("circle").data(nodes, d => d.id).join(
        enter => enter.append("circle").attr("r", 0).call(s => s.transition().duration(500).attr("r", d => d.r)),
        update => update.call(s => s.transition().duration(300).attr("r", d => d.r)))
      .attr("class", d => `g-node${d.isNew ? " new" : ""}${selected?.person === d.id || selected?.pair?.includes(d.id) ? " sel" : ""}`)
      .attr("fill", fill)
      .attr("stroke", d => (selected?.person === d.id || selected?.pair?.includes(d.id) ? C.red : d.isNew ? C.ink : C.bg))
      .attr("stroke-width", d => (selected?.person === d.id || selected?.pair?.includes(d.id) ? 3 : d.isNew ? 1.8 : 1))
      .attr("stroke-dasharray", d => (d.isNew ? "2 1.5" : null))
      .attr("opacity", d => (live(d) ? 1 : 0.06))
      .style("pointer-events", d => (live(d) ? null : "none"))
      .on("pointermove", (e, d) => showTooltip(e, `<div class="t-title">${esc(nameOf(d.id))}</div>
        <div>${d.shows} show${d.shows > 1 ? "s" : ""}, ${d.lines} collaborator${d.lines === 1 ? "" : "s"} in this window</div>
        ${d.isNew ? "<div>first Broadway credit this year</div>" : ""}`))
      .on("pointerleave", hideTooltip)
      // (Trang) clicking one of a selected pair focuses on just that person
      .on("click", (e, d) => { e.stopPropagation(); if (!anchors.has(d.id) || selected?.pair) select({ person: d.id }); })
      .call(d3.drag().filter(e => !lay && !e.ctrlKey && !e.button)   // no dragging in the focus view
        .on("start", (e, d) => { if (!e.active) sim.alphaTarget(0.1).restart(); d.fx = d.x; d.fy = d.y; })
        .on("drag", (e, d) => { d.fx = e.x; d.fy = e.y; })
        // (Trang) a dragged dot stays where it is dropped, so a cluster can be pulled apart one dot at a
        // time; pins are released when the year changes
        .on("end", (e) => { if (!e.active) sim.alphaTarget(0); }));

    // labels: the 8 people with the most shows in the window; in the focus view, the selection and
    // (when it fits) the whole ring instead
    const named = lay ? new Set([...anchors.keys(), ...(ring.size <= 30 ? ring : [])])
      : new Set(nodes.slice().sort((a, b) => b.shows - a.shows).slice(0, 8).map(d => d.id));
    zoomG.select(".g-labels").selectAll("text").data(nodes.filter(d => named.has(d.id)), d => d.id).join("text")
      .attr("class", "g-label").attr("dy", d => -d.r - 3).attr("text-anchor", "middle")
      .attr("font-size", 11).attr("fill", C.ink).attr("stroke", C.bg).attr("stroke-width", 3).attr("paint-order", "stroke")
      .style("pointer-events", "none").text(d => lastName(d.id));

    sim.nodes(nodes);
    sim.force("link").links(links);
    const selKey = anchorIds.join(","), changed = selKey !== lastSelKey;
    lastSelKey = selKey;
    if (changed) svg.transition().duration(GLIDE).call(zoom.transform, d3.zoomIdentity);   // centre in view
    if (lay) {
      // into (or within) the focus view: remember where everyone was, pause the layout, glide
      home ??= new Map(nodes.map(n => [n.id, [n.x, n.y]]));
      sim.stop();
      glide(lay.targets, changed ? GLIDE : 400);
    } else if (home) {
      // out of the focus view: glide everyone back, then let the layout settle anyone new
      const back = home, fresh = nodes.some(n => !back.has(n.id));   // anyone who arrived during the focus view
      home = null;
      sim.stop();
      glide(back, GLIDE, () => { if (fresh) sim.alpha(0.08).restart(); });
    } else {
      sim.alpha(nodes.length > 600 ? 0.2 : 0.3).restart();
    }
    panel(g, nodes);
  }

  function ticked() {
    zoomG.selectAll(".g-edges line, .g-hits line")
      .attr("x1", l => l.source.x).attr("y1", l => l.source.y).attr("x2", l => l.target.x).attr("y2", l => l.target.y);
    zoomG.selectAll(".g-nodes circle").attr("cx", d => d.x).attr("cy", d => d.y);
    zoomG.selectAll(".g-labels text").attr("x", d => d.x).attr("y", d => d.y);
  }

  /** Share of `people` in the largest connected piece, given links as [a, b] pairs (union-find). */
  function giantShare(people, pairs) {
    const parent = new Map(people.map(p => [p, p]));
    const root = p => { while (parent.get(p) !== p) { parent.set(p, parent.get(parent.get(p))); p = parent.get(p); } return p; };
    for (const [a, b] of pairs) parent.set(root(a), root(b));
    const sizes = d3.rollup(people, v => v.length, root);
    return people.length ? d3.max(sizes.values()) / people.length : 0;
  }

  /** "Big bunch" series: giant share of every 10-year window [Y-9, Y], computed once (same measure
   *  as scripts/18_network_fragmentation.py, which also lists the people who glue it together). */
  function bunchSeries() {
    if (data.bunch) return data.bunch;
    const years = d3.range(d3.min(data.teams, ([, t]) => t.year) + W - 1, d3.max(data.teams, ([, t]) => t.year) + 1);
    data.bunch = years.map(Y => {
      const inWin = data.teams.filter(([, t]) => t.year > Y - W && t.year <= Y).map(([, t]) => t.people);
      const people = [...new Set(inWin.flat())];
      return { year: Y, share: giantShare(people, inWin.flatMap(t => t.slice(1).map(p => [t[0], p]))) };
    });
    return data.bunch;
  }

  function drawBunch(el, year) {
    const rows = bunchSeries(), w = el.clientWidth || 300, h = 64, m = { t: 6, r: 8, b: 16, l: 30 };
    const x = d3.scaleLinear().domain(d3.extent(rows, r => r.year)).range([m.l, w - m.r]);
    const y = d3.scaleLinear().domain([0, 1]).range([h - m.b, m.t]);
    const css = getComputedStyle(document.documentElement), tok = n => css.getPropertyValue(n).trim();
    const svgB = d3.select(el).append("svg").attr("width", w).attr("height", h).style("cursor", "pointer")
      .attr("role", "img").attr("aria-label", "Share of people in the largest connected piece, every 10-year window");
    for (const v of [0, 0.5, 1]) {
      svgB.append("line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y(v)).attr("y2", y(v)).attr("stroke", tok("--grid"));
      svgB.append("text").attr("x", m.l - 4).attr("y", y(v) + 3).attr("text-anchor", "end").attr("font-size", 10)
        .attr("fill", tok("--text-muted")).text(d3.format(".0%")(v));
    }
    for (const t of x.ticks(5)) svgB.append("text").attr("x", x(t)).attr("y", h - 3).attr("text-anchor", "middle")
      .attr("font-size", 10).attr("fill", tok("--text-muted")).text(t);
    svgB.append("path").datum(rows).attr("fill", "none").attr("stroke", tok("--text-secondary")).attr("stroke-width", 1.5)
      .attr("d", d3.line().x(r => x(r.year)).y(r => y(r.share)));
    const now = rows.find(r => r.year === year);
    if (now) svgB.append("circle").attr("cx", x(year)).attr("cy", y(now.share)).attr("r", 4)
      .attr("fill", tok("--accent")).attr("stroke", tok("--surface-1")).attr("stroke-width", 1.5);
    // click to jump the timeline to that window
    svgB.on("click", e => ctxRef.setYear(Math.round(x.invert(d3.pointer(e)[0]))));
  }

  function select(s) { selected = s; ctxRef.setYear(ctxRef.state.year); }   // re-renders and updates the URL

  // --- panel ---------------------------------------------------------------------------------

  const seg = (name, value, options) => `<div class="seg" data-ctl="${name}" style="justify-self:start">${options.map(([v, label]) =>
    `<button type="button" data-v="${v}" aria-pressed="${v === value}">${label}</button>`).join("")}</div>`;

  // --- vertical career timelines (Trang, 2026-12-05) ---------------------------------------------
  // Replace the two lists of titles. One row per show (not a year scale, so long careers stay short),
  // read top to bottom. For a pair: years down the middle, each person's own shows on their side, and
  // shared shows across both sides in gold with each person's role on their side; a note marks a
  // reunion (back together after REUNION_GAP+ years apart). Shows after the timeline year are faded.
  const REUNION_GAP = 5;   // same rule as Career and Cohort
  const ROLE = { composer: "composer", lyricist: "lyricist", book_writer: "book writer", director: "director", choreographer: "choreographer" };
  const roleText = c => (c.roles ?? []).map(r => ROLE[r] ?? r.replace(/_/g, " ")).join(", ");
  const titleOf = id => esc(ctxRef.db.showById.get(id)?.title ?? id);

  function pairTimeline(a, b, year) {
    const ca = new Map(data.careerOf.get(a).map(c => [c.show, c])), cb = new Map(data.careerOf.get(b).map(c => [c.show, c]));
    const rows = [...new Set([...ca.keys(), ...cb.keys()])]
      .map(show => ({ show, A: ca.get(show), B: cb.get(show), year: (ca.get(show) ?? cb.get(show)).year }))
      .sort((x, y) => x.year - y.year || d3.ascending(x.show, y.show));
    let lastShared = null;
    const html = rows.map(r => {
      const fut = r.year > year ? " future" : "";
      if (r.A && r.B) {
        const note = lastShared == null ? `<div class="tl-note${fut}">first show together</div>`
          : r.year - lastShared >= REUNION_GAP ? `<div class="tl-note reunion${fut}">${r.year - lastShared} years apart, then together again</div>` : "";
        lastShared = r.year;
        return `${note}<div class="tl-row shared${fut}">
          <div class="tl-title"><em>${titleOf(r.show)}</em></div>
          <div class="tl-a">${roleText(r.A)}</div><div class="tl-y">${r.year}</div><div class="tl-b">${roleText(r.B)}</div></div>`;
      }
      const c = r.A ?? r.B, cell = `<em>${titleOf(r.show)}</em><span class="tl-role">${roleText(c)}</span>`;
      return `<div class="tl-row${fut}"><div class="tl-a">${r.A ? cell : ""}</div><div class="tl-y">${r.year}</div><div class="tl-b">${r.B ? cell : ""}</div></div>`;
    }).join("");
    return `<div class="g-tl pair">
      <div class="tl-row tl-head"><div class="tl-a"><button type="button" class="link-btn g-one" data-person="${a}">${esc(nameOf(a))}</button></div>
        <div class="tl-y"></div><div class="tl-b"><button type="button" class="link-btn g-one" data-person="${b}">${esc(nameOf(b))}</button></div></div>
      ${html}</div>`;
  }

  function personTimeline(p, mates, year) {
    return `<div class="g-tl solo">
      <div class="tl-row tl-head"><div class="tl-y"></div><div class="tl-b">${esc(nameOf(p))}</div></div>${data.careerOf.get(p).map(c => {
      const k = (data.teamOf.get(c.show)?.people ?? []).filter(id => mates.has(id)).length;
      return `<div class="tl-row${c.year > year ? " future" : ""}"><div class="tl-y">${c.year}</div>
        <div class="tl-b"><em>${titleOf(c.show)}</em><span class="tl-role">${roleText(c)}${k ? ` · with ${k} from the ring` : ""}</span></div></div>`;
    }).join("")}</div>`;
  }

  function panel(g, nodes) {
    const year = ctxRef.state.year;
    const yrs = span === "all" ? `up to ${year}` : `in ${g.lo}–${year}`;   // (Trang) the years each count covers
    const el = ctxRef.panel;
    let detail = "";
    if (selected?.pair) {
      const [a, b] = selected.pair;
      const mine = new Set(data.careerOf.get(a).map(c => c.show));
      const sharedCredits = data.careerOf.get(b).filter(c => mine.has(c.show));
      const byNow = sharedCredits.filter(c => c.year <= year).length;
      detail = `<h3 class="list-title">${esc(nameOf(a))} &amp; ${esc(nameOf(b))}</h3>
        <p>${sharedCredits.length} show${sharedCredits.length > 1 ? "s" : ""} together in their careers, ${byNow} by ${year}. On the graph they sit in the centre with everyone either of them worked with in a ring around them.</p>
        <p><button type="button" class="link-btn g-clear">← Back to the full graph</button> <span class="hint">(or click empty space on the graph)</span></p>
        <h4>Their careers, side by side</h4>
        <p class="hint">Gold rows: shows they did together, with each person's role on their side. Faded: after ${year}.
          Click a name (here or on the graph) to see just that person.</p>
        ${pairTimeline(a, b, year)}`;   // vertical timeline (Trang)
    } else if (selected?.person) {
      const p = selected.person;
      const mateIds = new Set(g.links.filter(l => l.a === p || l.b === p).map(l => (l.a === p ? l.b : l.a)));
      const mates = mateIds.size;
      detail = `<h3 class="list-title">${esc(nameOf(p))}</h3>
        <p>${mates} collaborator${mates === 1 ? "" : "s"} in this window, in the ring around them on the graph. Hover or click one of their lines to compare two careers, or click someone on the ring to centre on them.</p>
        <p><button type="button" class="link-btn g-clear">← Back to the full graph</button> <span class="hint">(or click empty space on the graph)</span></p>
        <h4>Their career</h4>
        <p class="hint">One row per show, with their role. Faded: after ${year}.</p>
        ${personTimeline(p, mateIds, year)}`;   // vertical timeline (Trang)
    }
    el.innerHTML = `
      <h2>Who worked with whom, ${span === "all" ? `up to ${year}` : `${g.lo}–${year}`}</h2>
      <!-- legend, spelled out (Trang, 2026-12-07): what a dot and a line are, and the years each count covers -->
      <div class="legend g-legend">
        <span><i class="g-key-dot"></i><span><strong>Dot: a person</strong> (composer, lyricist, book writer, director or choreographer).
          Bigger = more shows ${yrs}.</span></span>
        <span><i class="g-key"></i><span><strong>Line: two people who worked on the same show</strong> ${yrs}.
          Thicker = more shows together ${yrs}.</span></span>
        <span><i class="g-key repeat"></i><span><strong>Gold line:</strong> they had done 2+ shows together by ${year}, counting earlier years too.</span></span>
        <span><i class="g-key-ring"></i>first Broadway credit in ${year}</span>
        <span><b class="g-key-name">Name</b>the 8 people with the most shows ${yrs}</span>
      </div>
      <div class="g-bunch" style="margin:10px 0 4px">
        <p style="margin:0 0 4px"><strong>${d3.format(".0%")(giantShare([...g.showsIn.keys()], g.links.map(l => [l.a, l.b])))}</strong>
          of these people are in one big bunch: connected to each other through some chain of collaborators.</p>
        <div class="g-bunch-chart"></div>
        <p class="hint" style="margin:2px 0 0">Big bunch in every 10-year window (dot: ${span === "all" ? "the window ending " : ""}${year};
          click to jump).</p>
        <!-- insights (Trang, 2026-12-07; checked against credits.json and outputs/tables/network_fragmentation.md) -->
        <ul class="insights">
          <li><strong>Until the mid-1960s, about 3 in 4 creatives were linked through chains of collaborators: one connected crowd.
            By the 1980s only about 1 in 8 were.</strong> It partly reconnected after 2005, through a few busy directors and
            choreographers (Casey Nicholaw, Sergio Trujillo, Christopher Gattelli) who staged many different writing teams' shows.</li>
          <li><strong>Why:</strong> Broadway made only a few more shows and teams didn't shrink, but the number of people grew much faster
            (1940s: 77 shows, 180 people; 1980s: 86 shows, 254 people), so each did fewer shows (about 2 a decade around 1920, about 1 by the 1980s) and the regulars who linked teams
            together disappeared.</li>
        </ul>
        <div class="g-cta"><button type="button" class="btn g-play">▶ Play from 1940</button>
          <span>and watch the crowd break into islands.</span></div>
      </div>
      <div class="g-controls" style="display:grid;grid-template-columns:max-content max-content;align-items:center;gap:8px 12px;margin:10px 0">
        <span>Years</span>${seg("span", span, [["window", `${year - W + 1}–${year} only`], ["all", `everything up to ${year}`]])}
      </div>
      ${detail || `<p class="hint">Hover for names. Click a line to see how two people ended up working together, or a person for their
        career. Drag to rearrange, scroll to zoom.</p>`}`;
    drawBunch(el.querySelector(".g-bunch-chart"), year);
    // (Trang) the window in numbers, over the graph: shows and people stay about the same while "shows each" falls
    const stats = host?.querySelector(".g-stats");
    if (stats) stats.innerHTML = `<strong>${span === "all" ? `Up to ${year}` : `${g.lo}–${year}`}:</strong> ${g.nShows} shows ·
      ${g.showsIn.size} people · <strong>${d3.format(".2f")(d3.sum([...g.showsIn.values()]) / (g.showsIn.size || 1))} shows each</strong>`;
    el.querySelectorAll(".seg[data-ctl] button").forEach(b => b.addEventListener("click", () => {
      const v = b.dataset.v, ctl = b.parentElement.dataset.ctl;
      if (ctl === "span") span = v;
      ctxRef.setYear(year);
    }));
    el.querySelector(".g-clear")?.addEventListener("click", () => select(null));
    // call to action (Trang): jump to 1940 and start the timeline's Play
    el.querySelector(".g-play")?.addEventListener("click", () => {
      ctxRef.setYear(1940);
      const play = document.querySelector("#tl-play");
      if (play && !/Pause/.test(play.textContent)) play.click();
    });
    el.querySelectorAll(".g-one").forEach(b => b.addEventListener("click", () => select({ person: b.dataset.person })));   // (Trang)
  }

  // --- mode ----------------------------------------------------------------------------------

  function readParams(ctx) {
    const p = ctx.state.params;
    span = p.get("span") === "all" ? "all" : "window";
    const pair = p.get("pair")?.split(",").filter(id => data.careerOf.has(id));
    const person = p.get("person");
    selected = pair?.length === 2 ? { pair } : data.careerOf.has(person) ? { person } : null;
  }

  return {
    id: "graph", label: "Collaboration graph", caption: "who worked with whom", usesYear: true,

    enter(ctx) {
      ctxRef = ctx;
      data ??= build(ctx.db);
      readParams(ctx);
      setup(ctx);
      render();
      // start at 1940 when the link has no year (Trang): the tab opens where Play from 1940 begins.
      // Returning to the tab keeps the year, because the tab link then carries ?year=
      if (!ctx.state.params.get("year")) ctx.setYear(1940);
    },
    setYear() { nodeById.forEach(n => { n.fx = n.fy = null; }); render(); },   // (Trang) release dragged dots
    onParams(ctx) { readParams(ctx); render(); },
    params() {
      const p = {};
      if (span !== "window") p.span = span;
      if (selected?.pair) p.pair = selected.pair.join(",");
      else if (selected?.person) p.person = selected.person;
      return p;
    },
    exit(ctx) {
      sim?.stop();
      hideTooltip();
      const box = host?.parentElement;
      host?.remove();
      tween?.stop();
      host = svg = zoomG = sim = tween = null;
      lay = home = null; lastSelKey = "";
      resizeObs?.disconnect();
      resizeObs = null;
      box && [...box.children].forEach(c => { c.style.visibility = c.dataset.graphVis ?? ""; delete c.dataset.graphVis; });
    },
  };
}
