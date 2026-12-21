# Sources

Every number on the site traces back to a public source. Raw files are downloaded by
`scripts/fetch_data.sh` (into the gitignored `data/raw/`). Hand-curated research lives in
`data/manual/`, and every entry there carries its own `source_url`.

## Occupation-level datasets

| Dataset | What we use | License | Fetched from |
|---|---|---|---|
| **BLS Employment Projections 2022–32** (`occupation.xlsx`, Tables 1.2/1.7) | The spine of 832 detailed SOC 2018 occupations: 2022 employment, 2032 projection, % change, median wage, typical education | US public domain | Mirror in `openai/GPTs-are-GPTs/data/occupation_2023_final.xlsx` (bls.gov blocks scripted downloads) |
| **Tomlinson, Jaffe, Wang, Counts & Suri (2025), *Working with AI: Measuring the Occupational Implications of Generative AI*** (Microsoft Research) | `ai_applicability_score` (200k Bing Copilot conversations, 785 occupations); physical-task share computed as `1 − Σ nonphysical IWA weights / Σ IWA weights` | CC BY 4.0 (includes O*NET 29.0, CC BY 4.0) | [microsoft/working-with-ai](https://github.com/microsoft/working-with-ai) |
| **O*NET 30.2 Alternate Titles and Sample of Reported Titles** (US Department of Labor, Employment and Training Administration) | About 56,000 other names for jobs, used only for job search (`docs/data/titles.json`), plus hand-added everyday titles in `data/manual/job_aliases.json` | CC BY 4.0 | [onetcenter.org/database.html](https://www.onetcenter.org/database.html) |
| **Anthropic Economic Index**: labor market impacts, Dec 2026 update | `observed_exposure` per occupation (Claude usage mapped to O*NET 27.2 tasks) | MIT (dataset card); O*NET under CC BY 4.0 | [huggingface.co/datasets/Anthropic/EconomicIndex](https://huggingface.co/datasets/Anthropic/EconomicIndex) `labor_market_impacts/2026_12/job_exposure.csv` |
| **Eloundou, Manning, Mishkin & Rock (2023), *GPTs are GPTs*** | β exposure (direct LLM exposure + ½ × exposure with LLM-powered tools), averaging human and GPT-4 ratings, from O*NET-SOC to SOC | MIT | [openai/GPTs-are-GPTs](https://github.com/openai/GPTs-are-GPTs) `data/occ_level.csv` |
| **Felten, Raj & Seamans**: AI Occupational Exposure (AIOE) and Language-Modeling AIOE | Percentile rank (reference column; also a fallback for missing β) | Published research data (no explicit license); cited | [AIOE-Data/AIOE](https://github.com/AIOE-Data/AIOE) |
| **Frey & Osborne (2013), *The Future of Employment*** | Probability of computerisation (reference column) | Published paper appendix; cited | Machine-readable mirror: [saifeddinebenyoussef/job_automation_prediction](https://github.com/saifeddinebenyoussef/job_automation_prediction) |
| **BLS 2010→2018 SOC crosswalk** | Look up SOC-2010-keyed scores (Frey & Osborne, AIOE) for renumbered occupations | Public domain | [bls.gov/soc/2018/crosswalks.htm](https://www.bls.gov/soc/2018/crosswalks.htm) (subset in `data/manual/soc2010_crosswalk.json`) |

## Curated research (`data/manual/`)

* **`robotics.json`** (as of 2026-12-20): 85 milestones (2004–2026), humanoid price points,
  shipments and 17 market forecasts, IFR installations from 2014 to 2025, 18 deployment trackers, and
  25 domain-readiness estimates (readiness today, the year robots reach 50%, a range, and notes). Domain
  readiness values are **calibrated judgments grounded in the cited sources**, not measurements.
* **`agi.json`** (as of 2026-12-20): 37 AGI, singularity and transformative-AI forecasts; Metaculus history; 29 METR time-horizon
  points; 7 benchmark series; 30 labor-market evidence items. Its `caveats` array documents
  known issues: Metaculus values come from third-party snapshots, METR changed task suites in 2026, and
  some medians are interpretations of ranges.
* **`model_config.json`**: every model assumption (adoption lags, human premium, SOC→robot-domain
  rules, fallback domain curves).

## Front-end

* [D3 v7.9.0](https://d3js.org) (ISC), vendored at `docs/vendor/d3.v7.min.js`.

## Inspiration

* "How cooked is your job by AI?" chart by [@LearningToan](https://x.com/LearningToan), based on the Microsoft Research data above.
