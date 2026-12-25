[CmdletBinding()]
param(
    [switch]$SingleFileExe,
    [switch]$SkipZip,
    [ValidateSet("PoE2-PoB-Studio-Portable", "PoE2-PoB-Studio-Workspace")]
    [string]$OutputName = "PoE2-PoB-Studio-Portable"
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DesktopDir = Join-Path $RootDir "desktop"
$StageDir = Join-Path $DesktopDir ".stage"
$OutRoot = Join-Path $RootDir "dist-portable"

function Invoke-Checked {
    param([string]$FilePath, [string[]]$Arguments)
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Command failed (exit $LASTEXITCODE): $FilePath $($Arguments -join ' ')"
    }
}

Write-Host "==> [1/5] Checking local PoB-PoE2 + LuaJIT runtime + Python .venv..."
$VenvPython = Join-Path $RootDir ".venv\Scripts\python.exe"
$PobLaunch = Join-Path $RootDir "vendor\PathOfBuilding-PoE2\src\Launch.lua"
$LuajitExe = Join-Path $RootDir "vendor\runtime-native\bin\luajit.exe"

if (-not (Test-Path $VenvPython) -or -not (Test-Path $PobLaunch) -or -not (Test-Path $LuajitExe)) {
    Write-Host "==> Running setup.ps1 to prepare vendor dependencies..."
    & (Join-Path $RootDir "setup.ps1")
}

Write-Host "==> [2/5] Installing/verifying PyInstaller & generating desktop app icons..."
& $VenvPython -c "import PyInstaller, poe2_pob_studio" 2>$null
if ($LASTEXITCODE -ne 0) {
    $uvCmd = Get-Command uv -ErrorAction SilentlyContinue
    if ($uvCmd) {
        Invoke-Checked $uvCmd.Source @("pip", "install", "--python", $VenvPython, "pyinstaller>=6.10.0", "-e", $RootDir)
    } else {
        Invoke-Checked $VenvPython @("-m", "pip", "install", "pyinstaller>=6.10.0", "-e", $RootDir)
    }
}
Invoke-Checked $VenvPython @(Join-Path $RootDir "packaging\generate_icon.py")

Write-Host "==> [3/5] Freezing standalone Python backend (poe2-pob-backend.exe)..."
$PyBuildDir = Join-Path $RootDir "build\pyinstaller"
$PyDistDir = Join-Path $StageDir "_pydist"
if (Test-Path $StageDir) { Remove-Item -Recurse -Force $StageDir }
New-Item -ItemType Directory -Force -Path $StageDir | Out-Null

Invoke-Checked $VenvPython @(
    "-m", "PyInstaller",
    "--noconfirm",
    "--clean",
    "--onedir",
    "--name", "poe2-pob-backend",
    "--distpath", $PyDistDir,
    "--workpath", $PyBuildDir,
    "--specpath", $PyBuildDir,
    "--collect-data", "poe2_pob_studio",
    "--collect-submodules", "uvicorn",
    "--collect-submodules", "mcp.server",
    "--collect-submodules", "anyio",
    "--hidden-import", "poe2_pob_studio.web_server",
    "--hidden-import", "poe2_pob_studio.mcp_server",
    "--hidden-import", "poe2_pob_studio.mcp_register",
    (Join-Path $RootDir "src\poe2_pob_studio\standalone.py")
)

Move-Item -Force (Join-Path $PyDistDir "poe2-pob-backend") (Join-Path $StageDir "backend")
Remove-Item -Recurse -Force $PyDistDir

Write-Host "==> [4/5] Staging slim LuaJIT runtime & PathOfBuilding-PoE2 game data..."
$StageLua = Join-Path $StageDir "lua"
$StageRuntime = Join-Path $StageDir "vendor\runtime-native"
$StagePob = Join-Path $StageDir "vendor\PathOfBuilding-PoE2"
New-Item -ItemType Directory -Force -Path $StageLua, $StageRuntime, $StagePob | Out-Null

