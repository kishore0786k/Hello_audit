export {};

export type ElectronUpdateState =
  | { status: "idle" | "checking" | "current" | "unsupported" }
  | { status: "available" | "downloaded"; version: string }
  | { status: "downloading"; version?: string; percent: number }
  | { status: "error"; version?: string; message: string };

declare global {
  interface Window {
    supplierLedger?: {
      exportPdf: (
        html: string,
        filename: string
      ) => Promise<{ canceled: boolean; filename?: string }>;
      updates: {
        getStatus: () => Promise<ElectronUpdateState>;
        check: () => Promise<ElectronUpdateState>;
        download: () => Promise<ElectronUpdateState>;
        install: () => Promise<ElectronUpdateState>;
        onStatus: (listener: (status: ElectronUpdateState) => void) => () => void;
      };
      googleDrive: {
        getAccount: () => Promise<{ configured: boolean; email: string | null }>;
        connect: () => Promise<{ configured: boolean; email: string }>;
        disconnect: () => Promise<{ disconnected: boolean }>;
        backup: () => Promise<{ filename: string; webViewLink: string | null }>;
      };
    };
  }
}
