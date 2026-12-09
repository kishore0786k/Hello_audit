export {};

declare global {
  interface Window {
    supplierLedger?: {
      exportPdf: (
        html: string,
        filename: string
      ) => Promise<{ canceled: boolean; filename?: string }>;
      googleDrive: {
        getAccount: () => Promise<{ configured: boolean; email: string | null }>;
        connect: () => Promise<{ configured: boolean; email: string }>;
        disconnect: () => Promise<{ disconnected: boolean }>;
        backup: () => Promise<{ filename: string; webViewLink: string | null }>;
      };
    };
  }
}
