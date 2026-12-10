import { NextResponse } from "next/server";
import { authorizeApiRequest } from "@/lib/api-auth";
import {
  addTransactionRepo,
  getLedgerBootstrapState,
  restoreTransactionRepo,
  softDeleteTransactionRepo,
  updateTransactionRepo,
} from "@/lib/ledger-repository";
import {
  addCloudTransaction,
  getCloudLedgerBootstrapState,
  restoreCloudTransaction,
  softDeleteCloudTransaction,
  updateCloudTransaction,
} from "@/lib/supabase-repository";
import type { InvoiceAttachment } from "@/types/ledger";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await authorizeApiRequest(request, { isMutation: false });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    if (auth.context.mode === "cloud") {
      const state = await getCloudLedgerBootstrapState(
        auth.context.supabase,
        auth.context.user.id
      );
      return NextResponse.json(state);
    }
    return NextResponse.json(getLedgerBootstrapState());
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load ledger state.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeApiRequest(request, {
    isMutation: true,
    requireJson: true,
  });
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = body.action;

    if (auth.context.mode === "cloud") {
      const { supabase, user } = auth.context;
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
          const state = await addCloudTransaction(supabase, user.id, entry);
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
          const result = await updateCloudTransaction(
            supabase,
            user.id,
            id,
            payload
          );
          return NextResponse.json(result);
        }
        case "softDelete": {
          const id = body.id as string;
          const state = await softDeleteCloudTransaction(supabase, user.id, id);
          return NextResponse.json({ state });
        }
        case "restore": {
          const id = body.id as string;
          const result = await restoreCloudTransaction(supabase, user.id, id);
          return NextResponse.json(result);
        }
        default:
          return NextResponse.json(
            { error: "Unsupported ledger action." },
            { status: 400 }
          );
      }
    }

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
