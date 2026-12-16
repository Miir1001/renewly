import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Pressable, View } from 'react-native';

import { addMonths, daysInMonth, formatDate, type ISODate, parseISODate, toISODate, weekday } from '../lib/dates';
import { space, useTheme } from './theme';
import { tap, Text } from './ui';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function MonthGrid({
  month,
  onMonthChange,
  selected,
  onSelect,
  today,
  markers = {},
}: {
  /** Any date inside the month to show. */
  month: ISODate;
  onMonthChange: (month: ISODate) => void;
  selected?: ISODate;
  onSelect: (date: ISODate) => void;
  today: ISODate;
  /** Up to three dot colours per date. */
  markers?: Record<ISODate, string[]>;
}) {
  const { c } = useTheme();
  const { y, m } = parseISODate(month);
  const first = toISODate({ y, m, d: 1 });
  const lead = weekday(first);
  const count = daysInMonth(y, m);
  const cells: (ISODate | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: count }, (_, i) => toISODate({ y, m, d: i + 1 })),
  ];
  while (cells.length % 7) cells.push(null);

  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="headline">{formatDate(first, { month: 'long', year: 'numeric' })}</Text>
        <View style={{ flexDirection: 'row', gap: space.lg }}>
          <Pressable accessibilityLabel="Previous month" hitSlop={10} onPress={() => (tap(), onMonthChange(addMonths(first, -1)))}>
            <Ionicons name="chevron-back" size={22} color={c.accent} />
          </Pressable>
          <Pressable accessibilityLabel="Next month" hitSlop={10} onPress={() => (tap(), onMonthChange(addMonths(first, 1)))}>
            <Ionicons name="chevron-forward" size={22} color={c.accent} />
          </Pressable>
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS.map((d, i) => (
          <Text key={i} variant="caption" muted style={{ flex: 1, textAlign: 'center' }}>
            {d}
          </Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, row) => (
        <View key={row} style={{ flexDirection: 'row' }}>
          {cells.slice(row * 7, row * 7 + 7).map((date, i) => {
            if (!date) return <View key={i} style={{ flex: 1, height: 44 }} />;
            const isSel = date === selected;
            const isToday = date === today;
            const dots = markers[date] ?? [];
            return (
              <Pressable
                key={date}
                accessibilityRole="button"
                accessibilityLabel={`${formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}${dots.length ? `, ${dots.length} payment${dots.length > 1 ? 's' : ''}` : ''}`}
                accessibilityState={{ selected: isSel }}
                onPress={() => (tap(), onSelect(date))}
                style={{ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isSel ? c.accent : 'transparent',
                  }}
                >
                  <Text
                    variant="callout"
                    color={isSel ? c.onAccent : isToday ? c.accent : c.text}
                    style={{ fontWeight: isToday || isSel ? '700' : '400' }}
                  >
                    {parseISODate(date).d}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 2, height: 5, marginTop: 1 }}>
                  {dots.slice(0, 3).map((color, j) => (
                    <View key={j} style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: color }} />
                  ))}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
