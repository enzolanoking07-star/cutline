import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateStrip } from '@/components/booking/DateStrip';
import { TimeSlotGrid } from '@/components/booking/TimeSlotGrid';
import { ServiceRow } from '@/components/barber/ServiceRow';
import { AppText, Avatar, Button, Card, Chip, Divider, EmptyState, TextField } from '@/components/ui';
import { FREE_CANCELLATION_HOURS } from '@/lib/bookingRules';
import { HOME_ADDRESS_MAX, SERVICE_LOCATIONS, homeAddressError, locationLabel, serviceLocationsOf } from '@/lib/serviceLocations';
import { formatDuration, formatPrice, formatShortDate, formatTime } from '@/lib/format';
import { useAsync } from '@/lib/useAsync';
import { api, DataSourceError } from '@/services';
import { SignInPrompt } from '@/components/auth';
import { useAppState } from '@/state/AppState';
import { useSession } from '@/state/Session';
import { colors, screenPadding, spacing } from '@/theme';
import type { Booking, ServiceLocation } from '@/types/models';

const DAYS_AHEAD = 21;
const NOTE_MAX = 200;

export default function BookAppointmentScreen() {
  const { barberId, serviceId } = useLocalSearchParams<{ barberId: string; serviceId?: string }>();
  const session = useSession();
  if (session.status !== 'signedIn') {
    const back = `/book/${encodeURIComponent(barberId)}${serviceId ? `?serviceId=${encodeURIComponent(serviceId)}` : ''}`;
    return <SignInPrompt title="Logga in för att boka" message="Skapa ett gratis konto eller logga in för att skicka förfrågan." redirect={back} />;
  }
  if (session.role !== 'customer') {
    return <EmptyState icon="person-outline" title="Endast för kundkonton" message="Bokningar görs från ett kundkonto." actionLabel="Gå tillbaka" onAction={() => router.back()} />;
  }
  return <BookAppointment />;
}

