import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Linking, Platform } from 'react-native';
import type { LocalImage } from '@/types/models';
import { base64ByteLength } from './base64';
import { notify } from './confirm';
import { centerCrop, fitWithin, MEDIA_RULES, MediaKind } from './mediaRules';

type Source = 'camera' | 'library';

/** Native: ask camera or library. Web: library (file dialog) only. */
function chooseSource(): Promise<Source | null> {
  if (Platform.OS === 'web') return Promise.resolve('library');
  return new Promise((resolve) =>
    Alert.alert('Lägg till bild', undefined, [
      { text: 'Ta bild', onPress: () => resolve('camera') },
      { text: 'Välj från biblioteket', onPress: () => resolve('library') },
      { text: 'Avbryt', style: 'cancel', onPress: () => resolve(null) },
    ], { cancelable: true, onDismiss: () => resolve(null) }),
  );
}

async function ensurePermission(source: Source): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  const res = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (res.granted) return true;
  Alert.alert(
    source === 'camera' ? 'Kameraåtkomst behövs' : 'Åtkomst till bilder behövs',
    'Tillåt åtkomst i Inställningar för att lägga till bilder i Cutline.',
    [{ text: 'Inte nu', style: 'cancel' }, { text: 'Öppna Inställningar', onPress: () => Linking.openSettings() }],
  );
  return false;
}

/**
 * Lets the user pick or take a photo, crops it to the kind's aspect ratio,
 * downsizes it and re-encodes it as JPEG (which also strips EXIF/GPS metadata).
 * Returns null if the user cancels.
 */
export async function pickImage(kind: MediaKind): Promise<LocalImage | null> {
  const rules = MEDIA_RULES[kind];
  const source = await chooseSource();
  if (!source || !(await ensurePermission(source))) return null;

  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: rules.aspect, quality: 1, exif: false };
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];

  try {
    const ctx = ImageManipulator.manipulate(asset.uri);
    const crop = centerCrop(asset.width, asset.height, rules.aspect);
    if (crop) ctx.crop(crop);
    const w = crop?.width ?? asset.width;
    const h = crop?.height ?? asset.height;
    const size = fitWithin(w, h, rules.maxEdge);
    if (size.width !== w) ctx.resize({ width: size.width });
    const ref = await ctx.renderAsync();
    // Lower the quality until the file fits the limit.
    for (const compress of [0.8, 0.65, 0.5]) {
      const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
      const bytes = saved.base64 ? base64ByteLength(saved.base64) : Infinity;
      if (saved.base64 && bytes <= rules.maxBytes) {
        return { uri: saved.uri, base64: saved.base64, mimeType: 'image/jpeg', width: saved.width, height: saved.height, sizeBytes: bytes };
      }
    }
    notify('Bilden är för stor', 'Välj en mindre bild.');
  } catch {
    notify('Bilden kunde inte användas', 'Prova en annan bild.');
  }
  return null;
}
