import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, eventsOn, nextAlerts, dayKey, shift, recentAlertKeys, removeCompleted } from '../frontend/utils/reminders.ts';

const day = '2027-01-04';
const at = time => new Date(day + 'T' + time + ':00').getTime();
const plan = {id:'a',name:'Example',dose:'User input',meal:'',days:[1,3],times:['08:00','19:00'],
  start:day,end:'2027-01-06',refill:'',alarm:true,created:at('07:30')};
const state = {plans:[plan],log:{}};
test('Taken and Skip retire only the final occurrence and retain history', () => {
  const once = {...plan,end:day,alarm:false};
  const [first,last] = eventsOn(once,day);
  const log = {[first.key]:{result:'Taken'}};
  assert.equal(removeCompleted({plans:[once],log},day).plans.length,1);
  log[last.key] = {result:'Snoozed'};
  assert.equal(removeCompleted({plans:[once],log},day).plans.length,1);
  for (const result of ['Taken','Skipped']) {
    log[last.key] = {result};
    assert.deepEqual(removeCompleted({plans:[once],log},day),{plans:[],log});
    assert.deepEqual(removeCompleted({plans:[plan],log},day).plans,[plan]);
  }
});
test('retire on last selected weekday but preserve a pending refill', () => {
  const final = {...plan,end:shift(day,1)};
  const log = Object.fromEntries(eventsOn(final,day).map(e=>[e.key,{result:'Taken'}]));
  assert.equal(removeCompleted({plans:[final],log},day).plans.length,0);
  const refill = {...final,refill:shift(day,2)};
  assert.equal(removeCompleted({plans:[refill],log},day).plans.length,1);
});
test('a delayed Android alarm survives resume only if it is still due and unmarked', () => {
  const first = eventsOn(plan,day)[0];
  const now = at('08:05');
  assert.deepEqual(recentAlertKeys(state,now),[first.key]);
  assert.deepEqual(recentAlertKeys(state,at('09:01')),[]);
  for (const result of ['Taken','Skipped','Snoozed']) {
    const log = {[first.key]:{result,recorded:at('08:01')}};
    assert.deepEqual(recentAlertKeys({...state,log},now),[]);
  }
  assert.deepEqual(recentAlertKeys({plans:[],log:{}},now),[]);
  assert.deepEqual(recentAlertKeys({plans:[{...plan,alarm:false}],log:{}},now),[]);
});
test('snooze uses the notification tap time even when login takes several minutes', () => {
  const first = eventsOn(plan,day)[0];
  const log = {[first.key]:{result:'Snoozed',recorded:at('08:02')}};
  assert.equal(nextAlerts({...state,log},at('08:09'))[0].at,at('08:12'));
  assert.equal(nextAlerts({...state,log},at('08:15'))[0].at,at('19:00'));
  assert.deepEqual(recentAlertKeys({...state,log},at('08:15')),[first.key]);
});
test('local schedule respects weekdays, creation time and inclusive dates', () => {
  assert.equal(validate(plan),'');
  assert.equal(shift('2028-02-28',1),'2028-02-29');
  assert.deepEqual(nextAlerts(state,at('08:01')).map(e=>dayKey(new Date(e.at))),[day,'2027-01-06','2027-01-06']);
  assert.equal(eventsOn({...plan,created:at('10:00')},day).length,1);
  assert.equal(eventsOn(plan,'2027-01-11').length,0);
});
test('reject invalid dates, empty days, duplicate times and impossible schedules', () => {
  for (const input of [{times:['08:00','08:00']},{times:['24:20']},{days:[]},{days:[0]},
    {start:'2027-02-29',end:''},{end:'2026-12-31'},{refill:'invalid'},{times:[]}])
    assert.ok(validate({...plan,...input}));
});
test('one schedule can alert at several times without any medicine details', () => {
  const schedule = {id:'daily', times:['08:00','13:00','20:00'], days:[0,1,2,3,4,5,6],
    start:day, end:'', alarm:true, created:at('07:00')};
  assert.equal(validate(schedule),'');
  const alerts = nextAlerts({plans:[schedule],log:{}},at('07:00'),3);
  assert.deepEqual(alerts.map(e => e.at),schedule.times.map(at));
});
test('snooze survives midnight, and logging or disabling an alarm removes pending alerts', () => {
  const p = {...plan,times:['23:55'],end:day};
  const event = eventsOn(p,day)[0];
  const entry = {result:'Snoozed',recorded:at('23:56')};
  const data = {plans:[p],log:{[event.key]:entry}};
  assert.equal(nextAlerts(data,at('23:56')+300000)[0].at,at('23:56')+600000);
  for (const result of ['Skipped','Taken']) {
    entry.result = result;
    assert.equal(nextAlerts(data,at('07:30')).length,0);
  }
  assert.equal(nextAlerts({plans:[{...p,alarm:false}],log:{}},at('07:30')).length,0);
});
test('refill and dose keys stay separate and queue selects earliest across medicines', () => {
  const p = {...plan,id:'b',times:['09:00'],refill:day,end:''};
  const data = {plans:[p,plan],log:{}};
  const alerts = nextAlerts(data,at('07:30'));
  assert.equal(alerts.length,60);
  assert.equal(alerts[0].plan.id,'a');
  assert.equal(alerts[1].at,alerts[2].at);
  assert.notEqual(alerts[1].key,alerts[2].key);
  assert.equal(alerts.filter(e=>e.refill).length,1);
});
