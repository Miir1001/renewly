import { describe, expect, it } from "@jest/globals";

import {
  attentionItems,
  categoryShares,
  homeTip,
  monthProgress,
  upcomingByDay,
} from "./home";
import type { Subscription } from "./types";

const TODAY = "2027-03-10";

function sub(
  partial: Partial<Subscription> &
    Pick<Subscription, "id" | "name" | "amountMinor">,
): Subscription {
  return {
    category: "entertainment",
    currency: "USD",
    cycle: { unit: "month", count: 1 },
    nextDate: "2027-03-15",
    anchorDay: 15,
    status: "active",
    isTrial: false,
    reminderOffsets: [3, 1],
    priceHistory: [],
    payments: [],
    createdAt: "",
    updatedAt: "",
    ...partial,
  };
}

describe("monthProgress", () => {
  it("splits the month into charged so far and still to come", () => {
    const subs = [
      // Charged on the 2nd (recorded), renews again 2 April: only the past charge counts.
      sub({
        id: "a",
        name: "A",
        amountMinor: 1000,
        nextDate: "2027-04-02",
        anchorDay: 2,
        payments: [
          {
            date: "2027-03-02",
            amountMinor: 1000,
            currency: "USD",
            status: "expected",
          },
        ],
      }),
      // Due today: still to come.
      sub({
        id: "b",
        name: "B",
        amountMinor: 500,
        nextDate: "2027-03-10",
        anchorDay: 10,
      }),
      // Weekly: 10, 17, 24, 31 March.
      sub({
        id: "c",
        name: "C",
        amountMinor: 100,
        cycle: { unit: "week", count: 1 },
        nextDate: "2027-03-10",
        anchorDay: 10,
      }),
      // Next month: not in this month.
      sub({
        id: "d",
        name: "D",
        amountMinor: 9999,
        cycle: { unit: "year", count: 1 },
        nextDate: "2027-04-20",
        anchorDay: 20,
      }),
      // Other currency and paused plans are left out.
      sub({ id: "e", name: "E", amountMinor: 700, currency: "EUR" }),
      sub({ id: "f", name: "F", amountMinor: 800, status: "paused" }),
    ];
    expect(monthProgress(subs, "USD", TODAY)).toEqual({
      paid: 1000,
      remaining: 900,
      total: 1900,
      remainingCount: 5,
    });
  });

  it("is all zeros with nothing due", () => {
    expect(monthProgress([], "USD", TODAY)).toEqual({
      paid: 0,
      remaining: 0,
      total: 0,
      remainingCount: 0,
    });
  });
});

describe("attentionItems and homeTip", () => {
  const subs = [
    sub({
      id: "trial",
      name: "Duolingo",
      amountMinor: 1399,
      isTrial: true,
      nextDate: "2027-03-13",
      anchorDay: 13,
      category: "education",
    }),
    sub({
      id: "annual",
      name: "Adobe",
      amountMinor: 65988,
      cycle: { unit: "year", count: 1 },
      nextDate: "2027-03-28",
      anchorDay: 28,
      category: "productivity",
    }),
    sub({
      id: "up",
      name: "Netflix",
      amountMinor: 1549,
      priceHistory: [
        { amountMinor: 1399, currency: "USD", changedAt: "2026-06-01" },
        { amountMinor: 1549, currency: "USD", changedAt: "2027-02-20" },
      ],
    }),
    sub({ id: "d", name: "Disney+", amountMinor: 1399 }),
    sub({ id: "m", name: "Max", amountMinor: 999 }),
  ];

  it("puts trials first, then price rises, then big renewals", () => {
    expect(
      attentionItems(subs, "USD", TODAY).map((i) => [
        i.kind,
        i.subscriptionId,
        i.detail,
      ]),
    ).toEqual([
      [
        "trial",
        "trial",
        expect.stringMatching(/^Then \$13\.99.*13.*$/),
      ],
      ["price", "up", expect.stringMatching(/^\$13\.99 → \$15\.49/)],
      [
        "annual",
        "annual",
        expect.stringMatching(/^\$659\.88 on .*28.*Keep it\?$/),
      ],
    ]);
  });

  it("offers one general tip, never an attention item again", () => {
    const tip = homeTip(subs, "USD", TODAY);
    expect(tip?.kind).toBe("overlap");
    expect(attentionItems([], "USD", TODAY)).toEqual([]);
    expect(homeTip([], "USD", TODAY)).toBeUndefined();
  });
});

describe("upcomingByDay", () => {
  it("groups charges by day with a total per currency", () => {
    const subs = [
      sub({
        id: "a",
        name: "A",
        amountMinor: 1000,
        nextDate: "2027-03-10",
        anchorDay: 10,
      }),
      sub({
        id: "b",
        name: "B",
        amountMinor: 250,
        nextDate: "2027-03-10",
        anchorDay: 10,
      }),
      sub({
        id: "c",
        name: "C",
        amountMinor: 900,
        currency: "EUR",
        nextDate: "2027-03-10",
        anchorDay: 10,
      }),
      sub({
        id: "d",
        name: "D",
        amountMinor: 500,
        nextDate: "2027-03-23",
        anchorDay: 23,
      }),
      // Day 15 is outside a 14-day window starting today.
      sub({
        id: "e",
        name: "E",
        amountMinor: 500,
        nextDate: "2027-03-24",
        anchorDay: 24,
      }),
    ];
    const groups = upcomingByDay(subs, TODAY, 14);
    expect(groups.map((g) => g.date)).toEqual(["2027-03-10", "2027-03-23"]);
    expect(groups[0].totals).toEqual([
      { currency: "USD", amountMinor: 1250 },
      { currency: "EUR", amountMinor: 900 },
    ]);
    expect(groups[0].items.map((i) => i.sub.id)).toEqual(["a", "c", "b"]);
  });
});

describe("categoryShares", () => {
  it("keeps the biggest categories, folds the rest, and adds up to 100", () => {
    const subs = [
      sub({ id: "1", name: "1", amountMinor: 3000, category: "entertainment" }),
      sub({ id: "2", name: "2", amountMinor: 2000, category: "ai" }),
      sub({ id: "3", name: "3", amountMinor: 1000, category: "music" }),
      sub({ id: "4", name: "4", amountMinor: 700, category: "cloud" }),
      sub({ id: "5", name: "5", amountMinor: 300, category: "news" }),
    ];
    const shares = categoryShares(subs, "USD");
    expect(shares.map((s) => [s.category.name, s.monthly, s.percent])).toEqual([
      ["Entertainment", 3000, 43],
      ["AI tools", 2000, 29],
      ["Music & Audio", 1000, 14],
      ["2 more", 1000, 14],
    ]);
    expect(shares.reduce((a, s) => a + s.percent, 0)).toBe(100);
  });

  it("is empty with nothing active", () => {
    expect(categoryShares([], "USD")).toEqual([]);
  });
});
