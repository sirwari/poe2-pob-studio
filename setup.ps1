[CmdletBinding()]
param(
    [switch]$RegisterAntigravity,
    [string]$UseExistingPob = ""
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$VendorDir = Join-Path $RootDir "vendor"
$PobDir = if ($UseExistingPob) { $UseExistingPob } elseif ($env:POB_DIR) { $env:POB_DIR } else { Join-Path $VendorDir "PathOfBuilding-PoE2" }
$RuntimeDir = if ($env:POB_RUNTIME_DIR) { $env:POB_RUNTIME_DIR } else { Join-Path $VendorDir "runtime-native" }
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)

function Find-VcVars64 {
    $vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"
    if (Test-Path $vswhere) {
        $installPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath 2>$null
        if ($installPath) {
            $cand = Join-Path $installPath "VC\Auxiliary\Build\vcvars64.bat"
            if (Test-Path $cand) { return $cand }
        }
    }
    $roots = @(
        "C:\Program Files\Microsoft Visual Studio",
        "C:\Program Files (x86)\Microsoft Visual Studio"
    )
    foreach ($root in $roots) {
        if (-not (Test-Path $root)) { continue }
        $found = Get-ChildItem -Path $root -Recurse -Filter "vcvars64.bat" -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($found) { return $found.FullName }
    }
    return $null
}

function Find-ZlibDll {
    $candidates = @(
        "C:\Program Files\Git\mingw64\bin\zlib1.dll",
        "C:\Program Files (x86)\Git\mingw64\bin\zlib1.dll"
    )
    foreach ($c in $candidates) {
        if (Test-Path $c) { return $c }
    }
    foreach ($dir in ($env:PATH -split ";")) {
        if (-not $dir) { continue }
        $c = Join-Path $dir "zlib1.dll"
        if (Test-Path $c) { return $c }
    }
    return $null
}

function Invoke-Checked {
    param(
        [string]$FilePath,
        [string[]]$Arguments
    )
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Command failed with exit code ${LASTEXITCODE}: $FilePath $($Arguments -join ' ')"
    }
}

Write-Host "==> Setting up poe2-pob-studio (Windows) in $RootDir"
New-Item -ItemType Directory -Force -Path $VendorDir | Out-Null

# 1. Clone or update PathOfBuilding-PoE2
if (-not $UseExistingPob) {
    $siblingPob = Join-Path (Split-Path -Parent $RootDir) "PathOfBuilding-PoE2"
    if (Test-Path (Join-Path $PobDir ".git")) {
        Write-Host "==> Updating PathOfBuilding-PoE2 in $PobDir"
        & git -C $PobDir pull --ff-only
    } elseif (Test-Path (Join-Path $siblingPob "src\Launch.lua")) {
        Write-Host "==> Reusing sibling PathOfBuilding-PoE2 at $siblingPob"
        $PobDir = (Resolve-Path $siblingPob).Path
    } else {
        Write-Host "==> Cloning latest PathOfBuildingCommunity/PathOfBuilding-PoE2..."
        Invoke-Checked git @("clone", "--depth", "1", "https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2.git", $PobDir)
    }
}

# 2. Build local LuaJIT 2.1 (with PoB #@ header patch) + lua-utf8.dll
$LuajitExe = Join-Path $RuntimeDir "bin\luajit.exe"
$Utf8Dll = Join-Path $RuntimeDir "lib\lua-utf8.dll"

if (-not (Test-Path $LuajitExe) -or -not (Test-Path $Utf8Dll)) {
    $vcvars = Find-VcVars64
    if (-not $vcvars) {
        throw "Could not find Visual Studio C++ Build Tools (vcvars64.bat). Install Visual Studio Build Tools with 'Desktop development with C++'."
    }
    Write-Host "==> Building LuaJIT 2.1 and lua-utf8.dll into $RuntimeDir using MSVC ($vcvars)"

    $SrcDir = Join-Path $RuntimeDir "src"
    $BinDir = Join-Path $RuntimeDir "bin"
    $LibDir = Join-Path $RuntimeDir "lib"
    $IncDir = Join-Path $RuntimeDir "include\luajit-2.1"
    New-Item -ItemType Directory -Force -Path $SrcDir, $BinDir, $LibDir, $IncDir | Out-Null

    $LuajitSrc = Join-Path $SrcDir "LuaJIT"
    $Utf8Src = Join-Path $SrcDir "luautf8"

    if (-not (Test-Path (Join-Path $LuajitSrc ".git"))) {
        Invoke-Checked git @("clone", "--depth", "1", "--branch", "v2.1", "https://github.com/LuaJIT/LuaJIT.git", $LuajitSrc)
    }
    if (-not (Test-Path (Join-Path $Utf8Src ".git"))) {
        Invoke-Checked git @("clone", "--depth", "1", "https://github.com/starwing/luautf8.git", $Utf8Src)
    }

    # Patch LuaJIT lj_lex.c so PoB's `#@` file headers are skipped just like `#!`
    $LexFile = Join-Path $LuajitSrc "src\lj_lex.c"
    $lexTxt = [System.IO.File]::ReadAllText($LexFile, [System.Text.Encoding]::UTF8)
    $oldStr = "if (ls->p < ls->pe && ls->p[0] == '!')"
    $newStr = "if (ls->p < ls->pe && (ls->p[0] == '!' || ls->p[0] == '@'))"
    if ($lexTxt.Contains($oldStr)) {
        $lexTxt = $lexTxt.Replace($oldStr, $newStr)
        [System.IO.File]::WriteAllText($LexFile, $lexTxt, $Utf8NoBom)
        Write-Host "==> Patched lj_lex.c for PoB #@ headers"
    }

    $BuildCmd = Join-Path $SrcDir "build_win.cmd"
    $cmdScript = @"
@echo off
setlocal
call "$vcvars" || exit /b 1
cd /d "$LuajitSrc\src" || exit /b 1
call msvcbuild.bat || exit /b 1
copy /Y "$LuajitSrc\src\luajit.exe" "$BinDir\luajit.exe" || exit /b 1
copy /Y "$LuajitSrc\src\lua51.dll" "$BinDir\lua51.dll" || exit /b 1
copy /Y "$LuajitSrc\src\lua51.dll" "$LibDir\lua51.dll" || exit /b 1
copy /Y "$LuajitSrc\src\lua51.lib" "$LibDir\lua51.lib" || exit /b 1
copy /Y "$LuajitSrc\src\lua.h" "$IncDir\lua.h" || exit /b 1
copy /Y "$LuajitSrc\src\luaconf.h" "$IncDir\luaconf.h" || exit /b 1
copy /Y "$LuajitSrc\src\lualib.h" "$IncDir\lualib.h" || exit /b 1
copy /Y "$LuajitSrc\src\lauxlib.h" "$IncDir\lauxlib.h" || exit /b 1
copy /Y "$LuajitSrc\src\luajit.h" "$IncDir\luajit.h" || exit /b 1
cl /nologo /O2 /LD /DLUA_BUILD_AS_DLL /I"$IncDir" "$Utf8Src\lutf8lib.c" "$LibDir\lua51.lib" /Fe:"$Utf8Dll" /Fo:"$SrcDir\lutf8lib.obj" /link /EXPORT:luaopen_utf8 /IMPLIB:"$SrcDir\lua-utf8.lib" || exit /b 1
"@
    [System.IO.File]::WriteAllText($BuildCmd, $cmdScript, [System.Text.Encoding]::ASCII)
    Invoke-Checked cmd.exe @("/c", $BuildCmd)
} else {
    Write-Host "==> Using existing LuaJIT runtime at $RuntimeDir"
}

