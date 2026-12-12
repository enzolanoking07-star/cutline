import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { answerDialog, DialogRequest, subscribeDialogs } from '@/lib/dialog';
import { colors, radius, spacing } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';

/** Renders the in-app confirm/alert dialogs queued by lib/confirm on web. */
export function DialogHost() {
  const [queue, setQueue] = useState<DialogRequest[]>([]);
  useEffect(() => subscribeDialogs(setQueue), []);
  const d = queue[0];
  return (
    <Modal visible={!!d} transparent animationType="fade" onRequestClose={() => answerDialog(false)}>
      <Pressable style={styles.backdrop} onPress={() => answerDialog(false)} accessibilityLabel="Stäng">
        {d && (
          <Pressable style={styles.card} onPress={() => {}} accessibilityRole="alert">
            <AppText variant="heading">{d.title}</AppText>
            {!!d.message && <AppText color="textSecondary">{d.message}</AppText>}
            <View style={styles.row}>
              {d.cancelLabel && <Button title={d.cancelLabel} variant="ghost" onPress={() => answerDialog(false)} style={styles.btn} />}
              <Button title={d.confirmLabel} variant={d.destructive ? 'danger' : 'primary'} onPress={() => answerDialog(true)} style={styles.btn} />
            </View>
          </Pressable>
        )}
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  card: { width: '100%', maxWidth: 380, backgroundColor: colors.surfaceRaised, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.xl, gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  btn: { flex: 1 },
});
