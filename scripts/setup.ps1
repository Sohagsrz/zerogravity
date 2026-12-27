$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Write-Host "==> ZeroGravity Windows Setup" -ForegroundColor Cyan
Write-Host "    Workspace root: $RootDir"

# 1. Install ripgrep & Ollama via winget if available
if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Host "==> Checking ripgrep and Ollama via winget..."
    winget install --id BurntSushi.ripgrep.MSVC --silent --accept-package-agreements --accept-source-agreements 2>$null
    winget install --id Ollama.Ollama --silent --accept-package-agreements --accept-source-agreements 2>$null
}

# 2. Pull default local Ollama model
if (Get-Command ollama -ErrorAction SilentlyContinue) {
    Write-Host "==> Pulling default local coding model (qwen2.5-coder:7b)..."
    ollama pull qwen2.5-coder:7b
}

# 3. Python backend venv + Playwright Chromium
Write-Host "==> Setting up Python backend virtual environment..."
Set-Location "$RootDir\backend"
python -m venv .venv
& ".\.venv\Scripts\python.exe" -m pip install --upgrade pip
& ".\.venv\Scripts\pip.exe" install -r requirements.txt
& ".\.venv\Scripts\playwright.exe" install chromium

# 4. Frontend dependencies
Write-Host "==> Installing Tauri/React frontend dependencies..."
Set-Location "$RootDir\frontend"
npm install

# 5. Default config
$ConfigDir = Join-Path $env:USERPROFILE ".zerogravity"
$ConfigFile = Join-Path $ConfigDir "config.yaml"
if (!(Test-Path $ConfigDir)) { New-Item -ItemType Directory -Path $ConfigDir | Out-Null }
if (!(Test-Path $ConfigFile)) {
    Copy-Item "$RootDir\config.default.yaml" $ConfigFile
    Write-Host "==> Created default config at $ConfigFile"
}

Write-Host ""
Write-Host "==> ZeroGravity Windows setup complete!" -ForegroundColor Green
Write-Host "    1. Backend:  cd backend; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8766"
Write-Host "    2. Desktop:  cd frontend; npm run tauri dev"
