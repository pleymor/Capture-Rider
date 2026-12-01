# Submit an MSIX to the Microsoft Store with the Microsoft Store Developer CLI (msstore).
#
# Used by the GitHub workflows (bump.yml, store-publish.yml) after the GitHub release,
# and usable by hand as a fallback:
#   .\publish-store.ps1 -MsixPath .\msix-output\SmartPrtScr_2.0.4.0_x64.msix
#   .\publish-store.ps1 -MsixPath <file> -DryRun
#
# Credentials: when MICROSOFT_STORE_TENANT_ID, MICROSOFT_STORE_CLIENT_ID and
# MICROSOFT_STORE_CLIENT_SECRET are set (CI), msstore is configured from them;
# otherwise the existing local msstore configuration is used (run `msstore reconfigure` once).
# Docs: https://learn.microsoft.com/windows/apps/publish/msstore-dev-cli/overview

param(
    [Parameter(Mandatory = $true)]
    [string]$MsixPath,
    # Store ID of Smart PrtScr (Partner Center > Product identity)
    [string]$AppId = "__STORE_APP_ID__",
    # Partner Center seller ID (Account settings > Legal info > Developer), shared with PDF Rider
    [string]$SellerId = "92945690",
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $MsixPath)) {
    Write-Error "MSIX not found: $MsixPath"
    exit 1
}
$MsixPath = (Resolve-Path $MsixPath).Path

if ($AppId -notmatch '^9[A-Z0-9]{11}$') {
    Write-Error "Invalid Store ID '$AppId': set the Smart PrtScr Store ID (9xxxxxxxxxxx) in publish-store.ps1"
    exit 1
}

if ($DryRun) {
    Write-Host "[DRY RUN] Would run: msstore publish `"$MsixPath`" --appId $AppId" -ForegroundColor Yellow
    exit 0
}

if (-not (Get-Command msstore -ErrorAction SilentlyContinue)) {
    Write-Error "msstore not found. Install it with: winget install `"Microsoft Store Developer CLI`""
    exit 1
}

if ($env:MICROSOFT_STORE_TENANT_ID -and $env:MICROSOFT_STORE_CLIENT_ID -and $env:MICROSOFT_STORE_CLIENT_SECRET) {
    Write-Host "Configuring msstore from MICROSOFT_STORE_* environment variables" -ForegroundColor Cyan

    # settings.json holds tenant, seller and client IDs (no secret)
    $configDir = "$env:LOCALAPPDATA\Microsoft\MSStore.CLI"
    New-Item -ItemType Directory -Path $configDir -Force | Out-Null
    $config = @{
        TenantId = $env:MICROSOFT_STORE_TENANT_ID
        SellerId = [int64]$SellerId
        ClientId = $env:MICROSOFT_STORE_CLIENT_ID
    } | ConvertTo-Json
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText((Join-Path $configDir "settings.json"), $config, $utf8NoBom)

    # The client secret goes to Windows Credential Manager,
    # under the target name msstore reads: "MicrosoftStoreCli:user={clientId}"
    $clientId = $env:MICROSOFT_STORE_CLIENT_ID
    cmdkey /generic:"MicrosoftStoreCli:user=$clientId" /user:$clientId /pass:$env:MICROSOFT_STORE_CLIENT_SECRET | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Error "cmdkey failed to store the client secret"
        exit 1
    }
}

Write-Host "Submitting $MsixPath to the Microsoft Store (app $AppId)..." -ForegroundColor Green
msstore publish $MsixPath --appId $AppId
if ($LASTEXITCODE -ne 0) {
    Write-Error "msstore publish failed"
    exit 1
}

Write-Host "Submission created. Follow certification in Partner Center: https://partner.microsoft.com/dashboard" -ForegroundColor Cyan
