const { nativeTheme, app, BrowserWindow, Menu, dialog, ipcMain, shell } = require("electron");
const { spawn, execFileSync } = require("child_process");
const fs = require("fs");
const http = require("http");
const net = require("net");
const os = require("os");
const path = require("path");

nativeTheme.themeSource = "dark";
const DEFAULT_PORT = 8787;
let mainWindow = null;
let backendProc = null;
let weSpawnedBackend = false;
let activeOrigin = null;
let isQuitting = false;
const logBuffer = [];

function pushLog(line) {
  const entry = `[${new Date().toISOString()}] ${line}`;
  logBuffer.push(entry);
  if (logBuffer.length > 300) logBuffer.shift();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function getPortableExeDir() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return process.env.PORTABLE_EXECUTABLE_DIR;
  }
  return path.dirname(process.execPath);
}

function getDataPaths() {
  const portableData = path.join(getPortableExeDir(), "portable-data");
  if (fs.existsSync(portableData)) {
    return {
      root: portableData,
      libraryDir: path.join(portableData, "library"),
      authFile: path.join(portableData, "auth.json"),
    };
  }
  const defaultRoot = path.join(os.homedir(), ".config", "pob-poe2-mcp");
  return {
    root: defaultRoot,
    libraryDir: process.env.POB_STUDIO_LIBRARY_DIR || path.join(defaultRoot, "library"),
    authFile: process.env.POB_POE_AUTH_FILE || path.join(defaultRoot, "auth.json"),
  };
}

function resolveBackendSpec(port) {
  const isWin = process.platform === "win32";
  const binName = isWin ? "poe2-pob-backend.exe" : "poe2-pob-backend";

  // 1. Packaged extraResources (`<app>/resources/backend/poe2-pob-backend[.exe]`)
  const packagedBin = path.join(process.resourcesPath, "backend", binName);
  if (fs.existsSync(packagedBin)) {
    return {
      mode: "packaged",
      command: packagedBin,
      args: ["web", "--host", "127.0.0.1", "--port", String(port)],
      cwd: process.resourcesPath,
      env: {
        ...process.env,
        POB_DIR: path.join(process.resourcesPath, "vendor", "PathOfBuilding-PoE2"),
        POB_RUNTIME_DIR: path.join(process.resourcesPath, "vendor", "runtime-native"),
        POB_BRIDGE_SCRIPT: path.join(process.resourcesPath, "lua", "MCPBridge.lua"),
      },
    };
  }

  // 2. Staged build inside `desktop/.stage/`
  const stagedRoot = path.join(__dirname, ".stage");
  const stagedBin = path.join(stagedRoot, "backend", binName);
  if (fs.existsSync(stagedBin)) {
    return {
      mode: "staged",
      command: stagedBin,
      args: ["web", "--host", "127.0.0.1", "--port", String(port)],
      cwd: stagedRoot,
      env: {
        ...process.env,
        POB_DIR: path.join(stagedRoot, "vendor", "PathOfBuilding-PoE2"),
        POB_RUNTIME_DIR: path.join(stagedRoot, "vendor", "runtime-native"),
        POB_BRIDGE_SCRIPT: path.join(stagedRoot, "lua", "MCPBridge.lua"),
      },
    };
  }

  // 3. Developer repo checkout (`../.venv`)
  const repoRoot = path.resolve(__dirname, "..");
  const venvPy = isWin
    ? path.join(repoRoot, ".venv", "Scripts", "python.exe")
    : path.join(repoRoot, ".venv", "bin", "python");

  if (fs.existsSync(venvPy)) {
    return {
      mode: "venv",
      command: venvPy,
      args: ["-m", "poe2_pob_studio.web_server", "--host", "127.0.0.1", "--port", String(port)],
      cwd: repoRoot,
      env: {
        ...process.env,
        POB_DIR: process.env.POB_DIR || path.join(repoRoot, "vendor", "PathOfBuilding-PoE2"),
        POB_RUNTIME_DIR: process.env.POB_RUNTIME_DIR || path.join(repoRoot, "vendor", "runtime-native"),
        POB_BRIDGE_SCRIPT: process.env.POB_BRIDGE_SCRIPT || path.join(repoRoot, "lua", "MCPBridge.lua"),
      },
    };
  }

  return null;
}