function BookAppointment() {
  const { barberId, serviceId: initialService } = useLocalSearchParams<{ barberId: string; serviceId?: string }>();
  const insets = useSafeAreaInsets();
  const { invalidate } = useAppState();
  const { data: barber, loading } = useAsync(() => api.getBarber(barberId), [barberId]);

  const days = useMemo(() => {
    const t = new Date();
    return Array.from({ length: DAYS_AHEAD }, (_, i) => new Date(t.getFullYear(), t.getMonth(), t.getDate() + i));
  }, []);

  const [serviceId, setServiceId] = useState<string | undefined>(initialService);
  const [date, setDate] = useState(days[0]);
  const [slot, setSlot] = useState<string>();
  const [note, setNote] = useState('');
  const [place, setPlace] = useState<ServiceLocation>();
  const [homeAddress, setHomeAddress] = useState('');
  const [addressTouched, setAddressTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const [confirmed, setConfirmed] = useState<Booking>();
  const [slotsVersion, setSlotsVersion] = useState(0);

  const services = barber?.services.filter((s) => s.isActive) ?? [];
  const service = services.find((s) => s.id === serviceId);
  const { data: slots, loading: slotsLoading } = useAsync(
    () => (service ? api.getSlots(barberId, service.id, date) : Promise.resolve([])),
    [barberId, service?.id, date.toDateString(), slotsVersion],
  );
  const openDays = new Set(barber?.workingHours.map((w) => w.weekday));
  const places = barber ? serviceLocationsOf(barber) : [];
  // One option needs no choice.
  const chosenPlace: ServiceLocation | undefined = places.length === 1 ? places[0] : place;
  const addressError = chosenPlace === 'customer_home' ? homeAddressError(homeAddress) : null;
  const ready = !!service && !!slot && !!chosenPlace && !addressError;

  async function submit() {
    if (!service || !slot || !chosenPlace) return;
    if (addressError) {
      setAddressTouched(true);
      return;
    }
    setSubmitting(true);
    setError(undefined);
    try {
      // Server re-validates availability; the client never trusts its own slot list.
      const booking = await api.createBooking({
        barberId,
        serviceId: service.id,
        startsAt: slot,
        note: note.trim() || undefined,
        locationType: chosenPlace,
        customerAddress: chosenPlace === 'customer_home' ? homeAddress.trim() : undefined,
      });
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      invalidate();
      setConfirmed(booking);
    } catch (e) {
      setError(e instanceof DataSourceError ? e.message : 'Kunde inte skapa bokningen. Försök igen.');
      setSlot(undefined);
      setSlotsVersion((v) => v + 1);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <ActivityIndicator color={colors.text} style={{ flex: 1, backgroundColor: colors.background }} />;
  if (!barber) return <EmptyState icon="alert-circle-outline" title="Frisören hittades inte" actionLabel="Gå tillbaka" onAction={() => router.back()} />;

  if (confirmed) {
    return (
      <View style={[styles.root, styles.done, { paddingBottom: insets.bottom + spacing.lg }]}>
        <Animated.View entering={ZoomIn.springify()} style={styles.check}>
          <Ionicons name="checkmark" size={40} color={colors.textInverse} />
        </Animated.View>
        <Animated.View entering={FadeIn.delay(200)} style={{ alignItems: 'center', gap: spacing.sm }}>
          <AppText variant="title" align="center">
            Förfrågan skickad
          </AppText>
          <AppText color="textSecondary" align="center">
            {barber.displayName} bekräftar inom kort. Tiden hålls åt dig medan du väntar.
          </AppText>
          {confirmed.locationType === 'salon' && (
            <AppText variant="caption" color="textMuted" align="center">
              Du får den exakta adressen när bokningen är bekräftad.
            </AppText>
          )}
        </Animated.View>
        <Card style={{ alignSelf: 'stretch', gap: spacing.sm }}>
          <SummaryLine label="Tjänst" value={confirmed.serviceName} />
          <SummaryLine label="När" value={`${formatShortDate(confirmed.startsAt)} · ${formatTime(confirmed.startsAt)}`} />
          <SummaryLine label="Var" value={placeSummary(confirmed.locationType, barber.area)} />
          <SummaryLine label="Pris" value={formatPrice(confirmed.priceMinor)} />
        </Card>
        <View style={{ alignSelf: 'stretch', gap: spacing.md }}>
          <Button title="Visa mina bokningar" onPress={() => router.replace('/bookings')} />
          <Button title="Till startsidan" variant="ghost" onPress={() => router.replace('/home')} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: 160 }} keyboardShouldPersistTaps="handled">
        <View style={[styles.pad, styles.barber]}>
          <Avatar uri={barber.avatarUrl} name={barber.displayName} size={44} />
          <View>
            <AppText variant="bodyStrong">{barber.displayName}</AppText>
            <AppText variant="caption" color="textSecondary">
              {[barber.area, barber.city].filter(Boolean).join(', ')}
            </AppText>
          </View>
        </View>

        <Step n={1} title="Välj tjänst" />
        <View style={[styles.pad, { gap: spacing.sm }]}>
          {services.map((s) => (
            <ServiceRow
              key={s.id}
              service={s}
              selected={s.id === serviceId}
              onPress={() => {
                setServiceId(s.id);
                setSlot(undefined);
              }}
            />
          ))}
        </View>

        <Step n={2} title="Välj datum" disabled={!service} />
        <DateStrip
          days={days}
          selected={date}
          isClosed={(d) => !openDays.has(d.getDay())}
          onSelect={(d) => {
            setDate(d);
            setSlot(undefined);
          }}
        />

        <Step n={3} title="Välj tid" disabled={!service} />
        <View style={styles.pad}>
          {!service ? (
            <AppText color="textMuted">Välj en tjänst för att se lediga tider.</AppText>
          ) : slotsLoading ? (
            <ActivityIndicator color={colors.text} />
          ) : !slots || slots.filter((s) => s.available).length === 0 ? (
            <AppText color="textMuted">{openDays.has(date.getDay()) ? 'Fullbokat den här dagen. Prova ett annat datum.' : 'Stängt den här dagen.'}</AppText>
          ) : (
            <TimeSlotGrid slots={slots} selected={slot} onSelect={(s) => setSlot(s.startsAt)} />
          )}
          {error && (
            <AppText color="danger" style={{ marginTop: spacing.md }}>
              {error}
            </AppText>
          )}
        </View>

        <Step n={4} title="Var vill du klippa dig?" />
        <View style={[styles.pad, { gap: spacing.md }]}>
          <View style={styles.chips} testID="place-options">
            {SERVICE_LOCATIONS.filter((l) => places.includes(l.key)).map((l) => (
              <Chip key={l.key} label={l.label} selected={chosenPlace === l.key} onPress={() => setPlace(l.key)} />
            ))}
          </View>
          {chosenPlace === 'salon' && (
            <AppText variant="caption" color="textMuted">
              I {barber.area || barber.city}. Du får den exakta adressen när frisören har bekräftat.
            </AppText>
          )}
          {chosenPlace === 'agreed' && (
            <AppText variant="caption" color="textMuted">
              Ni bestämmer platsen tillsammans i chatten efter bokningen.
            </AppText>
          )}
          {chosenPlace === 'customer_home' && (
            <TextField
              label="Din adress"
              placeholder="t.ex. Ringvägen 1, lgh 1102"
              value={homeAddress}
              onChangeText={(t) => setHomeAddress(t.slice(0, HOME_ADDRESS_MAX))}
              onBlur={() => setAddressTouched(true)}
              error={addressTouched ? (addressError ?? undefined) : undefined}
              hint="Visas bara för frisören du bokar."
              autoComplete="street-address"
            />
          )}
        </View>

        <Step n={5} title="Meddelande till frisören (valfritt)" />
        <View style={styles.pad}>
          <TextField
            label="Meddelande"
            placeholder="t.ex. skin fade, behåll längden ovanpå"
            value={note}
            onChangeText={(t) => setNote(t.slice(0, NOTE_MAX))}
            multiline
            hint={`${note.length}/${NOTE_MAX}`}
          />
        </View>

        {service && slot && (
          <View style={[styles.pad, { marginTop: spacing.xxl }]}>
            <Card style={{ gap: spacing.sm }}>
              <AppText variant="label" color="textSecondary">
                Sammanfattning
              </AppText>
              <SummaryLine label={service.name} value={formatPrice(service.priceMinor)} />
              <SummaryLine label="Längd" value={formatDuration(service.durationMinutes)} />
              <SummaryLine label="Tid" value={`${formatShortDate(slot)} · ${formatTime(slot)}`} />
              {chosenPlace && <SummaryLine label="Plats" value={locationLabel(chosenPlace)} />}
              <Divider spacing={spacing.sm} />
              <SummaryLine label="Totalt" value={formatPrice(service.priceMinor)} strong />
              <AppText variant="caption" color="textMuted">
                Betala frisören på plats. Kortbetalning i appen kommer snart. Kostnadsfri avbokning upp till {FREE_CANCELLATION_HOURS} h innan.
              </AppText>
            </Card>
          </View>
        )}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.md }]}>
        <Button
          title={
            ready
              ? `Skicka förfrågan ${formatTime(slot!)} · ${formatPrice(service!.priceMinor)}`
              : !service || !slot
                ? 'Välj tjänst och tid'
                : !chosenPlace
                  ? 'Välj plats'
                  : 'Skriv din adress'
          }
          disabled={!ready}
          loading={submitting}
          onPress={submit}
          size="lg"
          fullWidth
        />
      </View>
    </View>
  );
}

