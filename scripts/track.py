#!/usr/bin/env python3
"""Cooked Monitor tracker — the local, file-based datasource for things that happen.

Data lives in data/tracker/ (plain files, git is the history):
  industries.json                 industry -> SOC prefix rules
  signals/<industry>.jsonl        one signal per line (append-only log)
  benchmarks/<id>.json            one benchmark per file, with a dated results series

The site (GitHub Pages) loads docs/data/tracker.json, built by `track.py build`.

Usage:
  python3 scripts/track.py validate
  python3 scripts/track.py build
  python3 scripts/track.py list [--industry legal] [--since 2026-01]
  python3 scripts/track.py add-signal --industry legal --date 2026-12-18 --type benchmark \\
      --title "..." --summary "..." --url https://... [--occupations 23-1011,23-2011] \\
      [--metric "..."] [--confidence medium] [--domain trucking] \\
      [--effect lag_add=-0.5 --why "..."]
  python3 scripts/track.py add-result harvey-lab --date 2026-12 --system "Model X" --score 0.81 --url https://...
  python3 scripts/track.py new-benchmark --id my-bench --name "..." --org "..." --industry legal \\
      --url https://... --description "..." [--work-sample] [--human-baseline 0.7] [--occupations ...]

Standard library only.
"""
import argparse
import glob
import json
import os
import re
import sys
from urllib.parse import urlparse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TRACKER = os.path.join(ROOT, "data", "tracker")
CONFIG = os.path.join(ROOT, "data", "manual", "model_config.json")
OUT = os.path.join(ROOT, "docs", "data", "tracker.json")

SIGNAL_TYPES = {"benchmark", "adoption", "deployment", "layoffs_hiring", "regulation",
                "study", "product", "funding", "incident"}
CONFIDENCE = {"high", "medium", "low"}
# param -> (min, max) per single signal
EFFECTS = {"exposure_add": (-0.05, 0.05), "lag_add": (-1.0, 1.0), "robot_y50_add": (-1.5, 1.5)}
DATE_RE = re.compile(r"^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$")
SOC_RE = re.compile(r"^\d{2}-\d{4}$")
ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,60}$")


# ----------------------------------------------------------------- loading
def load_industries():
    with open(os.path.join(TRACKER, "industries.json")) as f:
        return json.load(f)["industries"]


def load_domains():
    with open(CONFIG) as f:
        return set(json.load(f)["robot_domains"])


def load_signals():
    out = []
    for path in sorted(glob.glob(os.path.join(TRACKER, "signals", "*.jsonl"))):
        with open(path) as f:
            for n, line in enumerate(f, 1):
                line = line.strip()
                if not line or line.startswith("//"):
                    continue
                try:
                    s = json.loads(line)
                except json.JSONDecodeError as e:
                    raise SystemExit(f"{os.path.relpath(path, ROOT)}:{n}: invalid JSON ({e})")
                s["_file"] = f"{os.path.relpath(path, ROOT)}:{n}"
                out.append(s)
    return out


def load_benchmarks():
    out = []
    for path in sorted(glob.glob(os.path.join(TRACKER, "benchmarks", "*.json"))):
        with open(path) as f:
            try:
                b = json.load(f)
            except json.JSONDecodeError as e:
                raise SystemExit(f"{os.path.relpath(path, ROOT)}: invalid JSON ({e})")
        b["_file"] = os.path.relpath(path, ROOT)
        out.append(b)
    return out


# -------------------------------------------------------------- validation
def _url_ok(u):
    try:
        p = urlparse(u)
        return p.scheme in ("https", "http") and bool(p.netloc)
    except Exception:
        return False


def validate_signal(s, industries, domains):
    errs = []
    where = s.get("_file", "?")
    if s.get("industry") not in industries:
        errs.append(f"{where}: unknown industry {s.get('industry')!r}")
    if not DATE_RE.match(str(s.get("date", ""))):
        errs.append(f"{where}: date must be YYYY-MM or YYYY-MM-DD, got {s.get('date')!r}")
    if s.get("type") not in SIGNAL_TYPES:
        errs.append(f"{where}: type must be one of {sorted(SIGNAL_TYPES)}")
    for k in ("title", "summary"):
        if not str(s.get(k, "")).strip():
            errs.append(f"{where}: missing {k}")
    if not _url_ok(s.get("source_url", "")):
        errs.append(f"{where}: source_url must be an http(s) URL")
    if s.get("confidence", "medium") not in CONFIDENCE:
        errs.append(f"{where}: confidence must be high/medium/low")
    for soc in s.get("occupations") or []:
        if not SOC_RE.match(str(soc)):
            errs.append(f"{where}: bad SOC code {soc!r}")
    dom = s.get("domain")
    if dom is not None and dom not in domains:
        errs.append(f"{where}: unknown robot domain {dom!r}")
    eff = s.get("effect")
    if eff is not None:
        p = eff.get("param")
        if p not in EFFECTS:
            errs.append(f"{where}: effect.param must be one of {sorted(EFFECTS)}")
        else:
            lo, hi = EFFECTS[p]
            v = eff.get("value")
            if not isinstance(v, (int, float)) or not lo <= v <= hi:
                errs.append(f"{where}: effect {p} value must be a number in [{lo}, {hi}]")
            if p == "robot_y50_add" and not dom:
                errs.append(f"{where}: robot_y50_add needs a 'domain'")
    return errs


