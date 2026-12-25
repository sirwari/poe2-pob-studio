@echo off
setlocal
set "ROOT=%~dp0"

:: 1. Prefer the built zero-install portable Electron executable if present
for /f "delims=" %%D in ('dir /b /ad /o-d "%ROOT%dist-portable\PoE2-PoB-Studio-*" 2^>nul') do (
    for %%N in (PoE2-PoB-Studio-Workspace PoE2-PoB-Studio-Portable) do (
        if /i "%%D"=="%%N" if exist "%ROOT%dist-portable\%%N\PoE2 PoB Studio.exe" (
            start "" "%ROOT%dist-portable\%%N\PoE2 PoB Studio.exe"
            exit /b 0
        )
    )
)

:: 2. Otherwise launch directly via local Electron in desktop/
if exist "%ROOT%desktop\node_modules\.bin\electron.cmd" (
    pushd "%ROOT%desktop"
    start "" /b cmd /c "npm start"
    popd
    exit /b 0
)

:: 3. Fallback: start local Python web server and open a standalone Edge/Chrome --app window
if exist "%ROOT%.venv\Scripts\pythonw.exe" (
    start "PoE2 PoB Studio Backend" /min "%ROOT%.venv\Scripts\python.exe" -m poe2_pob_studio.web_server --host 127.0.0.1 --port 8787
    timeout /t 2 /nobreak >nul
    where msedge >nul 2>nul && (
        start "" msedge --app=http://127.0.0.1:8787
        exit /b 0
    )
    start "" "http://127.0.0.1:8787"
    exit /b 0
)

echo PoE2 PoB Studio is not built yet. Run .\setup.ps1 or .\build-portable.ps1 first.
pause
