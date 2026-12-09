const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("supplierLedger", {
  exportPdf: (html, filename) =>
    ipcRenderer.invoke("supplier-ledger:export-pdf", { html, filename }),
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
