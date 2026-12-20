# Supplier Ledger — Supplier Transaction Audit Tracker

A lightweight, private, single-user frontend web application built with Next.js App Router for a distributor to track and audit financial transactions with a single supplier.

> **Current storage modes:** Authenticated Supabase PostgreSQL for cloud use and persistent SQLite for local/offline use. The selected provider is controlled by Supabase configuration and `SUPPLIER_LEDGER_STORAGE`; automatic offline-to-cloud reconciliation is not implemented.

---

## 1. Project Overview

### What it is
**Supplier Ledger** is a dedicated transaction ledger and audit tracker focused on the financial position between one distributor and one supplier (**Spider**).

### Why it exists & who uses it
The distributor already uses a separate operational system for regular business workflows (inventory, invoicing, general accounting). This private tool exists solely to audit and reconcile bills, payments, invoice references, invoice image evidence, and the resulting outstanding payable balance with **Spider**. The supplier does not have access to this application.

### Scope
**Included in Phases 1–4:**
- **Dashboard (`/`):** Financial summary (`Outstanding Payable`, `Total Billed`, `Total Paid`), quick transaction entry (`Payment only`, `Billing only`, `Payment & Billing`), and recent transactions overview.
- **Transactions (`/transactions`):** Full active transaction register with summary metrics, search (description and invoice references), combined filtering (date range, transaction type, status), modal-based add/edit workflows, historical `Balance Pending` recalculation confirmation flow, and soft-delete with confirmation.
- **History (`/history`):**
  - **Activity History:** Chronological audit log (newest first) with expandable field-level change diffs, search, activity-type filtering, and date-range validation.
  - **Recycle Bin:** Soft-deleted transaction register with search/filters and a two-mode restore workflow (**Include in Balance** vs. **Restore for Reference Only**).
- **Settings (`/settings`):** Centralized configuration for General preferences (display date format, fixed `Asia/Kolkata (IST)` time zone, fixed `INR ₹` currency), editable Supplier & Business information, Appearance (selectable **Light** and **Dark** themes), Data & Backups roadmap, Export roadmap, and About metadata.
- **Cross-Route Shared State:** Lightweight in-memory React Context (`LedgerProvider`) so Dashboard, Transactions, History, Settings, and the shared navigation shell observe the same mock state during client-side navigation.

**Explicitly Out of Scope (Not Implemented):**
- Full ERP, inventory management, or general accounting features.
- Multi-user access, supplier portal, authentication, or authorization.
- Backend services, database persistence, `localStorage`/`IndexedDB` persistence, or production deployment.
- Google Drive authentication/integration, actual backup generation or restoration, and PDF/Excel file generation.
- Currency conversion or multi-currency support.

---

## 2. Technology Stack

| Package | Version | Responsibility |
| --- | --- | --- |
| **Next.js** (`next`) | `^16.5.0` | App Router, file-based routing, Server Components by default, and production bundling. |
| **React** (`react`, `react-dom`) | `^19.3.1` | Component rendering and shared in-memory Context state across all routes. |
| **TypeScript** (`typescript`) | `^5.9.3` | Strict static typing across financial utilities, audit types, settings, and UI components. |
| **Tailwind CSS** (`tailwindcss`, `@tailwindcss/postcss`) | `^4.3.5` | Utility-first styling, responsive layout breakpoints, and clean light-theme tokens. |
| **Lucide React** (`lucide-react`) | `^1.88.0` | Lightweight, tree-shakeable SVG icons for navigation, modals, table actions, and status cues. |
| **ESLint** (`eslint`, `eslint-config-next`) | `^9.39.5` / `^16.5.0` | Code quality and Next.js/React/TypeScript linting rules. |

Browser-native `Intl.NumberFormat` (`en-IN`) and `Intl.DateTimeFormat` (`en-IN`) are used for Indian Rupee and date/time formatting.

---

## 3. Project Structure

