import Ionicons from "@expo/vector-icons/Ionicons";
import { router, Stack, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  View,
} from "react-native";

import { isGmailImportAvailable } from "../../auth/social";
import { DateField } from "../../components/DateField";
import { space, useTheme } from "../../components/theme";
import {
  Button,
  Card,
  Chip,
  Divider,
  Field,
  Monogram,
  Row,
  Text,
  type IconName,
} from "../../components/ui";
import {
  CATALOG,
  type CatalogService,
  getService,
  searchCatalog,
} from "../../data/catalog";
import { CATEGORIES, getCategory } from "../../data/categories";
import {
  type BillingCycle,
  CYCLE_PRESETS,
  type CycleUnit,
  monthlyEquivalent,
  presetFor,
} from "../../lib/billing";
import { addDays, compareISO } from "../../lib/dates";
import {
  CURRENCIES,
  formatMoney,
  parseAmount,
  toInputString,
} from "../../lib/money";
import { REMINDER_OPTIONS } from "../../lib/reminders";
import type { CategoryId } from "../../lib/types";
import { useStore, useSubscription } from "../../state/store";

export default function EditSubscription() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useSubscription(id);
  return existing || !id ? <Form key={id ?? "new"} id={existing?.id} /> : null;
}

function Form({ id }: { id?: string }) {
  const { c } = useTheme();
  const store = useStore();
  const existing = useSubscription(id);
  const { preferences, today } = store;

  const [step, setStep] = useState<"pick" | "details">(
    existing ? "details" : "pick",
  );
  const [query, setQuery] = useState("");
  const [serviceId, setServiceId] = useState(existing?.serviceId);
  const [name, setName] = useState(existing?.name ?? "");
  const [category, setCategory] = useState<CategoryId>(
    existing?.category ?? "other",
  );
  const [currency, setCurrency] = useState(
    existing?.currency ?? preferences.currency,
  );
  const [amount, setAmount] = useState(
    existing ? toInputString(existing.amountMinor, existing.currency) : "",
  );
  const [cycle, setCycle] = useState<BillingCycle>(
    existing?.cycle ?? { unit: "month", count: 1 },
  );
  const [customCount, setCustomCount] = useState(
    String(existing?.cycle.count ?? 2),
  );
  const [nextDate, setNextDate] = useState(
    existing?.nextDate ?? addDays(today, 30),
  );
  const [isTrial, setIsTrial] = useState(existing?.isTrial ?? false);
  const [reminders, setReminders] = useState<number[]>(
    existing?.reminderOffsets ?? preferences.defaultReminderOffsets,
  );
  const [paymentMethod, setPaymentMethod] = useState(
    existing?.paymentMethod ?? "",
  );
  const [url, setUrl] = useState(existing?.url ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [showCurrencies, setShowCurrencies] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const preset = presetFor(cycle);
  const amountMinor = parseAmount(amount, currency);
  const errors = {
    name: !name.trim() ? "Enter a name" : undefined,
    amount:
      amountMinor === null ? "Enter a valid amount, e.g. 9.99" : undefined,
    date:
      compareISO(nextDate, today) < 0
        ? "Pick today or a future date"
        : undefined,
    cycle:
      cycle.count < 1 || cycle.count > 365
        ? "Enter a number from 1 to 365"
        : undefined,
  };
  const valid = !errors.name && !errors.amount && !errors.date && !errors.cycle;

  const pick = (s: CatalogService | null) => {
    if (s) {
      setServiceId(s.id);
      setName(s.name);
      setCategory(s.category);
      setUrl(s.website);
    } else {
      setServiceId(undefined);
      setName(query.trim());
    }
    setStep("details");
  };

  const save = () => {
    setSubmitted(true);
    if (!valid || amountMinor === null) return;
    const service = getService(serviceId);
    const input = {
      name: name.trim(),
      serviceId,
      category,
      amountMinor,
      currency,
      cycle,
      nextDate,
      isTrial,
      status: existing?.status ?? ("active" as const),
      reminderOffsets: reminders,
      paymentMethod: paymentMethod.trim() || undefined,
      url: url.trim() || undefined,
      cancelUrl: service?.cancelUrl ?? existing?.cancelUrl,
      notes: notes.trim() || undefined,
    };
    if (existing) store.update(existing.id, input);
    else store.add(input);
    router.back();
  };

  if (step === "pick") {
    const results = searchCatalog(query);
    return (
      <View style={{ flex: 1, backgroundColor: c.surface }}>
        <Stack.Screen options={{ title: "Add subscription" }} />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: space.lg,
            gap: space.lg,
            paddingBottom: 60,
          }}
        >
          <Field
            label="Search services"
            value={query}
            onChangeText={setQuery}
            placeholder="Netflix, Spotify, iCloud…"
            autoFocus
            autoCorrect={false}
          />
          {isGmailImportAvailable() && !query.trim() ? (
            <Card padded={false}>
              <Row
                title="Find them in Gmail"
                subtitle="Read your App Store, Google Play and other receipts"
                left={
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 11,
                      backgroundColor: c.accentSoft,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons
                      name="mail-open-outline"
                      size={20}
                      color={c.accent}
                    />
                  </View>
                }
                chevron
                onPress={() => router.replace("/import")}
              />
            </Card>
          ) : null}
          <Card padded={false}>
            <Row
              title={
                query.trim()
                  ? `Create “${query.trim()}”`
                  : "Custom subscription"
              }
              subtitle="Anything not in the list"
              left={
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 11,
                    backgroundColor: c.accentSoft,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name="add" size={22} color={c.accent} />
                </View>
              }
              chevron
              onPress={() => pick(null)}
            />
          </Card>
          {CATEGORIES.map((cat) => {
            const items = results.filter((s) => s.category === cat.id);
            if (!items.length) return null;
            return (
              <View key={cat.id} style={{ gap: space.sm }}>
                <Text
                  variant="footnote"
                  muted
                  style={{ textTransform: "uppercase", letterSpacing: 0.5 }}
                >
                  {cat.name}
                </Text>
                <Card padded={false}>
                  {items.map((s, i) => (
                    <React.Fragment key={s.id}>
                      {i ? <Divider inset={68} /> : null}
                      <Row
                        title={s.name}
                        left={
                          <Monogram name={s.name} color={s.color} size={40} />
                        }
                        chevron
                        onPress={() => pick(s)}
                      />
                    </React.Fragment>
                  ))}
                </Card>
              </View>
            );
          })}
          {!results.length ? (
            <Text variant="subhead" muted style={{ textAlign: "center" }}>
              No services match. Create a custom one above.
            </Text>
          ) : null}
          <Text variant="footnote" muted style={{ textAlign: "center" }}>
            {CATALOG.length} services in the catalog
          </Text>
        </ScrollView>
      </View>
    );
  }

  const monthly =
    amountMinor !== null && !errors.cycle
      ? monthlyEquivalent(amountMinor, cycle)
      : null;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.surface }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Stack.Screen
        options={{
          title: existing ? "Edit" : "New subscription",
          headerRight: () => (
            <Pressable onPress={save} accessibilityRole="button" hitSlop={10}>
              <Text variant="headline" color={c.accent}>
                Save
              </Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: space.lg,
          gap: space.lg,
          paddingBottom: 80,
        }}
      >
        <View style={{ alignItems: "center", gap: space.sm }}>
          <Monogram
            name={name || "?"}
            color={getService(serviceId)?.color ?? getCategory(category).color}
            size={64}
          />
          {!existing ? (
            <Text
              variant="subhead"
              color={c.accent}
              onPress={() => setStep("pick")}
              accessibilityRole="button"
            >
              Choose a different service
            </Text>
          ) : null}
        </View>

        <Field
          label="Name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Netflix"
          error={submitted ? errors.name : undefined}
        />

        <View style={{ gap: 6 }}>
          <View
            style={{
              flexDirection: "row",
              gap: space.md,
              alignItems: "flex-start",
            }}
          >
            <View style={{ flex: 1 }}>
              <Field
                label="Price"
                value={amount}
                onChangeText={setAmount}
                placeholder="0.00"
                keyboardType="decimal-pad"
                error={submitted || amount ? errors.amount : undefined}
              />
            </View>
            <View style={{ gap: 6 }}>
              <Text variant="footnote" muted style={{ fontWeight: "600" }}>
                Currency
              </Text>
              <Chip
                label={currency}
                icon="chevron-down"
                onPress={() => setShowCurrencies((v) => !v)}
                selected={showCurrencies}
              />
            </View>
          </View>
          {showCurrencies ? (
            <View
              style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}
            >
              {CURRENCIES.map((cur) => (
                <Chip
                  key={cur.code}
                  label={cur.code}
                  selected={cur.code === currency}
                  onPress={() => {
                    setCurrency(cur.code);
                    setShowCurrencies(false);
                  }}
                />
              ))}
            </View>
          ) : null}
        </View>

        <View style={{ gap: 6 }}>
          <Text variant="footnote" muted style={{ fontWeight: "600" }}>
            Billing cycle
          </Text>
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}
          >
            {CYCLE_PRESETS.map((p) => (
              <Chip
                key={p.id}
                label={p.label}
                selected={preset === p.id}
                onPress={() => setCycle(p.cycle)}
              />
            ))}
            <Chip
              label="Custom"
              selected={preset === "custom"}
              onPress={() =>
                setCycle({
                  unit: "month",
                  count: Math.max(1, Number(customCount) || 2),
                })
              }
            />
          </View>
          {preset === "custom" ? (
            <View
              style={{
                flexDirection: "row",
                gap: space.sm,
                alignItems: "flex-end",
              }}
            >
              <View style={{ width: 90 }}>
                <Field
                  label="Every"
                  value={customCount}
                  keyboardType="number-pad"
                  onChangeText={(t) => {
                    setCustomCount(t);
                    const n = Number(t);
                    if (Number.isInteger(n)) setCycle({ ...cycle, count: n });
                  }}
                />
              </View>
              <View
                style={{
                  flexDirection: "row",
                  gap: space.sm,
                  paddingBottom: 6,
                  flexWrap: "wrap",
                  flex: 1,
                }}
              >
                {(["day", "week", "month", "year"] as CycleUnit[]).map((u) => (
                  <Chip
                    key={u}
                    label={`${u}s`}
                    selected={cycle.unit === u}
                    onPress={() => setCycle({ ...cycle, unit: u })}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {errors.cycle && preset === "custom" ? (
            <Text variant="footnote" color={c.error}>
              {errors.cycle}
            </Text>
          ) : monthly !== null && preset !== "monthly" ? (
            <Text variant="footnote" muted>
              ≈ {formatMoney(monthly, currency)} per month
            </Text>
          ) : null}
        </View>

        <Card padded={false}>
          <Row
            title="This is a free trial"
            subtitle="Get a warning before it turns into a paid plan"
            left={
              <Ionicons name="hourglass-outline" size={20} color={c.warning} />
            }
            right={
              <Switch
                value={isTrial}
                onValueChange={setIsTrial}
                accessibilityLabel="Free trial"
              />
            }
          />
        </Card>

        <DateField
          label={isTrial ? "Trial ends / first charge" : "Next payment"}
          value={nextDate}
          onChange={setNextDate}
          today={today}
          hint={submitted ? errors.date : undefined}
        />

        <View style={{ gap: 6 }}>
          <Text variant="footnote" muted style={{ fontWeight: "600" }}>
            Remind me
          </Text>
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}
          >
            {REMINDER_OPTIONS.map((o) => (
              <Chip
                key={o.days}
                label={o.label}
                selected={reminders.includes(o.days)}
                onPress={() =>
                  setReminders((r) =>
                    r.includes(o.days)
                      ? r.filter((d) => d !== o.days)
                      : [...r, o.days].sort((a, b) => b - a),
                  )
                }
              />
            ))}
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <Text variant="footnote" muted style={{ fontWeight: "600" }}>
            Category
          </Text>
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}
          >
            {CATEGORIES.map((cat) => (
              <Chip
                key={cat.id}
                label={cat.name}
                icon={cat.icon as IconName}
                selected={category === cat.id}
                onPress={() => setCategory(cat.id)}
              />
            ))}
          </View>
        </View>

        <Field
          label="Payment method (optional)"
          value={paymentMethod}
          onChangeText={setPaymentMethod}
          placeholder="e.g. Visa ··4821, PayPal, Apple ID"
          hint="A label only. Never enter full card numbers."
          maxLength={40}
        />
        <Field
          label="Website (optional)"
          value={url}
          onChangeText={setUrl}
          placeholder="https://"
          autoCapitalize="none"
          keyboardType="url"
        />
        <Field
          label="Notes (optional)"
          value={notes}
          onChangeText={setNotes}
          multiline
          style={{ minHeight: 80, textAlignVertical: "top" }}
        />

        <Button
          title={existing ? "Save changes" : "Add subscription"}
          onPress={save}
          disabled={submitted && !valid}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
