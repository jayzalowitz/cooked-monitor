# Tracking what happens

Cooked Monitor keeps a **local, file-based datasource** of things that happen: benchmark results, deployments, layoffs, regulation and studies, tagged by industry. The site runs on GitHub Pages, so there's no server or database; git is the history.

```
data/tracker/
  industries.json            19 industries → SOC prefix rules (e.g. legal = 23-xxxx + legal secretaries)
  signals/<industry>.jsonl   one signal per line, append-only (legal.jsonl, software.jsonl, …)
  benchmarks/<id>.json       one benchmark per file, with a dated results series (e.g. harvey-lab.json)
```

`python3 scripts/track.py build` turns these into `docs/data/tracker.json`, which the page loads. The GitHub Pages workflow runs `validate` and `build` on every push, so an edit made in GitHub's web editor goes live without anyone building locally.

## How evidence changes the numbers

The **Tracked evidence** toggle on the site switches between *Included* and *Baseline only*, so the effect is always visible.

1. **Benchmarks are previews.** A benchmark marked `"work_sample": true` grades AI on real professional deliverables against an expert standard: Harvey's legal agent tests, OpenAI GDPval, the Remote Labor Index, Vals Finance Agent. The best score so far, divided by the human-expert baseline, gives **parity**. The share of AI-exposed work treated as automatable *today* becomes `0.9 × parity`, replacing the default 50%. This applies to the benchmark's listed occupations, or to its whole industry if none are listed.
   *Example:* if AI agents reach 80% of lawyer-level quality on a legal work-sample benchmark, lawyers' automatable-now share goes from 50% to 72%, and their timeline moves earlier.
2. **Signals can carry an explicit, small effect.**

   | `effect.param` | Range per signal | Meaning |
   |---|---|---|
   | `exposure_add` | −0.05 … +0.05 | AI can do a larger or smaller share of these occupations' tasks |
   | `lag_add` | −1 … +1 years | adoption is speeding up (−) or being slowed by regulation, liability or unions (+) |
   | `robot_y50_add` | −1.5 … +1.5 years | robots in a `domain` (e.g. `trucking`) are arriving sooner (−) or later (+) |

   Cumulative caps per occupation or domain are ±0.15 exposure, ±3 years of lag and ±4 years of robot timing. Most signals should have `"effect": null`: they're context and appear in the feed without moving the model.
3. **Replay.** Each industry's *How the projection moved* chart recomputes the timeline using only evidence dated on or before each point. That's your tracking history.

## Adding things

### From the command line (recommended)

```bash
# a new benchmark result (e.g. Harvey publishes new LAB numbers)
python3 scripts/track.py add-result harvey-lab --date 2027-02 --system "Harvey Agent v5" \
    --score 0.84 --url https://www.harvey.ai/blog/...

# a signal with a model effect
python3 scripts/track.py add-signal --industry legal --date 2027-01-15 --type adoption \
    --title "Top-10 firm cuts first-year associate class 30%, citing AI" \
    --summary "..." --url https://... --occupations 23-1011 \
    --effect lag_add=-0.5 --why "Large-firm hiring now reflects AI substitution"

# a context-only signal (no effect)
python3 scripts/track.py add-signal --industry transportation --date 2027-01 --type regulation \
    --title "..." --summary "..." --url https://... --domain trucking

# a brand-new benchmark, then add results to it
python3 scripts/track.py new-benchmark --id vals-legal-research --name "Vals Legal Research" \
    --org "Vals AI" --industry legal --url https://... --description "..." --work-sample --human-baseline 0.7

python3 scripts/track.py list --industry legal     # see what's tracked
python3 scripts/track.py validate                  # check everything
python3 -m http.server -d docs 8000                # preview locally
```

Commit and push. The Pages workflow validates, rebuilds and deploys.

### On GitHub without a terminal

* **Edit in the browser:** open `data/tracker/signals/<industry>.jsonl`, add one line of JSON (copy an existing line as a template) and commit. CI validates it. If it's malformed, the deploy fails with a message pointing to the file and line.
* **Suggest a signal:** use the *New signal* issue form. A maintainer reviews it and adds it.

## Signal format

```json
{"date": "2026-11-18", "industry": "legal", "occupations": ["23-1011", "23-2011"],
 "type": "benchmark", "title": "Short headline", "summary": "1–2 factual sentences.",
 "metric": "optional key number", "source_url": "https://…", "confidence": "high",
 "effect": {"param": "exposure_add", "value": 0.02, "why": "one sentence"}}
```

* `type` is one of: `benchmark`, `adoption`, `deployment`, `layoffs_hiring`, `regulation`, `study`, `product`, `funding`, `incident`.
* `domain` (optional) is a robot domain from `data/manual/model_config.json`; it's required for `robot_y50_add`.
* Every item needs a real `source_url`. No source, no signal.
