import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React from "react";
import { View } from "react-native";

import { isGmailImportAvailable } from "../../auth/social";
import { SubscriptionRow } from "../../components/SubscriptionRow";
import { space, useTheme } from "../../components/theme";
import {
  Button,
  Card,
  Divider,
  EmptyState,
  IconButton,
  LargeTitle,
  Screen,
  SectionHeader,
  Text,
} from "../../components/ui";
import {
  buildInsights,
  primaryTotals,
  upcomingPayments,
} from "../../lib/analytics";
import { addDays, daysBetween, formatDate } from "../../lib/dates";
import { openAddSubscription } from "../../lib/nav";
import { formatMoney } from "../../lib/money";
import { useStore } from "../../state/store";

export default function Home() {
  const { c } = useTheme();
  const { subscriptions, preferences, today, canAddMore } = useStore();
  const { primary, others } = primaryTotals(
    subscriptions,
    preferences.currency,
  );
  const upcoming = upcomingPayments(subscriptions, today, 30);
  const next7 = upcoming.filter((u) => u.date <= addDays(today, 7));
  const trials = subscriptions.filter(
    (s) => s.status === "active" && s.isTrial,
  );
  const insight = buildInsights(subscriptions, preferences.currency, today)[0];
  const due30 = upcoming
    .filter((u) => u.sub.currency === preferences.currency)
    .reduce((s, u) => s + u.amountMinor, 0);

  const greeting = preferences.name
    ? `Hi, ${preferences.name}`
    : formatDate(today, { weekday: "long", day: "numeric", month: "long" });

  return (
    <Screen>
      <LargeTitle
        subtitle={greeting}
        title="Overview"
        right={
          <IconButton
            icon="add"
            label="Add subscription"
            onPress={() => openAddSubscription(canAddMore)}
          />
        }
      />

      <Card style={{ gap: space.md }}>
        <Text variant="footnote" muted>
          Monthly spending
        </Text>
        <Text
          variant="amountXL"
          accessibilityLabel={`Monthly spending ${formatMoney(primary.monthly, primary.currency)}`}
        >
          {formatMoney(primary.monthly, primary.currency)}
        </Text>
        <View style={{ flexDirection: "row", gap: space.md }}>
          <Stat
            label="Per year"
            value={formatMoney(primary.annual, primary.currency, {
              compact: true,
            })}
          />
          <Stat
            label="Active"
            value={String(
              subscriptions.filter((s) => s.status === "active").length,
            )}
          />
          <Stat
            label="Due in 30 days"
            value={formatMoney(due30, preferences.currency, { compact: true })}
          />
        </View>
        {others.length ? (
          <Text variant="footnote" muted>
            Plus{" "}
            {others
              .map((o) => `${formatMoney(o.monthly, o.currency)}/mo`)
              .join(", ")}{" "}
            in other currencies (not converted).
          </Text>
        ) : null}
      </Card>

      {subscriptions.length === 0 ? (
        <EmptyState
          icon="layers-outline"
          title="Add your first subscription"
          body="Pick from popular services or create your own. Renewly will remind you before every renewal."
          action={
            <View style={{ gap: space.sm }}>
              <Button
                title="Add subscription"
                icon="add"
                onPress={() => openAddSubscription(canAddMore)}
              />
              {isGmailImportAvailable() ? (
                <Button
                  title="Find them in Gmail"
                  icon="mail-open-outline"
                  kind="secondary"
                  onPress={() => router.push("/import")}
                />
              ) : null}
            </View>
          }
        />
      ) : null}

      {trials.length ? (
        <>
          <SectionHeader title="Free trials" />
          {trials.map((t) => {
            const days = Math.max(0, daysBetween(today, t.nextDate));
            return (
              <Card
                key={t.id}
                style={{
                  backgroundColor: c.warningSoft,
                  borderColor: "transparent",
                  gap: 4,
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: space.sm,
                  }}
                >
                  <Ionicons
                    name="hourglass-outline"
                    size={18}
                    color={c.warning}
                  />
                  <Text
                    variant="headline"
                    style={{ flex: 1 }}
                    onPress={() => router.push(`/subscription/${t.id}`)}
                  >
                    {t.name}
                  </Text>
                  <Text variant="headline" color={c.warning}>
                    {days === 0
                      ? "Ends today"
                      : `${days} day${days === 1 ? "" : "s"} left`}
                  </Text>
                </View>
                <Text variant="subhead" muted>
                  Then {formatMoney(t.amountMinor, t.currency)} on{" "}
                  {formatDate(t.nextDate, { day: "numeric", month: "long" })}
                </Text>
              </Card>
            );
          })}
        </>
      ) : null}

      {subscriptions.length ? (
        <>
          <SectionHeader
            title="Next 7 days"
            action="Calendar"
            onAction={() => router.push("/calendar")}
          />
          <Card padded={false}>
            {next7.length ? (
              next7.map((u, i) => (
                <React.Fragment key={`${u.sub.id}-${u.date}`}>
                  {i ? <Divider inset={72} /> : null}
                  <SubscriptionRow
                    sub={u.sub}
                    today={today}
                    date={u.date}
                    showCycle={false}
                  />
                </React.Fragment>
              ))
            ) : (
              <View style={{ padding: space.lg }}>
                <Text variant="subhead" muted>
                  Nothing renews this week.
                  {upcoming[0]
                    ? ` Next up: ${upcoming[0].sub.name} on ${formatDate(upcoming[0].date)}.`
                    : ""}
                </Text>
              </View>
            )}
          </Card>
        </>
      ) : null}

      {insight ? (
        <>
          <SectionHeader
            title="Insight"
            action="All insights"
            onAction={() => router.push("/insights")}
          />
          <Card style={{ gap: 6 }}>
            <View
              style={{
                flexDirection: "row",
                gap: space.sm,
                alignItems: "center",
              }}
            >
              <Ionicons name="sparkles" size={16} color={c.accent} />
              <Text variant="headline" style={{ flex: 1 }}>
                {insight.title}
              </Text>
            </View>
            <Text variant="subhead" muted>
              {insight.body}
            </Text>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text variant="caption" muted>
        {label}
      </Text>
      <Text
        variant="headline"
        style={{ fontVariant: ["tabular-nums"] }}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
    </View>
  );
}
