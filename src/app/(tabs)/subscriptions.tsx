import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useMemo, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';

import { SubscriptionRow } from '../../components/SubscriptionRow';
import { radius, space, type, useTheme } from '../../components/theme';
import { Button, Card, Chip, Divider, EmptyState, IconButton, LargeTitle, Screen, Segmented, Text } from '../../components/ui';
import { CATEGORIES } from '../../data/categories';
import { monthlyEquivalent } from '../../lib/billing';
import { openAddSubscription } from '../../lib/nav';
import { FREE_SUBSCRIPTION_LIMIT, type CategoryId, type SubscriptionStatus } from '../../lib/types';
import { useStore } from '../../state/store';

type Sort = 'date' | 'price' | 'name';

export default function Subscriptions() {
  const { c } = useTheme();
  const { subscriptions, today, preferences, canAddMore } = useStore();
  const [status, setStatus] = useState<SubscriptionStatus>('active');
  const [category, setCategory] = useState<CategoryId | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('date');

  const counts = useMemo(
    () => ({
      active: subscriptions.filter((s) => s.status === 'active').length,
      paused: subscriptions.filter((s) => s.status === 'paused').length,
      cancelled: subscriptions.filter((s) => s.status === 'cancelled').length,
    }),
    [subscriptions],
  );

  const usedCategories = CATEGORIES.filter((cat) => subscriptions.some((s) => s.category === cat.id && s.status === status));

  const list = subscriptions
    .filter((s) => s.status === status)
    .filter((s) => !category || s.category === category)
    .filter((s) => !query.trim() || s.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'price') return monthlyEquivalent(b.amountMinor, b.cycle) - monthlyEquivalent(a.amountMinor, a.cycle);
      return a.nextDate.localeCompare(b.nextDate);
    });

  const limitUsed = counts.active + counts.paused;

  return (
    <Screen>
      <LargeTitle
        title="Subscriptions"
        right={<IconButton icon="add" label="Add subscription" onPress={() => openAddSubscription(canAddMore)} />}
      />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          backgroundColor: c.card,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c.border,
          paddingHorizontal: space.md,
        }}
      >
        <Ionicons name="search" size={18} color={c.textSecondary} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search"
          placeholderTextColor={c.textSecondary}
          accessibilityLabel="Search subscriptions"
          style={[type.body, { flex: 1, color: c.text, paddingVertical: 10 }]}
        />
      </View>

      <Segmented
        value={status}
        onChange={(v) => {
          setStatus(v);
          setCategory(null);
        }}
        options={[
          { value: 'active', label: `Active ${counts.active}` },
          { value: 'paused', label: `Paused ${counts.paused}` },
          { value: 'cancelled', label: `Cancelled ${counts.cancelled}` },
        ]}
      />

      {usedCategories.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          <Chip label="All" selected={!category} onPress={() => setCategory(null)} />
          {usedCategories.map((cat) => (
            <Chip
              key={cat.id}
              label={cat.name}
              icon={cat.icon as never}
              selected={category === cat.id}
              onPress={() => setCategory(category === cat.id ? null : cat.id)}
            />
          ))}
        </ScrollView>
      ) : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="footnote" muted>
          {list.length} {list.length === 1 ? 'subscription' : 'subscriptions'}
        </Text>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          {(['date', 'price', 'name'] as Sort[]).map((s) => (
            <Text
              key={s}
              variant="footnote"
              color={sort === s ? c.accent : c.textSecondary}
              style={{ fontWeight: sort === s ? '700' : '500' }}
              accessibilityRole="button"
              accessibilityState={{ selected: sort === s }}
              onPress={() => setSort(s)}
            >
              {s === 'date' ? 'Next date' : s === 'price' ? 'Cost' : 'Name'}
            </Text>
          ))}
        </View>
      </View>

      {list.length ? (
        <Card padded={false}>
          {list.map((s, i) => (
            <React.Fragment key={s.id}>
              {i ? <Divider inset={72} /> : null}
              <SubscriptionRow sub={s} today={today} />
            </React.Fragment>
          ))}
        </Card>
      ) : (
        <EmptyState
          icon={status === 'active' ? 'layers-outline' : status === 'paused' ? 'pause-circle-outline' : 'close-circle-outline'}
          title={query ? 'No matches' : status === 'active' ? 'No active subscriptions' : `Nothing ${status}`}
          body={
            status === 'active'
              ? 'Add the services you pay for to see totals and get reminders.'
              : status === 'paused'
                ? 'Paused subscriptions are kept but excluded from totals and reminders.'
                : 'Subscriptions you cancel are kept here for your records.'
          }
          action={status === 'active' && !query ? <Button title="Add subscription" icon="add" onPress={() => openAddSubscription(canAddMore)} /> : undefined}
        />
      )}

      {!preferences.pro ? (
        <Text variant="footnote" muted style={{ textAlign: 'center' }}>
          Free plan: {Math.min(limitUsed, FREE_SUBSCRIPTION_LIMIT)} of {FREE_SUBSCRIPTION_LIMIT} subscriptions used
        </Text>
      ) : null}
    </Screen>
  );
}
