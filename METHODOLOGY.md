# Methodology

The question: **for each US occupation, how much of the work can machines do, and when does the job stop existing in its current form?**

The answer comes in two parts:

1. **Measured inputs** from public datasets (see [SOURCES.md](SOURCES.md)).
2. **A small, explicit model** (`docs/js/model.js`, about 150 lines, with tests) that turns those inputs into timelines, conditional on the date you choose for the singularity.

**The singularity, as used here,** is the year AI can do any desk job as well as an expert, including AI research itself. From that point AI improves itself (recursive self-improvement, RSI) and heads toward Artificial Super Intelligence (ASI). Published forecasts of that point mostly call it AGI. We avoid that word because its definitions have drifted, and some people say AGI is already here. We also avoid bare "superintelligence", because since Executive Order 14434 (September 2026) "Super Intelligence"/"SI" is the US government's official name for all AI. In the code the year is still `agiYear` and the URL parameter is still `agi=`, so old links keep working.

The inputs are evidence. The timelines are scenarios.

---

## 1. Spine: which jobs

* **BLS Employment Projections 2022–32**: 832 detailed occupations (SOC 2018), excluding the military. Employment counts are 2022 jobs in thousands.
* **Hierarchy for drill-down.** 22 major groups (e.g. `47-0000` Construction & Extraction), then 92 minor groups (e.g. `47-2000` Construction Trades), then detailed occupations (e.g. `47-2181` Roofers).
* Where a score dataset uses finer O\*NET-SOC codes, they are averaged to the 6-digit SOC. Where BLS uses an aggregate code (e.g. `31-1120`), the detailed codes beneath it are averaged. Where a dataset uses SOC 2010 codes, a crosswalk maps them.

## 2. Measured inputs per occupation

| Field | Meaning | Source |
|---|---|---|
| `beta` | Share of tasks an LLM, or LLM plus tools, could do at least 50% faster at equal quality. Theoretical exposure. | Eloundou et al. 2023 (average of human and GPT-4 raters) |
| `ms` | AI applicability: how much of the job's work people *actually* do with Copilot, weighted by success and scope | Microsoft Research 2025 |
| `aei` | Observed exposure: the share of the job's tasks seen in real Claude usage | Anthropic Economic Index, Dec 2026 |
| `aioe` | Felten AI occupational exposure, as a percentile | Felten, Raj & Seamans |
| `fo` | 2013 probability of computerisation (shown for comparison only) | Frey & Osborne |
| `phys` | Physical share of the job's O\*NET work activities | Microsoft Research physical-task classification |

**Blended AI exposure today:**

```
x = 0.5·beta + 0.25·min(1, ms/0.5) + 0.25·min(1, aei/0.75)
```

Theory (β) gets half the weight. Two independent *usage* measures, from Microsoft Copilot and Anthropic Claude, share the other half, so that both "could" and "does" count. `ms` and `aei` are scaled by roughly their observed maxima so they sit on the same 0–1 scale as β.

**Cognitive exposure** is the exposure of the *non-physical* part of the job: `E = min(1, x / (1 − phys))`.

## 3. The model

### Cognitive automation

* `AUTOMATABLE_NOW = 0.5`. Being "exposed" does not mean "replaceable". Today, about half of exposed work counts as fully automatable, in line with Anthropic's finding that roughly half of Claude usage is automation-style rather than augmentation.
* AI progress runs `p(t) = (t − now) / (S − now)`, where S is the singularity year. It is clamped to [0, 1], with the corner at 1 rounded off.
* Already-exposed tasks become fully automatable by `p = 0.6`.
* The rest of the cognitive work, `cap − E`, unlocks on a convex curve `p^a` with `a = 0.7 + 1.8·(1 − E)`. The less exposed a job is today, the more its remaining work clusters near the singularity.
* Before today, the curve decays steeply (time constant 1 year), reflecting how fast capability has grown. METR task horizons doubled every 3.6–7 months.

### Physical automation (robots)

