const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pobDesktop", {
  isDesktop: true,
  platform: process.platform,
  openBuildsFolder: () => ipcRenderer.invoke("pob:open-builds-folder"),
  getLogs: () => ipcRenderer.invoke("pob:get-logs"),
});
