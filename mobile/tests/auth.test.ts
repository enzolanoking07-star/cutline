/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEMO_BARBER_ID, DEMO_PASSWORD } from '../src/data/mockData';
import { homeForRole } from '../src/components/navigation/roleHome';
import { safeRedirect } from '../src/lib/redirect';
import { validateEmail, validateFullName, validatePassword, validatePhone } from '../src/lib/validation';
import { mockAuth } from '../src/services/auth/mockAuth';
import { toAuthError } from '../src/services/auth/supabaseAuth';
import { DataSourceError } from '../src/services/dataSource';
import { __resetMockData, mockDataSource as api } from '../src/services/mockDataSource';

const isCode = (code: string) => (e: unknown) => (e as { code?: string }).code === code;

test('redirects only allow in-app paths', () => {
  assert.equal(safeRedirect('/bookings'), '/bookings');
  assert.equal(safeRedirect('/book/b1?serviceId=s1'), '/book/b1?serviceId=s1');
  for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', 'bookings', '/x://y', undefined, 42, '/a\nb']) {
    assert.equal(safeRedirect(bad), undefined, String(bad));
  }
});

test('account field validation', () => {
  assert.equal(validateEmail('oskar@example.com'), undefined);
  assert.ok(validateEmail('oskar@'));
  assert.ok(validatePassword('short1'));
  assert.ok(validatePassword('onlyletters'));
  assert.ok(validatePassword('12345678'));
  assert.equal(validatePassword('letters123'), undefined);
  assert.ok(validateFullName('A'));
  assert.equal(validateFullName('Oskar Holm'), undefined);
  assert.equal(validatePhone(''), undefined);
  assert.ok(validatePhone('call me'));
});

test('home route per role and onboarding state', () => {
  assert.equal(homeForRole(null), '/');
  assert.equal(homeForRole('customer'), '/home');
  assert.equal(homeForRole('admin'), '/admin-notice');
  assert.equal(homeForRole('barber', { userId: 'u', role: 'barber', fullName: 'B' }), '/barber-onboarding');
  assert.equal(homeForRole('barber', { userId: 'u', role: 'barber', fullName: 'B', barberId: 'b1' }), '/dashboard');
});

test('Supabase auth errors map to friendly codes', () => {
  assert.equal(toAuthError({ code: 'invalid_credentials', message: 'Invalid login credentials' }).code, 'invalid_credentials');
  assert.equal(toAuthError({ message: 'Email not confirmed' }).code, 'email_not_verified');
  assert.equal(toAuthError({ code: 'user_already_exists', message: 'User already registered' }).code, 'email_taken');
  assert.equal(toAuthError({ code: 'otp_expired', message: 'Token has expired or is invalid' }).code, 'invalid_code');
  assert.equal(toAuthError({ status: 429, message: 'Too many requests' }).code, 'rate_limited');
  assert.equal(toAuthError({ message: 'boom' }).code, 'unknown');
});

test('demo auth: wrong password, sign-in, context and sign-out', async () => {
  __resetMockData();
  await assert.rejects(mockAuth.signIn('oskar.holm@example.com', 'nope'), isCode('invalid_credentials'));
  assert.equal(await api.getMyContext(), null);
  await assert.rejects(api.getMyBookings(), (e) => e instanceof DataSourceError && e.code === 'not_authenticated');

  await mockAuth.signIn('Oskar.Holm@example.com', DEMO_PASSWORD);
  const ctx = await api.getMyContext();
  assert.equal(ctx?.role, 'customer');
  assert.equal(ctx?.barberId, undefined);
  const bookings = await api.getMyBookings();
  assert.ok(bookings.length > 0);
  assert.ok(bookings.every((b) => b.customerId === ctx!.userId));
  assert.ok(bookings.some((b) => b.barberName));

  await mockAuth.signOut();
  assert.equal(await mockAuth.getUser(), null);
});

