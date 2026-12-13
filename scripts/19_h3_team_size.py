"""Step 19: why BigCLAM fails at H3: team size (Trang, 2026-12-13).

Reads step 15's pair scores and asks how the size of a pair's shared team relates to (a) whether
they reunite and (b) their BigCLAM score. A pair's team size is the number of people (in the
network's roles and mode) on their shared show in the training window [T - 10, T); for the ~5%
of pairs who shared several shows, the largest of those teams.

Also, per BigCLAM score decile (pooled over the 18 cutoffs), the reunion rate, the share of pairs
with 2+ shows together, and the median team size; and, from step 11's window tables, the share of
communities that lie within a single show's team (plain and weighted BigCLAM, pooled over windows).

Outputs
  outputs/tables/h3_team_size.csv          mode, team_size bin, pairs, reunited, reunion_rate, bigclam_median
  outputs/tables/h3_bigclam_deciles.csv    mode, decile, pairs, reunion_rate, share_2plus_shows, team_median
  outputs/tables/h3_team_size.md           the readable version, with the community shares
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pandas as pd

import config
from src.common import display_path, log, parse_args, read_parquet
from src.network import in_mode, load_person_show

MODES = ["strict", "loose"]
BINS, LABELS = [1, 3, 5, 7, 9, 10_000], ["2-3", "4-5", "6-7", "8-9", "10+"]
TABLES = config.OUTPUT_TABLES


def team_sizes(pairs, ps):
    """Largest shared training-window team for each pair (same row order as `pairs`)."""
    size = ps.groupby("show_id")["person_id"].nunique()
    out = pd.Series(index=pairs.index, dtype=int)
    for T, g in pairs.groupby("cutoff"):
        w = ps[(ps["year"] >= T - config.NETWORK_WINDOW_YEARS) & (ps["year"] < T)]
        shows = w.groupby("person_id")["show_id"].apply(set)
        out[g.index] = [max(size[s] for s in shows[a] & shows[b]) for a, b in zip(g["person_a"], g["person_b"])]
    return out


def md_table(df):
    """A Markdown table without the optional tabulate package."""
    rows = [list(map(str, df.columns)), ["---"] * len(df.columns)] + [list(map(str, r)) for r in df.itertuples(index=False)]
    return "\n".join("| " + " | ".join(r) + " |" for r in rows)


def community_share(name):
    """Share of communities within one show, pooled over windows (weighted by community count)."""
    w = pd.read_csv(TABLES / name)
    w = w[w["mode"] == "strict"]
    return int(w["n_communities"].sum()), (w["pct_within_one_show"] * w["n_communities"]).sum() / w["n_communities"].sum()


def main():
    parse_args(__doc__.splitlines()[0])
    ps_all, source = load_person_show()
    scores = read_parquet(config.DATA_PROCESSED / "h3" / "pair_scores.parquet")
    log.info("Input: %s and %s", source, display_path(config.DATA_PROCESSED / "h3" / "pair_scores.parquet"))

    by_size, by_decile = [], []
    for mode in MODES:
        p = scores[scores["mode"] == mode].reset_index(drop=True)
        p["team"] = team_sizes(p, in_mode(ps_all, mode))
        p["bin"] = pd.cut(p["team"], BINS, labels=LABELS)
        s = (p.groupby("bin", observed=True)
             .agg(pairs=("reunited", "size"), reunited=("reunited", "sum"),
                  reunion_rate=("reunited", "mean"), bigclam_median=("bigclam", "median"))
             .reset_index().rename(columns={"bin": "team_size"}))
        by_size.append(s.assign(mode=mode))
        p["decile"] = pd.qcut(p["bigclam"].rank(method="first"), 10, labels=range(1, 11))
        d = (p.groupby("decile", observed=True)
             .agg(pairs=("reunited", "size"), reunion_rate=("reunited", "mean"),
                  share_2plus_shows=("shows_together", lambda x: (x > 1).mean()), team_median=("team", "median"))
             .reset_index())
        by_decile.append(d.assign(mode=mode))

    size_t = pd.concat(by_size)[["mode", "team_size", "pairs", "reunited", "reunion_rate", "bigclam_median"]].round(4)
    dec_t = pd.concat(by_decile)[["mode", "decile", "pairs", "reunion_rate", "share_2plus_shows", "team_median"]].round(4)
    size_t.to_csv(TABLES / "h3_team_size.csv", index=False)
    dec_t.to_csv(TABLES / "h3_bigclam_deciles.csv", index=False)

    n_plain, plain = community_share("bigclam_windows.csv")
    n_w, weighted = community_share("bigclam_weighted_windows.csv")
    md = ["# Why BigCLAM fails at H3: team size (step 19)", "",
          f"Communities within a single show's team (strict, pooled over windows): "
          f"BigCLAM {plain:.0%} of {n_plain}; weighted BigCLAM {weighted:.0%} of {n_w}.", "",
          "## Reunion rate and BigCLAM score by team size of the shared show", "",
          md_table(size_t), "",
          "## By BigCLAM score decile (1 = lowest)", "", md_table(dec_t), ""]
    (TABLES / "h3_team_size.md").write_text("\n".join(md))
    log.info("Wrote %s, %s and %s", *(display_path(TABLES / f) for f in
             ["h3_team_size.csv", "h3_bigclam_deciles.csv", "h3_team_size.md"]))
    print(size_t[size_t["mode"] == "strict"].to_string(index=False))


if __name__ == "__main__":
    main()
