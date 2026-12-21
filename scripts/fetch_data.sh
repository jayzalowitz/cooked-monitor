#!/usr/bin/env bash
# Download the public source datasets into data/raw/ (gitignored).
# Every file comes from a public, citable source; see SOURCES.md.
set -euo pipefail
cd "$(dirname "$0")/.."
RAW=data/raw
mkdir -p "$RAW"

GH=https://raw.githubusercontent.com
HF=https://huggingface.co/datasets/Anthropic/EconomicIndex/resolve/main

fetch() { # url dest
  echo "-> $2"
  curl -fsSL --retry 3 -o "$RAW/$2" "$1"
}

# Microsoft Research — Tomlinson et al. 2025, "Working with AI" (AI applicability, 785 occupations)
fetch "$GH/microsoft/working-with-ai/main/ai_applicability_scores.csv"      ms_ai_applicability_scores.csv
fetch "$GH/microsoft/working-with-ai/main/soc_metrics.csv"                  ms_soc_metrics.csv
fetch "$GH/microsoft/working-with-ai/main/soc_iwa_weights.csv"              ms_soc_iwa_weights.csv
fetch "$GH/microsoft/working-with-ai/main/soc_iwa_nonphysical_weights.csv"  ms_soc_iwa_nonphysical_weights.csv

# Anthropic Economic Index — observed exposure by occupation (Dec 2026 update)
fetch "$HF/labor_market_impacts/2026_12/job_exposure.csv"                   aei_job_exposure_2026_12.csv

# OpenAI / UPenn — Eloundou et al. 2023, "GPTs are GPTs" (LLM exposure alpha/beta/gamma)
fetch "$GH/openai/GPTs-are-GPTs/main/data/occ_level.csv"                    oai_occ_level.csv
# BLS Employment Projections 2022–32 (occupation.xlsx), mirrored in the same repo
fetch "$GH/openai/GPTs-are-GPTs/main/data/occupation_2023_final.xlsx"       bls_ep_occupation_2022_32.xlsx

# Felten, Raj & Seamans — AI Occupational Exposure (AIOE) + Language-Modeling AIOE
fetch "$GH/AIOE-Data/AIOE/main/AIOE_DataAppendix.xlsx"                      aioe_appendix.xlsx
fetch "$GH/AIOE-Data/AIOE/main/Language%20Modeling%20AIOE%20and%20AIIE.xlsx" aioe_lm.xlsx

# Frey & Osborne 2013, "The Future of Employment" (probability of computerisation, 702 occupations)
fetch "$GH/saifeddinebenyoussef/job_automation_prediction/main/Data/job-automation-probability.csv" frey_osborne_2013.csv

# O*NET 30.2 (US Department of Labor, CC BY 4.0): other names for each job, for search
mkdir -p "$RAW/onet"
ONET=https://www.onetcenter.org/dl_files/database/db_30_2_text
fetch "$ONET/Alternate%20Titles.txt"           onet/alternate_titles.txt
fetch "$ONET/Sample%20of%20Reported%20Titles.txt" onet/reported_titles.txt

echo "Done. Now run: python3 scripts/build_data.py"
