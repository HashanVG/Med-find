import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idleLimit, isRecentActivity, restoredActivity } from '../frontend/utils/sessionTime.ts';

const start = Date.parse('2026-12-29T09:00:00Z');
test('restored session lasts through the first hour, not longer', () => {
  assert.equal(idleLimit, 3600000);
  const last = restoredActivity(String(start));
  assert.ok(isRecentActivity(last, start + 3599999));
  assert.ok(isRecentActivity(last, start + 3600000));
  assert.equal(isRecentActivity(last, start + 3600001), false);
});
test('legacy sign-in time only applies when no activity was stored', () => {
  const signedIn = new Date(start).toISOString();
  assert.ok(isRecentActivity(restoredActivity(null, signedIn), start + 100));
  assert.equal(isRecentActivity(restoredActivity(null, signedIn), start + idleLimit + 1), false);
  for (const value of ['0','invalid','',String(start + 5000)]) {
    assert.equal(isRecentActivity(restoredActivity(value, signedIn), start + 100), false);
  }
  assert.equal(isRecentActivity(restoredActivity(null), start), false);
});
