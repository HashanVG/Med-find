import { Platform } from 'react-native';
import { nextAlerts, recentAlertKeys, type Schedule } from './reminders';
import type { NotificationResponse } from 'expo-notifications';
import { androidRequest, packaged } from './androidDevice';

const notifications: typeof import('./localNotifications') | null =
  Platform.OS === 'web' ? null : require('./localNotifications');
const channel = 'medicine-reminders';
export const supportsAlerts = Platform.OS !== 'web' || packaged;
const prefix = 'medfind-reminder-';
notifications?.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false
  })
});

export const exactWarning = 'Allow Alarms & reminders to ring on time while the app is closed.';
export const notificationWarning = 'Allow notifications in Android settings to receive alerts.';
export function openAlertSettings(exact: boolean) {
  return androidRequest('alert-settings', {exact});
}

export function listenForAlerts(uid: string, onAlert: (key: string, action: string, recorded?: number) => void) {
  if (packaged) {
    let active = true;
    const receive = async () => {
      try {
        const data = await androidRequest('action', {uid});
        for (const item of data) {
          if (active && item.uid === uid && item.key) onAlert(item.key, item.action, item.recorded);
        }
      } catch { /* The schedule remains available in the app. */ }
    };
    window.addEventListener('medifinder-alert', receive);
    void receive();
    return () => { active = false; window.removeEventListener('medifinder-alert', receive); };
  }
  const api = notifications;
  if (!api) return;
  function receive(response: NotificationResponse | null) {
    if (!response) return;
    const { identifier, content } = response.notification.request;
    if (!identifier.startsWith(prefix) || content.data.owner !== uid) return;
    api?.clearLastNotificationResponse();
    onAlert(String(content.data.eventKey), response.actionIdentifier);
  }
  const listener = api.addNotificationResponseReceivedListener(receive);
  receive(api.getLastNotificationResponse());
  return () => listener.remove();
}

async function reconcile(uid: string, state: Schedule, ask: boolean) {
  const api = notifications;
  if (packaged) {
    const now = Date.now();
    const events = nextAlerts(state, now, 61);
    const alerts = events.slice(0,60).map(({key,at,refill}) => ({key,at,refill}));
    const status = await androidRequest('schedule', {uid, ask, alerts, recent: recentAlertKeys(state,now)});
    if (!alerts.length) return '';
    if (!status.enabled) return notificationWarning;
    if (!status.exact) return exactWarning;
    return events.length > 60 ? 'Next 60 alerts queued. Reopen the app before ' +
      new Date(alerts[59].at).toLocaleString() + ' to schedule more.' : 'Next alarm · ' + new Date(alerts[0].at).toLocaleString();
  }
  if (!api) return 'Web schedule only. Set alerts on your phone.';
  const upcoming = nextAlerts(state, Date.now(), 61);
  const pending = await api.getAllScheduledNotificationsAsync();
  const wanted = new Set<string>();
  let enabled = false;
  if (upcoming.length) {
    if (Platform.OS === 'android') await api.setNotificationChannelAsync(channel, {
      name: 'Medicine reminders', importance: api.AndroidImportance.HIGH, sound: 'default'
    });
    let permission = await api.getPermissionsAsync();
    if (!permission.granted && ask && permission.canAskAgain) permission = await api.requestPermissionsAsync();
    enabled = permission.granted;
  }
  const batch = enabled ? upcoming.slice(0, 60) : [];
  const requests = batch.map(e => {
    const identifier = prefix + uid + '-' + e.key.replaceAll('/', '-') + '-' + e.at;
    const body = e.refill ? 'Check your medicine supply.' : 'Time to take your medicine.';
    wanted.add(identifier);
    return { identifier, body, e };
  });
  const keep = new Set<string>();
  for (const item of pending) {
    if (!item.identifier.startsWith(prefix)) continue;
    if (wanted.has(item.identifier) && requests.some(r => r.identifier === item.identifier && r.body === item.content.body))
      keep.add(item.identifier);
    else await api.cancelScheduledNotificationAsync(item.identifier);
  }
  if (!upcoming.length) return '';
  if (!enabled) return 'Alerts are off. Allow notifications in phone settings, then reopen Medi Finder.';
  await api.setNotificationCategoryAsync('medicine', [
    { identifier: 'Taken', buttonTitle: 'Taken' },
    { identifier: 'Snoozed', buttonTitle: 'Snooze 10 min' },
    { identifier: 'Skipped', buttonTitle: 'Skip' },
  ].map(a => ({...a, options: { opensAppToForeground: true, isAuthenticationRequired: true }})));
  for (const {identifier, body, e} of requests) {
    if (keep.has(identifier) || e.at <= Date.now()) continue;
    await api.scheduleNotificationAsync({
      identifier,
      content: {
        title: e.refill ? 'Medicine refill reminder' : 'Medicine reminder',
        body, sound: 'default', categoryIdentifier: e.refill ? undefined : 'medicine',
        data: { owner: uid, eventKey: e.key }
      },
      trigger: {type: api.SchedulableTriggerInputTypes.DATE, date: new Date(e.at), channelId: channel}
    });
  }
  return upcoming.length > 60
    ? 'Next 60 alerts queued. Open the app before ' + new Date(batch[59].at).toLocaleString() + ' to schedule more.'
    : 'Phone alerts scheduled';
}

// Serialize updates so a slow schedule cannot overwrite a later edit or sign-out.
let queue = Promise.resolve('');
export function syncAlerts(uid: string, state: Schedule, ask = false) {
  queue = queue.then(() => reconcile(uid, state, ask))
    .catch(() => 'Could not update phone alerts. Check notification settings and reopen the app.');
  return queue;
}
