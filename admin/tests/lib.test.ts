import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commissionMinor, formatSek, mediaUrl } from '../lib/format';
import { ActionInputError, cleanQuery, dbErrorMessage, pageNumber, pick, readEnum, readId, readReason, readTotpCode, qrDataUrl, BARBER_STATUSES } from '../lib/validation';

const form = (o: Record<string, string>) => {
  const f = new FormData();
  Object.entries(o).forEach(([k, v]) => f.set(k, v));
  return f;
};

test('formatSek and commission', () => {
  assert.equal(formatSek(35000).replace(/\s/g, ' '), '350 kr');
  assert.equal(formatSek(123456).replace(/\s/g, ' '), '1 234,56 kr');
  assert.equal(commissionMinor(35000), 5250);
});

test('mediaUrl only resolves storage paths of the expected shape', () => {
  const base = 'https://abc.supabase.co';
  assert.equal(mediaUrl('portfolio/0f9a1b2c-1111-4222-8333-444455556666/a.jpg', base), `${base}/storage/v1/object/public/portfolio/0f9a1b2c-1111-4222-8333-444455556666/a.jpg`);
  assert.equal(mediaUrl('https://images.example.com/x.jpg', base), 'https://images.example.com/x.jpg');
  assert.equal(mediaUrl('javascript:alert(1)', base), null);
  assert.equal(mediaUrl('portfolio/../../secret', base), null);
  assert.equal(mediaUrl(null, base), null);
});

test('form readers validate input', () => {
  assert.equal(readId(form({ id: '0f9a1b2c-1111-4222-8333-444455556666' })), '0f9a1b2c-1111-4222-8333-444455556666');
  assert.throws(() => readId(form({ id: "1' or 1=1" })), ActionInputError);
  assert.equal(readReason(form({ reason: '  ok  ' }), true), 'ok');
  assert.equal(readReason(form({}), false), null);
  assert.throws(() => readReason(form({ reason: '  ' }), true), ActionInputError);
  assert.throws(() => readReason(form({ reason: 'x'.repeat(501) }), false), ActionInputError);
  assert.equal(readEnum(form({ s: 'active' }), 's', BARBER_STATUSES), 'active');
  assert.throws(() => readEnum(form({ s: 'admin' }), 's', BARBER_STATUSES), ActionInputError);
});

test('query helpers', () => {
  assert.equal(cleanQuery('  adam '), 'adam');
  assert.equal(cleanQuery(''), null);
  assert.equal(cleanQuery('x'.repeat(200))?.length, 100);
  assert.equal(pageNumber('3'), 3);
  assert.equal(pageNumber('-1'), 1);
  assert.equal(pageNumber('abc'), 1);
  assert.equal(pick('active', BARBER_STATUSES), 'active');
  assert.equal(pick('nope', BARBER_STATUSES), null);
  assert.equal(dbErrorMessage('reason_required').startsWith('Please give'), true);
  assert.equal(dbErrorMessage('duplicate key value violates unique constraint "x"'), 'Something went wrong. Please try again.');
});

test('readTotpCode accepts 6 digits only', () => {
  const f = (v: string) => {
    const d = new FormData();
    d.set('code', v);
    return readTotpCode(d);
  };
  assert.equal(f('123456'), '123456');
  assert.equal(f('123 456'), '123456');
  assert.equal(f('12345'), null);
  assert.equal(f('12345a'), null);
  assert.equal(f(''), null);
});

test('qrDataUrl re-encodes SVG data URLs and rejects anything else', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';
  assert.equal(qrDataUrl(`data:image/svg+xml;utf-8,${svg}`), `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  assert.equal(qrDataUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`), `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  assert.equal(qrDataUrl('https://evil.example/qr.svg'), undefined);
  assert.equal(qrDataUrl('data:image/svg+xml,<svg onload="alert(1)"></svg>'), undefined);
  assert.equal(qrDataUrl('data:text/html,<svg></svg>'), undefined);
});
