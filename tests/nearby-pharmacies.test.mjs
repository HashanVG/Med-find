// Run with node --experimental-strip-types --test tests/nearby-pharmacies.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearestPharmacies, parsePostGISPoint, sortByDistance } from '../frontend/utils/location.ts';

const origin = { latitude: 7, longitude: 80 };

test('orders keep every matching store, even at zero distance or without a pin', () => {
  const rows = [null, 5, 4, 1, 2, 3, 0].map(id => ({
    id, location: id === null ? null : { coordinates: [80, 7 + id / 100] },
  }));
  assert.deepEqual(sortByDistance(rows, origin).map(p => p.id), [0, 1, 2, 3, 4, 5, null]);
  assert.deepEqual(sortByDistance(rows, { latitude: 7.05, longitude: 80 }).map(p => p.id),
    [5, 4, 3, 2, 1, 0, null]);
  assert.ok(sortByDistance(rows, null).every(p => p.distance === null));
});

test('rank all pharmacies before taking five, and re-rank when the customer changes area', () => {
  const rows = [4, 6, 2, 5, 3, 1, 0].map(n => ({
    id: String(n), location: { type: 'Point', coordinates: [80, 7 + n / 100] },
  }));
  const nearby = nearestPharmacies(rows, origin);
  assert.deepEqual(nearby.map(row => row.id), ['0', '1', '2', '3', '4']);
  assert.equal(nearby[0].distance, 0);
  assert.ok(Math.abs(nearby[1].distance - 1.112) < 0.001);
  const changed = nearestPharmacies(rows, { latitude: 7.06, longitude: 80 });
  assert.deepEqual(changed.map(row => row.id), ['6', '5', '4', '3', '2']);
});

test('missing, invalid and default registration pins never get a fabricated distance', () => {
  const rows = [null, '', 'POINT(79.8612 6.9271)', 'POINT(80 91)', 'bad hex',
    { coordinates: [null, null] }, 'SRID=4326;POINT(80 7)']
    .map((location, index) => ({ id: String(index), location }));
  assert.deepEqual(nearestPharmacies(rows, origin).map(row => row.id), ['6']);
  assert.deepEqual(nearestPharmacies([], origin), []);
});

test('read a Supabase EWKB point in longitude, latitude order', () => {
  const point = Buffer.alloc(25);
  point[0] = 1;
  point.writeUInt32LE(0x20000001, 1);
  point.writeUInt32LE(4326, 5);
  point.writeDoubleLE(80, 9);
  point.writeDoubleLE(7, 17);
  assert.deepEqual(parsePostGISPoint(point.toString('hex')), origin);
  assert.equal(parsePostGISPoint(point.subarray(0, 21).toString('hex')), null);
});
