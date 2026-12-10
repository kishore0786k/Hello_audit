"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Database,
  Download,
  FolderArchive,
  HardDrive,
  RotateCcw,
  Upload,
} from "lucide-react";
import { useLedger } from "@/components/providers/LedgerProvider";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { BackupSummaryItem } from "@/lib/backup";
import { formatFileSize } from "@/lib/attachments";
import { formatAuditTimestamp } from "@/lib/audit";
import type { LedgerBootstrapState } from "@/lib/ledger-repository";

export function DataBackupsSection() {
  const {
    records,
    auditEventsNewestFirst,
    replaceBootstrapState,
  } = useLedger();

  const [backups, setBackups] = useState<BackupSummaryItem[]>([]);
  const [backupDirectory, setBackupDirectory] = useState<string>("");
  const [cloudMode, setCloudMode] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [busyAction, setBusyAction] = useState<"create" | "restore" | null>(
    null
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<BackupSummaryItem | null>(
    null
  );
  const [confirmZipFile, setConfirmZipFile] = useState<File | null>(null);
  const [googleDriveSupported, setGoogleDriveSupported] = useState(false);
  const [googleDriveAccount, setGoogleDriveAccount] = useState<{
    configured: boolean;
    email: string | null;
  }>({ configured: false, email: null });
  const [googleDriveBusy, setGoogleDriveBusy] = useState<"connect" | "backup" | "disconnect" | null>(null);
  const [googleDriveStatus, setGoogleDriveStatus] = useState<string | null>(null);
  const [googleDriveError, setGoogleDriveError] = useState<string | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    async function loadBackups() {
      try {
        const res = await fetch("/api/backups", { method: "GET" });
        const data = (await res.json().catch(() => null)) as {
          backups?: BackupSummaryItem[];
          backupDirectory?: string;
          cloudMode?: boolean;
          error?: string;
        } | null;
        if (!active) return;
        if (!res.ok || !data) {
          throw new Error(data?.error ?? "Failed to load local backups.");
        }
        setBackups(data.backups ?? []);
        setBackupDirectory(data.backupDirectory ?? "");
        setCloudMode(Boolean(data.cloudMode));
      } catch (err) {
        if (active) {
          setErrorMessage(
            err instanceof Error ? err.message : "Failed to load local backups."
          );
        }
      } finally {
        if (active) setLoadingList(false);
      }
    }
    void loadBackups();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const gdriveResult = params.get("gdrive");
    const gdriveErr = params.get("gdrive_error");
    if (gdriveResult || gdriveErr) {
      params.delete("gdrive");
      params.delete("gdrive_error");
      const nextSearch = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}`
      );
    }

    const drive = window.supplierLedger?.googleDrive;
    if (drive) {
      void drive
        .getAccount()
        .then((account) => {
          if (active) {
            setGoogleDriveSupported(true);
            setGoogleDriveAccount(account);
            if (gdriveResult === "connected") {
              setGoogleDriveStatus("Connected Google Drive account.");
            } else if (gdriveErr) {
              setGoogleDriveError(gdriveErr);
            }
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setGoogleDriveSupported(true);
            setGoogleDriveError(
              error instanceof Error
                ? error.message
                : "Could not load the Google Drive account."
            );
          }
        });
      return () => {
        active = false;
      };
    }

    void fetch("/api/google-drive/account", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => null)) as {
          configured?: boolean;
          email?: string | null;
          error?: string;
        } | null;
        if (!active) return;
        if (!res.ok || !data) {
          throw new Error(
            data?.error ?? "Could not load Google Drive status."
          );
        }
        setGoogleDriveSupported(true);
        setGoogleDriveAccount({
          configured: Boolean(data.configured),
          email: data.email ?? null,
        });
        if (gdriveResult === "connected") {
          setGoogleDriveStatus("Connected Google Drive account.");
        } else if (gdriveErr) {
          setGoogleDriveError(gdriveErr);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setGoogleDriveSupported(true);
          setGoogleDriveError(
            error instanceof Error
              ? error.message
              : "Could not load Google Drive status."
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleGoogleDriveConnect() {
    const drive = window.supplierLedger?.googleDrive;
    if (drive) {
      setGoogleDriveBusy("connect");
      setGoogleDriveStatus(null);
      setGoogleDriveError(null);
      try {
        const account = await drive.connect();
        setGoogleDriveAccount(account);
        setGoogleDriveStatus(
          `Connected Google Drive account ${account.email}.`
        );
      } catch (error) {
        setGoogleDriveError(
          error instanceof Error
            ? error.message
            : "Could not connect the Google Drive account."
        );
      } finally {
        setGoogleDriveBusy(null);
      }
      return;
    }

    if (!googleDriveAccount.configured) {
      setGoogleDriveError(
        "Google Drive Web OAuth is not configured. Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET on the server."
      );
      return;
    }
    setGoogleDriveBusy("connect");
    setGoogleDriveStatus(null);
    setGoogleDriveError(null);
    const connectUrl = new URL(
      "/api/google-drive/connect",
      window.location.origin
    ).toString();
    window.location.assign(connectUrl);
  }

  async function handleGoogleDriveDisconnect() {
    const drive = window.supplierLedger?.googleDrive;
    setGoogleDriveBusy("disconnect");
    setGoogleDriveStatus(null);
    setGoogleDriveError(null);
    try {
      if (drive) {
        await drive.disconnect();
      } else {
        const res = await fetch("/api/google-drive/disconnect", {
          method: "POST",
        });
        if (!res.ok) {
          throw new Error("Could not disconnect the Google Drive account.");
        }
      }
      setGoogleDriveAccount((current) => ({ ...current, email: null }));
      setGoogleDriveStatus("Google Drive account disconnected from this app.");
    } catch (error) {
      setGoogleDriveError(
        error instanceof Error
          ? error.message
          : "Could not disconnect the Google Drive account."
      );
    } finally {
      setGoogleDriveBusy(null);
    }
  }

  async function handleGoogleDriveBackup() {
    const drive = window.supplierLedger?.googleDrive;
    setGoogleDriveBusy("backup");
    setGoogleDriveStatus(null);
    setGoogleDriveError(null);
    try {
      let filename: string;
      if (drive) {
        const backup = await drive.backup();
        filename = backup.filename;
      } else {
        const res = await fetch("/api/google-drive/backup", { method: "POST" });
        const data = (await res.json().catch(() => null)) as {
          filename?: string;
          error?: string;
        } | null;
        if (!res.ok || !data?.filename) {
          throw new Error(data?.error ?? "Could not back up to Google Drive.");
        }
        filename = data.filename;
      }
      setGoogleDriveStatus(`Uploaded ${filename} to Google Drive.`);
    } catch (error) {
      setGoogleDriveError(
        error instanceof Error
          ? error.message
          : "Could not back up to Google Drive."
      );
    } finally {
      setGoogleDriveBusy(null);
    }
  }

  function triggerDownload(url: string) {
    const link = document.createElement("a");
    link.href = url;
    link.download = "";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function handleZipSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setStatusMessage(null);
    setErrorMessage(null);
    setConfirmZipFile(file);
  }

  async function handleConfirmZipRestore() {
    if (!confirmZipFile) return;
    setBusyAction("restore");
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const formData = new FormData();
      formData.append("file", confirmZipFile);
      const res = await fetch("/api/backups/restore-zip", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json().catch(() => null)) as {
        restoredBackupId?: string;
        state?: LedgerBootstrapState;
        backups?: BackupSummaryItem[];
        error?: string;
      } | null;

      if (!res.ok || !data?.state) {
        throw new Error(data?.error ?? "Failed to restore backup ZIP.");
      }

      replaceBootstrapState(data.state);
      if (data.backups) setBackups(data.backups);
      setStatusMessage(
        `Restored backup "${data.restoredBackupId}" from ZIP. A pre-restore recovery copy of the previous database was saved.`
      );
      setConfirmZipFile(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to restore backup ZIP."
      );
      setConfirmZipFile(null);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateBackup() {
    setBusyAction("create");
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/backups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => null)) as {
        backup?: BackupSummaryItem;
        backups?: BackupSummaryItem[];
        error?: string;
      } | null;

      if (!res.ok || !data?.backup) {
        throw new Error(data?.error ?? "Failed to create local backup.");
      }

      setBackups(data.backups ?? []);
      setStatusMessage(
        `Backup "${data.backup.backupId}" created (${data.backup.transactionCount} transactions, ${data.backup.attachmentCount} attachments).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to create local backup."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmRestore() {
    if (!confirmTarget) return;
    setBusyAction("restore");
    setStatusMessage(null);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/backups/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ backupId: confirmTarget.backupId }),
      });
      const data = (await res.json().catch(() => null)) as {
        restoredBackupId?: string;
        state?: LedgerBootstrapState;
        backups?: BackupSummaryItem[];
        error?: string;
      } | null;

      if (!res.ok || !data?.state) {
        throw new Error(data?.error ?? "Failed to restore selected backup.");
      }

      replaceBootstrapState(data.state);
      if (data.backups) setBackups(data.backups);
      setStatusMessage(
        `Restored backup "${data.restoredBackupId}". A pre-restore recovery copy of the previous database was saved.`
      );
      setConfirmTarget(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to restore selected backup."
      );
      setConfirmTarget(null);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Current Storage Status */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Local Database Storage</CardTitle>
              <CardDescription>
                Transactions, audit history, settings, and invoice attachments
                are persisted locally in SQLite (WAL mode).
              </CardDescription>
            </div>
            <StatusBadge tone="settled">SQLite Active</StatusBadge>
          </div>
        </CardHeader>

        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-md border border-token bg-surface-subtle p-3 text-xs">
              <p className="font-medium text-ink-subtle">Storage Engine</p>
              <p className="mt-1 font-semibold text-ink">
                Local SQLite (WAL)
              </p>
            </div>
            <div className="rounded-md border border-token bg-surface-subtle p-3 text-xs">
              <p className="font-medium text-ink-subtle">Stored Records</p>
              <p className="mt-1 font-semibold tabular-nums text-ink">
                {records.length} transactions •{" "}
                {auditEventsNewestFirst.length} audit events
              </p>
            </div>
            <div className="rounded-md border border-token bg-surface-subtle p-3 text-xs">
              <p className="font-medium text-ink-subtle">Local Backups</p>
              <p className="mt-1 font-semibold tabular-nums text-ink">
                {loadingList ? "Loading..." : `${backups.length} available`}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Google Drive Backup</CardTitle>
              <CardDescription>
                Connect an account to upload a ZIP backup of your ledger and invoice attachments. You can change the Google account at any time.
              </CardDescription>
            </div>
            {googleDriveAccount.email ? (
              <StatusBadge tone="settled">Connected</StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Not connected</StatusBadge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {googleDriveAccount.email ? (
            <p className="rounded-md border border-token bg-surface-subtle px-3 py-2 text-xs text-ink-muted">
              Google account: <span className="font-medium text-ink">{googleDriveAccount.email}</span>
            </p>
          ) : null}
          {googleDriveStatus ? (
            <div role="status" className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{googleDriveStatus}</span>
            </div>
          ) : null}
          {googleDriveError ? (
            <div role="alert" className="flex items-center gap-2 rounded-md border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{googleDriveError}</span>
            </div>
          ) : null}
          {!googleDriveSupported ? (
            <p className="text-xs text-ink-muted">Google Drive account linking is available in the Windows desktop app.</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="sm" disabled={!googleDriveSupported || googleDriveBusy !== null} onClick={handleGoogleDriveConnect}>
              <Cloud className="h-4 w-4" aria-hidden="true" />
              {googleDriveBusy === "connect" ? "Opening Google..." : googleDriveAccount.email ? "Change Google account" : "Add Google Drive account"}
            </Button>
            {googleDriveAccount.email ? (
              <>
                <Button type="button" size="sm" disabled={googleDriveBusy !== null} onClick={handleGoogleDriveBackup}>
                  <CloudUpload className="h-4 w-4" aria-hidden="true" />
                  {googleDriveBusy === "backup" ? "Uploading backup..." : "Back up to Google Drive"}
                </Button>
                <Button type="button" variant="ghost" size="sm" disabled={googleDriveBusy !== null} onClick={handleGoogleDriveDisconnect}>
                  {googleDriveBusy === "disconnect" ? "Disconnecting..." : "Disconnect"}
                </Button>
              </>
            ) : null}
          </div>
          {googleDriveSupported && !googleDriveAccount.configured ? (
            <p className="text-xs text-ink-muted">
              {window.supplierLedger?.googleDrive
                ? "Add a Google OAuth Desktop app client ID in electron/google-drive-config.cjs and rebuild to enable sign-in."
                : "Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET on the server to enable web Google Drive sign-in."}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {/* Local Backup & Restore */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Local Backup &amp; Restore</CardTitle>
              <CardDescription>
                Create WAL-consistent snapshots of the SQLite database and
                invoice attachments in a private local backup directory.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={busyAction !== null}
                onClick={() => triggerDownload("/api/backups/download")}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download Backup (.zip)
              </Button>
              <input
                ref={zipInputRef}
                type="file"
                accept=".zip,application/zip"
                onChange={handleZipSelected}
                aria-label="Restore backup from ZIP file"
                className="sr-only"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={cloudMode || busyAction !== null}
                onClick={() => zipInputRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Restore from ZIP
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={cloudMode || busyAction !== null}
                onClick={handleCreateBackup}
              >
                <FolderArchive className="h-4 w-4" aria-hidden="true" />
                {busyAction === "create"
                  ? "Creating Backup..."
                  : "Create Backup"}
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {statusMessage ? (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-md border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-900 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {backupDirectory ? (
            <div className="flex items-center gap-2 rounded-md border border-token bg-surface-subtle px-3 py-2 text-xs text-ink-muted">
              <HardDrive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate font-mono">{backupDirectory}</span>
            </div>
          ) : null}

          {loadingList ? (
            <p className="py-6 text-center text-xs text-ink-subtle">
              Checking local backup directory...
            </p>
          ) : backups.length === 0 ? (
            <div className="rounded-md border border-dashed border-token p-6 text-center">
              <Database
                className="mx-auto h-6 w-6 text-ink-subtle"
                aria-hidden="true"
              />
              <p className="mt-2 text-sm font-medium text-ink">
                No local backups yet
              </p>
              <p className="mt-1 text-xs text-ink-subtle">
                Click &ldquo;Create Backup&rdquo; above to save a verified local
                snapshot of your ledger and attachments.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-token-subtle rounded-md border border-token">
              {backups.map((item) => (
                <li
                  key={item.backupId}
                  className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="truncate font-mono text-xs font-semibold text-ink">
                      {item.backupId}
                    </p>
                    <p className="text-xs text-ink-muted">
                      Created {formatAuditTimestamp(item.createdAt)} •{" "}
                      {item.transactionCount} transactions •{" "}
                      {item.auditEventCount} audit events •{" "}
                      {item.attachmentCount} attachments •{" "}
                      {formatFileSize(item.dbSizeBytes)} DB
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busyAction !== null}
                      onClick={() =>
                        triggerDownload(
                          `/api/backups/download?backupId=${encodeURIComponent(item.backupId)}`
                        )
                      }
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download ZIP
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={busyAction !== null}
                      onClick={() => setConfirmTarget(item)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Restore
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Modal
        open={Boolean(confirmTarget)}
        onClose={() => {
          if (busyAction === null) setConfirmTarget(null);
        }}
        title="Confirm Restore Backup"
        description="Restoring replaces your current SQLite ledger database and attachment files."
        maxWidthClass="max-w-md"
      >
        {confirmTarget ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
                aria-hidden="true"
              />
              <p className="leading-relaxed">
                Before replacing the database, Supplier Ledger will save a
                pre-restore recovery copy of your current database and
                attachments in the local backup directory.
              </p>
            </div>

            <div className="rounded-md border border-token bg-surface-subtle p-3 text-xs">
              <p className="font-mono font-semibold text-ink">
                {confirmTarget.backupId}
              </p>
              <p className="mt-1 text-ink-muted">
                {formatAuditTimestamp(confirmTarget.createdAt)} •{" "}
                {confirmTarget.transactionCount} transactions •{" "}
                {confirmTarget.auditEventCount} audit events •{" "}
                {confirmTarget.attachmentCount} attachments
              </p>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-token-subtle pt-4 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                disabled={busyAction === "restore"}
                onClick={() => setConfirmTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={busyAction === "restore"}
                onClick={handleConfirmRestore}
              >
                {busyAction === "restore"
                  ? "Restoring..."
                  : "Confirm & Restore"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(confirmZipFile)}
        onClose={() => {
          if (busyAction === null) setConfirmZipFile(null);
        }}
        title="Confirm Restore from ZIP"
        description="Restoring validates the ZIP archive and replaces your current SQLite database and attachments."
        maxWidthClass="max-w-md"
      >
        {confirmZipFile ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400"
                aria-hidden="true"
              />
              <p className="leading-relaxed">
                A pre-restore recovery copy of your current database and
                attachments will be saved automatically before replacing any
                files.
              </p>
            </div>

            <div className="rounded-md border border-token bg-surface-subtle p-3 text-xs">
              <p className="font-mono font-semibold text-ink">
                {confirmZipFile.name}
              </p>
              <p className="mt-1 text-ink-muted">
                {formatFileSize(confirmZipFile.size)}
              </p>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-token-subtle pt-4 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="secondary"
                disabled={busyAction === "restore"}
                onClick={() => setConfirmZipFile(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={busyAction === "restore"}
                onClick={handleConfirmZipRestore}
              >
                {busyAction === "restore"
                  ? "Restoring..."
                  : "Validate & Restore ZIP"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
