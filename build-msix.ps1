# Build MSIX package for Microsoft Store submission
# Requires Windows SDK (makeappx.exe)
#
# Used locally and by the GitHub workflows (bump.yml, release.yml):
#   .\build-msix.ps1                              # build the Tauri app, then package
#   .\build-msix.ps1 -SkipBuild                   # package an existing build
#   .\build-msix.ps1 -SkipBuild -Version 2.0.4    # package with an explicit version

param(
    [switch]$SkipBuild,
    [string]$Version = "",
    [string]$Architecture = "x64"
)

$ErrorActionPreference = "Stop"

# Configuration
$ExeName = "capture-rider"
$OutputDir = ".\msix-output"
$PackageDir = "$OutputDir\package"

# Get version from tauri.conf.json if not provided
if (-not $Version) {
    $conf = Get-Content ".\src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json
    $Version = $conf.version
}
# MSIX requires a 4-part numeric version (the Store requires the 4th part to be 0)
if ($Version -notmatch '^\d+\.\d+\.\d+(\.\d+)?$') {
    Write-Error "Invalid version '$Version': MSIX needs a numeric version such as 2.0.4"
    exit 1
}
if (($Version -split '\.').Count -lt 4) {
    $Version = "$Version.0"
}

Write-Host "Building MSIX v$Version" -ForegroundColor Cyan

# Find makeappx.exe from the newest installed Windows SDK
$makeappx = $null
$sdkBase = "${env:ProgramFiles(x86)}\Windows Kits\10\bin"
if (Test-Path $sdkBase) {
    $versions = Get-ChildItem $sdkBase -Directory | Sort-Object Name -Descending
    foreach ($ver in $versions) {
        $candidate = Join-Path $ver.FullName "x64\makeappx.exe"
        if (Test-Path $candidate) {
            $makeappx = $candidate
            break
        }
    }
}

if (-not $makeappx) {
    Write-Error "makeappx.exe not found. Please install Windows SDK from https://developer.microsoft.com/windows/downloads/windows-sdk/"
    exit 1
}

Write-Host "Using makeappx: $makeappx" -ForegroundColor Cyan

# Step 1: Build Tauri app
if (-not $SkipBuild) {
    Write-Host "`n=== Building Tauri application ===" -ForegroundColor Green
    npm run tauri:build
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Tauri build failed"
        exit 1
    }
}

# Step 2: Create package directory structure
Write-Host "`n=== Creating MSIX package structure ===" -ForegroundColor Green

if (Test-Path $OutputDir) {
    Remove-Item $OutputDir -Recurse -Force
}
New-Item -ItemType Directory -Path $PackageDir -Force | Out-Null
New-Item -ItemType Directory -Path "$PackageDir\icons" -Force | Out-Null

# Step 3: Copy built application files
$buildDir = ".\src-tauri\target\release"
if (-not (Test-Path "$buildDir\$ExeName.exe")) {
    Write-Error "Built executable not found: $buildDir\$ExeName.exe"
    exit 1
}

Write-Host "Copying application files..." -ForegroundColor Yellow
Copy-Item "$buildDir\$ExeName.exe" "$PackageDir\" -Force

# Copy any DLLs (e.g. WebView2Loader.dll when present)
Get-ChildItem "$buildDir\*.dll" | ForEach-Object {
    Copy-Item $_.FullName "$PackageDir\" -Force
}

# Step 4: Copy icons
Write-Host "Copying icons..." -ForegroundColor Yellow
$iconFiles = @(
    "StoreLogo.png",
    "Square44x44Logo.png",
    "Square71x71Logo.png",
    "Square150x150Logo.png",
    "Square310x310Logo.png"
)

foreach ($icon in $iconFiles) {
    $src = ".\src-tauri\icons\$icon"
    if (Test-Path $src) {
        Copy-Item $src "$PackageDir\icons\" -Force
    } else {
        Write-Error "Icon not found: $src (referenced by AppxManifest.xml)"
        exit 1
    }
}

# Step 5: Copy manifest and stamp the package version
Write-Host "Copying manifest..." -ForegroundColor Yellow
# Read manifest, set the Identity version, write without BOM (makeappx requires no BOM)
$manifestPath = Resolve-Path ".\src-tauri\AppxManifest.xml"
$outPath = Join-Path (Resolve-Path $PackageDir).Path "AppxManifest.xml"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$manifest = [System.IO.File]::ReadAllText($manifestPath.Path, $utf8NoBom)
# Only replace the Version attribute of <Identity>, not MinVersion/MaxVersionTested
$identityPattern = '(<Identity\b[^>]*?\sVersion=")[^"]*(")'
if ($manifest -notmatch $identityPattern) {
    Write-Error "No <Identity Version=...> found in AppxManifest.xml"
    exit 1
}
$manifest = [regex]::Replace($manifest, $identityPattern, "`${1}$Version`${2}")
[System.IO.File]::WriteAllText($outPath, $manifest, $utf8NoBom)

# Step 6: Create MSIX package
Write-Host "`n=== Creating MSIX package ===" -ForegroundColor Green
$msixFile = "$OutputDir\CaptureRider_${Version}_${Architecture}.msix"

& $makeappx pack /d $PackageDir /p $msixFile /o

if ($LASTEXITCODE -ne 0) {
    Write-Error "makeappx failed"
    exit 1
}

Write-Host "`n=== Build Complete ===" -ForegroundColor Green
Write-Host "MSIX package created: $msixFile" -ForegroundColor Cyan
Write-Host "The MSIX is unsigned: the Microsoft Store signs it on submission." -ForegroundColor Yellow
