import { expect, test } from "@playwright/test";

test.describe.serial("Supplier Ledger E2E journey", () => {
  test("starts clean, adds transactions, calculates dashboard balances, and persists across reload", async ({
    page,
  }) => {
    await page.goto("/");

    const hero = page.getByLabel("Financial overview");
    await expect(hero).toContainText("Supplier Credit Balance");
    await expect(hero).toContainText("Settled");
    await expect(hero).toContainText("₹0.00");

    // 1. Add a payment-only transaction (+₹10,000.00 -> Supplier Credit)
    await page.locator("#tx-date").fill("2026-12-01");
    await page.locator("#tx-description").fill("Advance payment");
    await page.locator("#tx-invoice").fill("INV-101");
    await page.locator("#tx-paid").fill("10000");
    await page.locator("#tx-billed").fill("0");
    await page.getByRole("button", { name: "Add Entry to Ledger" }).click();

    await expect(hero).toContainText("₹10,000.00");
    await expect(hero).toContainText("Supplier Credit");

    // 2. Add a billing-only transaction (-₹12,500.00 -> -₹2,500.00 Payable to Supplier)
    await page.locator("#tx-date").fill("2026-12-02");
    await page.locator("#tx-description").fill("Hardware invoice");
    await page.locator("#tx-invoice").fill("INV-102");
    await page.locator("#tx-paid").fill("0");
    await page.locator("#tx-billed").fill("12500");
    await page.getByRole("button", { name: "Add Entry to Ledger" }).click();

    await expect(hero).toContainText("-₹2,500.00");
    await expect(hero).toContainText("Payable to Supplier");
    await expect(hero).toContainText("Total Paid");
    await expect(hero).toContainText("Total Billed");
    await expect(hero).toContainText("₹12,500.00");

    // 3. Reload browser and verify SQLite persistence
    await page.reload();
    await expect(hero).toContainText("-₹2,500.00");
    await expect(hero).toContainText("Payable to Supplier");
    const recentTable = page.getByRole("table");
    await expect(recentTable.getByText("Advance payment")).toBeVisible();
    await expect(recentTable.getByText("Hardware invoice")).toBeVisible();
  });

  test("edits a transaction and recalculates running balances across reload", async ({
    page,
  }) => {
    await page.goto("/transactions");

    const table = page.getByRole("table");
    await expect(table.getByText("Advance payment")).toBeVisible();
    await table.getByRole("button", { name: "Edit Advance payment" }).click();

    // Increase paid amount from ₹10,000 to ₹15,000 => net balance becomes +₹2,500.00
    await page.locator("#modal-tx-paid").fill("15000");
    await page.getByRole("button", { name: "Save Changes" }).click();

    const summary = page.getByLabel("Ledger summary");
    await expect(summary).toContainText("₹2,500.00");
    await expect(summary).toContainText("Supplier Credit");

    await page.reload();
    await expect(summary).toContainText("₹2,500.00");
    await expect(summary).toContainText("Supplier Credit");
  });

  test("deletes and restores a transaction while updating balances and persisting", async ({
    page,
  }) => {
    await page.goto("/transactions");

    // Soft-delete Hardware invoice (₹12,500 billed) => balance becomes ₹15,000.00
    const table = page.getByRole("table");
    await table.getByRole("button", { name: "Delete Hardware invoice" }).click();
    await page.getByRole("button", { name: "Mark as Deleted" }).click();

    const summary = page.getByLabel("Ledger summary");
    await expect(summary).toContainText("₹15,000.00");
    await expect(summary).toContainText("Supplier Credit");

    // Restore from History -> Recycle Bin
    await page.goto("/history");
    await page.getByRole("tab", { name: /Recycle Bin/i }).click();
    await expect(table.getByText("Hardware invoice")).toBeVisible();
    await table.getByRole("button", { name: "Restore" }).first().click();
    await page.getByRole("button", { name: "Restore Transaction" }).click();

    await expect(
      page.getByText("Transaction restored from Recycle Bin and balances recalculated.")
    ).toBeVisible();

    // Verify restored balance on Dashboard after reload
    await page.goto("/");
    await page.reload();
    const hero = page.getByLabel("Financial overview");
    await expect(hero).toContainText("₹2,500.00");
    await expect(hero).toContainText("Supplier Credit");
  });

  test("exports CSV from active database and enables Google Drive access button on web", async ({
    page,
  }) => {
    await page.goto("/settings");

    const txExportRes = await page.request.get("/api/exports/transactions");
    expect(txExportRes.status()).toBe(200);
    const txCsv = await txExportRes.text();
    expect(txCsv).toContain("Advance payment");
    expect(txCsv).toContain("Hardware invoice");

    const auditExportRes = await page.request.get("/api/exports/audit");
    expect(auditExportRes.status()).toBe(200);
    const auditCsv = await auditExportRes.text();
    expect(auditCsv).toContain("Advance payment");

    await page.getByRole("button", { name: /Data & Backups/i }).click();
    const driveBtn = page.getByRole("button", {
      name: /Add Google Drive account/i,
    });
    await expect(driveBtn).toBeVisible();
    await expect(driveBtn).toBeEnabled();
  });
});
