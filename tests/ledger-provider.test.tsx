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

describe("LedgerProvider simplified ledger operations", () => {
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

    expect(getApi().ledger.summary).toEqual({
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

  it("recalculates balances immediately on edit and records audit history", () => {
    const { getApi, unmount } = mountLedgerProvider();
    seedLedgerEntries(getApi);

    const initialPayable = getApi().ledger.summary.outstandingPayablePaise;
    const earliestTx = getApi().ledger.transactionsNewestFirst.at(-1)!;

    act(() => {
      getApi().updateTransaction(earliestTx.id, {
        date: earliestTx.date,
        description: earliestTx.description,
        invoiceReference: earliestTx.invoiceReference,
        billedPaise: earliestTx.billedPaise + 100_000,
        paidPaise: earliestTx.paidPaise,
      });
    });

    expect(getApi().ledger.summary.outstandingPayablePaise).toBe(
      initialPayable - 100_000
    );
    expect(getApi().auditEventsNewestFirst[0]?.eventType).toBe(
      "transaction_updated"
    );

    unmount();
  });

  it("soft-deletes and restores transactions while updating running balances", () => {
    const { getApi, unmount } = mountLedgerProvider();
    seedLedgerEntries(getApi);

    const initialBalance = getApi().ledger.summary.outstandingPayablePaise;
    const earliestTx = getApi().ledger.transactionsNewestFirst.at(-1)!;
    const secondTx = getApi().ledger.transactionsNewestFirst[0]!;

    act(() => {
      getApi().softDeleteTransaction(earliestTx.id);
    });

    expect(getApi().deletedRecords).toHaveLength(1);
    expect(getApi().ledger.summary.outstandingPayablePaise).toBe(
      initialBalance + earliestTx.billedPaise
    );

    const updatedSecondTx = getApi().ledger.transactionsNewestFirst.find(
      (t) => t.id === secondTx.id
    );
    expect(updatedSecondTx?.previousOutstandingPaise).toBe(0);
    expect(updatedSecondTx?.resultingOutstandingPaise).toBe(5_000_000);
    expect(updatedSecondTx?.resultingStatus).toBe("advance");

    act(() => {
      getApi().restoreTransaction(earliestTx.id);
    });

    expect(getApi().deletedRecords).toHaveLength(0);
    expect(getApi().ledger.summary.outstandingPayablePaise).toBe(
      initialBalance
    );

    unmount();
  });

  it("reconciles with confirmed state on DB success, rolls back on failure, and queues sequential writes", async () => {
    const emptyInitialState: LedgerBootstrapState = {
      records: [],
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

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 2. Simulate DB failure (HTTP 500) -> rolls back to confirmed empty state & sets syncError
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
    expect(getApi().records).toHaveLength(0);
    expect(getApi().ledger.summary.outstandingPayablePaise).toBe(0);

    // 3. Subsequent successful DB write clears syncError and applies confirmed state
    const confirmedAfterAdd: LedgerBootstrapState = {
      ...emptyInitialState,
      records: [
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
    expect(getApi().records[0]?.id).toBe("tx-1-confirmed");
    expect(getApi().ledger.summary.outstandingPayablePaise).toBe(500_000);

    globalThis.fetch = originalFetch;
    unmount();
  });
});