function probeStudioHealth(port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: "127.0.0.1", port, path: "/api/health", timeout: timeoutMs },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return resolve(false);
        }
        let raw = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          try {
            const parsed = JSON.parse(raw);
            resolve(Boolean(parsed && parsed.ok && parsed.service === "poe2-pob-studio" && parsed.workspace_version === 1));
          } catch {
            resolve(false);
          }
        });
      }
    );
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

function findAvailablePort(preferredPort) {
  return new Promise((resolve, reject) => {
    const testServer = net.createServer();
    testServer.unref();
    testServer.once("error", () => {
      const fallback = net.createServer();
      fallback.unref();
      fallback.once("error", reject);
      fallback.listen(0, "127.0.0.1", () => {
        const assigned = fallback.address().port;
        fallback.close(() => resolve(assigned));
      });
    });
    testServer.listen(preferredPort, "127.0.0.1", () => {
      testServer.close(() => resolve(preferredPort));
    });
  });
}

function buildSplashDataUrl(message, isError = false) {
  const accent = isError ? "#e05a5a" : "#ff3b00";
  const sub = isError
    ? "Check Help -> View Engine Startup Logs for details."
    : "Warming headless LuaJIT Path of Building (PoE2) calculation engine...";
  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>PoE2 PoB Studio</title>
<style>
  body {
    margin: 0; height: 100vh; display: flex; align-items: center; justify-content: center;
    background: #090909; color: #ebebea;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
    user-select: none;
  }
  .box {
    text-align: center; max-width: 480px; padding: 36px 40px;
    border: 1px solid #333; background: #101010;
  }
  .crest {
    display: inline-flex; width: 48px; height: 48px; align-items: center; justify-content: center;
    border: 1px solid ${accent}; color: ${accent}; font-weight: 700; font-size: 20px;
    letter-spacing: 2px; margin-bottom: 18px;
  }
  h1 { font-size: 18px; font-weight: 600; margin: 0 0 8px; letter-spacing: 0.4px; }
  p { font-size: 13px; color: #8e8e88; margin: 0; line-height: 1.5; word-break: break-word; }
  .bar {
    margin-top: 22px; height: 2px; width: 100%; background: #242420; overflow: hidden;
    ${isError ? "display:none;" : ""}
  }
  .fill {
    width: 38%; height: 100%; background: ${accent};
    animation: slide 1.15s infinite ease-in-out;
  }
  @keyframes slide {
    0% { transform: translateX(-100%); }
    100% { transform: translateX(280%); }
  }
</style></head>
<body>
  <div class="box">
    <div class="crest">//</div>
    <h1>${message}</h1>
    <p>${sub}</p>
    <div class="bar"><div class="fill"></div></div>
  </div>
</body></html>`;
  return "data:text/html;charset=utf-8," + encodeURIComponent(html);
}

function stopBackend() {
  if (!weSpawnedBackend || !backendProc) return;
  const pid = backendProc.pid;
  backendProc = null;
  weSpawnedBackend = false;
  if (!pid) return;

  pushLog(`Stopping backend process tree (PID ${pid})`);
  if (process.platform === "win32") {
    try {
      execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } catch {
      // Process already exited
    }
  } else {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Process already exited
    }
  }
}

async function ensureBackendRunning() {
  // Reuse existing PoE2 PoB Studio instance on 8787 if already running
  if (await probeStudioHealth(DEFAULT_PORT, 450)) {
    pushLog(`Reusing running PoE2 PoB Studio backend on 127.0.0.1:${DEFAULT_PORT}`);
    return `http://127.0.0.1:${DEFAULT_PORT}`;
  }

  const port = await findAvailablePort(DEFAULT_PORT);
  const spec = resolveBackendSpec(port);
  if (!spec) {
    throw new Error(
      "Could not locate bundled poe2-pob-backend or local .venv. Run build-portable.ps1 or setup.ps1 first."
    );
  }

  const dataPaths = getDataPaths();
  const env = {
    ...spec.env,
    POB_STUDIO_LIBRARY_DIR: dataPaths.libraryDir,
    POB_POE_AUTH_FILE: dataPaths.authFile,
  };

  pushLog(`Spawning backend [${spec.mode}]: ${spec.command} ${spec.args.join(" ")}`);
  backendProc = spawn(spec.command, spec.args, {
    cwd: spec.cwd,
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  weSpawnedBackend = true;

  backendProc.stdout.on("data", (buf) => pushLog(`[stdout] ${buf.toString().trim()}`));
  backendProc.stderr.on("data", (buf) => pushLog(`[stderr] ${buf.toString().trim()}`));

  let exitedEarly = null;
  backendProc.once("exit", (code, sig) => {
    exitedEarly = `code=${code} signal=${sig}`;
    pushLog(`Backend exited (${exitedEarly})`);
  });

  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (exitedEarly) {
      throw new Error(`Backend exited during startup (${exitedEarly}).`);
    }
    if (await probeStudioHealth(port, 500)) {
      pushLog(`Backend ready at http://127.0.0.1:${port}`);
      return `http://127.0.0.1:${port}`;
    }
    await new Promise((r) => setTimeout(r, 140));
  }
  throw new Error("Timed out waiting for PoE2 PoB Studio engine to start (30s).");
}

function runPageJs(js) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.executeJavaScript(js).catch(() => {});
  }
}

