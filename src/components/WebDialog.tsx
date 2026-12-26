import React, { useEffect, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';

import { radius, space, useTheme } from './theme';
import { Button, Text } from './ui';

export type DialogButton = { text: string; style?: 'default' | 'cancel' | 'destructive' };
type Request = { title: string; message?: string; buttons: DialogButton[]; resolve: (index: number) => void };

let show: ((r: Request) => void) | null = null;
const waiting: Request[] = [];

/**
 * An in-page dialog for the web. Browsers' own confirm and alert pop-ups are blocked inside
 * embedded previews (and look out of place), so web builds show this instead of Alert.alert.
 * Resolves with the index of the button pressed, or -1 when dismissed.
 */
export function webDialog(title: string, message: string | undefined, buttons: DialogButton[]): Promise<number> {
  return new Promise((resolve) => {
    const r = { title, message, buttons, resolve };
    if (show) show(r);
    else waiting.push(r);
  });
}

/** Mount once near the root of the app. */
export function WebDialogHost() {
  const { c } = useTheme();
  const [queue, setQueue] = useState<Request[]>(() => waiting.splice(0));

  useEffect(() => {
    show = (r) => setQueue((q) => [...q, r]);
    return () => {
      show = null;
    };
  }, []);

  const current = queue[0];
  if (!current) return null;
  const close = (index: number) => {
    current.resolve(index);
    setQueue((q) => q.slice(1));
  };
  const cancelIndex = current.buttons.findIndex((b) => b.style === 'cancel');

  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => close(cancelIndex)}>
      <Pressable
        accessibilityLabel="Close"
        onPress={() => close(cancelIndex)}
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center', padding: space.xl }}
      >
        <Pressable
          accessibilityRole="alert"
          onPress={() => {}}
          style={{ width: '100%', maxWidth: 340, backgroundColor: c.card, borderRadius: radius.xl, padding: space.xl, gap: space.md }}
        >
          <Text variant="headline">{current.title}</Text>
          {current.message ? <Text muted>{current.message}</Text> : null}
          <View style={{ gap: space.sm, marginTop: space.sm }}>
            {current.buttons.map((b, i) => (
              <Button
                key={i}
                title={b.text}
                kind={b.style === 'destructive' ? 'danger' : b.style === 'cancel' ? 'plain' : 'primary'}
                onPress={() => close(i)}
              />
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
