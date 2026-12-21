# 🍳 Cooked Monitor

**How cooked is your job by AI and robots, and when will it be done?**

**Live site: https://jayzalowitz.github.io/cooked-monitor/**

An open-source, interactive look at 832 US occupations (164M jobs). It scores how much of each job AI software and robots can do **today**, then runs a transparent model of **when** each one is *well done* (half the work automated) and *fully cooked* (80% automated: the job as we know it is gone). Every timeline is tied to the date you pick for **the singularity**, the point where AI can do any desk job as well as an expert, including AI research, and starts improving itself (recursive self-improvement, RSI) on the way to Artificial Super Intelligence (ASI). Presets come from Metaculus, OpenAI's stated goal, the AI 2027 scenario, Kurzweil, superforecasters and expert surveys.

> **Why not "AGI"?** Definitions of AGI have drifted so far that some people say it's already here. **Why not "superintelligence"?** Since September 2026 "Super Intelligence" (SI) is the US government's official name for *all* AI ([Executive Order 14434](https://www.whitehouse.gov/presidential-actions/2026/09/inaugurating-the-era-of-super-intelligence/)): when President Trump says "super intelligence", he means AI in general. ASI here means AI better than the best humans at almost everything.

![Cooked Monitor screenshot](docs/assets/screenshot.png)

It started from the viral *"How cooked is your job by AI?"* chart, built on Microsoft Research's AI applicability scores, and goes further:

| The original chart | Cooked Monitor |
|---|---|
| 37 jobs | **832 occupations**, rolled up into **22 major groups** and **92 sub-groups** you can drill into |
| One source (Microsoft Copilot usage) | **Five exposure datasets** blended and shown side by side: Microsoft, Anthropic, OpenAI/UPenn, Felten AIOE, Frey & Osborne |
| AI chatbots only | **AI plus robotics**: humanoid and special-purpose robot readiness across about 30 manual-labor domains |
| A snapshot | A **timeline**: well-done and fully-cooked years per job, set against forecasts of the singularity |
| Static | **Live**: drag the singularity year or adoption speed and every number re-computes in the browser |

## What's on the page

1. **Headline tiles**: the share of US work automated by your singularity year, the share technically automatable today, and the year the median job is fully cooked.
2. **Check your job**: type your job however you'd say it ("Uber driver", "RN", "atorney", "Amazon warehouse") or an industry ("banking", "hospital"). Search matches 832 official occupations, about 56,000 O*NET alternate titles and hand-added everyday titles, allows for typos, and shows each job's industry. Each job card shows its doneness, a timeline chart, why the model scores it that way, and what each source dataset says.
3. **The doneness curve**: the distribution of US employment from Raw to Burnt, for today, 2028, 2030, 2035, 2040 or the singularity year. Click a category to drill down: all jobs → major group → sub-group → occupation.
4. **Countdown to fully cooked**: a bar from well done to fully cooked for every category, expandable to every occupation inside it, with your singularity year as a reference line. Below it, the share of US work automated over time under four scenarios.
5. **The robots are coming for manual labor**: readiness today and the year robots reach 50% for about 30 domains (warehouse, trucking, roofing, elder care…). Also 85 cited milestones from 2004 to 2026, humanoid price points, IFR industrial installs, deployment trackers (Amazon, Waymo, Aurora, Zipline…) and humanoid market forecasts.
6. **The singularity clock**: 37 sourced forecasts on a log-time axis (click one to adopt it), METR's AI task-horizon trend, Metaculus history for general AI, and frontier benchmarks (SWE-bench, GPQA, ARC-AGI-2, HLE, OSWorld, GDPval, Remote Labor Index).
7. **It's already happening**: 30 cited labor-market data points: Stanford's "Canaries", Challenger AI-attributed cuts, Klarna, IBM, Salesforce and more.

**Industry tracker.** A local, file-based log of what happens: benchmark results (like Harvey's legal agent tests), deployments, layoffs and regulation, kept for 19 industries. Real-work benchmark results act as **previews** that feed the model, and each industry shows how its projected timeline moved as evidence arrived. See [TRACKING.md](TRACKING.md) for how to add things.

URLs are shareable: `?job=15-1252&agi=2028&adopt=0.5&cat=47-2000&open=47`.

## The model (short version)

For each occupation, at each year *t*:

```
techShare(t) = (1 − phys) · Cognitive(t) + phys · Robot_domain(t)      both capped at 1 − humanPremium
realised(t)  = techShare(t − adoptionLag)
well done    = first year realised ≥ 50%
fully cooked = first year realised ≥ 80%   (never, if humanPremium > 20%)
```

* **phys** is the physical share of the job's O\*NET tasks (Microsoft Research's classification).
* **Cognitive(t)** starts from blended AI exposure today: 50% Eloundou β, 25% Microsoft applicability, 25% Anthropic observed exposure. About half of exposed work counts as fully automatable now. It then rises to its cap as AI progress goes from today to the singularity year, with less-exposed (harder) work arriving last.
* **Robot_domain(t)** is a logistic S-curve fitted to sourced readiness today and the year robots reach 50%. The singularity pulls it forward, but hard, unstructured domains keep a longer hardware lag after it.
* **adoptionLag** runs from 2 to 12 years: regulation, licensing, liability, unions, procurement.
* **humanPremium** is work people insist a human does: clergy, judges, athletes, childcare.

Full reasoning, caveats and the knobs you can change are in [METHODOLOGY.md](METHODOLOGY.md). All assumptions are plain JSON in [`data/manual/`](data/manual/).

> **This is a scenario model, not a prophecy.** It measures how much of *today's* work gets automated. It does not model the new jobs that history says will appear. Every input is noisy and every weight is a judgment call, so fork it and change them.

## Data sources

See [SOURCES.md](SOURCES.md) for every dataset, its license and how it's used. In short:

* **Occupations and employment**: BLS Employment Projections 2022–32 (SOC 2018)
* **Job titles for search**: O*NET 30.2 Alternate Titles and Sample of Reported Titles (CC BY 4.0), plus `data/manual/job_aliases.json`
* **AI exposure**: Microsoft Research *Working with AI* (2025) · Anthropic Economic Index (Dec 2026) · Eloundou et al. *GPTs are GPTs* (2023) · Felten, Raj & Seamans AIOE · Frey & Osborne (2013)
* **Robotics**: 85 milestones, IFR World Robotics, company deployment data, analyst forecasts (Goldman Sachs, Morgan Stanley, BofA, Citi, UBS…), each with a source URL
* **Singularity / AGI timelines**: Metaculus, Kalshi, Polymarket, Manifold, AI Impacts ESPAI, FRI LEAP, AI 2027, lab leaders, METR, Epoch AI, each with a source URL

## Run it locally

No build step and no dependencies: it's a static site in `docs/`.

```bash
python3 -m http.server -d docs 8000
# open http://localhost:8000
```

Opening `docs/index.html` straight from disk won't work, because browsers block `fetch()` from `file://`.

### Rebuild the data from the original sources

```bash
./scripts/fetch_data.sh          # downloads every public dataset into data/raw/ (gitignored)
python3 scripts/build_data.py    # stdlib-only Python → docs/data/*.json
node --test tests/               # model sanity tests
```

## Deploy to GitHub Pages

The site is plain static files, and all paths are relative, so it works under `https://<user>.github.io/<repo>/`.

**Option A: GitHub Actions (recommended).** Push to `main`, then go to **Settings → Pages → Build and deployment → Source: GitHub Actions**. [`.github/workflows/pages.yml`](.github/workflows/pages.yml) runs the model tests and deploys `docs/`.

**Option B: branch folder.** Go to **Settings → Pages → Source: Deploy from a branch**, then pick `main` and `/docs`. No Actions needed.

[`.github/workflows/refresh-data.yml`](.github/workflows/refresh-data.yml) re-downloads all sources monthly and opens a PR if anything changed.

## Repo layout

```
docs/                    ← the GitHub Pages site
  index.html, css/, js/  ← vanilla JS + vendored D3 v7 (no build)
  js/model.js            ← the timeline model (pure functions, tested)
  data/*.json            ← built data the page loads
data/manual/             ← hand-curated, cited inputs + every model assumption
  model_config.json      ← lags, human premium, SOC→robot-domain rules, domain fallbacks
  robotics.json          ← milestones, prices, forecasts, IFR, deployments, domain readiness
  agi.json               ← forecasts, Metaculus history, METR, benchmarks, labor evidence
  scenarios.json         ← singularity-year presets
  job_aliases.json       ← everyday/gig titles search should find ("DoorDash", "SWE") → occupation
  soc2010_crosswalk.json ← for legacy SOC-2010 scores
data/tracker/            ← the tracked-events datasource (see TRACKING.md)
  industries.json (incl. search_terms), signals/<industry>.jsonl, benchmarks/<id>.json
scripts/                 ← fetch_data.sh, build_data.py, track.py (tracker CLI), xlsx.py — stdlib only
tests/                   ← node --test model checks
```

## Contributing

Disagree with a number? Good. Most opinions live in `data/manual/*.json`: change one, run `python3 scripts/build_data.py`, and open a PR with your reasoning and a source. New milestones, forecasts and labor evidence are especially welcome. Every entry needs a `source_url`. If search can't find a job title people use, add it to `data/manual/job_aliases.json`.

## License

Code: MIT (see [LICENSE](LICENSE)). Data stays under its original licenses (see [SOURCES.md](SOURCES.md)). D3 is ISC-licensed. Inspired by [@LearningToan](https://x.com/LearningToan)'s chart. Not affiliated with any source organisation.
