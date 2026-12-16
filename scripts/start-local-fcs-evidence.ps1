# Starts the FCS evidence service on this PC for the no-Tapetide Phase A run.
# Tapetide is switched off (no token, FCS_DISABLE_TAPETIDE=true). Uses your gcloud login
# (Application Default Credentials) for Gemini on Vertex AI and the evidence archive bucket,
# and the Firecrawl key from Secret Manager. Secrets stay in this PowerShell process only.
# Then, in a second window: node scripts/run-fcs-official-phase-a.mjs --base-url http://localhost:3105 --limit 5
param([int]$Port = 3105, [switch]$GuidanceGrade, [switch]$Ocr, [switch]$NsePresentations, [switch]$WideExecution, [switch]$PdfPages)
$ErrorActionPreference = 'Stop'
# -GuidanceGrade: company websites only (no NSE/BSE) and broad, directional acceptance (owner, 18 Nov 2026).
if ($GuidanceGrade) { $env:FCS_GUIDANCE_GRADE = 'true' } else { Remove-Item Env:FCS_GUIDANCE_GRADE -ErrorAction SilentlyContinue }
$g = 'C:/Users/admin/AppData/Local/Google/Cloud SDK/google-cloud-sdk/bin/gcloud.cmd'
$project = 'my-nse-research-app'
Remove-Item Env:TAPETIDE_TOKEN -ErrorAction SilentlyContinue
$env:FCS_DISABLE_TAPETIDE = 'true'
# -Ocr: read scanned results PDFs with the existing Document AI processor (owner approved 19 Nov 2026; a few cents per run).
if ($Ocr) { $env:FCS_OCR_ENABLED = 'true'; $env:FCS_OCR_PROCESSOR = 'projects/470912802345/locations/us/processors/53e6c39477719bd7' } else { Remove-Item Env:FCS_OCR_ENABLED -ErrorAction SilentlyContinue }
# -NsePresentations: read company presentations filed on NSE (nsearchives .../corporate/*.pdf) for Execution (owner, 27 Nov 2026).
if ($NsePresentations) { $env:FCS_ALLOW_NSE_PRESENTATIONS = 'true' } else { Remove-Item Env:FCS_ALLOW_NSE_PRESENTATIONS -ErrorAction SilentlyContinue }
# -WideExecution: single-segment companies may use product, region or channel revenue as Execution (owner, 15 Dec 2026; test only).
if ($WideExecution) { $env:FCS_WIDE_EXECUTION = 'true' } else { Remove-Item Env:FCS_WIDE_EXECUTION -ErrorAction SilentlyContinue }
# -PdfPages: show the reader the PDF pages as well as their text for Execution (test, 15 Dec 2026).
if ($PdfPages) { $env:FCS_PDF_PAGES = 'true' } else { Remove-Item Env:FCS_PDF_PAGES -ErrorAction SilentlyContinue }
$env:PORT = "$Port"
$env:NODE_ENV = 'production'
$env:GCP_PROJECT_ID = $project
$env:GCP_REGION = 'us-central1'
# Read-only anchor lookup service, same as the beta uses.
$env:BMS_API_URL = 'https://bms-evidence-pilot---bms-api-oqc2y4ogda-uc.a.run.app'
$env:FUNDAMENTAL_REVIEW_ARCHIVE_BUCKET = 'my-nse-research-app-signal-tracker-470912802345'
$env:FIRECRAWL_API_KEY = (& $g secrets versions access latest --secret=firecrawl-api-key --project=$project)
# Local-only tokens: the runner and the research route only need to agree with each other.
if (-not $env:FUNDAMENTAL_REVIEW_INTERNAL_TOKEN) { $env:FUNDAMENTAL_REVIEW_INTERNAL_TOKEN = [guid]::NewGuid().ToString() }
$env:DOSSIER_INTERNAL_TOKEN = [guid]::NewGuid().ToString()
$env:FUNDAMENTAL_REVIEW_DYNAMIC_EVIDENCE_URL = "http://localhost:$Port/api/bms/factor-evidence/research"
Write-Host "Runner token for this session: set FUNDAMENTAL_REVIEW_INTERNAL_TOKEN=$($env:FUNDAMENTAL_REVIEW_INTERNAL_TOKEN) in the runner window."
npx tsx server.ts
