import { describe, expect, it } from "@jest/globals";

import {
  htmlToText,
  mergeFindings,
  parseAppleReceipt,
  parseCycle,
  parseGooglePlayReceipt,
  parseLooseDate,
  parseMoney,
  parseReceipt,
  parseServiceReceipt,
  receiptQuery,
  type ReceiptEmail,
} from "./receipts";
import type { Subscription } from "../lib/types";

// Sample receipts in the layouts these senders use. Names, ids and amounts are made up.
const APPLE_NEW = `Receipt
Apple Account: someone@example.com
Billed To
Visa .... 1234
Date
14 December 2026
Order ID
MXYZ123ABC
App Store
Spotify: Music and Podcasts
Spotify Premium (Monthly)
Renews 14 January 2027
$11.99
Duolingo: Language Lessons
Super (Yearly)
Renews 2 December 2027
$83.99
Subtotal $95.98
Tax $0.00
Total $95.98`;

const APPLE_OLD_HTML = `<html><head><style>td{}</style></head><body><table>
<tr><td>APPLE ID</td><td>someone@example.com</td></tr>
<tr><td>DATE</td><td>Nov 3, 2026</td></tr>
<tr><td><b>YouTube: Watch, Listen, Stream</b><br>YouTube Premium (1 Month)<br>Renews Dec 3, 2026<br>Report a Problem</td><td>$13.99</td></tr>
<tr><td>TOTAL</td><td>$13.99</td></tr>
</table></body></html>`;

const GOOGLE_PLAY = `Thank you.
You've made a purchase from Google Play.
Order number: GPA.1234-5678-9012-34567
Order date: Dec 1, 2026 10:22:13 AM GMT
Item Price
Headspace Plus (Headspace: Sleep & Meditation) €12,99/month
Auto-renewing subscription
Total: €12,99/month`;

const NETFLIX = `Hi there,
Your Netflix membership has been renewed.
Plan: Standard
Amount charged: $15.49
Next billing date: January 9, 2027`;

const email = (partial: Partial<ReceiptEmail>): ReceiptEmail => ({
  id: "m1",
  from: "",
  subject: "",
  date: "2026-12-14",
  text: "",
  ...partial,
});

describe("text helpers", () => {
  it("turns receipt HTML into one line per block", () => {
    const text = htmlToText(APPLE_OLD_HTML);
    expect(text).not.toMatch(/td\{\}|<|>/);
    expect(text.split("\n")).toEqual(
      expect.arrayContaining([
        "YouTube Premium (1 Month)",
        "Renews Dec 3, 2026",
        "$13.99",
      ]),
    );
    expect(htmlToText("Fish &amp; chips&nbsp;&#163;5 &euro;")).toBe(
      "Fish & chips £5 €",
    );
  });

  it("reads dates in the usual receipt formats", () => {
    expect(parseLooseDate("Renews 14 January 2027")).toBe("2027-01-14");
    expect(parseLooseDate("Dec 3, 2026")).toBe("2026-12-03");
    expect(parseLooseDate("2027-02-28")).toBe("2027-02-28");
    expect(parseLooseDate("02.03.2027")).toBe("2027-03-02");
    expect(parseLooseDate("31 February 2027")).toBeUndefined();
    expect(parseLooseDate("no date")).toBeUndefined();
  });

  it("reads money with symbols, codes and either decimal mark", () => {
    expect(parseMoney("$11.99", "USD")).toEqual({
      amountMinor: 1199,
      currency: "USD",
    });
    expect(parseMoney("$11.99", "CAD")).toEqual({
      amountMinor: 1199,
      currency: "CAD",
    });
    expect(parseMoney("$11.99", "EUR")).toEqual({
      amountMinor: 1199,
      currency: "USD",
    });
    expect(parseMoney("€12,99/month", "USD")).toEqual({
      amountMinor: 1299,
      currency: "EUR",
    });
    expect(parseMoney("12,99 €", "USD")).toEqual({
      amountMinor: 1299,
      currency: "EUR",
    });
    expect(parseMoney("Total £1,299.00", "USD")).toEqual({
      amountMinor: 129900,
      currency: "GBP",
    });
    expect(parseMoney("¥1,200", "USD")).toEqual({
      amountMinor: 1200,
      currency: "JPY",
    });
    expect(parseMoney("USD 4.99", "EUR")).toEqual({
      amountMinor: 499,
      currency: "USD",
    });
    expect(parseMoney("Order 12345", "USD")).toBeUndefined();
  });

  it("reads billing periods", () => {
    expect(parseCycle("(Monthly)")).toEqual({ unit: "month", count: 1 });
    expect(parseCycle("(1 Year)")).toEqual({ unit: "year", count: 1 });
    expect(parseCycle("(6 Months)")).toEqual({ unit: "month", count: 6 });
    expect(parseCycle("$13.99/month")).toEqual({ unit: "month", count: 1 });
    expect(parseCycle("Annual plan")).toEqual({ unit: "year", count: 1 });
    expect(parseCycle("every 2 weeks")).toEqual({ unit: "week", count: 2 });
    expect(parseCycle("Thank you")).toBeUndefined();
  });

  it("searches only billing emails from known senders", () => {
    const q = receiptQuery();
    expect(q).toContain("from:no_reply@email.apple.com");
    expect(q).toContain("from:googleplay-noreply@google.com");
    expect(q).toContain("from:netflix.com");
    expect(q).toContain("newer_than:13m");
  });
});

