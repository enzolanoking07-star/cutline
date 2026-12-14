import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clienteleOf, clienteleText, toggleClientele } from '../src/lib/clientele';

test('clientele text reads naturally', () => {
  assert.equal(clienteleText(['men']), 'Klipper herr');
  assert.equal(clienteleText(['women', 'men']), 'Klipper herr och dam');
  assert.equal(clienteleText(['kids', 'women', 'men']), 'Klipper herr, dam och barn');
});

test('toggling never empties the list and keeps a stable order', () => {
  assert.deepEqual(toggleClientele(['men'], 'men'), ['men']);
  assert.deepEqual(toggleClientele(['men'], 'kids'), ['men', 'kids']);
  assert.deepEqual(toggleClientele(['kids', 'men'], 'women'), ['men', 'women', 'kids']);
  assert.deepEqual(toggleClientele(['men', 'women'], 'men'), ['women']);
});

test('missing clientele means men', () => {
  assert.deepEqual(clienteleOf({}), ['men']);
  assert.deepEqual(clienteleOf({ clientele: [] }), ['men']);
  assert.deepEqual(clienteleOf({ clientele: ['women'] }), ['women']);
});
