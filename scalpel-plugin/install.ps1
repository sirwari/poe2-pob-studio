$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PluginId = "poe2-farm-value"
$SrcDir = Join-Path $ScriptDir $PluginId

$ScalpelBase = if ($env:APPDATA) {
    Join-Path $env:APPDATA "Scalpel\plugins"
} else {
    Join-Path $env:USERPROFILE ".config\scalpel\plugins"
}
$DestDir = Join-Path $ScalpelBase $PluginId

$PythonCmd = Get-Command python -ErrorAction SilentlyContinue
$SyncScript = Join-Path $ScriptDir "sync_catalog.py"
if ($PythonCmd -and (Test-Path $SyncScript)) {
    & $PythonCmd.Source $SyncScript
}

New-Item -ItemType Directory -Force -Path $DestDir | Out-Null
Copy-Item -Force (Join-Path $SrcDir "manifest.json") (Join-Path $DestDir "manifest.json")
Copy-Item -Force (Join-Path $SrcDir "plugin.js") (Join-Path $DestDir "plugin.js")

$InstalledJson = Join-Path $ScalpelBase "installed.json"
$items = @()
if (Test-Path $InstalledJson) {
    try {
        $parsed = Get-Content -Raw -Encoding UTF8 $InstalledJson | ConvertFrom-Json
        if ($parsed -is [System.Array]) { $items = @($parsed) }
    } catch {
        $items = @()
    }
}
if ($items -notcontains $PluginId) {
    $items += $PluginId
}
$jsonText = ConvertTo-Json -InputObject @($items) -Compress
[System.IO.File]::WriteAllText($InstalledJson, $jsonText, [System.Text.UTF8Encoding]::new($false))

Write-Host "Registered '$PluginId' in $InstalledJson"
Write-Host "Installed $PluginId -> $DestDir"
Write-Host "Restart or reload Scalpel to activate the 'Farm Value' tab & overlay."