def validate_benchmark(b, industries):
    errs = []
    where = b.get("_file", "?")
    if not ID_RE.match(str(b.get("id", ""))):
        errs.append(f"{where}: id must be kebab-case")
    if b.get("industry") not in industries:
        errs.append(f"{where}: unknown industry {b.get('industry')!r}")
    for k in ("name", "org", "description"):
        if not str(b.get(k, "")).strip():
            errs.append(f"{where}: missing {k}")
    if not _url_ok(b.get("url", "")):
        errs.append(f"{where}: url must be an http(s) URL")
    frac = b.get("unit", "fraction") == "fraction"
    hb = b.get("human_baseline")
    if hb is not None and (not isinstance(hb, (int, float)) or (frac and not 0 < hb <= 1)):
        errs.append(f"{where}: human_baseline must be in (0, 1] for fraction units")
    wt = b.get("weight", 1)
    if not isinstance(wt, (int, float)) or not 0 < wt <= 5:
        errs.append(f"{where}: weight must be a number in (0, 5]")
    if b.get("work_sample") and not frac:
        errs.append(f"{where}: work_sample benchmarks must use unit 'fraction'")
    series = b.get("series") or []
    if not series:
        errs.append(f"{where}: series is empty")
    for i, pt in enumerate(series):
        if not DATE_RE.match(str(pt.get("date", ""))):
            errs.append(f"{where}: series[{i}] bad date {pt.get('date')!r}")
        sc = pt.get("score")
        if not isinstance(sc, (int, float)) or (frac and not 0 <= sc <= 1):
            errs.append(f"{where}: series[{i}] score must be numeric{' in [0,1]' if frac else ''}")
        if not _url_ok(pt.get("source_url", "")):
            errs.append(f"{where}: series[{i}] source_url must be an http(s) URL")
    return errs


def validate_all(verbose=True):
    inds = {i["key"] for i in load_industries()}
    doms = load_domains()
    sigs, benches = load_signals(), load_benchmarks()
    errs = []
    for s in sigs:
        errs += validate_signal(s, inds, doms)
    seen = set()
    for b in benches:
        errs += validate_benchmark(b, inds)
        if b.get("id") in seen:
            errs.append(f"{b['_file']}: duplicate benchmark id {b['id']}")
        seen.add(b.get("id"))
        expected = f"{b.get('id')}.json"
        if os.path.basename(b["_file"]) != expected:
            errs.append(f"{b['_file']}: file name should be {expected}")
    if verbose:
        for e in errs:
            print("ERROR", e, file=sys.stderr)
        print(f"{len(sigs)} signals, {len(benches)} benchmarks, {len(errs)} errors")
    return errs, sigs, benches


# ------------------------------------------------------------------- build
def _slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:48]


