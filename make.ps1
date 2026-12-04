param(
    [string]$Script = "video.json",
    [string]$Out = "out/video.mp4",
    [int]$Scene = 0,
    [switch]$Force,
    [switch]$Draft,
    [switch]$NoAlign,
    [switch]$NoVoice,
    [switch]$SkipAssets
)

$ErrorActionPreference = "Stop"

$ProjectDir = $PSScriptRoot
Push-Location $ProjectDir

try {
    $TotalTimer = [System.Diagnostics.Stopwatch]::StartNew()

    $VenvPython = Join-Path $ProjectDir ".venv\Scripts\python.exe"
    if (-not (Test-Path $VenvPython)) {
        throw "Python virtual environment not found at $VenvPython"
    }

    $ScriptPath = if ([System.IO.Path]::IsPathRooted($Script)) { $Script } else { Join-Path $ProjectDir $Script }
    if (-not (Test-Path $ScriptPath)) {
        throw "Script file not found at $ScriptPath."
    }

    $ResolvedJson = Join-Path $ProjectDir "public\video.resolved.json"

    if (-not $NoVoice) {
        Write-Host "==> [1/3] Generating voiceover, captions & SFX for $Script..." -ForegroundColor Cyan
        $VoiceTimer = [System.Diagnostics.Stopwatch]::StartNew()
        $VoiceArgs = @((Join-Path $ProjectDir "voice.py"), "--script", $ScriptPath)
        if ($Scene -gt 0) { $VoiceArgs += @("--scene", "$Scene") }
        if ($Force) { $VoiceArgs += "--force" }
        if ($NoAlign) { $VoiceArgs += "--no-align" }

        & $VenvPython @VoiceArgs
        if ($LASTEXITCODE -ne 0) {
            throw "voice.py failed with exit code $LASTEXITCODE"
        }
        $VoiceTimer.Stop()
        Write-Host ("    Voice step finished in {0:N1}s" -f $VoiceTimer.Elapsed.TotalSeconds) -ForegroundColor DarkGray
    }
    else {
        Write-Host "==> [1/3] Skipping voice synthesis (-NoVoice), checking local clips..." -ForegroundColor DarkGray
        if (-not (Test-Path $ResolvedJson)) {
            Copy-Item $ScriptPath $ResolvedJson -Force
        }
        & $VenvPython (Join-Path $ProjectDir "clips.py") --script $ScriptPath --resolved-out $ResolvedJson
        if ($LASTEXITCODE -ne 0) {
            throw "clips.py failed with exit code $LASTEXITCODE"
        }
    }

    if (-not $SkipAssets) {
        Write-Host "==> [2/3] Generating & caching local AI visual assets (FLUX.2 / LTX-Video)..." -ForegroundColor Cyan
        $AssetTimer = [System.Diagnostics.Stopwatch]::StartNew()
        $AssetArgs = @((Join-Path $ProjectDir "assets.py"), "--script", $ScriptPath, "--resolved-out", $ResolvedJson)
        if ($Force) { $AssetArgs += "--force" }
        & $VenvPython @AssetArgs
        if ($LASTEXITCODE -ne 0) {
            throw "assets.py failed with exit code $LASTEXITCODE"
        }
        $AssetTimer.Stop()
        Write-Host ("    AI asset step finished in {0:N1}s" -f $AssetTimer.Elapsed.TotalSeconds) -ForegroundColor DarkGray
    }

    $OutPath = if ([System.IO.Path]::IsPathRooted($Out)) { $Out } else { Join-Path $ProjectDir $Out }
    $OutDir = Split-Path -Parent $OutPath
    if ($OutDir -and -not (Test-Path $OutDir)) {
        New-Item -ItemType Directory -Path $OutDir | Out-Null
    }

    Write-Host "==> [3/3] Rendering Reel to $Out..." -ForegroundColor Cyan
    $RenderTimer = [System.Diagnostics.Stopwatch]::StartNew()
    $RenderArgs = @("remotion", "render", "Reel", $Out)
    if ($Draft) {
        $RenderArgs += "--scale=0.67"
    }
    & npx @RenderArgs
    if ($LASTEXITCODE -ne 0) {
        throw "npx remotion render failed with exit code $LASTEXITCODE"
    }
    $RenderTimer.Stop()
    $TotalTimer.Stop()

    Write-Host ("    Render step finished in {0:N1}s" -f $RenderTimer.Elapsed.TotalSeconds) -ForegroundColor DarkGray
    Write-Host ("Done in {0:N1}s -> {1}" -f $TotalTimer.Elapsed.TotalSeconds, $OutPath) -ForegroundColor Green
}
finally {
    Pop-Location
}
