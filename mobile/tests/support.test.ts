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