```text
├── app/
│   ├── globals.css                 # Tailwind CSS v4 entry, font tokens, tabular-nums utility
│   ├── layout.tsx                  # Root Server Component wrapping LedgerProvider and AppShell
│   ├── page.tsx                    # Dashboard route (/)
│   ├── transactions/page.tsx       # Transactions register route (/transactions)
│   ├── history/page.tsx            # History & Audit Trail route (/history)
│   └── settings/page.tsx           # Settings route (/settings) passing package version
├── components/
│   ├── attachments/
│   │   ├── AttachmentViewerModal.tsx # Reusable invoice image preview modal with thumbnail switcher
│   │   └── InvoiceAttachmentField.tsx# Shared upload, validation, thumbnail preview & remove control
│   ├── dashboard/
│   │   ├── DashboardView.tsx       # Connected to LedgerProvider for synced Dashboard state
│   │   ├── FinancialSummary.tsx    # 3 summary cards (Outstanding Payable, Total Billed, Total Paid)
│   │   ├── QuickTransactionForm.tsx# Validated quick entry form with live read-only balance preview
│   │   └── RecentTransactions.tsx  # Desktop table & mobile card list for recent ledger rows
│   ├── history/
│   │   ├── ActivityHistoryPanel.tsx# Audit event log, search/filters, expandable field diffs
│   │   ├── HistoryView.tsx         # Tabbed History view, pending recalculation banner & restore modal
│   │   ├── RecycleBinPanel.tsx     # Soft-deleted & reference-only records with search/filters
│   │   └── RestoreTransactionModal.tsx # Explicit two-mode restore confirmation dialog
│   ├── layout/
│   │   ├── AppShell.tsx            # Responsive desktop sidebar + mobile navigation drawer shell
│   │   ├── NavigationItem.tsx      # Active-aware App Router nav link
│   │   ├── PageHeader.tsx          # Consistent page header showing breadcrumb/supplier, heading, actions
│   │   └── Sidebar.tsx             # Sidebar branding, live tracked supplier card, and nav links
│   ├── providers/
│   │   └── LedgerProvider.tsx      # Shared in-memory React Context for ledger, audit & settings
│   ├── settings/
│   │   ├── AboutSettingsSection.tsx      # App name, version, prototype status & tech stack
│   │   ├── AppearanceSettingsSection.tsx # Selectable Light & Dark theme switcher
│   │   ├── DataBackupsSection.tsx        # Storage status & planned Google Drive backup/restore UI
│   │   ├── ExportSettingsSection.tsx     # Planned PDF & Excel export options (disabled/unimplemented)
│   │   ├── GeneralSettingsSection.tsx    # Editable date format; fixed IST time zone & INR currency
│   │   ├── SettingsView.tsx              # Section navigation & active panel router
│   │   └── SupplierBusinessSection.tsx   # Editable supplier & optional business details
│   ├── transactions/
│   │   ├── DeleteTransactionModal.tsx # Soft-delete confirmation dialog
│   │   ├── TransactionFiltersBar.tsx  # Search and multi-criteria filter controls
│   │   ├── TransactionFormModal.tsx   # Reusable Add/Edit modal with validation & live preview
│   │   ├── TransactionRegister.tsx    # Responsive 8-column desktop table & mobile card register
│   │   ├── TransactionsSummary.tsx    # 4 compact KPI cards (verified vs. pending-safe display)
│   │   └── TransactionsView.tsx       # Connected to LedgerProvider for register & edit state
│   └── ui/
│       ├── Button.tsx              # Reusable button variants and sizes
│       ├── Card.tsx                # Shared card surface, header, title, description, content
│       ├── FormField.tsx           # Form label, required marker, hint, and error container
│       ├── Input.tsx               # Text/date/currency-prefixed input with error & disabled states
│       ├── Modal.tsx               # Accessible dialog overlay with Escape/backdrop dismissal
│       ├── Select.tsx              # Styled select dropdown matching Input design tokens
│       ├── StatusBadge.tsx         # Semantic status badges (payable, settled, advance, pending, planned)
│       └── SummaryCard.tsx         # KPI summary card with prominent/default visual hierarchy
├── constants/
│   └── ledger.ts                   # App name, default settings, nav config, mock transactions & audit events
├── lib/
│   ├── attachments.ts              # Attachment format/size validation, file size formatter, object URLs
│   ├── audit.ts                    # Audit diff builder, event sorting, filtering, IST timestamp formatting
│   ├── finance.ts                  # Integer paise math, chronological recalculation, filters, INR formatting
│   └── formatters.ts               # Display date formatting (configurable format), ISO calendar validation
├── types/
│   ├── audit.ts                    # AuditEvent, AuditEventType, AuditFieldChange, AuditFilters
│   ├── ledger.ts                   # TransactionRecordInput, InclusionStatus, LedgerSummary, filters
│   └── settings.ts                 # AppSettings, GeneralSettings, SupplierSettings, BusinessSettings
├── eslint.config.mjs               # ESLint flat config using Next.js core-web-vitals & TypeScript
├── next.config.ts                  # Next.js configuration
├── package.json                    # Project scripts, version, and dependencies
├── postcss.config.mjs              # PostCSS plugin config for Tailwind CSS v4
└── tsconfig.json                   # Strict TypeScript compiler configuration
```

---

## 4. Settings Model & Behavior (`types/settings.ts` & `/settings`)