function buildAppMenu() {
  const template = [
    {
      label: "File",
      submenu: [
        {
          label: "Builds Library...",
          accelerator: "CmdOrCtrl+B",
          click: () => runPageJs("document.getElementById('btnLibrary')?.click()"),
        },
        {
          label: "Save Current Build",
          accelerator: "CmdOrCtrl+S",
          click: () => runPageJs("document.getElementById('btnSave')?.click()"),
        },
        {
          label: "Import Build / Share Code...",
          click: () => runPageJs("document.getElementById('btnOpenCodeModal')?.click()"),
        },
        {
          label: "Import Character (GGG OAuth)...",
          click: () => runPageJs("document.getElementById('btnOpenCharImport')?.click()"),
        },
        { type: "separator" },
        {
          label: "Open Saved Builds Folder",
          click: () => {
            const { libraryDir } = getDataPaths();
            fs.mkdirSync(libraryDir, { recursive: true });
            shell.openPath(libraryDir);
          },
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "AI & MCP",
      submenu: [
        {
          label: "Connect AI Agents (One-Click MCP)...",
          click: () => runPageJs("window.openMcpModal && window.openMcpModal()"),
        },
        {
          label: "View AI Agent Runbook & 33-Tool Registry",
          click: () => runPageJs("window.viewMcpRunbook && window.viewMcpRunbook()"),
        },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "togglefullscreen" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "toggleDevTools" },
      ],
    },
    {
      label: "Help",
      submenu: [
        {
          label: "Keyboard Shortcuts",
          click: () => runPageJs("document.getElementById('btnHelp')?.click()"),
        },
        {
          label: "View Engine Startup Logs",
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: "info",
              title: "PoE2 PoB Studio — Engine Logs",
              message: activeOrigin ? `Running at ${activeOrigin}` : "Engine not connected",
              detail: logBuffer.slice(-35).join("\n") || "No logs recorded yet.",
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow() {
  const iconPath = path.join(
    __dirname,
    "assets",
    process.platform === "win32" ? "icon.ico" : "icon.png"
  );

  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    title: "PoE2 PoB Studio",
    backgroundColor: "#090909",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  buildAppMenu();

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (activeOrigin && url.startsWith(activeOrigin)) {
      return { action: "allow" };
    }
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith("data:")) return;
    if (activeOrigin && url.startsWith(activeOrigin)) return;
    if (/^https?:\/\//i.test(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  await mainWindow.loadURL(buildSplashDataUrl("Starting PoE2 PoB Studio"));

  try {
    activeOrigin = await ensureBackendRunning();
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(activeOrigin);
    }
  } catch (err) {
    pushLog(`Startup error: ${err.message}`);
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(buildSplashDataUrl(`Startup Failed: ${err.message}`, true));
    }
  }
}

ipcMain.handle("pob:open-builds-folder", () => {
  const { libraryDir } = getDataPaths();
  fs.mkdirSync(libraryDir, { recursive: true });
  return shell.openPath(libraryDir);
});

ipcMain.handle("pob:get-logs", () => logBuffer.slice());

app.whenReady().then(createMainWindow);

app.on("before-quit", () => {
  isQuitting = true;
  stopBackend();
});

app.on("window-all-closed", () => {
  stopBackend();
  if (process.platform !== "darwin" || isQuitting) {
    app.quit();
  }
});

app.on("will-quit", () => {
  stopBackend();
});