describe("Apple receipts", () => {
  it("reads every subscription with its renewal date and price", () => {
    const found = parseAppleReceipt(
      email({ from: "Apple <no_reply@email.apple.com>", text: APPLE_NEW }),
      "USD",
    );
    expect(
      found.map(
        ({ name, serviceId, amountMinor, currency, cycle, renewsOn }) => ({
          name,
          serviceId,
          amountMinor,
          currency,
          cycle,
          renewsOn,
        }),
      ),
    ).toEqual([
      {
        name: "Spotify Premium",
        serviceId: "spotify",
        amountMinor: 1199,
        currency: "USD",
        cycle: { unit: "month", count: 1 },
        renewsOn: "2027-01-14",
      },
      {
        name: "Duolingo Super",
        serviceId: "duolingo",
        amountMinor: 8399,
        currency: "USD",
        cycle: { unit: "year", count: 1 },
        renewsOn: "2027-12-02",
      },
    ]);
  });

  it("reads the older HTML layout", () => {
    const found = parseReceipt(
      email({
        from: "no_reply@email.apple.com",
        text: htmlToText(APPLE_OLD_HTML),
        date: "2026-11-03",
      }),
      "USD",
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      name: "YouTube Premium",
      serviceId: "youtube-premium",
      amountMinor: 1399,
      renewsOn: "2026-12-03",
      source: "apple",
    });
  });

  it("ignores purchases that do not renew", () => {
    const text = "App Store\nSome Game\nGem Pack\n$4.99\nTotal $4.99";
    expect(parseAppleReceipt(email({ text }), "USD")).toEqual([]);
  });
});

describe("Google Play receipts", () => {
  it("reads the item, its app and its recurring price", () => {
    const found = parseGooglePlayReceipt(
      email({
        from: GOOGLE_PLAY_SENDER_FROM,
        text: GOOGLE_PLAY,
        date: "2026-12-01",
      }),
      "USD",
    );
    expect(found).toEqual([
      expect.objectContaining({
        name: "Headspace Plus",
        amountMinor: 1299,
        currency: "EUR",
        cycle: { unit: "month", count: 1 },
        chargedOn: "2026-12-01",
        source: "google-play",
      }),
    ]);
  });
});

const GOOGLE_PLAY_SENDER_FROM = "Google Play <googleplay-noreply@google.com>";

describe("service receipts", () => {
  it("takes the service from the sender and the price from the charge line", () => {
    const found = parseServiceReceipt(
      email({
        from: "Netflix <info@account.netflix.com>",
        subject: "Your membership has been renewed",
        text: NETFLIX,
        date: "2026-12-09",
      }),
      "USD",
    );
    expect(found).toEqual([
      expect.objectContaining({
        name: "Netflix",
        serviceId: "netflix",
        amountMinor: 1549,
        cycle: { unit: "month", count: 1 },
        source: "email",
      }),
    ]);
  });

  it("ignores senders it does not know and emails without a price", () => {
    expect(
      parseServiceReceipt(
        email({ from: "shop@example.com", text: "Total $5.00" }),
        "USD",
      ),
    ).toEqual([]);
    expect(
      parseServiceReceipt(
        email({ from: "no-reply@spotify.com", text: "Welcome to Premium!" }),
        "USD",
      ),
    ).toEqual([]);
  });
});

describe("mergeFindings", () => {
  const TODAY = "2026-12-17";
  const findings = [
    // Two Spotify receipts: the newest wins.
    ...parseAppleReceipt(
      email({ id: "a1", text: APPLE_NEW, date: "2026-12-14" }),
      "USD",
    ),
    ...parseAppleReceipt(
      email({
        id: "a0",
        text: APPLE_NEW.replace("$11.99", "$10.99").replace(
          "14 January 2027",
          "14 December 2026",
        ),
        date: "2026-11-14",
      }),
      "USD",
    ),
    // YouTube: last receipt in November said "renews 3 December", and nothing since.
    ...parseReceipt(
      email({
        id: "y",
        from: "no_reply@email.apple.com",
        text: htmlToText(APPLE_OLD_HTML),
        date: "2026-11-03",
      }),
      "USD",
    ),
    ...parseServiceReceipt(
      email({
        id: "n",
        from: "info@account.netflix.com",
        text: NETFLIX,
        date: "2026-12-09",
      }),
      "USD",
    ),
  ];
  const existing = [
    {
      id: "mine",
      name: "netflix",
      serviceId: undefined,
      status: "active",
    } as unknown as Subscription,
  ];

  it("offers one candidate per subscription from its newest receipt", () => {
    const c = mergeFindings(findings, existing, TODAY);
    expect(
      c.map((x) => [
        x.name,
        x.amountMinor,
        x.nextDate,
        x.receipts,
        x.mayHaveEnded,
        x.existingId ?? null,
        x.checkPrice,
      ]),
    ).toEqual([
      ["Spotify Premium", 1199, "2027-01-14", 2, false, null, false],
      ["Duolingo Super", 8399, "2027-12-02", 2, false, null, false],
      // Renewal on 3 Dec with no receipt since: may have ended, and the date rolls on to the next cycle.
      ["YouTube Premium", 1399, "2027-01-03", 1, true, null, false],
      // Already in Renewly (matched by name), from Netflix's own email: listed last.
      ["Netflix", 1549, "2027-01-09", 1, false, "mine", true],
    ]);
    expect(c[0]).toMatchObject({
      serviceId: "spotify",
      category: "music",
      source: "apple",
      lastChargedOn: "2026-12-14",
    });
  });

  it("does not match cancelled subscriptions as already added", () => {
    const cancelled = [
      {
        id: "old",
        name: "Netflix",
        serviceId: "netflix",
        status: "cancelled",
      } as unknown as Subscription,
    ];
    expect(
      mergeFindings(findings, cancelled, TODAY).find(
        (c) => c.name === "Netflix",
      )?.existingId,
    ).toBeUndefined();
  });
});
