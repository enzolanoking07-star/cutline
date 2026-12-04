import { StyleSheet, View } from 'react-native';
import { AppText, PressableScale } from '@/components/ui';
import { formatTime } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';
import type { TimeSlot } from '@/types/models';

interface Props {
  slots: TimeSlot[];
  selected?: string;
  onSelect: (slot: TimeSlot) => void;
}

/** Only available slots are tappable; taken ones are shown struck-through for context. */
export function TimeSlotGrid({ slots, selected, onSelect }: Props) {
  return (
    <View style={styles.grid}>
      {slots.map((s) => {
        const active = s.startsAt === selected;
        return (
          <PressableScale
            key={s.startsAt}
            disabled={!s.available}
            onPress={() => onSelect(s)}
            accessibilityLabel={`${formatTime(s.startsAt)} ${s.available ? 'available' : 'unavailable'}`}
            accessibilityState={{ selected: active, disabled: !s.available }}
            style={[styles.slot, active && styles.active]}
          >
            <AppText
              variant="caption"
              color={active ? 'textInverse' : s.available ? 'text' : 'textMuted'}
              style={[{ fontWeight: '600' }, !s.available && { textDecorationLine: 'line-through' }]}
            >
              {formatTime(s.startsAt)}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  slot: { width: '23%', height: 42, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  active: { backgroundColor: colors.text, borderColor: colors.text },
});
