/** Detects the desktop renderer through the existing preload bridge. */
export function isElectronRuntime(): boolean {
  return typeof window !== "undefined" && window.supplierLedger !== undefined;
}
