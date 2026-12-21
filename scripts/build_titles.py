#!/usr/bin/env python3
"""Build docs/data/titles.json: the other names people use for each job.

Sources
  * O*NET 30.2 "Alternate Titles" and "Sample of Reported Titles"
    (U.S. Department of Labor, CC BY 4.0), downloaded by fetch_data.sh.
  * data/manual/job_aliases.json: hand-added everyday and newer titles
    O*NET lacks ("uber driver", "prompt engineer", ...).

O*NET codes are 8-digit (15-1252.00). We map each to one of our 832 BLS
occupations: the same 6-digit code, else the BLS roll-up code (xx-xxx0), else
the one occupation in the same 6-character group that O*NET doesn't cover
(BLS merges such as 21-1011/21-1014 into 21-1018). Military codes (55-) have no
BLS occupation and are dropped.

Stdlib only. Run directly or via build_data.py.
"""
import csv
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, "data", "raw", "onet")
OUT = os.path.join(ROOT, "docs", "data", "titles.json")
ALIASES = os.path.join(ROOT, "data", "manual", "job_aliases.json")
OCC = os.path.join(ROOT, "docs", "data", "occupations.json")
FILES = [("alternate_titles.txt", "Alternate Title"), ("reported_titles.txt", "Reported Job Title")]


def key(s):
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def build():
    occ = {o["soc"]: o for o in json.load(open(OCC))["occupations"]}
    rows = []
    for fname, col in FILES:
        path = os.path.join(RAW, fname)
        if not os.path.exists(path):
            sys.exit(f"missing {path}: run scripts/fetch_data.sh")
        with open(path, encoding="utf-8") as f:
            for r in csv.DictReader(f, delimiter="\t"):
                rows.append((r["O*NET-SOC Code"][:7], r[col].strip()))

    onet_codes = {c for c, _ in rows}

    def target(code):
        if code in occ:
            return code
        if code[:6] + "0" in occ:
            return code[:6] + "0"
        spare = sorted(s for s in occ if s[:6] == code[:6] and s not in onet_codes)
        return spare[-1] if spare else None

    titles = {s: {} for s in occ}
    dropped = 0
    for code, t in rows:
        soc = target(code)
        if not soc or not t:
            dropped += 1
            continue
        k = key(t)
        if k and k != key(occ[soc]["title"]):
            titles[soc].setdefault(k, t)

    aliases = json.load(open(ALIASES)) if os.path.exists(ALIASES) else {}
    n_alias = 0
    for soc, names in aliases.items():
        if soc.startswith("_"):
            continue
        if soc not in occ:
            sys.exit(f"job_aliases.json: unknown occupation {soc}")
        for t in names:
            titles[soc].setdefault(key(t), t)
            n_alias += 1

    out = {
        "source": "O*NET 30.2 Alternate Titles and Sample of Reported Titles (US Department of Labor, CC BY 4.0), plus data/manual/job_aliases.json",
        "titles": {s: sorted(v.values(), key=str.lower) for s, v in titles.items() if v},
    }
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    n = sum(len(v) for v in out["titles"].values())
    print(f"titles.json: {n} titles for {len(out['titles'])} occupations "
          f"({n_alias} hand aliases; {dropped} O*NET rows without a BLS occupation)")


if __name__ == "__main__":
    build()
