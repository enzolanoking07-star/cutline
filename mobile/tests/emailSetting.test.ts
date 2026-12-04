import assert from 'node:assert/strict';
import test from 'node:test';
import { mapProfile } from '../src/services/supabase/rows';

const row = { id: 'u1', role: 'customer' as const, full_name: 'Erik', phone: null, avatar_url: null, city: null, created_at: '2026-01-01T00:00:00Z' };

test('email notifications default to on and follow the stored setting', () => {
  assert.equal(mapProfile(row, 'e@x.se').emailNotifications, true);
  assert.equal(mapProfile({ ...row, email_notifications: false }, 'e@x.se').emailNotifications, false);
});
