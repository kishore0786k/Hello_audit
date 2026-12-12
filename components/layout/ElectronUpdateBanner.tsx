"use client";

import { useEffect, useState } from "react";
import { Download, LoaderCircle, RefreshCw, RotateCw } from "lucide-react";
import type { ElectronUpdateState } from "@/types/electron";

export function ElectronUpdateBanner() {
  const [updateState, setUpdateState] = useState<ElectronUpdateState | null>(null);
  const [actionPending, setActionPending] = useState(false);

  useEffect(() => {
    const updates = window.supplierLedger?.updates;
    if (!updates) return;

    let active = true;
    const applyStatus = (status: ElectronUpdateState) => {
      if (active) setUpdateState(status);
    };
    const unsubscribe = updates.onStatus(applyStatus);

    void updates
      .getStatus()
      .then(applyStatus)
      .catch(() => applyStatus({ status: "unsupported" }));
    void updates
      .check()
      .then(applyStatus)
      .catch(() => applyStatus({ status: "error", message: "Update check failed." }));

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (!updateState || ["idle", "current", "unsupported"].includes(updateState.status)) {
    return null;
  }

  const version = "version" in updateState ? updateState.version : undefined;
  const progress = updateState.status === "downloading" ? updateState.percent : undefined;
  const isError = updateState.status === "error";

  let message = "Checking for updates…";
  if (updateState.status === "available") {
    message = `Supplier Ledger ${updateState.version} is available.`;
  } else if (updateState.status === "downloading") {
    message = `Downloading${version ? ` Supplier Ledger ${version}` : " update"}… ${progress ?? 0}%`;
  } else if (updateState.status === "downloaded") {
    message = `Supplier Ledger ${updateState.version} is ready to install.`;
  } else if (isError) {
    message = "Could not check or download the update. Check your connection and try again.";
  }

  async function runAction(action: "check" | "download" | "install") {
    const updates = window.supplierLedger?.updates;
    if (!updates) return;
    setActionPending(true);
    try {
      const result = await updates[action]();
      setUpdateState(result);
    } catch {
      setUpdateState({ status: "error", message: "The update action could not be completed." });
    } finally {
      setActionPending(false);
    }
  }

  const button =
    updateState.status === "available" ? (
      <button
        type="button"
        onClick={() => void runAction("download")}
        disabled={actionPending}
        className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-md bg-[#17305C] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#244477] disabled:cursor-wait disabled:opacity-60 dark:bg-[#D5A343] dark:text-[#111B2D] dark:hover:bg-[#e4b85e]"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        Download update
      </button>
    ) : updateState.status === "downloaded" ? (
      <button
        type="button"
        onClick={() => void runAction("install")}
        disabled={actionPending}
        className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-md bg-[#17305C] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#244477] disabled:cursor-wait disabled:opacity-60 dark:bg-[#D5A343] dark:text-[#111B2D] dark:hover:bg-[#e4b85e]"
      >
        <RotateCw className="h-4 w-4" aria-hidden="true" />
        Restart and install
      </button>
    ) : isError ? (
      <button
        type="button"
        onClick={() => void runAction("check")}
        disabled={actionPending}
        className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-md border border-current/20 px-3.5 py-2 text-xs font-semibold transition hover:bg-black/5 disabled:cursor-wait disabled:opacity-60 dark:hover:bg-white/5"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Try again
      </button>
    ) : null;

  return (
    <section
      role={isError ? "alert" : "status"}
      aria-live="polite"
      className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3.5 text-sm ${
        isError
          ? "border-red-300 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200"
          : "border-[#D5A343]/40 bg-[#FFFAED] text-[#253654] dark:border-[#D5A343]/35 dark:bg-[#1C2B46] dark:text-[#F6F3EC]"
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        {updateState.status === "checking" || updateState.status === "downloading" ? (
          <LoaderCircle className="h-5 w-5 shrink-0 animate-spin" aria-hidden="true" />
        ) : updateState.status === "downloaded" ? (
          <RotateCw className="h-5 w-5 shrink-0" aria-hidden="true" />
        ) : isError ? (
          <RefreshCw className="h-5 w-5 shrink-0" aria-hidden="true" />
        ) : (
          <Download className="h-5 w-5 shrink-0" aria-hidden="true" />
        )}
        <p className="font-medium">{message}</p>
      </div>
      {button}
      {updateState.status === "downloading" ? (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10" aria-hidden="true">
          <div
            className="h-full rounded-full bg-[#D5A343] transition-[width]"
            style={{ width: `${progress ?? 0}%` }}
          />
        </div>
      ) : null}
    </section>
  );
}
