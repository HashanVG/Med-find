import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { AppState, KeyboardAvoidingView, Modal, Platform, SafeAreaView, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { removeCompleted } from '../utils/reminders';
import { androidRequest, packaged } from '../utils/androidDevice';
import { dayKey, dueTime, eventsOn, shift, validate, type Event, type Plan, type Result, type Schedule, type Source } from '../utils/reminders';
import { exactWarning, listenForAlerts, notificationWarning, openAlertSettings, supportsAlerts, syncAlerts } from '../utils/reminderAlerts';

const openContext = createContext<(createNew?: boolean) => void>(() => {});
export const useReminders = () => useContext(openContext);
const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const tabs = ['Today', 'Schedule', 'History'] as const;
const presets = [['Morning','08:00'], ['Afternoon','13:00'], ['Night','20:00']];
const clock = (at: number) => new Date(at).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
const empty = (): Schedule => ({plans: [], log: {}});
function blank(): Plan {
  return {id: Date.now().toString(36) + Math.random().toString(36).slice(2),
    days: [0,1,2,3,4,5,6], start: dayKey(), end: '', times: [''],
    alarm: supportsAlerts, created: Date.now()};
}

export function ReminderProvider({uid, children}: React.PropsWithChildren<{uid?: string}>) {
  const [visible, show] = useState(false);
  const [draft, edit] = useState<Plan | null>(null);
  const [state, setState] = useState<Schedule | null>(null);
  const [tab, select] = useState<typeof tabs[number]>('Today');
  const [error, fail] = useState('');
  const [notice, report] = useState('');
  const [now, tick] = useState(Date.now);
  const [deleting, remove] = useState('');
  const current = useRef<Schedule | null>(null);
  const router = useRouter();
  const storageKey = 'medfind.reminders.v1.' + uid;
  const today = dayKey(new Date(now));
  const ready = !!state;
  function open(createNew = false) {
    tick(Date.now());
    edit(createNew ? blank() : null);
    select('Today');
    remove('');
    show(true);
  }
  function save(next: Schedule, ask = false) {
    if (!uid) return;
    current.current = next;
    setState(next);
    fail('');
    AsyncStorage.setItem(storageKey, JSON.stringify(next)).catch(() => fail('Could not save changes on this device.'));
    syncAlerts(uid, next, ask).then(report);
  }
  function record(event: Event, result?: Result, recorded = Date.now()) {
    const latest = current.current;
    if (!latest) return;
    const log = {...latest.log};
    if (result) log[event.key] = {result, due: event.at, recorded};
    else delete log[event.key];
    tick(Date.now());
    save(removeCompleted({...latest, log}), result === 'Snoozed');
  }
  useEffect(() => {
    if (!uid) return;
    let active = true;
    AsyncStorage.getItem(storageKey).then(raw => {
      if (!active) return;
      const data: Schedule = raw ? JSON.parse(raw) : empty();
      const cleaned = removeCompleted(data);
      if (cleaned !== data) save(cleaned);
      else {
        current.current = data;
        setState(data);
        syncAlerts(uid, data).then(report);
      }
    }).catch(() => fail('Unable to read reminders on this device.'));
    const listener = AppState.addEventListener('change', status => {
      if (status !== 'active') return;
      tick(Date.now());
      if (current.current?.plans.length) syncAlerts(uid, current.current).then(report);
    });
    const refreshPermission = () => {
      if (current.current) syncAlerts(uid, current.current).then(report);
    };
    if (Platform.OS === 'web') {
      window.addEventListener('medifinder-permission', refreshPermission);
      window.addEventListener('medifinder-resume', refreshPermission);
    }
    return () => {
      active = false;
      listener.remove();
      if (Platform.OS === 'web') {
        window.removeEventListener('medifinder-permission', refreshPermission);
        window.removeEventListener('medifinder-resume', refreshPermission);
      }
    };
  }, [uid, storageKey]);
  useEffect(() => {
    if (!uid || !ready || !supportsAlerts) return;
    return listenForAlerts(uid, (key, action, recorded) => {
      const data = current.current;
      const [id, day] = key.split('/');
      const plan = data?.plans.find(p => p.id === id);
      if (!plan || !day || !data) return;
      const event = eventsOn(plan, day).find(e => e.key === key);
      if (!event) return;
      open();
      const previous = data.log[key];
      if (previous && previous.result !== 'Snoozed') return;
      if (action === 'Taken' || action === 'Skipped' || action === 'Snoozed') record(event, action, recorded);
      if (day !== dayKey()) select(action === 'Snoozed' ? 'Today' : 'History');
    });
  }, [uid, ready]);
  useEffect(() => {
    if (!visible) return;
    const timer = setInterval(() => tick(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [visible]);

  const events = state?.plans.flatMap(p => [
    ...eventsOn(p, today),
    ...eventsOn(p, shift(today, -1)).filter(e => state.log[e.key]?.result === 'Snoozed' &&
      dayKey(new Date(dueTime(e,state.log))) === today)
  ]).filter(e => !state.log[e.key] || state.log[e.key].result === 'Snoozed')
    .sort((a,b) => dueTime(a,state.log) - dueTime(b,state.log)) ?? [];
  function reorder(source: Source) {
    show(false);
    router.push({pathname:'/(customer)/delivery-orders', params:{
      shopId: source.shopId, itemId: source.itemId, orderToken: String(Date.now())
    }});
  }
  function back() {
    if (draft) edit(null);
    else show(false);
  }

  return <openContext.Provider value={open}>
    {children}
    <Modal visible={visible} animationType="slide" onRequestClose={back}>
      <SafeAreaView style={s.page}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{flex:1}}>
          <View style={s.header}>
            <TouchableOpacity accessibilityLabel="Back" onPress={back} style={s.icon}><Ionicons name="arrow-back" size={23} /></TouchableOpacity>
            <Text style={[s.heading,{flex:1}]}>{draft ? state?.plans.some(p => p.id === draft.id) ? 'Edit reminder' : 'Add reminder' : 'Reminders'}</Text>
            {!draft && ready && <TouchableOpacity accessibilityLabel="Add reminder" style={[s.icon,{backgroundColor:blue}]} onPress={() => edit(blank())}>
              <Ionicons name="add" color="white" size={26} />
            </TouchableOpacity>}
          </View>
          {!!error && <Text style={s.error}>{error}</Text>}
          {!state ? <Text style={s.note}>{error ? '' : 'Loading…'}</Text> : draft ?
            <Editor plan={draft} change={edit} submit={plan => {
              const existing = state.plans.some(p => p.id === plan.id);
              save({...state, plans: existing ? state.plans.map(p => p.id === plan.id ? plan : p) : [...state.plans, plan]}, plan.alarm);
              edit(null);
              select(eventsOn(plan,dayKey()).length ? 'Today' : 'Schedule');
            }} /> : <>
            <View style={s.tabs}>{tabs.map(t => <Button key={t} title={t} active={t === tab} press={() => {remove(''); select(t);}} />)}</View>
            <ScrollView contentContainerStyle={s.list}>
              <Text style={s.note}>Saved on this device only. {notice}</Text>
              {packaged && tab === 'Today' && <Button title="Test alarm in 10 seconds" press={async () => {
                try {
                  const status = await androidRequest('test-alarm', {});
                  report(!status.enabled ? notificationWarning : !status.exact ? exactWarning : 'Test alarm set for 10 seconds from now.');
                } catch { fail('Could not start the test alarm.'); }
              }} />}
              {(notice === exactWarning || notice === notificationWarning) &&
                <Button title={notice === exactWarning ? 'Open Alarms & reminders' : 'Open notification settings'}
                  press={() => openAlertSettings(notice === exactWarning).catch(() => fail('Open Android settings for Medi Finder.'))} />}
              {tab === 'Today' && <>
                <Text style={s.title}>{new Date(now).toLocaleDateString([], {weekday:'long',month:'long',day:'numeric'})}</Text>
                {!events.length && <View style={s.card}>
                  <Ionicons name="alarm-outline" color={blue} size={34} />
                  <Text style={s.title}>No reminders today</Text>
                  <Text style={s.note}>Choose one or more times to get a reminder.</Text>
                  <Button title="Add reminder" active press={() => edit(blank())} />
                </View>}
                {events.map(e => {
                  const entry = state.log[e.key];
                  const at = dueTime(e,state.log);
                  const status = at < now - 60000 ? 'Past due · unmarked' :
                    at <= now ? 'Due now' : entry ? 'Snoozed' : 'Upcoming';
                  return <View key={e.key} style={s.card}>
                    <View style={s.row}><Text style={s.time}>{clock(at)}</Text>
                      <Text style={[s.note,{color:'#92400E'}]}>{status}</Text></View>
                    <Text style={s.title}>{e.refill ? 'Refill reminder' : 'Medicine reminder'}</Text>
                    <View style={s.row}>
                      {e.refill ?
                        <Button title="Refilled" active press={() => record(e,'Refilled')} /> : <>
                        <Button title="Taken" active press={() => record(e,'Taken')} />
                        {e.plan.alarm && at <= now && <Button title="Snooze 10m" press={() => record(e,'Snoozed')} />}
                        <Button title="Skip" press={() => record(e,'Skipped')} />
                      </>}
                      {e.refill && e.plan.source && <Button title="Order again" press={() => reorder(e.plan.source!)} />}
                    </View>
                  </View>;
                })}
              </>}
              {tab === 'Schedule' && <>
                {!state.plans.length && <Button title="Add reminder" active press={() => edit(blank())} />}
                {state.plans.map(p => <View key={p.id} style={s.card}>
                  <Text style={s.time}>{p.times.join('  ·  ')}</Text>
                  <Text style={s.note}>{p.end === p.start ? 'Once · ' + p.start :
                    (p.days.length === 7 ? 'Daily' : days.filter((_,i)=>p.days.includes(i)).join(', ')) + ' · ' + p.start + ' → ' + (p.end || 'Ongoing')}</Text>
                  <Text style={s.note}>Alerts {p.alarm ? 'on' : 'off'}{p.refill ? ' · Refill ' + p.refill : ''}</Text>
                  {p.source && <Text style={s.note}>{p.source.shopName}</Text>}
                  {deleting === p.id ? <>
                    <Text>Delete this reminder? Recorded history will stay.</Text>
                    <View style={s.row}><Button title="Cancel" press={() => remove('')} />
                      <Button title="Confirm delete" danger press={() => {
                        save({...state, plans:state.plans.filter(row => row.id !== p.id)}); remove('');
                      }} /></View>
                  </> : <View style={s.row}>
                    <Button title="Edit" press={() => edit(p)} />
                    {p.source && <Button title="Order again" press={() => reorder(p.source!)} />}
                    <Button title="Delete" danger press={() => remove(p.id)} />
                  </View>}
                </View>)}
              </>}
              {tab === 'History' && <>
                {!Object.keys(state.log).length && <Text style={s.note}>Your recorded actions will appear here.</Text>}
                {Object.entries(state.log).sort(([,a],[,b]) => b.recorded-a.recorded).map(([key,row]) =>
                  <View key={key} style={s.card}>
                    <Text style={s.note}>Scheduled · {new Date(row.due).toLocaleString()}</Text>
                    <Text style={s.time}>{row.result} · {new Date(row.recorded).toLocaleString()}</Text>
                  </View>)}
              </>}
            </ScrollView>
          </>}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  </openContext.Provider>;
}

function Editor({plan: p, change, submit}: {plan: Plan; change: (p:Plan)=>void; submit:(p:Plan)=>void}) {
  const [error, setError] = useState('');
  const once = p.start === p.end;
  const update = (values: Partial<Plan>) => {
    if (once && values.start !== undefined && values.end === undefined) values.end = values.start;
    change({...p,...values});
    setError('');
  };
  const [custom, setCustom] = useState(p.days.length !== 7 || !!p.end || p.start > dayKey() || !!p.refill);
  function field(key:'start'|'end'|'refill', label:string, hint:string) {
    return <View style={{gap:6}}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} style={s.input} placeholder={hint} placeholderTextColor="#64748B"
        value={p[key]} maxLength={10} onChangeText={value => update({[key]:value})} />
      <View style={s.row}>
        {['Today','Tomorrow','In 7 days'].map((title,i) => <Button key={title} title={title} press={() => update({[key]:shift(dayKey(),[0,1,7][i])})} />)}
      </View>
    </View>;
  }
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.list}>
    <View style={s.card}>
      <Text style={s.title}>Reminder times</Text>
      <Text style={s.note}>Pick times below or enter your own in 24-hour format.</Text>
      <View style={s.row}>{presets.map(([label,time]) => {
        const picked = p.times.includes(time);
        return <TouchableOpacity key={label} accessibilityRole="button" accessibilityState={{selected:picked}}
          style={[s.preset,picked && {backgroundColor:blue}]} onPress={() => {
            const times = p.times.filter(t => t && t !== time);
            if (!picked) times.push(time);
            update({times:times.length ? times.sort() : ['']});
          }}>
          <Text style={{fontSize:12,color:picked?'white':'#475569'}}>{label}</Text>
          <Text style={[s.time,picked && {color:'white'}]}>{time}</Text>
        </TouchableOpacity>;
      })}</View>
      {p.times.map((t,i) => <View key={i} style={s.row}>
        <TextInput style={[s.input,{flex:1}]} accessibilityLabel={'Time '+(i+1)} placeholder="HH:MM"
          placeholderTextColor="#64748B" value={t} keyboardType="number-pad" maxLength={5}
          onChangeText={input => {
            const digits = input.replace(/\D/g,'').slice(0,4);
            const time = digits.length > 2 ? digits.slice(0,2)+':'+digits.slice(2) : digits;
            update({times:p.times.map((old,j) => i===j ? time : old)});
          }} />
        {p.times.length > 1 && <Button title="Remove" danger press={() => update({times:p.times.filter((_,j)=>j!==i)})} />}
      </View>)}
      <Button title="+ Add time" press={() => update({times:[...p.times,'']})} />
    </View>
    <View style={s.card}>
      <View style={s.row}>
        <Button title="Once" active={p.end === p.start} press={() => {
          const start = p.start < dayKey() ? dayKey() : p.start;
          update({start,end:start,days:[0,1,2,3,4,5,6]}); setCustom(true);
        }} />
        <Button title="Daily" active={!p.end && p.days.length === 7} press={() =>
          update({end:'',days:[0,1,2,3,4,5,6]})} />
      </View>
      <TouchableOpacity style={s.row} accessibilityRole="button" accessibilityState={{expanded:custom}} onPress={() => setCustom(!custom)}>
        <Text style={[s.label,{flex:1}]}>{p.end === p.start ? 'Once · ' + p.start : p.days.length === 7 ? 'Every day' : days.filter((_,i)=>p.days.includes(i)).join(', ') || 'Select days'}</Text>
        <Text style={{color:blue}}>Days & dates</Text>
        <Ionicons name={custom?'chevron-up':'chevron-down'} size={18} color={blue} />
      </TouchableOpacity>
      {custom && <>
      {!once && <View style={s.row}>{days.map((d,i) => <Button key={d} title={d} active={p.days.includes(i)}
        press={() => update({days:p.days.includes(i) ? p.days.filter(v=>v!==i) : [...p.days,i]})} />)}</View>}
      {field('start',once ? 'Reminder date' : 'Start date','YYYY-MM-DD')}
      {!once && field('end','End date · optional','YYYY-MM-DD')}
      {!!p.refill && field('refill','Refill reminder · 09:00','YYYY-MM-DD')}
      </>}
    </View>
    <View style={s.card}>
      <View style={s.row}><Text style={[s.label,{flex:1}]}>Phone alerts</Text>
        <Switch accessibilityLabel="Phone alerts" disabled={!supportsAlerts} value={p.alarm}
          onValueChange={alarm=>update({alarm})} trackColor={{true:blue}} /></View>
      <Text style={s.note}>{!supportsAlerts ? 'Phone alerts are available in the mobile app.' :
        'Signing out pauses alerts.'}</Text>
    </View>
    {!!error && <Text style={s.error}>{error}</Text>}
    <Button active title="Save reminder" press={() => {
      const issue = validate(p);
      if (issue) return setError(issue);
      if (p.alarm && p.start === p.end && !eventsOn(p,p.start).some(e => e.at > Date.now()))
        return setError('Choose a future time for this one-time alarm.');
      submit({...p, times:[...p.times].sort()});
    }} />
  </ScrollView>;
}

function Button({title,press,active,danger}: {title:string; press:()=>void; active?:boolean; danger?:boolean}) {
  return <TouchableOpacity accessibilityRole="button" onPress={press} style={[s.button, active && {backgroundColor:blue}, danger && {backgroundColor:'#FEF2F2'}]}>
    <Text style={{fontSize:13,fontWeight:'700',color:danger?'#B91C1C':active?'white':blue}}>{title}</Text>
  </TouchableOpacity>;
}

const blue='#0066FF';
const s = StyleSheet.create({
  page:{flex:1,backgroundColor:'#F6F8FC'},
  header:{flexDirection:'row',alignItems:'center',gap:12,padding:16,backgroundColor:'white'},
  icon:{width:40,height:40,borderRadius:14,alignItems:'center',justifyContent:'center',backgroundColor:'#F1F5F9'},
  heading:{fontSize:21,fontWeight:'800',color:'#0F172A'},
  tabs:{flexDirection:'row',justifyContent:'space-evenly',padding:10,backgroundColor:'white',flexWrap:'wrap',gap:6},
  list:{padding:16,gap:14,paddingBottom:60,width:'100%',maxWidth:640,alignSelf:'center'},
  card:{padding:16,gap:12,borderRadius:20,backgroundColor:'white',borderWidth:1,borderColor:'#E2E8F0'},
  title:{fontSize:17,fontWeight:'700',color:'#0F172A'},
  preset:{flex:1,minWidth:74,paddingVertical:12,alignItems:'center',gap:4,backgroundColor:'#EFF6FF',borderRadius:12},
  time:{fontSize:15,fontWeight:'700',color:'#1557B0'},
  label:{fontSize:14,fontWeight:'600',color:'#1E293B'},
  note:{fontSize:13,lineHeight:19,color:'#52647C'},
  row:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:7},
  button:{paddingHorizontal:11,paddingVertical:12,alignItems:'center',justifyContent:'center',backgroundColor:'#EFF6FF',borderRadius:12},
  input:{backgroundColor:'#F8FAFC',borderWidth:1,borderColor:'#CBD5E1',borderRadius:12,paddingHorizontal:12,height:46,fontSize:15,color:'#0F172A'},
  error:{padding:12,color:'#B91C1C',backgroundColor:'#FEF2F2'},
});
