import React, { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@backend/supabase';
import { useAuthStore } from '../store/useAuthStore';
import { useReminders } from './Reminders';

import OrderProgress, { type OrderState } from './OrderProgress';

type Delivery = OrderState & {
  created_at: string;
  pharmacy_name: string;
  recipient: string;
  phone: string;
  address: string;
  payment_method: string;
  subtotal: number;
  delivery_fee: number;
  total: number;
  items: { id: string; name: string; qty: number; price: number }[];
};

export const money = (value: number) => 'Rs. ' + Number(value).toFixed(2);

export default function DeliveryHistory({ seller = false, compact = false }: { seller?: boolean; compact?: boolean }) {
  const userId = useAuthStore(s => s.user?.id);
  const router = useRouter();
  const openReminders = useReminders();
  const [orders, setOrders] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useFocusEffect(useCallback(() => {
    if (!userId) return;
    let active = true;
    setLoading(true);
    async function load() {
      let query = supabase.from('delivery_orders').select('*').order('created_at', { ascending: false });
      if (seller) {
        const shop = await supabase.from('pharmacies').select('id').eq('user_id', userId).single();
        if (!shop.data) throw new Error('Missing pharmacy');
        query = query.eq('pharmacy_id', shop.data.id);
      } else query = query.eq('customer_id', userId);
      const { data, error } = await (compact ? query.limit(1) : query);
      if (error) throw error;
      if (active) {
        setOrders(data);
        setFailed(false);
      }
    }
    load().catch(() => { if (active) setFailed(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId, seller, compact, refresh]));

  if (loading) return <ActivityIndicator color="#0066FF" />;
  return (
    <View style={{ gap: 12 }}>
      {failed ? <Text style={s.muted}>Could not load delivery orders. Check the Supabase setup and try again.</Text>
        : orders.length === 0 ? (
          <View style={[s.card, { alignItems: 'center', paddingVertical: 32 }]}>
            <Ionicons name="bag-handle-outline" color="#0066FF" size={34} />
            <Text style={s.bold}>No delivery orders yet</Text>
            <Text style={s.muted}>{seller ? 'Incoming delivery orders will appear here.' : 'Choose a pharmacy to start your first order.'}</Text>
          </View>
        ) : orders.map(order => (
          <View key={order.order_number} style={s.card}>
            <View style={s.row}>
              <Text style={s.bold}>#MF-{order.order_number}</Text>
              <Text style={s.tag}>Demo · {order.payment_method === 'demo_card' ? 'Card' : 'Wallet'}</Text>
            </View>
            <Text style={s.muted}>{new Date(order.created_at).toLocaleString()}</Text>
            <Text style={s.bold}>{seller ? order.recipient : order.pharmacy_name}</Text>
            {!compact && <>
              <Text selectable style={s.muted}>{seller ? order.phone : order.recipient + ' · ' + order.phone}</Text>
              <Text selectable style={s.muted}>{order.address}</Text>
              {order.items.map(item => (
                <View key={item.id} style={s.row}>
                  <Text style={{ flex: 1 }}>{item.qty} × {item.name}</Text>
                  <Text>{money(item.qty * item.price)}</Text>
                </View>
              ))}
              {!seller && <TouchableOpacity style={{alignSelf:'flex-start',paddingVertical:9}}
                onPress={() => openReminders(true)}>
                <Text style={{color:'#0066FF',fontWeight:'600'}}>＋ Add reminder</Text>
              </TouchableOpacity>}
              <View style={s.row}><Text>Delivery</Text><Text>{money(order.delivery_fee)}</Text></View>
            </>}
            <View style={s.row}><Text style={s.bold}>Total</Text><Text style={s.bold}>{money(order.total)}</Text></View>
            {!!order.pharmacy_user_id && <>
              <OrderProgress order={order} seller={seller} reload={() => setRefresh(n => n + 1)} />
              <TouchableOpacity style={{ ...s.row, justifyContent: 'center', padding: 10, backgroundColor: '#EFF6FF', borderRadius: 12 }}
                onPress={() => router.push({
                  pathname: seller ? '/(pharmacy)/chat' : '/(customer)/chat',
                  params: { peer: seller ? order.customer_id : order.pharmacy_user_id,
                    name: seller ? order.recipient : order.pharmacy_name,
                    orderNo: String(order.order_number), requestId: '' },
                })}>
                <Ionicons name="chatbubble-outline" size={18} color="#0066FF" />
                <Text style={{ color: '#0066FF', fontWeight: '700' }}>Order chat</Text>
              </TouchableOpacity>
            </>}
          </View>
        ))}
      <TouchableOpacity accessibilityRole="button" style={compact && s.myOrders}
        onPress={() => compact ? router.push('/(customer)/delivery-orders') : setRefresh(n => n + 1)}>
        <Text style={{ color: '#0066FF', fontWeight: '700', textAlign: 'center', padding: 10 }}>
          {compact ? 'My Orders' : 'Refresh orders'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  myOrders: { minHeight: 48, justifyContent: 'center', backgroundColor: '#E7F0FF', borderRadius: 14 },
  card: { backgroundColor: '#FFF', padding: 18, gap: 9, borderRadius: 18, borderWidth: 1, borderColor: '#E2E8F0' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  bold: { fontWeight: '700', fontSize: 16, color: '#0F172A' },
  muted: { color: '#475569', lineHeight: 20 },
  tag: { color: '#1D4ED8', backgroundColor: '#EFF6FF', padding: 6, borderRadius: 8, fontWeight: '600', fontSize: 12 },
});
