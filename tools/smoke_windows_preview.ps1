param(
    [Parameter(Mandatory = $true)][string]$Installer,
    [Parameter(Mandatory = $true)][string]$EvidenceRoot
)
$ErrorActionPreference = 'Stop'
$installerPath = (Resolve-Path -LiteralPath $Installer).Path
$root = (New-Item -ItemType Directory -Path $EvidenceRoot -Force).FullName
$installPath = Join-Path $root 'installed-app'
if (Test-Path -LiteralPath $installPath) { throw 'Choose a fresh preview evidence directory' }
$proofPath = Join-Path $root 'installed-smoke.json'
if (Test-Path -LiteralPath $proofPath) { throw 'The smoke proof already exists' }
$uninstaller = Join-Path $installPath 'uninstall.exe'

try {
    $setup = Start-Process -FilePath $installerPath -ArgumentList "/S /D=$installPath" -WindowStyle Hidden -Wait -PassThru
    if ($setup.ExitCode -ne 0) { throw "Installer exited $($setup.ExitCode)" }
    $app = Join-Path $installPath 'xp-evolutions-desktop.exe'
    if (!(Test-Path -LiteralPath $app) -or !(Test-Path -LiteralPath $uninstaller)) {
        throw 'Expected installed app and uninstaller'
    }
    $env:XP_EVOLUTIONS_SMOKE_OUTPUT = $proofPath
    $run = Start-Process -FilePath $app -ArgumentList '--smoke-installed' -WindowStyle Hidden -PassThru
    if (!$run.WaitForExit(45000)) {
        Stop-Process -Id $run.Id
        throw 'Installed app smoke timed out'
    }
    if ($run.ExitCode -ne 0) { throw "Installed app exited $($run.ExitCode)" }
    $proof = Get-Content -Raw -LiteralPath $proofPath | ConvertFrom-Json
    if (!$proof.bundled_sidecar -or !$proof.run_rendered) { throw 'Installed proof is incomplete' }
} finally {
    if (Test-Path -LiteralPath $uninstaller) {
        $remove = Start-Process -FilePath $uninstaller -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
        if ($remove.ExitCode -ne 0) { throw "Uninstaller exited $($remove.ExitCode)" }
    }
}
if (Test-Path -LiteralPath (Join-Path $installPath 'xp-evolutions-desktop.exe')) { throw 'Uninstall left the app installed' }
Get-Content -Raw -LiteralPath $proofPath
