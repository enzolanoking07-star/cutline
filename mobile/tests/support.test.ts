import assert from 'node:assert/strict';
import { test } from 'node:test';
import { supportMailto } from '../src/lib/features';

test('supportMailto is null when unset or invalid', () => {
  assert.equal(supportMailto(''), null);
  assert.equal(supportMailto('not-an-email'), null);
});

test('supportMailto builds an encoded mailto link', () => {
  assert.equal(supportMailto(' help@cutline.se ', 'Hi there'), 'mailto:help@cutline.se?subject=Hi%20there');
});

test('httpsUrl accepts only https links', async () => {
  const { httpsUrl } = await import('../src/lib/features');
  assert.equal(httpsUrl('https://cutline.se/integritet'), 'https://cutline.se/integritet');
  assert.equal(httpsUrl(' https://cutline.se/villkor '), 'https://cutline.se/villkor');
  assert.equal(httpsUrl('http://cutline.se'), '');
  assert.equal(httpsUrl('javascript:alert(1)'), '');
  assert.equal(httpsUrl('not a url'), '');
  assert.equal(httpsUrl(undefined), '');
});
