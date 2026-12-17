import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React from "react";
import { Pressable, View } from "react-native";

import { serviceColor } from "../../components/SubscriptionRow";
import { radius, space, useTheme } from "../../components/theme";
import {
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  IconButton,
  LargeTitle,
  Monogram,
  Screen,
  SectionHeader,
  tap,
  Text,
} from "../../components/ui";
import type { Insight } from "../../lib/analytics";
import { primaryTotals, upcomingPayments } from "../../lib/analytics";
import { shortCycle } from "../../lib/billing";
import { daysBetween, formatDate, type ISODate } from "../../lib/dates";
import {
  type AttentionItem,
  attentionItems,
  categoryShares,
  homeTip,
  type MonthProgress,
  monthProgress,
  upcomingByDay,
} from "../../lib/home";
import { formatMoney } from "../../lib/money";
import { openAddSubscription } from "../../lib/nav";
import { useStore } from "../../state/store";

const UPCOMING_DAYS = 14;
const HERO_MUTED = "rgba(255,255,255,0.75)";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export default function Home() {
  const { subscriptions, preferences, today, canAddMore } = useStore();
  const currency = preferences.currency;
  const add = () => openAddSubscription(canAddMore);

  const date = formatDate(today, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const header = (
    <LargeTitle
      subtitle={preferences.name ? date : undefined}
      title={preferences.name ? `Hi, ${preferences.name}` : date}
      right={<IconButton icon="add" label="Add subscription" onPress={add} />}
    />
  );

  if (!subscriptions.length) {
    return (
      <Screen>
        {header}
        <EmptyState
          icon="layers-outline"
          title="Add your first subscription"
          body="Pick from popular services or create your own. Renewly shows what you pay each month and reminds you before every renewal."
          action={<Button title="Add subscription" icon="add" onPress={add} />}
        />
      </Screen>
    );
  }

  const { primary, others } = primaryTotals(subscriptions, currency);
  const month = monthProgress(subscriptions, currency, today);
  const attention = attentionItems(subscriptions, currency, today);
  const days = upcomingByDay(subscriptions, today, UPCOMING_DAYS);
  const shares = categoryShares(subscriptions, currency);
  const tip = homeTip(subscriptions, currency, today);
  const nextLater = days.length
    ? undefined
    : upcomingPayments(subscriptions, today, 400)[0];

  return (
    <Screen>
      {header}

      <MonthCard
        monthName={formatDate(today, { month: "long" })}
        currency={currency}
        month={month}
        monthly={primary.monthly}
        annual={primary.annual}
        active={primary.count}
        others={others.map((o) => `${formatMoney(o.monthly, o.currency)}/mo`)}
      />

      {attention.length ? (
        <>
          <SectionHeader title="Needs attention" />
          <Card padded={false}>
            {attention.map((item, i) => (
              <React.Fragment key={item.id}>
                {i ? <Divider inset={64} /> : null}
                <AttentionRow item={item} />
              </React.Fragment>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader
        title="Coming up"
        action="Calendar"
        onAction={() => router.push("/calendar")}
      />
      {days.length ? (
        <Card padded={false} style={{ paddingBottom: space.sm }}>
          {days.map((day, i) => (
            <React.Fragment key={day.date}>
              {i ? <Divider inset={space.lg} /> : null}
              <DayHeader
                date={day.date}
                today={today}
                totals={
                  day.items.length > 1
                    ? day.totals.map((t) =>
                        formatMoney(t.amountMinor, t.currency),
                      )
                    : []
                }
              />
              {day.items.map((u) => (
                <UpcomingRow
                  key={u.sub.id}
                  name={u.sub.name}
                  color={serviceColor(u.sub)}
                  trial={u.sub.isTrial}
                  cycle={shortCycle(u.sub.cycle)}
                  amount={formatMoney(u.amountMinor, u.sub.currency)}
                  onPress={() => router.push(`/subscription/${u.sub.id}`)}
                />
              ))}
            </React.Fragment>
          ))}
        </Card>
      ) : (
        <Card>
          <Text variant="subhead" muted>
            Nothing renews in the next two weeks.
            {nextLater
              ? ` Next up: ${nextLater.sub.name} on ${formatDate(nextLater.date, { day: "numeric", month: "long" })}.`
              : ""}
          </Text>
        </Card>
      )}

      {shares.length ? (
        <>
          <SectionHeader
            title="Where your money goes"
            action="Insights"
            onAction={() => router.push("/insights")}
          />
          <Card style={{ gap: space.md }}>
            <ShareBar
              shares={shares.map((s) => ({
                color: s.category.color,
                percent: s.percent,
              }))}
            />
            {shares.map((s) => (
              <View
                key={s.category.id + s.category.name}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: space.sm,
                }}
              >
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: s.category.color,
                  }}
                />
                <Text variant="subhead" style={{ flex: 1 }} numberOfLines={1}>
                  {s.category.name}
                </Text>
                <Text
                  variant="subhead"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {formatMoney(s.monthly, currency)}/mo
                </Text>
                <Text
                  variant="subhead"
                  muted
                  style={{
                    width: 44,
                    textAlign: "right",
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {s.percent}%
                </Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {tip ? <TipCard tip={tip} /> : null}
    </Screen>
  );
}

function MonthCard({
  monthName,
  currency,
  month,
  monthly,
  annual,
  active,
  others,
}: {
  monthName: string;
  currency: string;
  month: MonthProgress;
  monthly: number;
  annual: number;
  active: number;
  others: string[];
}) {
  const { c } = useTheme();
  const done = month.total > 0 && month.remaining === 0;
  const paidPercent = month.total
    ? Math.round((month.paid / month.total) * 100)
    : 0;
  return (
    <View
      style={{
        backgroundColor: c.accent,
        borderRadius: radius.xl,
        padding: space.xl,
        gap: space.lg,
      }}
    >
      <View style={{ gap: 2 }}>
        <Text variant="footnote" color={HERO_MUTED}>
          {done ? `${monthName} is paid` : `Still to pay in ${monthName}`}
        </Text>
        <Text variant="amountXL" color={c.onAccent}>
          {formatMoney(done ? month.total : month.remaining, currency)}
        </Text>
        <Text variant="footnote" color={HERO_MUTED}>
          {month.total === 0
            ? "No charges this month"
            : done
              ? "Every charge this month has gone through"
              : `${month.remainingCount} charge${month.remainingCount === 1 ? "" : "s"} left${month.paid ? ` · ${formatMoney(month.paid, currency)} of ${formatMoney(month.total, currency)} paid` : ""}`}
        </Text>
      </View>
      {month.paid ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={`${paidPercent}% of this month's charges paid`}
          style={{
            height: 8,
            borderRadius: 4,
            backgroundColor: "rgba(255,255,255,0.25)",
            overflow: "hidden",
          }}
        >
          <View
            style={{
              width: `${paidPercent}%`,
              height: "100%",
              backgroundColor: c.onAccent,
              borderRadius: 4,
            }}
          />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: space.md }}>
        <HeroStat label="Per month" value={formatMoney(monthly, currency)} />
        <HeroStat
          label="Per year"
          value={formatMoney(annual, currency, { compact: true })}
        />
        <HeroStat label="Active" value={String(active)} />
      </View>
      {others.length ? (
        <Text variant="caption" color={HERO_MUTED}>
          Plus {others.join(", ")} in other currencies, not converted.
        </Text>
      ) : null}
    </View>
  );
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text variant="caption" color={HERO_MUTED}>
        {label}
      </Text>
      <Text
        variant="headline"
        color="#FFFFFF"
        style={{ fontVariant: ["tabular-nums"] }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </View>
  );
}

const ATTENTION_ICON: Record<AttentionItem["kind"], IconName> = {
  trial: "hourglass-outline",
  price: "trending-up",
  annual: "calendar-outline",
};

function AttentionRow({ item }: { item: AttentionItem }) {
  const { c } = useTheme();
  const [bg, fg] =
    item.tone === "warning"
      ? [c.warningSoft, c.warning]
      : [c.accentSoft, c.accent];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens the subscription"
      onPress={() => {
        tap();
        router.push(`/subscription/${item.subscriptionId}`);
      }}
      style={({ pressed }) => ({
        backgroundColor: pressed ? c.surface : "transparent",
      })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: space.md,
          paddingHorizontal: space.lg,
          paddingVertical: space.md,
        }}
      >
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: bg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name={ATTENTION_ICON[item.kind]} size={18} color={fg} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="body" style={{ fontWeight: "600" }} numberOfLines={2}>
            {item.title}
          </Text>
          <Text variant="footnote" muted numberOfLines={1}>
            {item.detail}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.textSecondary} />
      </View>
    </Pressable>
  );
}

function DayHeader({
  date,
  today,
  totals,
}: {
  date: ISODate;
  today: ISODate;
  totals: string[];
}) {
  const { c } = useTheme();
  const n = daysBetween(today, date);
  const label =
    n === 0
      ? "Today"
      : n === 1
        ? "Tomorrow"
        : formatDate(date, { weekday: "long" });
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "baseline",
        gap: space.sm,
        paddingHorizontal: space.lg,
        paddingTop: space.md,
        paddingBottom: space.xs,
      }}
    >
      <Text
        variant="footnote"
        style={{ fontWeight: "600" }}
        color={n <= 1 ? c.accent : c.text}
      >
        {label}
      </Text>
      <Text variant="footnote" muted style={{ flex: 1 }}>
        {formatDate(date, { day: "numeric", month: "short" })}
      </Text>
      <Text variant="footnote" muted style={{ fontVariant: ["tabular-nums"] }}>
        {totals.length ? `${totals.join(" + ")} total` : ""}
      </Text>
    </View>
  );
}

function UpcomingRow({
  name,
  color,
  trial,
  cycle,
  amount,
  onPress,
}: {
  name: string;
  color: string;
  trial: boolean;
  cycle: string;
  amount: string;
  onPress: () => void;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${amount}${trial ? ", free trial ends, first charge" : ""}`}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        backgroundColor: pressed ? c.surface : "transparent",
      })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: space.md,
          paddingHorizontal: space.lg,
          paddingVertical: space.sm,
        }}
      >
        <Monogram name={name} color={color} size={34} />
        <Text variant="body" style={{ flex: 1 }} numberOfLines={1}>
          {name}
        </Text>
        {trial ? (
          <View>
            <Badge label="Trial" tone="warning" />
          </View>
        ) : null}
        <Text variant="amount">
          {amount}
          <Text variant="footnote" muted>
            {cycle}
          </Text>
        </Text>
      </View>
    </Pressable>
  );
}

function ShareBar({
  shares,
}: {
  shares: { color: string; percent: number }[];
}) {
  const { c } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        flexDirection: "row",
        height: 12,
        borderRadius: 6,
        overflow: "hidden",
        gap: 2,
        backgroundColor: c.surface,
      }}
    >
      {shares
        .filter((s) => s.percent > 0)
        .map((s, i) => (
          <View key={i} style={{ flex: s.percent, backgroundColor: s.color }} />
        ))}
    </View>
  );
}

function TipCard({ tip }: { tip: Insight }) {
  const { c } = useTheme();
  return (
    <Card
      onPress={() => router.push("/insights")}
      style={{ flexDirection: "row", gap: space.md, alignItems: "flex-start" }}
    >
      <Ionicons
        name="bulb-outline"
        size={20}
        color={c.accent}
        style={{ marginTop: 1 }}
      />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="headline">{tip.title}</Text>
        <Text variant="subhead" muted>
          {tip.body}
        </Text>
      </View>
    </Card>
  );
}
