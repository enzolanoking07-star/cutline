import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { FormMessage } from '@/components/auth';
import { AppText, Button } from '@/components/ui';
import { AREAS } from '@/lib/areas';
import { useUserLocation } from '@/state/Location';
import { colors, radius, screenPadding, spacing } from '@/theme';

/** Choose where to search from: device location or a Stockholm area. */
export default function LocationPicker() {
  const loc = useUserLocation();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <AppText color="textSecondary">Avstånd och ”Närmast” räknas härifrån. Din position sparas aldrig på våra servrar.</AppText>

      <Button
        title={loc.source === 'device' ? 'Uppdatera min position' : 'Använd min nuvarande position'}
        icon="navigate"
        loading={loc.locating}
        onPress={async () => {
          if (await loc.useDeviceLocation()) close();
        }}
      />
      {loc.problem === 'denied' && (
        <View style={{ gap: spacing.sm }}>
          <FormMessage>Platsåtkomst är avstängd. Du kan slå på den i Inställningar eller välja ett område nedan.</FormMessage>
          {Platform.OS !== 'web' && <Button title="Öppna Inställningar" variant="ghost" size="sm" onPress={() => Linking.openSettings()} />}
        </View>
      )}
      {loc.problem === 'unavailable' && <FormMessage>Vi kunde inte hitta din position just nu. Välj ett område nedan eller försök igen.</FormMessage>}

      <View style={{ gap: spacing.sm }}>
        <AppText variant="label" color="textSecondary">
          Eller välj ett område
        </AppText>
        <View style={styles.list}>
          {AREAS.map((a, i) => {
            const selected = loc.source === 'area' && loc.label === a.name;
            return (
              <Pressable
                key={a.name}
                onPress={() => {
                  loc.chooseArea(a);
                  close();
                }}
                accessibilityRole="button"
                accessibilityLabel={a.name}
                accessibilityState={{ selected }}
                style={({ pressed }) => [styles.row, i < AREAS.length - 1 && styles.border, pressed && { backgroundColor: colors.surfaceRaised }]}
              >
                <Ionicons name="location-outline" size={18} color={colors.textSecondary} />
                <View style={{ flex: 1 }}>
                  <AppText>{a.name}</AppText>
                  {a.city !== a.name && (
                    <AppText variant="caption" color="textMuted">
                      {a.city}
                    </AppText>
                  )}
                </View>
                {selected && <Ionicons name="checkmark" size={20} color={colors.text} />}
              </Pressable>
            );
          })}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: screenPadding, gap: spacing.xl, paddingBottom: spacing.huge },
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 54 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
