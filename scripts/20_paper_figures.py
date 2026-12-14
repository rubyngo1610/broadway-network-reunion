"""Step 20: the two data figures in the final paper (Trang, 2026-12-14).

  chance       real reunion rate per window against the shuffled average and 95% range (paper Fig. 3).
               Reads outputs/tables/h1_by_window.csv (step 10), strict mode, all pair types.
  islands_col  the collaboration network in 1950-1959 vs 1980-1989, and the share of people in the
               largest connected group for every window (paper Fig. 4, one column wide).
               Reads viz/data/credits.json and people.json (step 13; strict credits, as in the
               Collaboration graph tab) and outputs/tables/network_fragmentation.csv (step 18).

Both are drawn in Times New Roman (the IEEE VGTC template's text face) with fonts embedded as
TrueType (pdf.fonttype 42), so the PDFs pass IEEE's font checks. The network layout is a seeded
force layout, so a rerun draws the same picture. Asserts stop the script if the numbers quoted in
the paper and in the annotations no longer match the data.

Outputs
  outputs/figures/chance.pdf, islands_col.pdf   (and .png previews, not tracked by git)
"""
import collections
import itertools
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

import config
from src.common import display_path, log, parse_args

VIZ_DATA = config.ROOT / "viz" / "data"
# not people; the same list as JUNK in step 18 and JUNK_IDS / NOT_A_PERSON in viz/js/data.js
JUNK = {"Q918727", "name:filipino", "name:if", "name:earth", "name:wind", "name:panama", "name:he", "name:act",
        "name:warriors", "name:the ham tree", "name:gentlemen prefer blondes"}
# site colours (viz/css/style.css): text, secondary text, faint marks, gold (reunions), grid
INK, MUTED, FAINT, GOLD, BAND, EDGE, GRID = "#1d1a16", "#554c40", "#b9b0a0", "#b8860b", "#d9d3c7", "#d6cfc2", "#ece7dd"
FONT = {"font.family": "serif", "font.serif": ["Times New Roman"], "mathtext.fontset": "stix",
        "pdf.fonttype": 42, "ps.fonttype": 42}


def save(fig, name):
    out = config.OUTPUT_FIGURES / name
    fig.savefig(out.with_suffix(".pdf"))
    fig.savefig(out.with_suffix(".png"), dpi=300)
    plt.close(fig)
    log.info("Wrote %s", display_path(out.with_suffix(".pdf")))


# --- Fig. 3: reunions vs chance -----------------------------------------------------------------

def chance_figure():
    d = pd.read_csv(config.OUTPUT_TABLES / "h1_by_window.csv")
    d = d[(d["mode"] == "strict") & (d["pair_type"] == "all")].sort_values("cutoff")
    lo = d["null_95"].str.split("-").str[0].astype(float) * 100
    hi = d["null_95"].str.split("-").str[1].astype(float) * 100
    x, real, mean = d["cutoff"], d["observed_rate"] * 100, d["null_mean"] * 100
    # the annotations quote these
    assert len(d) == 18 and (real > hi).all(), "a window is no longer above its shuffled range"
    assert real.idxmin() == d.index[d["cutoff"] == 1995][0] and round(real.min(), 1) == 1.7

    plt.rcParams.update({**FONT, "font.size": 8, "axes.edgecolor": MUTED, "xtick.color": MUTED,
                         "ytick.color": MUTED, "axes.labelcolor": INK})
    fig, ax = plt.subplots(figsize=(3.4, 2.15))
    ax.fill_between(x, lo, hi, color=BAND, lw=0, zorder=1)
    ax.plot(x, mean, color=MUTED, lw=1, ls=(0, (3, 2)), zorder=2)
    ax.plot(x, real, color=GOLD, lw=2, zorder=3, solid_capstyle="round")
    ax.scatter(x, real, s=16, color=GOLD, edgecolor="white", linewidth=1, zorder=4)
    # direct labels at the line ends, then the callouts
    ax.text(2011.5, 4.2, "Real", color=INK, fontsize=8, fontweight="bold", va="center")
    ax.text(2011.5, 0.55, "Shuffled\n(average,\n95% range)", color=MUTED, fontsize=7, va="center", linespacing=1.1)
    ax.annotate("Lowest window: 1.7%,\nstill above the\nshuffled range", xy=(1995, 1.86), xytext=(1981, 5.5),
                fontsize=7, color=INK, ha="center", va="bottom", multialignment="center", linespacing=1.1,
                arrowprops=dict(arrowstyle="-", color=MUTED, lw=0.6, shrinkA=1, shrinkB=3))
    ax.text(1923, 8.65, "Pooled over all 18 windows: 4.3% real vs 1.2% shuffled (3.6×)",
            fontsize=7, color=INK, ha="left")
    ax.set_xlim(1922, 2027)
    ax.set_ylim(0, 9.2)
    ax.set_xticks([1925, 1945, 1965, 1985, 2005])
    ax.set_yticks([0, 2, 4, 6, 8])
    ax.set_yticklabels(["0", "2", "4", "6", "8%"])
    ax.set_ylabel("Pairs who reunite")
    ax.set_xlabel("Start of the 10-year follow-up")
    for s in ("top", "right"):
        ax.spines[s].set_visible(False)
    ax.spines["bottom"].set_bounds(1925, 2010)
    ax.grid(axis="y", color=GRID, lw=0.6)
    ax.set_axisbelow(True)
    ax.tick_params(length=2, width=0.6)
    fig.tight_layout(pad=0.3)
    save(fig, "chance")


