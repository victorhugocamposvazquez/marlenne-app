import assert from 'node:assert/strict';
import test from 'node:test';
import { slotFits } from '../lib/place-slots';

test('un hueco de 15 min dice si cabe cada tratamiento', () => {
  const free = [600, 615, 630];
  assert.equal(slotFits(free, 600, 30), true);
  assert.equal(slotFits(free, 615, 45), false);
  assert.equal(slotFits(free, 630, 15), true);
});
