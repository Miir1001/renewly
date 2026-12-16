import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDate, type ISODate } from '../lib/dates';
import { MonthGrid } from './MonthGrid';
import { radius, space, useTheme } from './theme';
import { Text } from './ui';

/** A date input that expands an inline calendar; no native date picker needed. */
export function DateField({
  label,
  value,
  onChange,
  today,
  hint,
}: {
  label: string;
  value: ISODate;
  onChange: (d: ISODate) => void;
  today: ISODate;
  hint?: string;
}) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(value);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="footnote" muted style={{ fontWeight: '600' }}>
        {label}
      </Text>
      <View style={{ backgroundColor: c.card, borderRadius: radius.md, borderWidth: 1, borderColor: open ? c.accent : c.border }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${formatDate(value, { day: 'numeric', month: 'long', year: 'numeric' })}`}
          accessibilityState={{ expanded: open }}
          onPress={() => {
            setMonth(value);
            setOpen((o) => !o);
          }}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.md, paddingVertical: 12 }}
        >
          <Text variant="body">{formatDate(value, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</Text>
          <Ionicons name={open ? 'chevron-up' : 'calendar-outline'} size={18} color={c.accent} />
        </Pressable>
        {open ? (
          <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, padding: space.md }}>
            <MonthGrid
              month={month}
              onMonthChange={setMonth}
              selected={value}
              today={today}
              onSelect={(d) => {
                onChange(d);
                setOpen(false);
              }}
            />
          </View>
        ) : null}
      </View>
      {hint ? (
        <Text variant="footnote" muted>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