Copy-Item -Force (Join-Path $RootDir "lua\MCPBridge.lua") (Join-Path $StageLua "MCPBridge.lua")
Copy-Item -Recurse -Force (Join-Path $RootDir "vendor\runtime-native\bin") (Join-Path $StageRuntime "bin")
Copy-Item -Recurse -Force (Join-Path $RootDir "vendor\runtime-native\lib") (Join-Path $StageRuntime "lib")
Copy-Item -Recurse -Force (Join-Path $RootDir "vendor\PathOfBuilding-PoE2\src") (Join-Path $StagePob "src")
# Strip 430+ MB of PoB Desktop OpenGL textures (.dds.zst/.png/.jpg) unused by headless PoB & HTML5 Canvas UI
Get-ChildItem -Path (Join-Path $StagePob "src\TreeData") -Recurse -Include *.zst, *.png, *.jpg, *.dds -File -ErrorAction SilentlyContinue | Remove-Item -Force
$StageExport = Join-Path $StagePob "src\Export"
if (Test-Path $StageExport) { Remove-Item -Recurse -Force $StageExport }
New-Item -ItemType Directory -Force -Path (Join-Path $StagePob "runtime") | Out-Null
Copy-Item -Recurse -Force (Join-Path $RootDir "vendor\PathOfBuilding-PoE2\runtime\lua") (Join-Path $StagePob "runtime\lua")
foreach ($metaFile in @("manifest.xml", "GameVersions.lua", "LICENSE.md")) {
    $srcMeta = Join-Path $RootDir "vendor\PathOfBuilding-PoE2\$metaFile"
    if (Test-Path $srcMeta) { Copy-Item -Force $srcMeta (Join-Path $StagePob $metaFile) }
}

Write-Host "==> [5/5] Packaging zero-install portable Electron desktop app..."
Push-Location $DesktopDir
try {
    $npmCmd = (Get-Command npm.cmd -ErrorAction SilentlyContinue).Source
    if (-not $npmCmd) { $npmCmd = (Get-Command npm -ErrorAction Stop).Source }
    if (-not (Test-Path (Join-Path $DesktopDir "node_modules\electron"))) {
        Invoke-Checked $npmCmd @("install")
    }
    if ($SingleFileExe) {
        Invoke-Checked $npmCmd @("run", "dist:portable")
    } else {
        Invoke-Checked $npmCmd @("run", "pack:dir")
    }
} finally {
    Pop-Location
}

New-Item -ItemType Directory -Force -Path $OutRoot | Out-Null
$PortableDir = Join-Path $OutRoot $OutputName
$UnpackedSrc = Join-Path $DesktopDir "dist\win-unpacked"

if (Test-Path $UnpackedSrc) {
    if (Test-Path $PortableDir) { Remove-Item -Recurse -Force $PortableDir }
    Copy-Item -Recurse -Force $UnpackedSrc $PortableDir
    Copy-Item -Force (Join-Path $RootDir "docs\MCP_AGENT_RUNBOOK.md") (Join-Path $PortableDir "MCP_AGENT_RUNBOOK.md")

    if (-not $SkipZip) {
        $ZipPath = Join-Path $OutRoot "$OutputName-win64.zip"
        if (Test-Path $ZipPath) { Remove-Item -Force $ZipPath }
        Write-Host "==> Creating shareable archive: $ZipPath"
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [System.IO.Compression.ZipFile]::CreateFromDirectory(
            $PortableDir,
            $ZipPath,
            [System.IO.Compression.CompressionLevel]::Optimal,
            $false
        )
    }
}

if ($SingleFileExe) {
    Get-ChildItem -Path (Join-Path $DesktopDir "dist") -Filter "PoE2-PoB-Studio-SingleFile-*.exe" | ForEach-Object {
        Copy-Item -Force $_.FullName (Join-Path $OutRoot $_.Name)
    }
}

Write-Host ""
Write-Host "=========================================================="
Write-Host " Portable App Build Complete!"
Write-Host " Launch directly : $PortableDir\PoE2 PoB Studio.exe"
if (-not $SkipZip) {
    Write-Host " Share with friend: $ZipPath"
}
Write-Host "=========================================================="
