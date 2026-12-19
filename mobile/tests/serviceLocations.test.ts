import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canSeeAddress, homeAddressError, locationLabel, serviceLocationsOf, toggleServiceLocation } from '../src/lib/serviceLocations';

test('barbers saved before the setting cut at their own place', () => {
  assert.deepEqual(serviceLocationsOf({}), ['salon']);
  assert.deepEqual(serviceLocationsOf({ serviceLocations: ['agreed'] }), ['agreed']);
  assert.equal(locationLabel(undefined), 'Hos frisören');
  assert.equal(locationLabel('customer_home'), 'Hemma hos dig');
});

test('toggling never empties the list and keeps a stable order', () => {
  assert.deepEqual(toggleServiceLocation(['salon'], 'salon'), ['salon']);
  assert.deepEqual(toggleServiceLocation(['agreed'], 'salon'), ['salon', 'agreed']);
  assert.deepEqual(toggleServiceLocation(['salon', 'customer_home'], 'salon'), ['customer_home']);
});

test('home address must be filled in', () => {
  assert.ok(homeAddressError('  '));
  assert.ok(homeAddressError('x'.repeat(121)));
  assert.equal(homeAddressError(' Ringvägen 1 '), null);
});

test('the barber address reaches the customer only after confirmation', () => {
  assert.equal(canSeeAddress('salon', 'pending', 'customer'), false);
  assert.equal(canSeeAddress('salon', 'confirmed', 'customer'), true);
  assert.equal(canSeeAddress('salon', 'completed', 'customer'), false);
  assert.equal(canSeeAddress('customer_home', 'pending', 'barber'), true);
  assert.equal(canSeeAddress('customer_home', 'rejected', 'barber'), false);
  assert.equal(canSeeAddress('agreed', 'confirmed', 'customer'), false);
});