def build():
    errs, sigs, benches = validate_all(verbose=True)
    if errs:
        raise SystemExit(1)
    clean = lambda d: {k: v for k, v in d.items() if not k.startswith("_")}
    signals = []
    for s in sorted(sigs, key=lambda s: (s["date"], s["title"])):
        c = clean(s)
        c.setdefault("confidence", "medium")
        c["id"] = f"{s['date']}-{_slug(s['title'])}"
        signals.append(c)
    benchmarks = []
    for b in sorted(benches, key=lambda b: (b["industry"], b["id"])):
        c = clean(b)
        c.setdefault("unit", "fraction")
        c["series"] = sorted(c["series"], key=lambda p: p["date"])
        benchmarks.append(c)
    out = {
        "industries": load_industries(),
        "effects": {k: {"min": v[0], "max": v[1]} for k, v in EFFECTS.items()},
        "signals": signals,
        "benchmarks": benchmarks,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    print(f"wrote {os.path.relpath(OUT, ROOT)}")


# -------------------------------------------------------------- commands
def cmd_list(a):
    _, sigs, benches = validate_all(verbose=False)
    for s in sorted(sigs, key=lambda s: s["date"], reverse=True):
        if a.industry and s["industry"] != a.industry:
            continue
        if a.since and s["date"] < a.since:
            continue
        eff = s.get("effect")
        e = f"  [{eff['param']} {eff['value']:+g}]" if eff else ""
        print(f"{s['date']:<10} {s['industry']:<20} {s['type']:<15} {s['title']}{e}")
    if a.industry:
        for b in benches:
            if b["industry"] == a.industry:
                last = sorted(b["series"], key=lambda p: p["date"])[-1]
                print(f"  bench {b['id']:<28} latest {last['date']} {last['system']}: {last['score']}")


def cmd_add_signal(a):
    inds = {i["key"] for i in load_industries()}
    s = {
        "date": a.date, "industry": a.industry, "type": a.type, "title": a.title,
        "summary": a.summary, "source_url": a.url, "confidence": a.confidence,
    }
    if a.occupations:
        s["occupations"] = [x.strip() for x in a.occupations.split(",") if x.strip()]
    if a.metric:
        s["metric"] = a.metric
    if a.domain:
        s["domain"] = a.domain
    s["effect"] = None
    if a.effect:
        param, _, val = a.effect.partition("=")
        s["effect"] = {"param": param, "value": float(val), "why": a.why or ""}
    errs = validate_signal(s, inds, load_domains())
    if errs:
        for e in errs:
            print("ERROR", e, file=sys.stderr)
        raise SystemExit(1)
    path = os.path.join(TRACKER, "signals", f"{a.industry}.jsonl")
    with open(path, "a") as f:
        f.write(json.dumps(s, ensure_ascii=False) + "\n")
    print(f"appended to {os.path.relpath(path, ROOT)}")
    if not a.no_build:
        build()


def _bench_path(bid):
    return os.path.join(TRACKER, "benchmarks", f"{bid}.json")


def _write_bench(b):
    with open(_bench_path(b["id"]), "w") as f:
        json.dump(b, f, indent=2, ensure_ascii=False)
        f.write("\n")


def cmd_add_result(a):
    path = _bench_path(a.benchmark)
    if not os.path.exists(path):
        raise SystemExit(f"no benchmark {a.benchmark!r} (see data/tracker/benchmarks/)")
    with open(path) as f:
        b = json.load(f)
    pt = {"date": a.date, "system": a.system, "score": a.score, "source_url": a.url}
    if a.note:
        pt["note"] = a.note
    b.setdefault("series", []).append(pt)
    b["series"].sort(key=lambda p: p["date"])
    errs = validate_benchmark({**b, "_file": os.path.relpath(path, ROOT)}, {i["key"] for i in load_industries()})
    if errs:
        for e in errs:
            print("ERROR", e, file=sys.stderr)
        raise SystemExit(1)
    _write_bench(b)
    print(f"added result to {os.path.relpath(path, ROOT)}")
    if not a.no_build:
        build()


def cmd_new_benchmark(a):
    if os.path.exists(_bench_path(a.id)):
        raise SystemExit(f"benchmark {a.id} already exists")
    b = {
        "id": a.id, "name": a.name, "org": a.org, "industry": a.industry,
        "occupations": [x.strip() for x in (a.occupations or "").split(",") if x.strip()],
        "url": a.url, "description": a.description, "unit": a.unit,
        "human_baseline": a.human_baseline, "work_sample": a.work_sample, "series": [],
    }
    _write_bench(b)
    print(f"created {os.path.relpath(_bench_path(a.id), ROOT)} — now add results with add-result")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("validate")
    sub.add_parser("build")
    p = sub.add_parser("list")
    p.add_argument("--industry")
    p.add_argument("--since")

    p = sub.add_parser("add-signal")
    p.add_argument("--industry", required=True)
    p.add_argument("--date", required=True)
    p.add_argument("--type", required=True, choices=sorted(SIGNAL_TYPES))
    p.add_argument("--title", required=True)
    p.add_argument("--summary", required=True)
    p.add_argument("--url", required=True)
    p.add_argument("--occupations")
    p.add_argument("--metric")
    p.add_argument("--domain")
    p.add_argument("--confidence", default="medium", choices=sorted(CONFIDENCE))
    p.add_argument("--effect", help="param=value, e.g. lag_add=-0.5 | exposure_add=0.02 | robot_y50_add=-1")
    p.add_argument("--why")
    p.add_argument("--no-build", action="store_true")

    p = sub.add_parser("add-result")
    p.add_argument("benchmark")
    p.add_argument("--date", required=True)
    p.add_argument("--system", required=True)
    p.add_argument("--score", required=True, type=float)
    p.add_argument("--url", required=True)
    p.add_argument("--note")
    p.add_argument("--no-build", action="store_true")

    p = sub.add_parser("new-benchmark")
    p.add_argument("--id", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--org", required=True)
    p.add_argument("--industry", required=True)
    p.add_argument("--url", required=True)
    p.add_argument("--description", required=True)
    p.add_argument("--occupations")
    p.add_argument("--unit", default="fraction")
    p.add_argument("--human-baseline", type=float)
    p.add_argument("--work-sample", action="store_true")

    a = ap.parse_args(argv)
    if a.cmd == "validate":
        errs, _, _ = validate_all()
        raise SystemExit(1 if errs else 0)
    if a.cmd == "build":
        build()
    elif a.cmd == "list":
        cmd_list(a)
    elif a.cmd == "add-signal":
        cmd_add_signal(a)
    elif a.cmd == "add-result":
        cmd_add_result(a)
    elif a.cmd == "new-benchmark":
        cmd_new_benchmark(a)


if __name__ == "__main__":
    main()
