import { describe, expect, it } from "vitest";
import { assertLocalOnlyMutationRequest } from "@/lib/local-guard";

function makeRequest(headers: Record<string, string>) {
  return new Request("http://127.0.0.1:3000/api/ledger", {
    method: "POST",
    headers,
  });
}

describe("assertLocalOnlyMutationRequest", () => {
  it("allows valid loopback Host, Origin, same-origin, and JSON Content-Type", () => {
    const res1 = assertLocalOnlyMutationRequest(
      makeRequest({
        host: "127.0.0.1:3000",
        origin: "http://127.0.0.1:3000",
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      }),
      { requireJson: true }
    );
    expect(res1).toBeNull();

    const res2 = assertLocalOnlyMutationRequest(
      makeRequest({
        host: "localhost:3001",
        origin: "http://localhost:3001",
        "content-type": "application/json",
      }),
      { requireJson: true }
    );
    expect(res2).toBeNull();
  });

  it("rejects LAN/external Host headers", () => {
    const res = assertLocalOnlyMutationRequest(
      makeRequest({
        host: "192.168.1.50:3000",
        origin: "http://127.0.0.1:3000",
        "content-type": "application/json",
      }),
      { requireJson: true }
    );
    expect(res?.status).toBe(403);
  });

  it("rejects missing, null, or external Origin/Referer and cross-site Sec-Fetch-Site", () => {
    expect(
      assertLocalOnlyMutationRequest(
        makeRequest({
          host: "127.0.0.1:3000",
          "content-type": "application/json",
        }),
        { requireJson: true }
      )?.status
    ).toBe(403);

    expect(
      assertLocalOnlyMutationRequest(
        makeRequest({
          host: "127.0.0.1:3000",
          origin: "null",
          "content-type": "application/json",
        }),
        { requireJson: true }
      )?.status
    ).toBe(403);

    expect(
      assertLocalOnlyMutationRequest(
        makeRequest({
          host: "127.0.0.1:3000",
          origin: "https://evil.example",
          "content-type": "application/json",
        }),
        { requireJson: true }
      )?.status
    ).toBe(403);

    expect(
      assertLocalOnlyMutationRequest(
        makeRequest({
          host: "127.0.0.1:3000",
          origin: "http://127.0.0.1:3000",
          "sec-fetch-site": "cross-site",
          "content-type": "application/json",
        }),
        { requireJson: true }
      )?.status
    ).toBe(403);
  });

  it("rejects non-JSON Content-Type when requireJson is true", () => {
    const res = assertLocalOnlyMutationRequest(
      makeRequest({
        host: "127.0.0.1:3000",
        origin: "http://127.0.0.1:3000",
        "content-type": "application/x-www-form-urlencoded",
      }),
      { requireJson: true }
    );
    expect(res?.status).toBe(415);
  });
});