test('demo auth: a customer cannot act as a barber', async () => {
  __resetMockData();
  await mockAuth.signIn('oskar.holm@example.com', DEMO_PASSWORD);
  await assert.rejects(api.getBarberBookings(DEMO_BARBER_ID), isCode('forbidden'));
  await assert.rejects(api.updateBarberProfile(DEMO_BARBER_ID, { bio: 'hacked' }), isCode('forbidden'));
  await assert.rejects(api.createBarberProfile({ displayName: 'X', area: 'Solna', city: 'Solna', address: 'A 1', location: { latitude: 59, longitude: 18 } }), isCode('forbidden'));
});

test('demo auth: barber owns only their own profile', async () => {
  __resetMockData();
  await mockAuth.signIn('adam@example.com', DEMO_PASSWORD);
  const ctx = await api.getMyContext();
  assert.equal(ctx?.role, 'barber');
  assert.equal(ctx?.barberId, DEMO_BARBER_ID);
  assert.ok((await api.getBarberBookings(DEMO_BARBER_ID)).length > 0);
  await assert.rejects(api.getBarberBookings('b0000000-0000-4000-8000-000000000002'), isCode('forbidden'));
  await assert.rejects(
    api.createBooking({ barberId: 'b0000000-0000-4000-8000-000000000002', serviceId: 'x', startsAt: new Date().toISOString() }),
    isCode('forbidden'),
  );
});

test('demo sign-up: verification code, onboarding creates a hidden pending profile', async () => {
  __resetMockData();
  const user = await mockAuth.signUp({ email: 'new.barber@example.com', password: 'letters123', fullName: 'New Barber', role: 'barber' });
  assert.equal(user, null, 'needs email verification');
  await assert.rejects(mockAuth.signIn('new.barber@example.com', 'letters123'), isCode('email_not_verified'));
  await assert.rejects(mockAuth.verifyEmail('new.barber@example.com', '000000'), isCode('invalid_code'));
  await mockAuth.verifyEmail('new.barber@example.com', mockAuth.demoCode!);

  let ctx = await api.getMyContext();
  assert.equal(ctx?.role, 'barber');
  assert.equal(ctx?.barberId, undefined);

  const b = await api.createBarberProfile({ displayName: 'New Barber', area: 'Solna', city: 'Solna', address: 'Gatan 1', location: { latitude: 59.36, longitude: 18.0 } });
  assert.equal(b.status, 'pending_review');
  ctx = await api.getMyContext();
  assert.equal(ctx?.barberId, b.id);
  assert.equal(ctx?.barberStatus, 'pending_review');
  await assert.rejects(api.createBarberProfile({ displayName: 'Again', area: 'Solna', city: 'Solna', address: 'Gatan 1', location: { latitude: 59, longitude: 18 } }), isCode('invalid_input'));

  // Owner can see it; the public cannot.
  assert.ok(await api.getBarber(b.id));
  await mockAuth.signOut();
  assert.equal(await api.getBarber(b.id), undefined);
  assert.ok(!(await api.searchBarbers({ query: 'New Barber' })).items.some((x) => x.id === b.id));

  await assert.rejects(
    mockAuth.signUp({ email: 'NEW.barber@example.com', password: 'letters123', fullName: 'Dup', role: 'customer' }),
    isCode('email_taken'),
  );
});

test('demo password reset and account deletion', async () => {
  __resetMockData();
  await mockAuth.signUp({ email: 'temp@example.com', password: 'letters123', fullName: 'Temp User', role: 'customer' });
  await mockAuth.verifyEmail('temp@example.com', mockAuth.demoCode!);
  await mockAuth.signOut();
  await mockAuth.requestPasswordReset('temp@example.com');
  await mockAuth.resetPassword('temp@example.com', mockAuth.demoCode!, 'newpass123');
  await mockAuth.signOut();
  await assert.rejects(mockAuth.signIn('temp@example.com', 'letters123'), isCode('invalid_credentials'));
  await mockAuth.signIn('temp@example.com', 'newpass123');

  const p = await api.updateMyProfile({ fullName: 'Temp Renamed', phone: '+46 70 000 00 00' });
  assert.equal(p.fullName, 'Temp Renamed');

  await mockAuth.deleteAccount();
  assert.equal(await mockAuth.getUser(), null);
  await assert.rejects(mockAuth.signIn('temp@example.com', 'newpass123'), isCode('invalid_credentials'));
});
