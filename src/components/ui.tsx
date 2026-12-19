import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import {
  Platform,
  Pressable,
  type PressableProps,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  Text as RNText,
  type TextProps,
  TextInput,
  type TextInputProps,
  View,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FLOATING_BAR_SPACE, radius, space, type, useTheme } from './theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
}

type Variant = keyof typeof type;

export function Text({
  variant = 'body',
  muted,
  color,
  style,
  ...rest
}: TextProps & { variant?: Variant; muted?: boolean; color?: string }) {
  const { c } = useTheme();
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      style={[type[variant], { color: color ?? (muted ? c.textSecondary : c.text) }, style]}
      {...rest}
    />
  );
}

export function Screen({
  children,
  scroll = true,
  contentStyle,
  header,
  safeTop = true,
  ...rest
}: ScrollViewProps & { scroll?: boolean; contentStyle?: ViewStyle; header?: React.ReactNode; safeTop?: boolean }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const content = (
    <View style={[{ padding: space.lg, gap: space.lg, paddingBottom: FLOATING_BAR_SPACE + space.lg }, contentStyle]}>{children}</View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.surface, paddingTop: safeTop ? insets.top : 0 }}>
      {header}
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" {...rest}>
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </View>
  );
}

export function LargeTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: space.sm }}>
      <View style={{ flex: 1 }}>
        {subtitle ? (
          <Text variant="footnote" muted style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
            {subtitle}
          </Text>
        ) : null}
        <Text variant="largeTitle" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

export function Card({ style, padded = true, onPress, ...rest }: ViewProps & { padded?: boolean; onPress?: () => void }) {
  const { c } = useTheme();
  const cardStyle = [
    {
      backgroundColor: c.card,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.border,
      padding: padded ? space.lg : 0,
      overflow: 'hidden' as const,
    },
    style,
  ];
  if (onPress) {
    return (
      <Pressable
        onPress={() => {
          tap();
          onPress();
        }}
        style={({ pressed }) => [cardStyle, { opacity: pressed ? 0.8 : 1 }]}
        {...(rest as PressableProps)}
      />
    );
  }
  return <View style={cardStyle} {...rest} />;
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: -space.xs }}>
      <Text variant="headline" accessibilityRole="header">
        {title}
      </Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button">
          <Text variant="subhead" color={c.accent}>
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Button({
  title,
  icon,
  kind = 'primary',
  style,
  disabled,
  onPress,
  ...rest
}: PressableProps & { title: string; icon?: IconName; kind?: 'primary' | 'secondary' | 'plain' | 'danger'; style?: ViewStyle }) {
  const { c } = useTheme();
  const bg = { primary: c.accent, secondary: c.accentSoft, plain: 'transparent', danger: c.errorSoft }[kind];
  const fg = { primary: c.onAccent, secondary: c.accent, plain: c.accent, danger: c.error }[kind];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={(e) => {
        tap();
        onPress?.(e);
      }}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: radius.md,
          paddingVertical: 14,
          paddingHorizontal: space.lg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
        },
        style,
      ]}
      {...rest}
    >
      {icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text variant="headline" color={fg}>
        {title}
      </Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label }: { icon: IconName; onPress: () => void; label: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      hitSlop={8}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: c.accent,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <Ionicons name={icon} size={22} color={c.onAccent} />
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
}) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 999,
        backgroundColor: selected ? c.accent : c.card,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: selected ? c.accent : c.border,
      }}
    >
      {icon ? <Ionicons name={icon} size={15} color={selected ? c.onAccent : c.text} /> : null}
      <Text variant="subhead" color={selected ? c.onAccent : c.text} style={{ fontWeight: '500' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { c, isDark } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', backgroundColor: isDark ? c.card : '#E9EBEF', borderRadius: radius.sm, padding: 2 }}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              tap();
              onChange(o.value);
            }}
            style={{
              flex: 1,
              paddingVertical: 7,
              borderRadius: radius.sm - 2,
              alignItems: 'center',
              backgroundColor: selected ? (isDark ? c.border : c.card) : 'transparent',
            }}
          >
            <Text variant="footnote" style={{ fontWeight: selected ? '600' : '500' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Monogram({ name, color, size = 44 }: { name: string; color: string; size?: number }) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <RNText style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{letters || '?'}</RNText>
    </View>
  );
}

export function Row({
  title,
  subtitle,
  left,
  right,
  onPress,
  chevron,
  destructive,
}: {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
}) {
  const { c } = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.lg }}>
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" color={destructive ? c.error : undefined} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" muted numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {chevron ? <Ionicons name="chevron-forward" size={18} color={c.textSecondary} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({ backgroundColor: pressed ? c.surface : 'transparent' })}
    >
      {body}
    </Pressable>
  );
}

export function Divider({ inset = space.lg }: { inset?: number }) {
  const { c } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginLeft: inset }} />;
}

export function Field({
  label,
  error,
  hint,
  style,
  ...rest
}: TextInputProps & { label: string; error?: string; hint?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text variant="footnote" muted style={{ fontWeight: '600' }}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.textSecondary}
        style={[
          type.body,
          {
            color: c.text,
            backgroundColor: c.card,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: error ? c.error : c.border,
            paddingHorizontal: space.md,
            paddingVertical: 12,
          },
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Text variant="footnote" color={c.error}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="footnote" muted>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function Badge({ label, tone = 'info' }: { label: string; tone?: 'info' | 'warning' | 'success' | 'error' | 'neutral' }) {
  const { c } = useTheme();
  const map = {
    info: [c.accentSoft, c.accent],
    warning: [c.warningSoft, c.warning],
    success: [c.successSoft, c.success],
    error: [c.errorSoft, c.error],
    neutral: [c.surface, c.textSecondary],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, alignSelf: 'flex-start' }}>
      <Text variant="caption" color={fg} style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <Card style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xxl }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={26} color={c.accent} />
      </View>
      <Text variant="headline" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      <Text variant="subhead" muted style={{ textAlign: 'center', maxWidth: 280 }}>
        {body}
      </Text>
      {action ? <View style={{ marginTop: space.sm, alignSelf: 'stretch' }}>{action}</View> : null}
    </Card>
  );
}
