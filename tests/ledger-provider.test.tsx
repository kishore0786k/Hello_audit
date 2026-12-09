// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LedgerProvider,
  useLedger,
} from "@/components/providers/LedgerProvider";
import { DEFAULT_APP_SETTINGS } from "@/constants/ledger";
import type { LedgerBootstrapState } from "@/lib/ledger-repository";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type LedgerApi = ReturnType<typeof useLedger>;

function mountLedgerProvider(initialState?: LedgerBootstrapState) {
  let latestApi: LedgerApi | null = null;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);

  function Harness() {
    latestApi = useLedger();
    return null;
  }

  act(() => {
    root.render(
      <LedgerProvider initialState={initialState}>
        <Harness />
      </LedgerProvider>
    );
  });

  const getApi = (): LedgerApi => {
    if (!latestApi) {
      throw new Error("LedgerProvider harness did not mount.");
    }
    return latestApi;
  };

  const unmount = () => {
    act(() => {
      root.unmount();
    });
    container.remove();
  };

  return { getApi, unmount };
}

describe("LedgerProvider recalculation, blocking, and metadata rules", () => {
  const originalRevoke = URL.revokeObjectURL;

  beforeEach(() => {
    if (typeof URL.revokeObjectURL !== "function") {
      URL.revokeObjectURL = () => {};
    }
  });

  afterEach(() => {
    URL.revokeObjectURL = originalRevoke;
    document.body.innerHTML = "";
    document.documentElement.className = "";
  });

  function seedLedgerEntries(getApi: () => LedgerApi) {
    act(() => {
      getApi().addTransaction({
        date: "2026-11-04",
        description: "Copper fittings & valve assembly batch",
        invoiceReference: "INV-8801",
        billedPaise: 4_850_000,
        paidPaise: 0,
      });
    });
    act(() => {
      getApi().addTransaction({
        date: "2026-11-10",
        description: "NEFT settlement with advance buffer",
        billedPaise: 0,
        paidPaise: 5_000_000,
      });
    });
  }

  it("starts with a clean zero-balance ledger and empty audit history", () => {
    const { getApi, unmount } = mountLedgerProvider();

    expect(getApi().verifiedLedger.summary).toEqual({
      outstandingPayablePaise: 0,
      outstandingStatus: "settled",
      totalBilledPaise: 0,
      totalPaidPaise: 0,
      transactionCount: 0,
    });
    expect(getApi().activeRecords).toHaveLength(0);
    expect(getApi().deletedRecords).toHaveLength(0);
    expect(getApi().auditEventsNewestFirst).toHaveLength(0);

    unmount();
  });

  it("stages historical edits as pending, preserves verified balance until confirmed, and logs recalculation audit event", () => {
    const { getApi, unmount } = mountLedgerProvider();
    seedLedgerEntries(getApi);

    const initialVerifiedPayable =
      getApi().verifiedLedger.summary.outstandingPayablePaise;
    const earliestTx =
      getApi().verifiedLedger.transactionsNewestFirst.at(-1)!;

    // Edit earliest mock transaction's billed amount (+₹1,000.00 = +100,000 paise)
    let updateResult: string = "";
    act(() => {
      updateResult = getApi().updateTransaction(earliestTx.id, {
        date: earliestTx.date,
        description: earliestTx.description,
        invoiceReference: earliestTx.invoiceReference,
        billedPaise: earliestTx.billedPaise + 100_000,
        paidPaise: earliestTx.paidPaise,
        requiresRecalculation: true,
      });
    });

    expect(updateResult).toBe("pending");
    expect(getApi().recalculationPending).toBe(true);
    expect(getApi().pendingFromDate).toBe(earliestTx.date);
    expect(getApi().pendingEditedIdSet.has(earliestTx.id)).toBe(true);
    expect(getApi().pendingAffectedIds.size).toBe(
      getApi().activeRecords.length
    );

    // Verified ledger remains unchanged while staged ledger reflects the pending delta
    expect(getApi().verifiedLedger.summary.outstandingPayablePaise).toBe(
      initialVerifiedPayable
    );
    expect(getApi().stagedLedger.summary.outstandingPayablePaise).toBe(
      initialVerifiedPayable - 100_000
    );

    // Confirm recalculation
    act(() => {
      getApi().confirmRecalculation();
    });

    expect(getApi().recalculationPending).toBe(false);
    expect(getApi().pendingFromDate).toBeNull();
    expect(getApi().pendingEditedIdSet.size).toBe(0);
    expect(getApi().verifiedLedger.summary.outstandingPayablePaise).toBe(
      initialVerifiedPayable - 100_000
    );
    expect(getApi().auditEventsNewestFirst[0]?.eventType).toBe(
      "balance_recalculation_completed"
    );

    unmount();
  });

  it("discards pending recalculation changes and restores verified records", () => {
    const { getApi, unmount } = mountLedgerProvider();
    seedLedgerEntries(getApi);

    const initialVerifiedPayable =
      getApi().verifiedLedger.summary.outstandingPayablePaise;
    const earliestTx =
      getApi().verifiedLedger.transactionsNewestFirst.at(-1)!;

    act(() => {
      getApi().updateTransaction(earliestTx.id, {
        date: earliestTx.date,
        description: "Temporary edit",
        invoiceReference: earliestTx.invoiceReference,
        billedPaise: earliestTx.billedPaise + 50_000,
        paidPaise: earliestTx.paidPaise,
        requiresRecalculation: true,
      });
    });

    expect(getApi().recalculationPending).toBe(true);
    expect(getApi().stagedLedger.summary.outstandingPayablePaise).toBe(
      initialVerifiedPayable - 50_000
    );

    act(() => {
      getApi().discardPendingChanges();
    });

    expect(getApi().recalculationPending).toBe(false);
    expect(getApi().pendingFromDate).toBeNull();
    expect(getApi().pendingEditedIdSet.size).toBe(0);
    expect(getApi().stagedLedger.summary.outstandingPayablePaise).toBe(
      initialVerifiedPayable
    );
    expect(
      getApi().stagedRecords.find((r) => r.id === earliestTx.id)?.description
    ).toBe(earliestTx.description);

    unmount();
  });

  it("blocks add, soft-delete, and balance-included restore while recalculation is pending", () => {
    const { getApi, unmount } = mountLedgerProvider();
    seedLedgerEntries(getApi);

    const earliestTx =
      getApi().verifiedLedger.transactionsNewestFirst.at(-1)!;
    const latestTx = getApi().verifiedLedger.transactionsNewestFirst[0]!;

    // Soft-delete latestTx BEFORE recalculation is pending so we have a deleted record to test restore blocking
    act(() => {
      getApi().softDeleteTransaction(latestTx.id, latestTx.resultingOutstandingPaise);
    });
    expect(getApi().deletedRecords.map((r) => r.id)).toContain(latestTx.id);

    const activeCountBeforePending = getApi().activeRecords.length;

    // Trigger recalculation pending
    act(() => {
      getApi().updateTransaction(earliestTx.id, {
        date: earliestTx.date,
        description: earliestTx.description,
        invoiceReference: earliestTx.invoiceReference,
        billedPaise: earliestTx.billedPaise + 25_000,
        paidPaise: earliestTx.paidPaise,
        requiresRecalculation: true,
      });
    });
    expect(getApi().recalculationPending).toBe(true);

    // 1. addTransaction should be blocked (no-op)
    act(() => {
      getApi().addTransaction({
        date: "2026-12-05",
        description: "Blocked new entry",
        billedPaise: 10_000,
        paidPaise: 0,
      });
    });
    expect(getApi().activeRecords.length).toBe(activeCountBeforePending);
    expect(
      getApi().stagedRecords.some((r) => r.description === "Blocked new entry")
    ).toBe(false);

    // 2. softDeleteTransaction should be blocked (no-op)
    const secondTx = getApi().verifiedLedger.transactionsNewestFirst[0]!;
    act(() => {
      getApi().softDeleteTransaction(
        secondTx.id,
        secondTx.resultingOutstandingPaise
      );
    });
    expect(getApi().deletedRecords.map((r) => r.id)).not.toContain(secondTx.id);

    // 3. restoreTransaction with include_in_balance should return "blocked"
    let restoreIncludedResult: string = "";
    act(() => {
      restoreIncludedResult = getApi().restoreTransaction(
        latestTx.id,
        "include_in_balance"
      );
    });
    expect(restoreIncludedResult).toBe("blocked");
    expect(getApi().deletedRecords.map((r) => r.id)).toContain(latestTx.id);

    // Reference-only restore remains allowed because it does not affect financial balances
    let restoreRefResult: string = "";
    act(() => {
      restoreRefResult = getApi().restoreTransaction(
        latestTx.id,
        "reference_only"
      );
    });
    expect(restoreRefResult).toBe("reference_only");
    expect(getApi().referenceOnlyRecords.map((r) => r.id)).toContain(
      latestTx.id
    );

    unmount();
  });

  it("allows metadata-only edits during pending recalculation without clearing pending state", () => {
    const { getApi, unmount } = mountLedgerProvider();
    seedLedgerEntries(getApi);

    const earliestTx =
      getApi().verifiedLedger.transactionsNewestFirst.at(-1)!;
    const anotherTx = getApi().verifiedLedger.transactionsNewestFirst[0]!;

    // Start pending recalculation
    act(() => {
      getApi().updateTransaction(earliestTx.id, {
        date: earliestTx.date,
        description: earliestTx.description,
        invoiceReference: earliestTx.invoiceReference,
        billedPaise: earliestTx.billedPaise + 10_000,
        paidPaise: earliestTx.paidPaise,
        requiresRecalculation: true,
      });
    });
    expect(getApi().recalculationPending).toBe(true);

    // Perform metadata-only edit on another transaction while pending
    let metaResult: string = "";
    act(() => {
      metaResult = getApi().updateTransaction(anotherTx.id, {
        date: anotherTx.date,
        description: "Updated memo while pending",
        invoiceReference: "INV-UPDATED",
        billedPaise: anotherTx.billedPaise,
        paidPaise: anotherTx.paidPaise,
        requiresRecalculation: false,
      });
    });

    expect(metaResult).toBe("metadata_while_pending");
    expect(getApi().recalculationPending).toBe(true);
    expect(
      getApi().stagedRecords.find((r) => r.id === anotherTx.id)?.description
    ).toBe("Updated memo while pending");
    expect(
      getApi().verifiedRecords.find((r) => r.id === anotherTx.id)?.description
    ).toBe(anotherTx.description);
    expect(getApi().auditEventsNewestFirst[0]?.eventType).toBe(
      "transaction_updated"
    );

    unmount();
  });

  it("updates subsequent balances when an earlier transaction is soft-deleted or edited", () => {
    const { getApi, unmount } = mountLedgerProvider();
    seedLedgerEntries(getApi);

    const initialVerified =
      getApi().verifiedLedger.summary.outstandingPayablePaise;
    const earliestTx =
      getApi().verifiedLedger.transactionsNewestFirst.at(-1)!;
    const secondTx = getApi().verifiedLedger.transactionsNewestFirst[0]!;
    // earliestTx has billed ₹48,500.00 (4,850,000 paise), paid ₹0
    act(() => {
      getApi().softDeleteTransaction(
        earliestTx.id,
        earliestTx.resultingOutstandingPaise
      );
    });

    // Removing an earlier ₹48,500 billing increases Supplier Credit Balance by +₹48,500
    expect(getApi().verifiedLedger.summary.outstandingPayablePaise).toBe(
      initialVerified + earliestTx.billedPaise
    );
    // Subsequent active entry (paid ₹50,000) now starts from ₹0 instead of -₹48,500
    const updatedSecondTx = getApi().verifiedLedger.transactionsNewestFirst.find(
      (t) => t.id === secondTx.id
    );
    expect(updatedSecondTx?.previousOutstandingPaise).toBe(0);
    expect(updatedSecondTx?.resultingOutstandingPaise).toBe(5_000_000);
    expect(updatedSecondTx?.resultingStatus).toBe("advance");

    unmount();
  });

  it("reconciles with confirmed state on DB success, rolls back on failure, and blocks duplicate in-flight submissions", async () => {
    const emptyInitialState: LedgerBootstrapState = {
      verifiedRecords: [],
      stagedRecords: [],
      recalculationPending: false,
      pendingFromDate: null,
      pendingEditedIds: [],
      auditEvents: [],
      settings: DEFAULT_APP_SETTINGS,
    };

    const originalFetch = globalThis.fetch;
    let resolvePendingPost: ((value: Response) => void) | null = null;
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/ledger" && init?.method === "POST") {
        return new Promise<Response>((resolve) => {
          resolvePendingPost = resolve;
        });
      }
      return Promise.resolve(
        new Response(JSON.stringify(emptyInitialState), { status: 200 })
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const { getApi, unmount } = mountLedgerProvider(emptyInitialState);

    // 1. Trigger first addTransaction -> goes in-flight
    act(() => {
      getApi().addTransaction({
        date: "2026-12-01",
        description: "First write",
        paidPaise: 500_000,
        billedPaise: 0,
      });
    });
    expect(getApi().isSyncing).toBe(true);

    // 2. Duplicate rapid submission while in-flight is ignored
    act(() => {
      getApi().addTransaction({
        date: "2026-12-01",
        description: "Duplicate write",
        paidPaise: 500_000,
        billedPaise: 0,
      });
    });

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 3. Simulate DB failure (HTTP 500) -> rolls back to confirmed empty state & sets syncError
    await act(async () => {
      resolvePendingPost!(
        new Response(JSON.stringify({ error: "SQLite disk full" }), {
          status: 500,
        })
      );
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(getApi().isSyncing).toBe(false);
    expect(getApi().syncError).toBe("SQLite disk full");
    expect(getApi().verifiedRecords).toHaveLength(0);
    expect(getApi().verifiedLedger.summary.outstandingPayablePaise).toBe(0);

    // 4. Subsequent successful DB write clears syncError and applies confirmed state
    const confirmedAfterAdd: LedgerBootstrapState = {
      ...emptyInitialState,
      verifiedRecords: [
        {
          id: "tx-1-confirmed",
          sequence: 1,
          date: "2026-12-01",
          description: "Confirmed write",
          billedPaise: 0,
          paidPaise: 500_000,
        },
      ],
      stagedRecords: [
        {
          id: "tx-1-confirmed",
          sequence: 1,
          date: "2026-12-01",
          description: "Confirmed write",
          billedPaise: 0,
          paidPaise: 500_000,
        },
      ],
    };
    fetchMock.mockImplementationOnce(() =>
      Promise.resolve(
        new Response(JSON.stringify({ state: confirmedAfterAdd }), {
          status: 200,
        })
      )
    );

    await act(async () => {
      getApi().addTransaction({
        date: "2026-12-01",
        description: "Confirmed write",
        paidPaise: 500_000,
        billedPaise: 0,
      });
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(getApi().syncError).toBeNull();
    expect(getApi().isSyncing).toBe(false);
    expect(getApi().verifiedRecords[0]?.id).toBe("tx-1-confirmed");
    expect(getApi().verifiedLedger.summary.outstandingPayablePaise).toBe(
      500_000
    );

    globalThis.fetch = originalFetch;
    unmount();
  });
});
