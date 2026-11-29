$ErrorActionPreference = "Stop"

$ProjectDir = $PSScriptRoot
Push-Location $ProjectDir

try {
    $TotalTimer = [System.Diagnostics.Stopwatch]::StartNew()

    $VenvPython = Join-Path $ProjectDir ".venv\Scripts\python.exe"
    if (-not (Test-Path $VenvPython)) {
        throw "Python virtual environment not found at $VenvPython"
    }

    $InputScript = Join-Path $ProjectDir "video.json"
    if (-not (Test-Path $InputScript)) {
        throw "Script file not found at $InputScript. Create video.json first."
    }

    Write-Host "==> [1/2] Generating voiceover and resolving scene timings..." -ForegroundColor Cyan
    $VoiceTimer = [System.Diagnostics.Stopwatch]::StartNew()
    & $VenvPython (Join-Path $ProjectDir "voice.py")
    if ($LASTEXITCODE -ne 0) {
        throw "voice.py failed with exit code $LASTEXITCODE"
    }
    $VoiceTimer.Stop()
    Write-Host ("    Voice step finished in {0:N1}s" -f $VoiceTimer.Elapsed.TotalSeconds) -ForegroundColor DarkGray

    $OutDir = Join-Path $ProjectDir "out"
    if (-not (Test-Path $OutDir)) {
        New-Item -ItemType Directory -Path $OutDir | Out-Null
    }

    $OutputPath = Join-Path $OutDir "video.mp4"
    Write-Host "==> [2/2] Rendering Reel to out/video.mp4..." -ForegroundColor Cyan
    $RenderTimer = [System.Diagnostics.Stopwatch]::StartNew()
    & npx remotion render Reel out/video.mp4
    if ($LASTEXITCODE -ne 0) {
        throw "npx remotion render failed with exit code $LASTEXITCODE"
    }
    $RenderTimer.Stop()
    $TotalTimer.Stop()

    Write-Host ("    Render step finished in {0:N1}s" -f $RenderTimer.Elapsed.TotalSeconds) -ForegroundColor DarkGray
    Write-Host ("Done in {0:N1}s -> {1}" -f $TotalTimer.Elapsed.TotalSeconds, $OutputPath) -ForegroundColor Green
}
finally {
    Pop-Location
}
