import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { IdentityRow, PayoutsRow } from '@/components/account/AccountRows';
import { LegalRows } from '@/components/account/LegalRows';
import { SwitchRoleRow } from '@/components/account/SwitchRoleRow';
import { AppText, Avatar, Button, Card, ListGroup, ListRow, PressableScale, Screen } from '@/components/ui';
import { useMyBarber } from '@/hooks/useMyBarber';
import { profileStrength } from '@/lib/profileStrength';
import { SERVICE_LOCATIONS, serviceLocationsOf } from '@/lib/serviceLocations';
import { useSession } from '@/state/Session';
import { colors, radius, spacing } from '@/theme';

/** "Min profil": a settings-style menu. Each row opens a small page with its own save. */
export default function ManageProfile() {
  const { barber, loading } = useMyBarber();
  const { signOut } = useSession();

  if (!barber) return loading ? <ActivityIndicator color={colors.text} style={{ flex: 1, backgroundColor: colors.background }} /> : null;

  const strength = profileStrength(barber);
  const go = (href: Href) => () => router.push(href);
  const services = barber.services.filter((s) => s.isActive).length;
  const days = barber.workingHours.length;
  const places = serviceLocationsOf(barber).map((k) => SERVICE_LOCATIONS.find((l) => l.key === k)?.label).filter(Boolean);

  return (
    <Screen>
      <AppText variant="title" style={{ paddingTop: spacing.md }}>
        Min profil
      </AppText>

      <Card style={styles.head}>
        <View style={styles.headRow}>
          <Avatar uri={barber.avatarUrl || undefined} name={barber.displayName} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="heading" numberOfLines={1}>
              {barber.displayName}
            </AppText>
            <AppText variant="caption" color="textSecondary">
              Profilen är {strength.percent} % klar
            </AppText>
          </View>
        </View>
        <View style={styles.bar}>
          <View style={[styles.fill, { width: `${strength.percent}%` }]} />
        </View>
        {strength.missing.length > 0 && (
          <View>
            <AppText variant="caption" color="textSecondary" style={{ marginBottom: 2 }}>
              Kompletta profiler får fler bokningar. Det här saknas:
            </AppText>
            {strength.missing.map((m) => (
              <PressableScale key={m.key} onPress={go(m.route)} style={styles.missingRow} accessibilityLabel={m.label}>
                <Ionicons name="ellipse-outline" size={16} color={colors.textMuted} />
                <AppText variant="caption" style={{ flex: 1 }}>
                  {m.label}
                </AppText>
                <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
              </PressableScale>
            ))}
          </View>
        )}
        <Button title="Förhandsvisa" variant="secondary" size="sm" icon="eye-outline" onPress={go(`/barber/${barber.id}`)} />
      </Card>

      <View style={styles.groups}>
        <ListGroup title="Din profil">
          <ListRow icon="camera-outline" label="Bilder" value={`${barber.portfolio.length} i portfolio`} onPress={go('/settings/photos')} />
          <ListRow icon="create-outline" label="Om dig" last onPress={go('/settings/about')} />
        </ListGroup>

        <ListGroup title="Ditt jobb">
          <ListRow icon="cut-outline" label="Tjänster och priser" value={services ? `${services} st` : 'Saknas'} onPress={go('/settings/services')} />
          <ListRow icon="time-outline" label="Arbetstider" value={days ? `${days} dagar` : 'Saknas'} onPress={go('/settings/hours')} />
          <ListRow icon="location-outline" label="Var och vem du klipper" value={places.length === 1 ? places[0] : `${places.length} platser`} last onPress={go('/settings/place')} />
        </ListGroup>

        <ListGroup title="Konto">
          <ListRow icon="notifications-outline" label="Notiser och recensioner" onPress={go('/settings/alerts')} />
          <PayoutsRow barberId={barber.id} />
          <IdentityRow verified={!!barber.identityVerified} />
          <LegalRows barber />
          <SwitchRoleRow to="customer" />
          <ListRow
            icon="log-out-outline"
            label="Logga ut"
            last
            onPress={() => {
              signOut();
              router.replace('/');
            }}
          />
        </ListGroup>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.md, marginTop: spacing.lg },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bar: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceHigh, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent, borderRadius: radius.pill },
  missingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
  groups: { gap: spacing.xl, marginTop: spacing.xl, marginBottom: spacing.xl },
});
