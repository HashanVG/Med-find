export type Source = { shopId: string; itemId: string; shopName: string };
export type Plan = {
  id: string; times: string[]; created: number;
  start: string; end: string; days: number[]; alarm: boolean;
  // Existing local reminders can still have a refill date and order link.
  refill?: string; source?: Source;
};
export type Event = { key: string; at: number; plan: Plan; refill: boolean };
export type Result = 'Taken' | 'Skipped' | 'Snoozed' | 'Refilled';
export type Entry = { result: Result; due: number; recorded: number };
export type Schedule = { plans: Plan[]; log: Record<string, Entry> };
const pad = (v: number) => String(v).padStart(2, '0');
export function dayKey(date = new Date()) {
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}
export function shift(day: string, by: number) {
  const date = new Date(day + 'T12:00:00');
  date.setDate(date.getDate() + by);
  return dayKey(date);
}
export function validDay(day: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && shift(day, 0) === day;
}
export function validate(p: Plan) {
  if (!p.times.length || p.times.some(t => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)))
    return 'Enter each time in 24-hour format, e.g. 08:30 or 20:30.';
  if (new Set(p.times).size !== p.times.length) return 'Remove duplicate times.';
  if (!validDay(p.start) || (p.end && (!validDay(p.end) || p.end < p.start)))
    return 'Check the start and end dates (YYYY-MM-DD).';
  if (p.refill && (!validDay(p.refill) || p.refill < p.start)) return 'Check the refill date.';
  if (!p.days.length) return 'Select at least one repeat day.';
  if (!Array.from({length: 7}, (_, i) => shift(p.start, i)).some(d =>
    (!p.end || d <= p.end) && p.days.includes(new Date(d + 'T12:00:00').getDay())))
    return 'No selected weekdays fall in this date range.';
  return '';
}

export function eventsOn(plan: Plan, day: string): Event[] {
  const make = (time: string, refill: boolean) => ({
    plan, refill, at: new Date(day + 'T' + time + ':00').getTime(),
    key: [plan.id, day, refill ? 'refill' : time].join('/')
  });
  const events = plan.refill === day ? [make('09:00', true)] : [];
  if (day >= plan.start && (!plan.end || day <= plan.end) &&
      plan.days.includes(new Date(day + 'T12:00:00').getDay())) {
    for (const time of plan.times) events.push(make(time, false));
  }
  return events.filter(e => e.refill || e.at + 60000 > plan.created);
}
export function dueTime(e: Event, log: Schedule['log']) {
  const entry = log[e.key];
  return entry?.result === 'Snoozed' ? entry.recorded + 600000 : e.at;
}
export function removeCompleted(state: Schedule, today = dayKey()): Schedule {
  const done = (event: Event) => {
    const result = state.log[event.key]?.result;
    return !!result && result !== 'Snoozed';
  };
  const plans = state.plans.filter(plan => {
    if (!plan.end) return true;
    if (plan.refill && !eventsOn(plan, plan.refill).filter(e => e.refill).every(done)) return true;
    // Only the last selected weekday matters, even when the end date isn't selected.
    for (let i = 0; i < 7; i++) {
      const day = shift(plan.end, -i);
      if (day < plan.start) break;
      const last = eventsOn(plan, day).filter(e => !e.refill);
      if (!last.length) continue;
      if (day > today || !last.every(done)) return true;
      const pendingSnooze = eventsOn(plan, shift(day, -1)).some(e =>
        state.log[e.key]?.result === 'Snoozed' && dayKey(new Date(dueTime(e, state.log))) >= today);
      return pendingSnooze;
    }
    return true;
  });
  return plans.length === state.plans.length ? state : { plans, log: state.log };
}
export function recentAlertKeys(state: Schedule, now: number) {
  const today = dayKey(new Date(now));
  const previous = shift(today, -1);
  return state.plans.filter(p => p.alarm)
    .flatMap(p => [...eventsOn(p, previous), ...eventsOn(p, today)])
    .filter(e => {
      const result = state.log[e.key]?.result;
      const due = dueTime(e, state.log);
      return (!result || result === 'Snoozed') && due <= now && now - due < 3600000;
    }).map(e => e.key);
}
export function nextAlerts(state: Schedule, now: number, limit = 60) {
  const today = dayKey(new Date(now));
  const list: Event[] = [];
  for (const p of state.plans) {
    if (!p.alarm) continue;
    let count = 0;
    const consider = (e: Event) => {
      const entry = state.log[e.key];
      if (entry && entry.result !== 'Snoozed') return;
      const at = dueTime(e, state.log);
      if (at > now) { list.push({ ...e, at }); count++; }
    };
    if (p.refill) eventsOn(p, p.refill).filter(e => e.refill).forEach(consider);
    let day = p.start > today ? p.start : shift(today, -1);
    for (let i = 0; i < (limit + 3) * 7 && count <= limit && (!p.end || day <= p.end); i++) {
      eventsOn(p, day).filter(e => !e.refill).forEach(consider);
      day = shift(day, 1);
    }
  }
  return list.sort((a, b) => a.at - b.at).slice(0, limit);
}
