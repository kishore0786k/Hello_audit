import { NextResponse } from "next/server";
import { assertLocalOnlyMutationRequest } from "@/lib/local-guard";
import {
  addTransactionRepo,
  getLedgerBootstrapState,
  restoreTransactionRepo,
  softDeleteTransactionRepo,
  updateTransactionRepo,
} from "@/lib/ledger-repository";
import type { InvoiceAttachment } from "@/types/ledger";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(getLedgerBootstrapState());
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load ledger state.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const blocked = assertLocalOnlyMutationRequest(request, {
    requireJson: true,
  });
  if (blocked) return blocked;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = body.action;

    switch (action) {
      case "add": {
        const entry = body.entry as {
          date: string;
          description: string;
          invoiceReference?: string;
          billedPaise: number;
          paidPaise: number;
          attachments?: InvoiceAttachment[];
        };
        const state = addTransactionRepo(entry);
        return NextResponse.json({ state });
      }
      case "update": {
        const id = body.id as string;
        const payload = body.payload as {
          date: string;
          description: string;
          invoiceReference?: string;
          billedPaise: number;
          paidPaise: number;
          attachments?: InvoiceAttachment[];
        };
        const result = updateTransactionRepo(id, payload);
        return NextResponse.json(result);
      }
      case "softDelete": {
        const id = body.id as string;
        const state = softDeleteTransactionRepo(id);
        return NextResponse.json({ state });
      }
      case "restore": {
        const id = body.id as string;
        const result = restoreTransactionRepo(id);
        return NextResponse.json(result);
      }
      default:
        return NextResponse.json(
          { error: "Unsupported ledger action." },
          { status: 400 }
        );
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Ledger operation failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
