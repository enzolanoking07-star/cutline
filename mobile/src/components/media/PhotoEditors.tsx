import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { AppText, Avatar, Button, PressableScale, RemoteImage } from '@/components/ui';
import { useUpload } from '@/hooks/useUpload';
import { confirm } from '@/lib/confirm';
import { PORTFOLIO_LIMIT } from '@/lib/mediaRules';
import { pickImage } from '@/lib/pickImage';
import { colors, radius, spacing } from '@/theme';
import type { LocalImage, PortfolioItem } from '@/types/models';

/** Round profile photo with change / remove. */
export function AvatarEditor({ uri, name, onChange }: { uri?: string; name: string; onChange: (image: LocalImage | null) => Promise<unknown> }) {
  const { busy, run } = useUpload();
  const change = async () => {
    const img = await pickImage('avatar');
    if (img) await run('change', () => onChange(img));
  };
  const remove = async () => {
    if (await confirm('Ta bort bilden?', 'Dina initialer visas i stället.', 'Ta bort', true)) await run('remove', () => onChange(null));
  };
  return (
    <View style={styles.avatarWrap}>
      <Pressable onPress={change} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Byt profilbild">
        <Avatar uri={uri} name={name} size={96} ring />
        {busy && (
          <View style={[StyleSheet.absoluteFill, styles.avatarBusy]}>
            <ActivityIndicator color={colors.text} />
          </View>
        )}
        <View style={styles.cameraBadge}>
          <Ionicons name="camera" size={14} color={colors.textInverse} />
        </View>
      </Pressable>
      <View style={styles.row}>
        <Button title={uri ? 'Byt bild' : 'Lägg till bild'} size="sm" variant="ghost" icon="camera-outline" onPress={change} disabled={!!busy} />
        {!!uri && <Button title="Ta bort" size="sm" variant="ghost" onPress={remove} disabled={!!busy} />}
      </View>
    </View>
  );
}

/** 16:9 cover image shown on the barber's public profile and in search results. */
export function CoverEditor({ uri, onChange }: { uri?: string; onChange: (image: LocalImage | null) => Promise<unknown> }) {
  const { busy, run } = useUpload();
  const change = async () => {
    const img = await pickImage('cover');
    if (img) await run('change', () => onChange(img));
  };
  const remove = async () => {
    if (await confirm('Ta bort omslagsbilden?', 'Din första portfoliobild används i stället.', 'Ta bort', true)) await run('remove', () => onChange(null));
  };
  return (
    <View style={{ gap: spacing.sm }}>
      <PressableScale onPress={change} disabled={!!busy} style={[styles.cover, !uri && styles.dashed]} accessibilityLabel={uri ? 'Byt omslagsbild' : 'Lägg till omslagsbild'}>
        {uri ? (
          <RemoteImage uri={uri} style={StyleSheet.absoluteFill} />
        ) : (
          <View style={styles.center}>
            <Ionicons name="image-outline" size={26} color={colors.textSecondary} />
            <AppText variant="caption" color="textSecondary">
              Lägg till en omslagsbild
            </AppText>
          </View>
        )}
        {busy && (
          <View style={[StyleSheet.absoluteFill, styles.overlay]}>
            <ActivityIndicator color={colors.text} />
          </View>
        )}
      </PressableScale>
      {!!uri && (
        <View style={styles.row}>
          <Button title="Byt omslag" size="sm" variant="secondary" icon="image-outline" onPress={change} disabled={!!busy} />
          <Button title="Ta bort" size="sm" variant="ghost" onPress={remove} disabled={!!busy} />
        </View>
      )}
    </View>
  );
}

/** Grid of portfolio photos: add (with local preview while uploading) and remove. */
export function PortfolioEditor({
  items,
  onAdd,
  onRemove,
}: {
  items: PortfolioItem[];
  onAdd: (image: LocalImage) => Promise<unknown>;
  onRemove: (item: PortfolioItem) => Promise<unknown>;
}) {
  const { busy, run } = useUpload();
  const [pending, setPending] = useState<string>();
  const full = items.length >= PORTFOLIO_LIMIT;

  const add = async () => {
    const img = await pickImage('portfolio');
    if (!img) return;
    setPending(img.uri);
    await run('add', () => onAdd(img));
    setPending(undefined);
  };
  const remove = async (item: PortfolioItem) => {
    if (await confirm('Ta bort bilden?', 'Den tas bort från din publika profil.', 'Ta bort', true)) await run(item.id, () => onRemove(item));
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.grid}>
        {!full && (
          <PressableScale onPress={add} disabled={!!busy} style={[styles.tile, styles.dashed, styles.center]} accessibilityLabel="Lägg till portfoliobild">
            <Ionicons name="add" size={28} color={colors.textSecondary} />
            <AppText variant="caption" color="textSecondary">
              Lägg till
            </AppText>
          </PressableScale>
        )}
        {pending && (
          <View style={styles.tile}>
            <RemoteImage uri={pending} style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, styles.overlay]}>
              <ActivityIndicator color={colors.text} />
            </View>
          </View>
        )}
        {items.map((p) => (
          <Pressable key={p.id} onPress={() => remove(p)} disabled={!!busy} style={styles.tile} accessibilityRole="button" accessibilityLabel={`Ta bort portfoliobild${p.caption ? `: ${p.caption}` : ''}`}>
            <RemoteImage uri={p.imageUrl} style={StyleSheet.absoluteFill} />
            {busy === p.id ? (
              <View style={[StyleSheet.absoluteFill, styles.overlay]}>
                <ActivityIndicator color={colors.text} />
              </View>
            ) : (
              <View style={styles.removeBadge}>
                <Ionicons name="close" size={14} color={colors.text} />
              </View>
            )}
          </Pressable>
        ))}
      </View>
      <AppText variant="caption" color="textMuted">
        {items.length}/{PORTFOLIO_LIMIT} bilder · tryck på en bild för att ta bort den
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  avatarWrap: { alignItems: 'center', gap: spacing.md },
  avatarBusy: { borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  cameraBadge: { position: 'absolute', right: 2, bottom: 2, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.background },
  row: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' },
  cover: { aspectRatio: 16 / 9, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
  dashed: { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  overlay: { backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  tile: { width: '32.5%', aspectRatio: 1, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surface },
  removeBadge: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
});
