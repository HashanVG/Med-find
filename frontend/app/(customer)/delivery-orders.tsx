import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import DeliveryHistory, { money } from '../../components/DeliveryHistory';
import { supabase } from '@backend/supabase';
import { placeDeliveryOrder } from '@backend/orders';
import { fetchPharmacies, useInventorySearch, type Stock, type Pharmacy } from '../../hooks/useNearbyPharmacies';
import { useCustomerArea } from '../../hooks/useCustomerArea';
import { sortByDistance } from '../../utils/location';
import { useLocalSearchParams } from 'expo-router';

type Shop = Pharmacy;
type Product = { id: string; name: string; company: string | null; milligrams: string | null; price: number; stock: number };
const labelFor = (item: Product) => [item.name, item.milligrams, item.company].filter(Boolean).join(' · ');
type Step = 'history' | 'pharmacy' | 'medicines' | 'delivery' | 'payment' | 'receipt';
const titles = { history: 'My Orders', pharmacy: 'Choose pharmacy', medicines: 'Medicines',
  delivery: 'Delivery details', payment: 'Demo payment', receipt: 'Order placed' };
const fee = 250;

function Action({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={[s.button, disabled && { opacity: 0.5 }]}>
    <Text style={s.buttonLabel}>{label}</Text>
  </TouchableOpacity>;
}

export default function DeliveryOrders() {
  const [step, setStep] = useState<Step>('history');
  const [shops, setShops] = useState<Shop[]>([]);
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const term = step === 'pharmacy' ? query.trim() : '';
  const stock = useInventorySearch(term);
  const { area, locating, locate, locationError } = useCustomerArea();
  const [recipient, setRecipient] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [method, setMethod] = useState<'demo_card' | 'demo_wallet'>('demo_card');
  const [number, setNumber] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const checkout = useRef('');
  const submitting = useRef(false);
  const { shopId, orderToken, itemId } = useLocalSearchParams<{ shopId?: string; orderToken?: string; itemId?: string }>();
  const pendingShop = useRef<string | undefined>(undefined);
  const handled = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!shopId || !orderToken || handled.current === orderToken || submitting.current) return;
    handled.current = orderToken;
    pendingShop.current = shopId;
    start();
    if (itemId) setCart({ [itemId]: 1 });
    setReload(n => n + 1);
  }, [shopId, orderToken, itemId]);

  function go(next: Step) {
    setQuery('');
    setError('');
    setStep(next);
  }

  useEffect(() => {
    if (step !== 'pharmacy' && step !== 'medicines') return;
    const controller = new AbortController();
    setBusy(true);
    setError('');
    async function load() {
      if (step === 'pharmacy') {
        const data = await fetchPharmacies(controller.signal, true);
        if (controller.signal.aborted) return;
        setShops(data);
        if (pendingShop.current) {
          const requested = data.find(row => String(row.id) === pendingShop.current);
          pendingShop.current = undefined;
          if (requested) {
            setShop(requested);
            go('medicines');
          } else setError('Delivery is unavailable for this pharmacy. Retry to choose another.');
        }
      } else if (shop) {
        const { data, error } = await supabase.from('inventory').select('id, name, company, milligrams, stock, price')
          .eq('pharmacy_id', shop.id).gt('stock', 0).gt('price', 0).order('name').abortSignal(controller.signal);
        if (error) throw error;
        if (controller.signal.aborted) return;
        setProducts(data);
        setCart(previous => Object.fromEntries(data.map(item =>
          [item.id, Math.min(previous[item.id] ?? 0, item.stock)])));
      }
    }
    load().catch(() => {
      if (!controller.signal.aborted) setError('Could not load the list. Check your connection and database setup.');
    }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [step, shop, reload]);

  const selected = products.filter(p => cart[p.id] > 0);
  const subtotal = selected.reduce((sum, p) => sum + Math.round(p.price * 100) * cart[p.id], 0) / 100;
  const total = subtotal + fee;
  const count = selected.reduce((sum, p) => sum + cart[p.id], 0);
  const matches = (value: string) => value.toLowerCase().includes(query.trim().toLowerCase());
  const filtered = products.filter(p => matches(labelFor(p)) ||
    query.trim().toLowerCase().split(/\s+/).every(word => p.name.toLowerCase().includes(word)));
  const byShop = new Map<string, Stock[]>();
  for (const item of stock?.items ?? []) {
    if (!(item.price > 0)) continue;
    const items = byShop.get(item.pharmacy_id) ?? [];
    items.push(item);
    byShop.set(item.pharmacy_id, items);
  }
  const available = sortByDistance(shops.filter(p => byShop.has(p.id) || matches(p.name + ' ' + (p.address ?? ''))), area);
  const cleanPhone = phone.replace(/[\s()-]/g, '');

  function review() {
    if (recipient.trim().length < 2 || address.trim().length < 5 || !/^\+?\d{9,15}$/.test(cleanPhone)) {
      setError('Enter your full name, delivery address and a valid phone number.');
      return;
    }
    go('payment');
  }

  async function place() {
    if (submitting.current || !shop || !count) return;
    submitting.current = true;
    setSending(true);
    setError('');
    try {
      const { data, error } = await placeDeliveryOrder({
        p_pharmacy: String(shop.id), p_recipient: recipient.trim(), p_address: address.trim(),
        p_phone: cleanPhone, p_payment: method, p_checkout_key: checkout.current,
        p_items: selected.map(p => ({ id: p.id, price: Math.round(p.price * 100) / 100, qty: cart[p.id] })),
      });
      if (error || !data) {
        setError(error?.code === 'P0001' ? error.message : 'Could not confirm the order. Check My Orders before trying again.');
        return;
      }
      setNumber(data);
      go('receipt');
    } catch {
      setError('Connection interrupted. Retry to confirm this order.');
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  function start() {
    checkout.current = Date.now() + '-' + Math.random().toString(36).slice(2);
    setShop(null);
    setCart({});
    setProducts([]);
    setShops([]);
    setRecipient('');
    setAddress('');
    setPhone('');
    setMethod('demo_card');
    go('pharmacy');
  }

  function change(item: Product, delta: number) {
    setCart(old => ({ ...old, [item.id]: Math.max(0, Math.min(item.stock, (old[item.id] || 0) + delta)) }));
  }

  const summary = (
    <View style={s.card}>
      <Text style={s.bold}>{shop?.name}</Text>
      {selected.map(p => <View key={p.id} style={s.row}>
        <Text style={s.flex}>{cart[p.id]} × {labelFor(p)}</Text><Text>{money(p.price * cart[p.id])}</Text>
      </View>)}
      <View style={s.rule} />
      <View style={s.row}><Text>Subtotal</Text><Text>{money(subtotal)}</Text></View>
      <View style={s.row}><Text>Delivery</Text><Text>{money(fee)}</Text></View>
      <View style={s.row}><Text style={s.bold}>Total</Text><Text style={s.bold}>{money(total)}</Text></View>
    </View>
  );

  const back = { pharmacy: 'history', medicines: 'pharmacy', delivery: 'medicines', payment: 'delivery' } as const;
  const picking = step === 'pharmacy' || step === 'medicines';
  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={s.header}>
        {step !== 'history' && step !== 'receipt' && (
          <TouchableOpacity accessibilityLabel="Back" hitSlop={10} disabled={sending} onPress={() => go(back[step])}>
            <Ionicons name="arrow-back" size={23} color="#0066FF" />
          </TouchableOpacity>
        )}
        <Text style={s.title}>{titles[step]}</Text>
        {step === 'history' ? <Action label="+ New order" onPress={start} /> : step !== 'receipt' && (
          <TouchableOpacity disabled={sending} onPress={() => go('history')}><Text style={s.link}>Cancel</Text></TouchableOpacity>
        )}
      </View>
      <ScrollView key={step} keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
        {step === 'history' && <DeliveryHistory />}
        {picking && <>
          <Text style={s.muted}>{step === 'pharmacy' ? 'Approved pharmacies offering delivery · Rs. 250 per order' : shop?.name}</Text>
          <View style={[s.row, s.input, { paddingVertical: 0 }]}>
            <Ionicons name="search" size={18} color="#64748B" />
            <TextInput nativeID="delivery-search" style={{ flex: 1, minWidth: 0, height: 48, color: '#0F172A', fontSize: 15 }}
              value={query} onChangeText={setQuery} placeholderTextColor="#64748B"
              autoCorrect={false} returnKeyType="search"
              placeholder={step === 'pharmacy' ? 'Search medicine, pharmacy or town' : 'Search in-stock medicines'} />
            {!!query && <TouchableOpacity accessibilityLabel="Clear search" hitSlop={8} onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={20} color="#64748B" />
            </TouchableOpacity>}
          </View>
          {step === 'pharmacy' && (
            <TouchableOpacity onPress={locate} disabled={locating}>
              <Text style={s.muted}>{locating ? 'Finding your location…' : locationError ||
                (area ? 'Nearest first · ' + area.name : 'Use current location')}</Text>
            </TouchableOpacity>
          )}
          {busy || (step === 'pharmacy' && locating && !area) ? <ActivityIndicator color="#0066FF" /> : error ? (
            <TouchableOpacity onPress={() => setReload(n => n + 1)}><Text style={s.link}>Try again</Text></TouchableOpacity>
          ) : step === 'pharmacy' ? <>
            {term && !stock ? <ActivityIndicator color="#0066FF" /> :
              stock?.items === null ? <Text style={s.muted}>Medicine search unavailable. Try again or search by pharmacy.</Text> :
              available.length === 0 && <Text style={s.muted}>No matching delivery pharmacies found.</Text>}
            {available.map(p => (
              <TouchableOpacity key={p.id} style={[s.card, s.row]} onPress={() => {
                if (shop?.id !== p.id) { setCart({}); setProducts([]); }
                setShop(p);
                go('medicines');
                if (byShop.has(p.id)) setQuery(term);
              }}>
                <Ionicons name="storefront-outline" size={22} color="#0066FF" />
                <View style={s.flex}>
                  <Text style={s.bold}>{p.name}</Text>
                  {p.distance !== null && <Text style={s.link}>{p.distance.toFixed(1)} km away</Text>}
                  <Text style={s.muted}>{p.address}</Text>
                  {byShop.get(p.id)?.map(item => (
                    <View key={item.id} style={{ marginTop: 8 }}>
                      <Text style={{ color: '#1556BC', fontWeight: '700' }}>{item.name}</Text>
                      <Text style={s.muted}>{money(item.price)} · {item.stock} in stock</Text>
                    </View>
                  ))}
                </View>
                <Ionicons name="chevron-forward" size={20} color="#64748B" />
              </TouchableOpacity>
            ))}
          </> : <>
            {filtered.length === 0 && <Text style={s.muted}>No matching medicines in stock.</Text>}
            {filtered.map(item => (
              <View key={item.id} style={[s.card, s.row]}>
                <View style={s.flex}>
                  <Text style={s.bold}>{labelFor(item)}</Text>
                  <Text style={s.muted}>{money(item.price)} · {item.stock} in stock</Text>
                </View>
                <View style={s.row}>
                  <TouchableOpacity style={s.counter} accessibilityLabel={'Remove ' + item.name}
                    disabled={!cart[item.id]} onPress={() => change(item, -1)}><Text style={s.link}>−</Text></TouchableOpacity>
                  <Text style={s.bold}>{cart[item.id] || 0}</Text>
                  <TouchableOpacity style={s.counter} accessibilityLabel={'Add ' + item.name}
                    disabled={cart[item.id] >= item.stock} onPress={() => change(item, 1)}><Text style={s.link}>+</Text></TouchableOpacity>
                </View>
              </View>
            ))}
          </>}
        </>}
        {step === 'delivery' && <>
          <View style={s.card}>
            <Text style={s.bold}>Full name</Text>
            <TextInput style={s.input} value={recipient} onChangeText={setRecipient} maxLength={100} autoComplete="name" />
            <Text style={s.bold}>Phone number</Text>
            <TextInput style={s.input} value={phone} onChangeText={setPhone} maxLength={22} keyboardType="phone-pad" autoComplete="tel" />
            <Text style={s.bold}>Delivery address</Text>
            <TextInput style={[s.input, { minHeight: 90, textAlignVertical: 'top' }]} multiline value={address}
              onChangeText={setAddress} maxLength={400} autoComplete="street-address" />
          </View>
          {summary}
        </>}
        {step === 'payment' && <>
          <View style={s.card}>
            <Text style={s.bold}>Choose a payment method</Text>
            {(['demo_card', 'demo_wallet'] as const).map(value => (
              <TouchableOpacity key={value} disabled={sending} onPress={() => setMethod(value)}
                style={[s.row, s.option, value === method && s.active]}>
                <Ionicons name={value === 'demo_card' ? 'card-outline' : 'wallet-outline'} size={22} color="#0066FF" />
                <Text style={s.flex}>{value === 'demo_card' ? 'Demo card  •••• 4242' : 'Demo wallet'}</Text>
                <Ionicons name={method === value ? 'radio-button-on' : 'radio-button-off'} size={21} color="#0066FF" />
              </TouchableOpacity>
            ))}
            <Text style={s.muted}>No money will be charged. Confirming sends the order to the pharmacy and reduces its stock.</Text>
          </View>
          <View style={s.card}><Text style={s.bold}>{recipient} · {phone}</Text><Text>{address}</Text></View>
          {summary}
        </>}
        {step === 'receipt' && <>
          <View style={[s.card, { alignItems: 'center' }]}>
            <Ionicons name="checkmark-circle" size={50} color="#059669" />
            <Text selectable style={s.bold}>Order #MF-{number}</Text>
            <Text style={s.muted}>Demo payment complete. No money charged.</Text>
          </View>
          {summary}
          <Action label="View my orders" onPress={() => go('history')} />
        </>}
        {!!error && <Text accessibilityLiveRegion="polite" style={{ color: '#B91C1C' }}>{error}</Text>}
        {step === 'delivery' && <Action label="Continue to payment" onPress={review} />}
        {step === 'payment' && <Action label={sending ? 'Placing order…' : 'Demo pay ' + money(total) + ' & order'}
          disabled={sending} onPress={place} />}
      </ScrollView>
      {step === 'medicines' && !busy && !error && (
        <View style={s.footer}>
          <Text style={s.muted}>{count} selected · Delivery Rs. 250</Text>
          <Action label={count ? 'Checkout · ' + money(total) : 'Select medicines'} disabled={!count} onPress={() => go('delivery')} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC', paddingBottom: 120 },
  header: { padding: 18, backgroundColor: 'white', flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontSize: 22, fontWeight: '800', color: '#0F172A' },
  body: { padding: 16, gap: 14, width: '100%', maxWidth: 700, alignSelf: 'center' },
  flex: { flex: 1, color: '#1E293B' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  card: { backgroundColor: '#FFF', borderRadius: 18, borderWidth: 1, borderColor: '#E2E8F0', padding: 16, gap: 12 },
  button: { backgroundColor: '#0066FF', paddingHorizontal: 14, paddingVertical: 13, borderRadius: 12, alignItems: 'center' },
  buttonLabel: { fontWeight: '700', color: '#FFF', fontSize: 15 },
  counter: { backgroundColor: '#EFF6FF', width: 34, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  link: { color: '#0066FF', fontWeight: '700', fontSize: 16 },
  bold: { color: '#0F172A', fontSize: 16, fontWeight: '700' },
  muted: { color: '#52637A', fontSize: 14, lineHeight: 21 },
  input: { borderWidth: 1, borderRadius: 12, borderColor: '#CBD5E1', padding: 13, backgroundColor: '#FFF', fontSize: 16, color: '#0F172A' },
  option: { padding: 12, borderWidth: 1, borderRadius: 12, borderColor: '#E2E8F0' },
  active: { borderColor: '#0066FF', backgroundColor: '#EFF6FF' },
  footer: { backgroundColor: '#FFF', padding: 14, gap: 8 },
  rule: { borderTopWidth: 1, borderColor: '#E2E8F0' },
});
