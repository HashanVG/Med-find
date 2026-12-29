import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, eventsOn, nextAlerts, dayKey, shift } from '../frontend/utils/reminders.ts';

const day = '2027-01-04';
const at = time => new Date(day + 'T' + time + ':00').getTime();
const plan = {id:'a',name:'Example',dose:'User input',meal:'',days:[1,3],times:['08:00','19:00'],
  start:day,end:'2027-01-06',refill:'',alarm:true,created:at('07:30')};
const state = {plans:[plan],log:{}};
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