# --- Fig. 4: one big bunch to islands -----------------------------------------------------------

def window(cred, a, b):
    """People, shows each, pair counts, largest connected group and counts for years a..b."""
    # sorted: set order changes with Python's string hashing, which would move the layout between runs
    w = sorted({(r["person"], r["show"]) for r in cred if a <= r["year"] <= b})
    team = collections.defaultdict(set)
    for p, s in w:
        team[s].add(p)
    shows = collections.Counter(p for p, s in w)
    pair = collections.Counter()
    for t in team.values():
        for x, y in itertools.combinations(sorted(t), 2):
            pair[(x, y)] += 1
    people = sorted(shows)
    adj = collections.defaultdict(set)
    for x, y in pair:
        adj[x].add(y)
        adj[y].add(x)
    seen, comps = set(), []
    for v in people:
        if v in seen:
            continue
        stack, comp = [v], {v}
        seen.add(v)
        while stack:
            u = stack.pop()
            for z in adj[u]:
                if z not in seen:
                    seen.add(z)
                    comp.add(z)
                    stack.append(z)
        comps.append(comp)
    return people, shows, pair, max(comps, key=len), len(team), len(comps)


def layout(people, pair, seed=3, iters=500):
    """Fruchterman-Reingold force layout with a pull to the centre (seeded, so reruns match)."""
    rng = np.random.default_rng(seed)
    n, idx = len(people), {p: i for i, p in enumerate(people)}
    pos = rng.normal(size=(n, 2))
    E = np.array([(idx[a], idx[b]) for a, b in pair])
    k, t = 1.6 / np.sqrt(n), 0.12
    for _ in range(iters):
        d = pos[:, None, :] - pos[None, :, :]
        dist = np.linalg.norm(d, axis=2) + 1e-6
        disp = (d / dist[..., None] * (k * k / dist)[..., None]).sum(1)           # everyone repels
        dv = pos[E[:, 0]] - pos[E[:, 1]]
        dl = np.linalg.norm(dv, axis=1)[:, None] + 1e-6
        f = dv / dl * (dl * dl / k)
        np.add.at(disp, E[:, 0], -f)                                               # collaborators attract
        np.add.at(disp, E[:, 1], f)
        disp -= pos * 0.9                                                          # pull to the centre
        ln = np.linalg.norm(disp, axis=1)[:, None] + 1e-9
        pos += disp / ln * np.minimum(ln, t)
        t = max(0.004, t * 0.992)
    pos -= pos.mean(0)
    pos /= np.abs(pos).max()
    return pos, idx


def draw_network(ax, cred, name, a, b, title, labels):
    people, shows, pair, giant, n_shows, n_groups = window(cred, a, b)
    pos, idx = layout(people, pair)
    for (x, y), c in pair.items():
        p, q = pos[idx[x]], pos[idx[y]]
        repeat = c >= 2
        ax.plot([p[0], q[0]], [p[1], q[1]], color=GOLD if repeat else EDGE, lw=0.8 if repeat else 0.3,
                zorder=2 if repeat else 1, solid_capstyle="round")
    ax.scatter(pos[:, 0], pos[:, 1], s=[1.2 + 3.2 * shows[p] for p in people],
               c=[INK if p in giant else FAINT for p in people], edgecolor="white", linewidth=0.25, zorder=3)
    for pid, dx, dy in labels:
        p = pos[idx[pid]]
        ax.annotate(f"{name[pid]}\n({shows[pid]} shows)", xy=p, xytext=(p[0] + dx, p[1] + dy), fontsize=7,
                    linespacing=1.05, color=INK, ha="center", zorder=5,
                    arrowprops=dict(arrowstyle="-", color=MUTED, lw=0.6, shrinkA=1, shrinkB=3),
                    bbox=dict(boxstyle="round,pad=0.15", fc="white", ec="none", alpha=0.85))
    share = len(giant) / len(people)
    ax.set_title(title, fontsize=8, color=INK, loc="left", fontweight="bold", pad=3)
    ax.text(0, -1.16, f"{n_shows} shows · {len(people)} people\n"
                      f"{sum(shows.values()) / len(people):.2f} shows each · {share:.0%} in largest",
            fontsize=7, color=MUTED, ha="center", va="top", linespacing=1.3)
    ax.set_xlim(-1.12, 1.12)
    ax.set_ylim(-1.12, 1.12)
    ax.set_aspect("equal")
    ax.axis("off")
    return share, n_groups, shows


