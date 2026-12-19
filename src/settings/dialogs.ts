import { Alert, Platform } from 'react-native';

import { webDialog } from '../components/WebDialog';

/** Asks before something that can't be undone. Resolves true when the user continues. */
export function confirmAction(title: string, message: string, ok: string, cancel: string, destructive = true): Promise<boolean> {
  if (Platform.OS === 'web')
    return webDialog(title, message, [{ text: cancel, style: 'cancel' }, { text: ok, style: destructive ? 'destructive' : 'default' }]).then((i) => i === 1);
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: cancel, style: 'cancel', onPress: () => resolve(false) },
        { text: ok, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}

/** Tells the user how an action went. */
export function notify(title: string, message?: string) {
  if (Platform.OS === 'web') void webDialog(title, message, [{ text: 'OK' }]);
  else Alert.alert(title, message);
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
