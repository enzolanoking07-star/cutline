import { Alert, Platform } from 'react-native';
import { hasDialogHost, showDialog } from './dialog';

/**
 * Cross-platform confirm dialog. On web it uses the app's own dialog (DialogHost):
 * Alert.alert has no buttons there, and browsers may silently block window.confirm.
 */
export function confirm(title: string, message: string, confirmLabel = 'Bekräfta', destructive = false): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (hasDialogHost()) return showDialog({ title, message, confirmLabel, cancelLabel: 'Behåll', destructive });
    return Promise.resolve(globalThis.confirm?.(`${title}\n\n${message}`) ?? true);
  }
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Behåll', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]),
  );
}

export function notify(title: string, message?: string) {
  if (Platform.OS === 'web') {
    if (hasDialogHost()) void showDialog({ title, message, confirmLabel: 'OK' });
    else globalThis.alert?.(message ? `${title}\n\n${message}` : title);
  } else Alert.alert(title, message);
}