def islands_figure():
    cred = [r for r in json.load(open(VIZ_DATA / "credits.json")) if r["strict"] and r["person"] not in JUNK]
    name = {p["id"]: p["name"] for p in json.load(open(VIZ_DATA / "people.json"))}
    frag = pd.read_csv(config.OUTPUT_TABLES / "network_fragmentation.csv")
    burrows = next(k for k, v in name.items() if v == "Abe Burrows")

    plt.rcParams.update({**FONT, "font.size": 7})
    fig = plt.figure(figsize=(3.4, 3.75))
    gs = fig.add_gridspec(2, 2, height_ratios=[1.12, 1], hspace=0.42, wspace=0.06,
                          left=0.11, right=0.985, top=0.95, bottom=0.165)
    axA, axB, axC = fig.add_subplot(gs[0, 0]), fig.add_subplot(gs[0, 1]), fig.add_subplot(gs[1, :])
    sA, gA, showsA = draw_network(axA, cred, name, 1950, 1959, "A  1950–59: one bunch", [(burrows, 0.2, 0.92)])
    sB, gB, _ = draw_network(axB, cred, name, 1980, 1989, "B  1980–89: islands", [])
    # the paper quotes these (Sect. 5.3 and the caption)
    assert (round(sA, 3), round(sB, 3), gB, showsA[burrows]) == (0.777, 0.134, 49, 9), (sA, sB, gB, showsA[burrows])

    f = frag.assign(start=frag["window"].str[:4].astype(int))
    f = f[f["start"] <= 2010]
    x, y = f["start"], f["giant_share"] * 100
    axC.plot(x, y, color=INK, lw=1.6, zorder=2)
    axC.scatter(x, y, s=10, color=INK, edgecolor="white", linewidth=0.6, zorder=3)
    for start, lab in [(1950, "A"), (1980, "B")]:
        yy = float(f.loc[f["start"] == start, "giant_share"].iloc[0]) * 100
        axC.scatter([start], [yy], s=46, facecolor="white", edgecolor=GOLD, linewidth=1.6, zorder=4)
        axC.text(start + (0 if lab == "A" else -2.6), yy + (-5 if lab == "A" else -1), lab, fontsize=8,
                 fontweight="bold", color=INK, ha="center" if lab == "A" else "right", va="top")
    y2010 = float(f.loc[f["start"] == 2010, "giant_share"].iloc[0]) * 100
    axC.annotate("2010–19: reconnects through busy\ndirectors and choreographers", xy=(2010, y2010),
                 xytext=(2013, 93), fontsize=7, color=INK, ha="right", va="center", linespacing=1.15,
                 arrowprops=dict(arrowstyle="-", color=MUTED, lw=0.6, shrinkA=2, shrinkB=3))
    axC.set_title("C  Share of people in the largest group", fontsize=8, color=INK, loc="left",
                  fontweight="bold", pad=3)
    axC.set_ylim(0, 100)
    axC.set_yticks([0, 25, 50, 75, 100])
    axC.set_yticklabels(["0", "25", "50", "75", "100%"])
    axC.set_xlim(1906, 2014)
    axC.set_xticks([1910, 1930, 1950, 1970, 1990, 2010])
    axC.set_xlabel("First year of the 10-year window", fontsize=7, labelpad=1, color=INK)
    for s in ("top", "right"):
        axC.spines[s].set_visible(False)
    for s in ("left", "bottom"):
        axC.spines[s].set_color(MUTED)
    axC.tick_params(colors=MUTED, length=2, width=0.6, labelsize=7)
    axC.grid(axis="y", color=GRID, lw=0.6)
    axC.set_axisbelow(True)
    fig.text(0.01, 0.006, "Dot = a person, sized by shows. Line = a shared show; gold = 2+ shows\n"
                          "together. Dark = the largest connected group.",
             fontsize=7, linespacing=1.15, color=MUTED, ha="left")
    save(fig, "islands_col")


def main():
    parse_args(__doc__.splitlines()[0])
    config.OUTPUT_FIGURES.mkdir(parents=True, exist_ok=True)
    chance_figure()
    islands_figure()


if __name__ == "__main__":
    main()
