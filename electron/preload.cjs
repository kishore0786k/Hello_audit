const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("supplierLedger", {
  exportPdf: (html, filename) =>
    ipcRenderer.invoke("supplier-ledger:export-pdf", { html, filename }),
  updates: {
    getStatus: () => ipcRenderer.invoke("supplier-ledger:update:get-status"),
    check: () => ipcRenderer.invoke("supplier-ledger:update:check"),
    download: () => ipcRenderer.invoke("supplier-ledger:update:download"),
    install: () => ipcRenderer.invoke("supplier-ledger:update:install"),
    onStatus: (listener) => {
      const handler = (_event, status) => listener(status);
      ipcRenderer.on("supplier-ledger:update:status", handler);
      return () => ipcRenderer.removeListener("supplier-ledger:update:status", handler);
    },
  },
  googleDrive: {
    getAccount: () =>
      ipcRenderer.invoke("supplier-ledger:google-drive:get-account"),
    connect: () =>
      ipcRenderer.invoke("supplier-ledger:google-drive:connect"),
    disconnect: () =>
      ipcRenderer.invoke("supplier-ledger:google-drive:disconnect"),
    backup: () =>
      ipcRenderer.invoke("supplier-ledger:google-drive:backup"),
  },
});
