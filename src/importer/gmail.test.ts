import { describe, expect, it, jest } from "@jest/globals";

import {
  decodeBody,
  fetchReceiptEmails,
  GmailError,
  messageText,
} from "./gmail";

/** UTF-8 → base64url, as Gmail sends bodies. */
const b64url = (s: string) =>
  btoa(
    encodeURIComponent(s).replace(/%([0-9A-F]{2})/g, (_, h: string) =>
      String.fromCharCode(parseInt(h, 16)),
    ),
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

function message(id: string, html: string) {
  return {
    id,
    internalDate: String(Date.UTC(2026, 11, 14, 12)),
    payload: {
      mimeType: "multipart/alternative",
      headers: [
        { name: "From", value: "Apple <no_reply@email.apple.com>" },
        { name: "Subject", value: "Your receipt from Apple." },
      ],
      parts: [
        { mimeType: "text/plain", body: { data: b64url("plain version") } },
        { mimeType: "text/html", body: { data: b64url(html) } },
      ],
    },
  };
}

describe("decoding", () => {
  it("decodes base64url UTF-8 bodies", () => {
    expect(decodeBody(b64url("Total 12,99 € — ok? ¥ 😀"))).toBe(
      "Total 12,99 € — ok? ¥ 😀",
    );
  });

  it("prefers the HTML part, converted to text, and falls back to plain text", () => {
    expect(
      messageText(
        message("x", "<p>Spotify Premium (Monthly)</p><p>$11.99</p>").payload,
      ),
    ).toBe("Spotify Premium (Monthly)\n$11.99");
    expect(
      messageText({
        mimeType: "text/plain",
        body: { data: b64url("just text") },
      }),
    ).toBe("just text");
    expect(messageText(undefined)).toBe("");
  });
});

describe("fetchReceiptEmails", () => {
  it("searches, pages through results and downloads each email", async () => {
    const urls: string[] = [];
    const fetchFn = jest.fn(async (url: string, init: RequestInit) => {
      urls.push(url);
      expect((init.headers as Record<string, string>).Authorization).toBe(
        "Bearer tok",
      );
      if (url.includes("?q=")) {
        return url.includes("pageToken=p2")
          ? json({ messages: [{ id: "c" }] })
          : json({ messages: [{ id: "a" }, { id: "b" }], nextPageToken: "p2" });
      }
      const id = url.match(/messages\/(\w+)\?/)![1];
      return json(message(id, `<p>receipt ${id}</p>`));
    });
    const progress: [number, number][] = [];
    const emails = await fetchReceiptEmails("tok", {
      fetchFn,
      onProgress: (d, t) => progress.push([d, t]),
    });

    expect(
      emails.map((e) => [e.id, e.from, e.subject, e.date, e.text]),
    ).toEqual([
      [
        "a",
        "Apple <no_reply@email.apple.com>",
        "Your receipt from Apple.",
        "2026-12-14",
        "receipt a",
      ],
      [
        "b",
        "Apple <no_reply@email.apple.com>",
        "Your receipt from Apple.",
        "2026-12-14",
        "receipt b",
      ],
      [
        "c",
        "Apple <no_reply@email.apple.com>",
        "Your receipt from Apple.",
        "2026-12-14",
        "receipt c",
      ],
    ]);
    expect(decodeURIComponent(urls[0])).toContain(
      "from:no_reply@email.apple.com",
    );
    expect(urls.filter((u) => u.includes("format=full"))).toHaveLength(3);
    expect(progress[0]).toEqual([0, 3]);
    expect(progress[progress.length - 1]).toEqual([3, 3]);
  });

  it("handles an empty inbox", async () => {
    const emails = await fetchReceiptEmails("tok", {
      fetchFn: async () => json({ resultSizeEstimate: 0 }),
    });
    expect(emails).toEqual([]);
  });

  it("explains an expired token or a missing permission", async () => {
    await expect(
      fetchReceiptEmails("tok", { fetchFn: async () => json({}, 401) }),
    ).rejects.toThrow("connect Gmail again");
    const err = await fetchReceiptEmails("tok", {
      fetchFn: async () => json({}, 403),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(GmailError);
    expect(err.status).toBe(403);
  });
});
