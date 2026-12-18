import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";

import {
  forgetGmailToken,
  getGmailAccessToken,
  isGmailImportAvailable,
} from "../auth/social";
import { radius, space, useTheme } from "../components/theme";
import {
  Badge,
  Button,
  Card,
  Divider,
  type IconName,
  Monogram,
  tap,
  Text,
} from "../components/ui";
import { getService } from "../data/catalog";
import { getCategory } from "../data/categories";
import { fetchReceiptEmails } from "../importer/gmail";
import {
  type Candidate,
  mergeFindings,
  parseReceipt,
} from "../importer/receipts";
import { shortCycle } from "../lib/billing";
import { formatDate } from "../lib/dates";
import { formatMoney } from "../lib/money";
import { FREE_SUBSCRIPTION_LIMIT } from "../lib/types";
import { useStore } from "../state/store";

type Phase =
  | { step: "intro"; error?: string }
  | { step: "scanning"; done: number; total: number }
  | { step: "results"; candidates: Candidate[]; emails: number };

const SOURCE: Record<Candidate["source"], string> = {
  apple: "Apple receipt",
  "google-play": "Google Play receipt",
  email: "Email",
};

export default function ImportFromGmail() {
  const { c } = useTheme();
  const store = useStore();
  const [phase, setPhase] = useState<Phase>({ step: "intro" });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const abort = useRef<AbortController | null>(null);

  const scan = async () => {
    setPhase({ step: "scanning", done: 0, total: 0 });
    let token: string | null = null;
    try {
      token = await getGmailAccessToken();
      if (!token) return setPhase({ step: "intro" });
      abort.current = new AbortController();
      const emails = await fetchReceiptEmails(token, {
        signal: abort.current.signal,
        onProgress: (done, total) =>
          setPhase({ step: "scanning", done, total }),
      });
      const findings = emails.flatMap((e) =>
        parseReceipt(e, store.preferences.currency),
      );
      const candidates = mergeFindings(
        findings,
        store.subscriptions,
        store.today,
      );
      setSelected(
        new Set(
          candidates
            .filter((x) => !x.existingId && !x.mayHaveEnded)
            .map((x) => x.key),
        ),
      );
      setPhase({ step: "results", candidates, emails: emails.length });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setPhase({
        step: "intro",
        error:
          e instanceof Error
            ? e.message
            : "Something went wrong. Please try again.",
      });
    } finally {
      if (token) void forgetGmailToken(token);
    }
  };

  if (!isGmailImportAvailable()) return <Unavailable />;

  if (phase.step === "intro") {
    return (
      <ScrollView
        style={{ backgroundColor: c.surface }}
        contentContainerStyle={{ padding: space.xl, gap: space.xl }}
      >
        <View style={{ gap: space.md }}>
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              backgroundColor: c.accentSoft,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="mail-open-outline" size={28} color={c.accent} />
          </View>
          <Text variant="title">Find your subscriptions in Gmail</Text>
          <Text variant="callout" muted>
            Renewly looks for receipts from the App Store, Google Play and
            services like Netflix and Spotify, and lists what you pay for. You
            choose what to add.
          </Text>
        </View>
        <Card style={{ gap: space.lg }}>
          <Point
            icon="eye-outline"
            title="Read-only"
            body="Renewly can’t send, change or delete your email."
          />
          <Point
            icon="phone-portrait-outline"
            title="Stays on this phone"
            body="Receipts are read here and never uploaded or stored."
          />
          <Point
            icon="funnel-outline"
            title="Only receipts"
            body="Only billing emails from those stores and services, from the last 13 months."
          />
        </Card>
        {phase.error ? (
          <Card
            style={{ backgroundColor: c.errorSoft, borderColor: "transparent" }}
          >
            <Text variant="subhead" color={c.error}>
              {phase.error}
            </Text>
          </Card>
        ) : null}
        <View style={{ gap: space.sm }}>
          <Button title="Connect Gmail" icon="logo-google" onPress={scan} />
          <Text variant="footnote" muted style={{ textAlign: "center" }}>
            You can remove Renewly’s access any time in your Google Account
            under Security, Third-party connections.
          </Text>
        </View>
      </ScrollView>
    );
  }

  if (phase.step === "scanning") {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: c.surface,
          alignItems: "center",
          justifyContent: "center",
          padding: space.xl,
          gap: space.lg,
        }}
      >
        <ActivityIndicator size="large" color={c.accent} />
        <Text variant="headline">
          {phase.total
            ? `Reading receipts… ${phase.done} of ${phase.total}`
            : "Searching Gmail…"}
        </Text>
        <Button
          title="Cancel"
          kind="plain"
          onPress={() => {
            abort.current?.abort();
            setPhase({ step: "intro" });
          }}
        />
      </View>
    );
  }

  const { candidates } = phase;
  const room = store.preferences.pro
    ? Infinity
    : Math.max(
        0,
        FREE_SUBSCRIPTION_LIMIT -
          store.subscriptions.filter((s) => s.status !== "cancelled").length,
      );
  const chosen = candidates.filter((x) => selected.has(x.key));
  const overLimit = chosen.length > room;

  const add = () => {
    for (const x of chosen) {
      store.add({
        name: x.name,
        serviceId: x.serviceId,
        category: x.category,
        amountMinor: x.amountMinor,
        currency: x.currency,
        cycle: x.cycle,
        nextDate: x.nextDate,
        isTrial: false,
        status: "active",
        reminderOffsets: store.preferences.defaultReminderOffsets,
        url: getService(x.serviceId)?.website,
        cancelUrl: getService(x.serviceId)?.cancelUrl,
        notes: `Found in ${SOURCE[x.source].toLowerCase()} from ${formatDate(x.lastChargedOn, { day: "numeric", month: "short", year: "numeric" })}.`,
      });
    }
    router.back();
  };

  if (!candidates.length) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: c.surface,
          padding: space.xl,
          gap: space.lg,
          justifyContent: "center",
        }}
      >
        <Text variant="title">No subscriptions found</Text>
        <Text variant="callout" muted>
          {phase.emails
            ? `Renewly read ${phase.emails} billing email${phase.emails === 1 ? "" : "s"} but found no recurring charges it recognises.`
            : "There are no receipts from the App Store, Google Play or the services Renewly knows in this Gmail account from the last 13 months."}{" "}
          You can still add subscriptions by hand.
        </Text>
        <Button
          title="Add by hand"
          onPress={() => router.replace("/subscription/edit")}
        />
        <Button title="Done" kind="plain" onPress={() => router.back()} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView
        contentContainerStyle={{
          padding: space.lg,
          gap: space.lg,
          paddingBottom: 140,
        }}
      >
        <View style={{ gap: space.xs }}>
          <Text variant="title">
            Found {candidates.length} subscription
            {candidates.length === 1 ? "" : "s"}
          </Text>
          <Text variant="subhead" muted>
            From {phase.emails} receipt{phase.emails === 1 ? "" : "s"}. Check
            the prices and dates, then add the ones you pay for. You can edit
            them later.
          </Text>
        </View>
        <Card padded={false}>
          {candidates.map((x, i) => (
            <React.Fragment key={x.key}>
              {i ? <Divider inset={68} /> : null}
              <CandidateRow
                x={x}
                today={store.today}
                checked={selected.has(x.key)}
                onToggle={() =>
                  setSelected((s) => {
                    const n = new Set(s);
                    if (n.has(x.key)) n.delete(x.key);
                    else n.add(x.key);
                    return n;
                  })
                }
              />
            </React.Fragment>
          ))}
        </Card>
      </ScrollView>
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          padding: space.lg,
          paddingBottom: space.xl,
          gap: space.sm,
          backgroundColor: c.surface,
          borderTopWidth: 1,
          borderTopColor: c.border,
        }}
      >
        {overLimit ? (
          <Text variant="footnote" muted style={{ textAlign: "center" }}>
            The free plan has room for {room} more. Untick some, or upgrade to
            Pro for unlimited subscriptions.
          </Text>
        ) : null}
        {overLimit ? (
          <Button title="See Renewly Pro" onPress={() => router.push("/pro")} />
        ) : (
          <Button
            title={
              chosen.length
                ? `Add ${chosen.length} subscription${chosen.length === 1 ? "" : "s"}`
                : "Nothing selected"
            }
            onPress={add}
            disabled={!chosen.length}
          />
        )}
      </View>
    </View>
  );
}