* Every occupation maps to one of about 30 **robot domains** using SOC-prefix rules in `data/manual/model_config.json`. Examples: `47-2181` Roofers → *roofing*; `53-7062` Laborers → *warehouse*; `31-1131` Nursing assistants → *care*.
* Each domain has `readiness_2026` (the share of its physical tasks robots can do commercially today) and `y50` (the year they can do 50%). For 24 domains these come from the cited research in `robotics.json`. The remainder (office, lab, aviation, rail, equipment repair, food serving, clinical, performance) are labelled model estimates.
* A logistic curve goes through both points.
* **Singularity acceleration.** `y50_eff = min(y50, S + 5·difficulty)`, where `difficulty = clamp((y50 − 2027)/15, 0.3, 1.5)`. Superhuman AI designs robots faster, but hardware still has to be manufactured and deployed, and hard unstructured domains (roofing, home plumbing, elder care) keep the longest lag.

### Combining, capping, adopting

```
cap        = 1 − humanPremium
techShare  = (1 − phys)·min(cap, Cognitive) + phys·min(cap, Robot)
realised(t)= Σᵢ wᵢ · techShare(t − lag × (1 + dᵢ)),   dᵢ ∈ {−0.5, −0.25, 0, +0.25, +0.5}, w = (1,2,3,2,1)/9
lag        = adoptionLag × adoptionMultiplier × (1 ± up to 0.15, fixed per job)
```

* **Human premium**: work that buyers, voters or the law insist a human does. Defaults by major group run from 2% (production) to 30% (personal care), with overrides such as clergy 75%, legislators 95%, athletes 90%, judges 70%, childcare 45%, CEOs 40%. If `humanPremium > 20%`, the job never reaches "fully cooked".
* **Adoption lag**: years from "technically possible" to "actually replaced". Defaults by major group run from 2 years (office, software) to 8 years (protective service), with overrides such as physicians 8–9, surgeons 10, pilots 12 and police 10. The Fast/Normal/Slow toggle multiplies all lags by 0.5, 1 or 1.75. Adoption isn't one date, so each job's lag is spread from half to one-and-a-half times its value: early movers and laggards. Each job also gets a small fixed offset (±15%, derived from its SOC code). Without these, hundreds of jobs that share a round-number lag would all switch over in the same year, and the national curve would come out as a staircase.

### Milestones and tiers

* **Well done**: the first year `realised ≥ 50%`.
* **Fully cooked**: the first year `realised ≥ 80%`. Most of the work is automated, employment collapses, and only a premium or boutique remainder is left.
* **Doneness tiers** (on either share): Raw < 10% ≤ Rare < 25% ≤ Medium rare < 40% ≤ Medium < 60% ≤ Well done < 80% ≤ Burnt.
* **Category years** are *employment-weighted medians* of their occupations' years.

## 4. Known limitations

* **Displacement, not net jobs.** New occupations, demand growth (Jevons effects) and price effects are not modelled. Treat "fully cooked" as "today's version of this job is gone", not "zero people employed".
* **Exposure ≠ automation.** All exposure measures are proxies. `AUTOMATABLE_NOW` and the 0.6 progress point are calibrations, not measurements.
* **Usage data is biased** toward early adopters and toward the tasks people bring to chatbots.
* **Robot readiness** is the most judgment-heavy input. The ranges for each domain are in `robotics.json`.
* **The singularity is a single date** here. Real capability is jagged: some cognitive skills arrive years before others.
* **Physical share** comes from O\*NET activity classification, which can misjudge jobs; customer service reps, for example, are tagged about 31% physical.
* **BLS baseline vintage.** Employment is 2022, from the 2022–32 projections. Newer releases could not be fetched by script.
* **Lags are US-centric** and assume today's regulatory regime.

## 5. Changing the assumptions

Everything opinionated is in `data/manual/`:

```bash
$EDITOR data/manual/model_config.json   # lags, human premium, domain rules
python3 scripts/build_data.py           # rebuild docs/data/
node --test tests/                      # sanity checks (monotonicity, bounds, orderings)
python3 -m http.server -d docs 8000
```

Model constants (`AUTOMATABLE_NOW`, tier thresholds, the default singularity year) are at the top of `docs/js/model.js`.