function placeSummary(type: ServiceLocation | undefined, area: string): string {
  if (type === 'customer_home') return 'Hemma hos dig';
  if (type === 'agreed') return 'Bestäms i chatten';
  return area ? `Hos frisören, ${area}` : 'Hos frisören';
}

function Step({ n, title, disabled }: { n: number; title: string; disabled?: boolean }) {
  return (
    <View style={[styles.pad, styles.step, disabled && { opacity: 0.4 }]}>
      <View style={styles.stepNum}>
        <AppText variant="caption" color="textInverse" style={{ fontWeight: '700' }}>
          {n}
        </AppText>
      </View>
      <AppText variant="heading">{title}</AppText>
    </View>
  );
}

function SummaryLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
      <AppText color={strong ? 'text' : 'textSecondary'} variant={strong ? 'bodyStrong' : 'body'}>
        {label}
      </AppText>
      <AppText variant={strong ? 'heading' : 'bodyStrong'} style={{ flexShrink: 1, textAlign: 'right' }}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  pad: { paddingHorizontal: screenPadding },
  barber: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingTop: spacing.md },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xxl, marginBottom: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stepNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: screenPadding, paddingTop: spacing.md, backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  done: { justifyContent: 'center', alignItems: 'center', gap: spacing.xxl, paddingHorizontal: screenPadding },
  check: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
});
