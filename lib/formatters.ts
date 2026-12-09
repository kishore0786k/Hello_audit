import type { DateFormatOption } from "@/types/settings";

export function isValidISODate(isoDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;

  const [yearStr, monthStr, dayStr] = isoDate.split("-");
  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);

  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

export function formatDisplayDate(
  isoDate: string,
  dateFormat: DateFormatOption = "DD MMM YYYY"
): string {
  if (!isValidISODate(isoDate)) return isoDate;

  if (dateFormat === "YYYY-MM-DD") {
    return isoDate;
  }

  const [yearStr, monthStr, dayStr] = isoDate.split("-");

  if (dateFormat === "DD-MM-YYYY") {
    return `${dayStr}-${monthStr}-${yearStr}`;
  }

  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const day = Number.parseInt(dayStr, 10);

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(utcDate);
}

export function getTodayISODate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatInvoiceReference(reference?: string): string {
  const trimmed = reference?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "—";
}

export function formatDescription(description?: string): string {
  const trimmed = description?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "—";
}
