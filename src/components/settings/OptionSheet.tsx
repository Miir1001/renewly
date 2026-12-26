import Ionicons from '@expo/vector-icons/Ionicons';
import React from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, space, useTheme } from '../theme';
import { Divider, tap, Text } from '../ui';

export interface SheetOption<T extends string> {
  value: T;
  label: string;
  detail?: string;
}

/** A bottom sheet with a checked list: appearance, language, currency. Picking closes it. */
export function OptionSheet<T extends string>({
  visible,
  title,
  hint,
  options,
  value,
  onSelect,
  onClose,
  closeLabel,
}: {
  visible: boolean;
  title: string;
  hint?: string;
  options: SheetOption<T>[];
  value: T;
  onSelect: (v: T) => void;
  onClose: () => void;
  closeLabel: string;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} accessibilityLabel={closeLabel} accessibilityRole="button" />
      <View
        accessibilityViewIsModal
        style={{
          backgroundColor: c.surface,
          borderTopLeftRadius: radius.sheet,
          borderTopRightRadius: radius.sheet,
          paddingTop: space.sm,
          paddingBottom: insets.bottom + space.lg,
          maxHeight: '80%',
        }}
      >
        <View style={{ alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: c.border, marginBottom: space.md }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, marginBottom: space.md }}>
          <Text variant="headline" accessibilityRole="header" style={{ flex: 1 }}>
            {title}
          </Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={closeLabel}>
            <Text variant="headline" color={c.accent}>
              {closeLabel}
            </Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}>
          <View accessibilityRole="radiogroup" style={{ backgroundColor: c.card, borderRadius: radius.lg, overflow: 'hidden' }}>
            {options.map((o, i) => {
              const selected = o.value === value;
              return (
                <React.Fragment key={o.value}>
                  {i > 0 ? <Divider /> : null}
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={[o.label, o.detail].filter(Boolean).join(', ')}
                    onPress={() => {
                      tap();
                      onSelect(o.value);
                      onClose();
                    }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      minHeight: 48,
                      paddingHorizontal: space.lg,
                      paddingVertical: space.sm,
                      backgroundColor: pressed ? c.surface : 'transparent',
                    })}
                  >
                    <View style={{ flex: 1 }}>
                      <Text variant="body">{o.label}</Text>
                      {o.detail ? (
                        <Text variant="footnote" muted>
                          {o.detail}
                        </Text>
                      ) : null}
                    </View>
                    {selected ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
                  </Pressable>
                </React.Fragment>
              );
            })}
          </View>
          {hint ? (
            <Text variant="footnote" muted style={{ paddingHorizontal: space.sm }}>
              {hint}
            </Text>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}