Settings are stored separately from financial transaction records inside `LedgerProvider` (`DEFAULT_APP_SETTINGS` in `constants/ledger.ts`):
- **General Preferences (`GeneralSettings`):**
  - **Date Format:** Configurable between `DD MMM YYYY` (`05 Dec 2026`), `DD-MM-YYYY` (`05-12-2026`), and `YYYY-MM-DD` (`2026-12-05`). Reflected across Dashboard, Transactions, and History displays without mutating stored ISO dates.
  - **Time Zone:** Fixed to `Asia/Kolkata (IST)` for consistent audit timestamps.
  - **Currency:** Fixed to `Indian Rupee (INR ₹)` to prevent historical ledger misrepresentation.
- **Supplier & Business (`SupplierSettings` & `BusinessSettings`):**
  - Editable supplier/company name (initially `Spider`), supplier reference (`SUP-01`), optional contact person, phone number, email, and address, plus optional distributor business details.
  - Validation checks required supplier name/code and email formatting when provided.
  - Saving updates the shared `Sidebar`, mobile header, and `PageHeader` immediately without modifying historical transactions, balances, or audit events.
- **Appearance (`AppearanceSettings`):**
  - Supports **Light** (default) and **Dark** themes via Tailwind CSS v4 class-based dark mode (`@custom-variant dark`) controlled by `LedgerProvider` (`updateTheme`), applying immediately across all routes for the current session without altering financial or audit data.

---

## 5. Invoice Image Attachments, Audit Trail & Financial Rules

- **Supplier Invoice Attachments (`types/ledger.ts`, `lib/attachments.ts`, `components/attachments/`):**
  - Transactions support one or more attached invoice images (`InvoiceAttachment`) via the shared `InvoiceAttachmentField` in both Dashboard Quick Entry and Transactions Add/Edit modals, viewable via `AttachmentViewerModal` from Transactions and History.
  - **Supported Formats & Validation:** Allows `JPEG`, `PNG`, and `WebP` images up to a configurable `10 MB` per-image limit (`MAX_ATTACHMENT_SIZE_BYTES`), rejecting empty/invalid files, unsupported formats, and oversized files with inline feedback.
  - **Audit Events:** Adding or removing an invoice image appends `invoice_attachment_added` or `invoice_attachment_removed` events recording `transactionId`, `attachmentId`, `attachmentFilename`, and `timestamp` without duplicating binary image data in audit records.
  - **Financial Integrity:** Attachments are supporting evidence only; they never alter billed/paid amounts, outstanding payable, chronological ordering, or `Balance Pending` recalculation state, and remain preserved across soft-deletion and restoration.
- **Core Formula:** $\text{Outstanding Payable} = \text{Previous Outstanding Payable} + \text{Billed Amount} - \text{Paid Amount}$ (initial `₹0.00`, integer paise internally).
- **Inclusion Rule:** `recalculateLedger` includes only records where `!record.deletedAt && record.inclusionStatus !== "excluded_reference"`.
- **Restore Modes:**
  - **Option A — Restore and Include in Balance:** Restores to active ledger and triggers `Balance Pending` if historical recalculation is required.
  - **Option B — Restore for Reference Only:** Restores with `Excluded from Balance` status without changing active totals.

---

## 6. Known Limitations

- **Temporary In-Memory State Only:** All transactions, invoice image attachments (`URL.createObjectURL` object URLs), audit events, and settings live in React memory (`LedgerProvider`). A full browser reload loses uploaded image data and resets everything to mock defaults.
- **No Persistence, Backups, or Exports:** No backend, database, cloud storage, Google Drive connection, `localStorage`/`IndexedDB`, PDF/Excel export, or authentication are implemented.

---

## 7. Development Instructions

```bash
npm install
npm run dev
```

Open `http://localhost:3000` (`/`), `/transactions`, `/history`, or `/settings`.

### Production build & quality checks
```bash
npm run typecheck
npm run lint
npm run build
npm run start
```

### Windows installer release

`npm run dist:win` builds the x64 NSIS installer at `release/Supplier Ledger Setup.exe` using the Electron Builder configuration in `package.json`. The ignored `release/` output is not committed to the source repository.

Push a tag matching the package version (for example, `v0.1.0` when `package.json` is `0.1.0`) to run `.github/workflows/windows-release.yml`. Set the public `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` as GitHub repository variables so the desktop app is built with its authenticated cloud configuration; do not add `SUPABASE_SECRET_KEY` to the desktop build. The workflow builds and attaches the installer to a **draft** GitHub Release so an owner can verify and publish it. After that release is published, the website discovers the version-matched installer automatically. `ELECTRON_DOWNLOAD_URL` can optionally provide an explicit versioned installer URL. The web download button calls the Supplier Ledger site, which streams the installer directly to the browser; visitors do not open a GitHub page. The button stays unavailable until a published release contains the installer asset.

---

## 8. Future Development (Planned, Not Implemented)

- Backend services and persistent database storage.
- Single-user private authentication.
- Google Drive backup & two-mode restore integration.
- PDF and Excel ledger export generation.
- Optional Dark theme support.
