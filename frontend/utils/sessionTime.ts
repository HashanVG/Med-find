export const idleLimit = 60 * 60 * 1000;

export function isRecentActivity(last: number, now = Date.now()) {
  return Number.isFinite(last) && last > 0 && last <= now && now - last <= idleLimit;
}

// Older installs have no activity record. Only a recent actual sign-in can qualify.
export function restoredActivity(stored: string | null, signedInAt?: string) {
  return stored === null ? Date.parse(signedInAt ?? '') : Number(stored);
}
