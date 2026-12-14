import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Card, PressableScale } from '@/components/ui';
import { LEVELS, levelProgress, POINTS } from '@/lib/levels';
import { useAsync } from '@/lib/useAsync';
import { api } from '@/services';
import { colors, radius, spacing } from '@/theme';

const RULES: [string, number][] = [
  ['Genomförd bokning i appen', POINTS.completed],
  ['Stamkund (2+ besök)', POINTS.repeatCustomer],
  ['5-stjärnig recension', POINTS.fiveStar],
  ['4-stjärnig recension', POINTS.fourStar],
  ['Recension med 1–2 stjärnor', POINTS.lowStar],
  ['Du avbokar en bekräftad tid', POINTS.barberCancellation],
  ['Anmälan som godkänns', POINTS.upheldReport],
];

/** The signed-in barber's level, progress to the next one and how points are earned. */
export function LevelCard({ refreshKey }: { refreshKey: number }) {
  const { data: stats } = useAsync(() => api.getMyLevelStats(), [refreshKey]);
  const [open, setOpen] = useState(false);
  if (!stats) return null;
  const p = levelProgress(stats);
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={styles.head}>
        <AppText variant="label" color="textSecondary">
          Din nivå
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {p.points} poäng
        </AppText>
      </View>
      <View style={styles.levelRow}>
        <Ionicons name={p.level.level >= 4 ? 'trophy' : 'ribbon-outline'} size={28} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <AppText variant="title">Nivå {p.level.level}</AppText>
          <AppText color="textSecondary">{p.level.name}</AppText>
        </View>
      </View>
      <View style={styles.steps} accessibilityLabel={`Nivå ${p.level.level} av 5`}>
        {LEVELS.map((l) => (
          <View key={l.level} style={[styles.step, l.level <= p.level.level && styles.stepDone]} />
        ))}
      </View>
      {p.next ? (
        <View style={{ gap: spacing.xs }}>
          <AppText style={{ fontWeight: '600' }}>
            Till nivå {p.next.level} ({p.next.name}):
          </AppText>
          <View style={styles.bar} accessibilityLabel={`${Math.round(p.fraction * 100)} procent till nästa nivå`}>
            <View style={[styles.barFill, { width: `${Math.round(p.fraction * 100)}%` }]} />
          </View>
          {p.tips.map((t) => (
            <AppText key={t} variant="caption" color="textSecondary">
              • {t}
            </AppText>
          ))}
        </View>
      ) : (
        <AppText variant="caption" color="textSecondary">
          {p.tips[0]}
        </AppText>
      )}
      <AppText variant="caption" color="textMuted">
        Högre nivå ger högre placering i sökningen. Från nivå 4 visas ett märke på din profil. Bara bokningar i appen räknas.
      </AppText>
      <PressableScale onPress={() => setOpen((o) => !o)} accessibilityLabel="Så får du poäng" style={styles.toggle}>
        <AppText variant="caption" style={{ fontWeight: '600' }}>
          Så får du poäng
        </AppText>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textSecondary} />
      </PressableScale>
      {open && (
        <View style={{ gap: 4 }}>
          {RULES.map(([label, pts]) => (
            <View key={label} style={styles.ruleRow}>
              <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
                {label}
              </AppText>
              <AppText variant="caption" color={pts > 0 ? 'success' : 'danger'} style={{ fontWeight: '700' }}>
                {pts > 0 ? `+${pts}` : `${pts}`}
              </AppText>
            </View>
          ))}
          <AppText variant="caption" color="textMuted" style={{ marginTop: spacing.xs }}>
            Nivå 4 kräver också minst 5 recensioner med snitt 4,3. Nivå 5 kräver minst 15 recensioner med snitt 4,6.
          </AppText>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  steps: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surfaceHigh },
  stepDone: { backgroundColor: colors.accent },
  bar: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: colors.accent, borderRadius: radius.pill },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.xs },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