# Ensure zlib1.dll is available alongside luajit.exe for Deflate/Inflate FFI
$RuntimeZlib = Join-Path $RuntimeDir "bin\zlib1.dll"
if (-not (Test-Path $RuntimeZlib)) {
    $srcZlib = Find-ZlibDll
    if ($srcZlib) {
        Copy-Item -Force $srcZlib $RuntimeZlib
        Write-Host "==> Copied zlib1.dll from $srcZlib"
    } else {
        Write-Warning "zlib1.dll not found on system; PoB Lua FFI Deflate/Inflate will be unavailable unless zlib1.dll is placed in $RuntimeDir\bin\"
    }
}

# 3. Create Python venv and install editable package
$VenvDir = Join-Path $RootDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
Write-Host "==> Setting up Python environment in $VenvDir"
$uvCmd = Get-Command uv -ErrorAction SilentlyContinue
if ($uvCmd) {
    Invoke-Checked $uvCmd.Source @("venv", "--clear", $VenvDir)
    Invoke-Checked $uvCmd.Source @("pip", "install", "--python", $VenvPython, "-e", $RootDir)
} else {
    $pyCmd = Get-Command python -ErrorAction SilentlyContinue
    if (-not $pyCmd) { throw "Neither uv nor python was found on PATH." }
    Invoke-Checked $pyCmd.Source @("-m", "venv", $VenvDir)
    Invoke-Checked $VenvPython @("-m", "pip", "install", "--upgrade", "pip")
    Invoke-Checked $VenvPython @("-m", "pip", "install", "-e", $RootDir)
}

# 4. Save local paths config (gitignored)
$EnvPath = Join-Path $RootDir ".env"
$envContent = "POB_DIR=$PobDir`nPOB_RUNTIME_DIR=$RuntimeDir`n"
[System.IO.File]::WriteAllText($EnvPath, $envContent, $Utf8NoBom)

# 5. Optional: register MCP server in Antigravity global mcp_config.json
if ($RegisterAntigravity) {
    $CfgDir = Join-Path $env:USERPROFILE ".gemini\config"
    $CfgFile = Join-Path $CfgDir "mcp_config.json"
    New-Item -ItemType Directory -Force -Path $CfgDir | Out-Null

    $pyReg = @"
import json, sys
from pathlib import Path

cfg_path = Path(sys.argv[1])
py_exe, pob_dir, runtime_dir = sys.argv[2], sys.argv[3], sys.argv[4]
data = {}
if cfg_path.exists():
    try:
        txt = cfg_path.read_text(encoding="utf-8").strip()
        if txt:
            data = json.loads(txt)
    except Exception:
        data = {}
servers = data.setdefault("mcpServers", {})
servers["pob-poe2"] = {
    "command": py_exe,
    "args": ["-m", "poe2_pob_studio.mcp_server"],
    "env": {
        "POB_DIR": pob_dir,
        "POB_RUNTIME_DIR": runtime_dir,
    },
}
cfg_path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
print(f"==> Registered pob-poe2 MCP server in {cfg_path}")
"@
    Invoke-Checked $VenvPython @("-c", $pyReg, $CfgFile, $VenvPython, $PobDir, $RuntimeDir)
}

Write-Host ""
Write-Host "Setup complete!"
Write-Host "  Start Web UI : .\run-web.ps1"
Write-Host "  Start MCP    : .\run-mcp.ps1"
Write-Host "  Update PoB2  : git -C `"$PobDir`" pull --ff-only"
