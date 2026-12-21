#!/usr/bin/env python3
"""Build docs/data/*.json from the public datasets in data/raw and the
hand-curated files in data/manual. Standard library only.

    ./scripts/fetch_data.sh && python3 scripts/build_data.py
"""
import csv
import json
import os
import sys
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from xlsx import read_xlsx  # noqa: E402

RAW = os.path.join(ROOT, "data", "raw")
MANUAL = os.path.join(ROOT, "data", "manual")
OUT = os.path.join(ROOT, "docs", "data")


def raw(name):
    return os.path.join(RAW, name)


def read_csv(name):
    with open(raw(name), encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def fnum(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    v = str(v).replace(",", "").strip()
    if v in ("", "—", "-", "*", "#", "**"):
        return None
    try:
        return float(v)
    except ValueError:
        return None


def r(v, n=4):
    return None if v is None else round(v, n)


# ---------------------------------------------------------------- BLS spine
def load_bls():
    """BLS Employment Projections 2022-32 (Table 1.2 + 1.7). Employment in thousands."""
    wb = read_xlsx(raw("bls_ep_occupation_2022_32.xlsx"))
    t17 = wb["Table 1.7"]
    hdr = t17[1]
    idx = {h: i for i, h in enumerate(hdr)}
    rows, groups = {}, {}
    for row in t17[2:]:
        if not row or not row[0] or not isinstance(row[1], str) or len(row[1]) != 7:
            continue
        title = row[0].strip().rstrip(")").split("(")[0].strip() if row[0].strip().endswith(")") else row[0].strip()
        code = row[1].strip()
        kind = row[idx["Occupation type"]]
        rec = {
            "title": title,
            "emp": fnum(row[idx["Employment, 2022"]]),
            "emp32": fnum(row[idx["Employment, 2032"]]),
            "chg": fnum(row[idx["Employment change, percent, 2022-32"]]),
            "wage": fnum(row[idx["Median annual wage, 2022(1)"]]),
            "edu": row[idx["Typical education needed for entry"]],
            "self_emp": fnum(row[idx["Percent self employed, 2022"]]),
        }
        if kind == "Line item":
            rows[code] = rec
        else:
            groups[code] = rec
    return rows, groups


# ------------------------------------------------------------ AI exposure
def by_soc6(rows, code_key, val_key):
    acc = defaultdict(list)
    for row in rows:
        code = (row[code_key] or "").strip()[:7]
        v = fnum(row[val_key])
        if code and v is not None:
            acc[code].append(v)
    return {k: sum(v) / len(v) for k, v in acc.items()}


def load_exposures():
    ms = by_soc6(read_csv("ms_ai_applicability_scores.csv"), "SOC Code", "ai_applicability_score")
    aei = by_soc6(read_csv("aei_job_exposure_2026_12.csv"), "occ_code", "observed_exposure")
    oai_rows = read_csv("oai_occ_level.csv")
    beta_h = by_soc6(oai_rows, "O*NET-SOC Code", "human_rating_beta")
    beta_m = by_soc6(oai_rows, "O*NET-SOC Code", "dv_rating_beta")
    beta = {k: (beta_h[k] + beta_m.get(k, beta_h[k])) / 2 for k in beta_h}

    aioe_rows = read_xlsx(raw("aioe_appendix.xlsx"))["Appendix A"][1:]
    aioe = {str(row[0]).strip(): fnum(row[2]) for row in aioe_rows if row and row[0]}
    lm_rows = read_xlsx(raw("aioe_lm.xlsx"))["LM AIOE"][1:]
    lm = {str(row[0]).strip(): fnum(row[2]) for row in lm_rows if row and row[0]}

    fo = {}
    for row in read_csv("frey_osborne_2013.csv"):
        fo[row["_ - code"].strip()] = fnum(row["prob"])

    # Physical-task share from Microsoft's IWA weights: 1 - nonphysical/all
    def weight_sums(name):
        out = {}
        with open(raw(name), encoding="utf-8-sig", newline="") as f:
            rd = csv.reader(f)
            next(rd)
            for row in rd:
                out[row[0].strip()] = sum(float(x) for x in row[1:] if x)
        return out

    w_all = weight_sums("ms_soc_iwa_weights.csv")
    w_np = weight_sums("ms_soc_iwa_nonphysical_weights.csv")
    phys = {k: max(0.0, min(1.0, 1 - w_np.get(k, 0) / v)) for k, v in w_all.items() if v > 0}
    return dict(ms=ms, aei=aei, beta=beta, aioe=aioe, lm_aioe=lm, fo=fo, phys=phys)


def percentile_map(d):
    vals = sorted(v for v in d.values() if v is not None)
    n = len(vals)

    def pct(v):
        if v is None:
            return None
        lo, hi = 0, n
        while lo < hi:
            mid = (lo + hi) // 2
            if vals[mid] < v:
                lo = mid + 1
            else:
                hi = mid
        return lo / max(1, n - 1)

    return {k: pct(v) for k, v in d.items()}


def lookup(d, code):
    """Exact SOC match, else average detailed codes under a BLS aggregate code
    (e.g. EP's 31-1120 covers 31-1121/31-1122)."""
    if code in d and d[code] is not None:
        return d[code]
    stem = code.rstrip("0")
    if len(stem) >= 6:  # e.g. '31-112' for 31-1120
        vals = [v for k, v in d.items() if k.startswith(stem) and v is not None]
        if vals:
            return sum(vals) / len(vals)
    return None


def domain_for(code, rules):
    best, best_len = "general", -1
    for prefix, dom in rules:
        if code.startswith(prefix) and len(prefix) > best_len:
            best, best_len = dom, len(prefix)
    return best


# ------------------------------------------------------------------ main
def main():
    cfg = json.load(open(os.path.join(MANUAL, "model_config.json")))
    bls, bls_groups = load_bls()
    ex = load_exposures()
    aioe_pct = percentile_map(ex["aioe"])
    lm_pct = percentile_map(ex["lm_aioe"])
    xwalk = {k: v for k, v in json.load(open(os.path.join(MANUAL, "soc2010_crosswalk.json"))).items() if not k.startswith("_")}

    occs, missing = [], defaultdict(int)
    for code, b in sorted(bls.items()):
        major = code[:2]
        if major not in cfg["major_groups"]:  # skip military etc.
            continue
        ms = lookup(ex["ms"], code)
        aei = lookup(ex["aei"], code)
        beta = lookup(ex["beta"], code)
        phys = lookup(ex["phys"], code)
        legacy = xwalk.get(code, [])

        def legacy_lookup(d):
            v = lookup(d, code)
            if v is None and legacy:
                vals = [d[c] for c in legacy if d.get(c) is not None]
                v = sum(vals) / len(vals) if vals else None
            return v

        ap = legacy_lookup(aioe_pct)
        lp = legacy_lookup(lm_pct)
        fo = legacy_lookup(ex["fo"])
        for k, v in (("ms", ms), ("aei", aei), ("beta", beta), ("phys", phys), ("aioe", ap), ("fo", fo)):
            if v is None:
                missing[k] += 1

        # Fallbacks keep every BLS occupation in the dataset.
        if beta is None:
            beta = 0.6 * (lp if lp is not None else 0.5) * (1 - (phys or 0.5))
        if phys is None:
            phys = 0.5 if major in ("35", "37", "45", "47", "49", "51", "53") else 0.15
        ms_n = min(1.0, (ms if ms is not None else beta * 0.5) / 0.5)
        aei_n = min(1.0, (aei if aei is not None else beta * 0.4) / 0.75)
        # Whole-job AI exposure today: theory (what LLMs+tools can do) blended
        # with observed usage (what people actually use chatbots for).
        x_ai = 0.5 * beta + 0.25 * ms_n + 0.25 * aei_n

        mg = cfg["major_groups"][major]
        ov = cfg["occupation_overrides"].get(code, {})
        occs.append({
            "soc": code,
            "title": b["title"],
            "major": major,
            "minor": code[:4] + "000",
            "emp": r(b["emp"], 1),
            "emp32": r(b["emp32"], 1),
            "chg": b["chg"],
            "wage": b["wage"],
            "edu": b["edu"],
            "phys": r(phys, 3),
            "beta": r(beta, 3),
            "ms": r(ms, 3),
            "aei": r(aei, 3),
            "aioe": r(ap, 3),
            "fo": r(fo, 3),
            "x": r(x_ai, 3),
            "dom": domain_for(code, cfg["domain_rules"]),
            "lag": ov.get("lag_years", mg["lag_years"]),
            "hp": ov.get("human_premium", mg["human_premium"]),
            **({"why": ov["why"]} if "why" in ov else {}),
        })

    groups = [{"code": k, **{kk: vv for kk, vv in v.items()}} for k, v in cfg["major_groups"].items()]
    for g in groups:
        gb = bls_groups.get(g["code"] + "-0000")
        g["emp"] = gb["emp"] if gb else None
    minors = []
    for code, gb in sorted(bls_groups.items()):
        if code.endswith("000") and not code.endswith("0000") and code[:2] in cfg["major_groups"]:
            minors.append({"code": code, "title": gb["title"]})

    # Robot domains: fallbacks from model_config, overwritten by the sourced
    # research estimates in data/manual/robotics.json where mapped.
    domains = cfg["robot_domains"]
    rob_path = os.path.join(MANUAL, "robotics.json")
    if os.path.exists(rob_path):
        research = {d["domain"]: d for d in json.load(open(rob_path)).get("domain_readiness", [])}
        for key, dom in domains.items():
            rd = research.get(dom.get("research_key"))
            if not rd:
                dom["basis"] = "model estimate"
                continue
            dom["readiness_2026"] = rd["readiness_2026"]
            dom["y50"] = rd["expected_50pct_year"]
            dom["y50_range"] = rd.get("expected_50pct_year_range")
            dom["notes"] = rd.get("notes")
            dom["players"] = rd.get("key_players")
            dom["sources"] = rd.get("sources", [])[:4]
            dom["basis"] = "research"
    out = {
        "data_vintage": "2026-12",
        "spine": "BLS Employment Projections 2022-32 (employment in thousands, 2022; median wage 2022)",
        "groups": groups,
        "minors": minors,
        "domains": domains,
        "occupations": occs,
    }
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "occupations.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))

    for name in ("robotics.json", "agi.json", "scenarios.json"):
        src = os.path.join(MANUAL, name)
        if os.path.exists(src):
            with open(src) as f:
                data = json.load(f)
            with open(os.path.join(OUT, name), "w") as f:
                json.dump(data, f, separators=(",", ":"))

    # Tracker (signals + benchmarks) -> docs/data/tracker.json
    import track  # noqa: E402  (scripts/track.py)
    import build_titles  # noqa: E402  (scripts/build_titles.py): job-title search index
    build_titles.build()
    track.build()

    tot = sum(o["emp"] or 0 for o in occs)
    print(f"{len(occs)} occupations, {tot/1000:.1f}M jobs covered; missing (pre-fallback): {dict(missing)}")


if __name__ == "__main__":
    main()