function CandidateRow({
  x,
  checked,
  onToggle,
  today,
}: {
  x: Candidate;
  checked: boolean;
  onToggle: () => void;
  today: string;
}) {
  const { c } = useTheme();
  const added = !!x.existingId;
  const price = `${formatMoney(x.amountMinor, x.currency)}${shortCycle(x.cycle)}`;
  const next = formatDate(x.nextDate, {
    day: "numeric",
    month: "short",
    year: x.nextDate.slice(0, 4) !== today.slice(0, 4) ? "numeric" : undefined,
  });
  return (
    <Pressable
      disabled={added}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: added || checked, disabled: added }}
      accessibilityLabel={`${x.name}, ${price}, next ${next}`}
      onPress={() => {
        tap();
        onToggle();
      }}
      style={({ pressed }) => ({
        backgroundColor: pressed ? c.surface : "transparent",
        opacity: added ? 0.55 : 1,
      })}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: space.md,
          padding: space.lg,
        }}
      >
        <Monogram
          name={x.name}
          color={x.color ?? getCategory(x.category).color}
          size={40}
        />
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="body" style={{ fontWeight: "600" }} numberOfLines={1}>
            {x.name}
          </Text>
          <Text variant="footnote" muted>
            {price} · next {next}
          </Text>
          <Text variant="caption" muted>
            {SOURCE[x.source]},{" "}
            {formatDate(x.lastChargedOn, { day: "numeric", month: "short" })}
          </Text>
          {added || x.mayHaveEnded || x.checkPrice ? (
            <View style={{ flexDirection: "row", gap: space.xs, marginTop: 2 }}>
              {added ? (
                <Badge label="Already in Renewly" tone="neutral" />
              ) : null}
              {!added && x.mayHaveEnded ? (
                <Badge
                  label="No recent receipt: may have ended"
                  tone="warning"
                />
              ) : null}
              {!added && x.checkPrice ? (
                <Badge label="Check the price" tone="info" />
              ) : null}
            </View>
          ) : null}
        </View>
        <Ionicons
          name={
            added ? "checkmark-circle" : checked ? "checkbox" : "square-outline"
          }
          size={26}
          color={added ? c.textSecondary : checked ? c.accent : c.border}
        />
      </View>
    </Pressable>
  );
}

function Point({
  icon,
  title,
  body,
}: {
  icon: IconName;
  title: string;
  body: string;
}) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: space.md }}>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: radius.sm,
          backgroundColor: c.accentSoft,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name={icon} size={17} color={c.accent} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline">{title}</Text>
        <Text variant="subhead" muted>
          {body}
        </Text>
      </View>
    </View>
  );
}

function Unavailable() {
  const { c } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: c.surface,
        padding: space.xl,
        gap: space.lg,
        justifyContent: "center",
      }}
    >
      <Ionicons name="mail-outline" size={40} color={c.textSecondary} />
      <Text variant="title">Import from Gmail is in the app</Text>
      <Text variant="callout" muted>
        Finding subscriptions in your receipts works in the Renewly app for
        iPhone and Android, where it reads Gmail on your phone. Here you can add
        subscriptions by hand.
      </Text>
      <Button
        title="Add by hand"
        onPress={() => router.replace("/subscription/edit")}
      />
    </View>
  );
}
