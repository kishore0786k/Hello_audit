// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "@/components/layout/Sidebar";
import { LedgerProvider } from "@/components/providers/LedgerProvider";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

async function mountSidebar(): Promise<HTMLDivElement> {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);

  await act(async () => {
    root!.render(
      <LedgerProvider>
        <Sidebar />
      </LedgerProvider>
    );
  });

  return container;
}

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
  }
  root = null;
  container?.remove();
  container = null;
  delete window.supplierLedger;
});

describe("sidebar platform navigation", () => {
  it("keeps the Windows download link available in a browser", async () => {
    delete window.supplierLedger;
    const sidebar = await mountSidebar();

    expect(sidebar.querySelector('a[href="/download"]')).not.toBeNull();
    expect(sidebar.textContent).not.toContain("Frontend Prototype");
    expect(sidebar.textContent).not.toContain("Changes reset on page reload");
  });

  it("hides the Windows download link when the Electron preload bridge exists", async () => {
    Object.defineProperty(window, "supplierLedger", {
      configurable: true,
      value: {},
    });
    const sidebar = await mountSidebar();

    expect(sidebar.querySelector('a[href="/download"]')).toBeNull();
  });
});
