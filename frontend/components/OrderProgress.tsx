import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { advanceOrder } from '@backend/orders';

const steps = {
  placed: ['Order placed', 'Confirm order', 'confirmed'],
  confirmed: ['Order confirmed', 'Send for delivery', 'dispatched'],
  dispatched: ['Out for delivery', 'Mark delivered', 'delivered'],
  delivered: ['Order delivered', 'I received my order', 'received'],
  received: ['Order received', '', ''],
};
export type OrderState = {
  order_number: number;
  status: keyof typeof steps;
  pharmacy_user_id: string;
  customer_id: string;
};

export default function OrderProgress({ order, seller, reload, onReceived }: {
  order: OrderState; seller: boolean; reload: () => void;
  onReceived?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [label, action, next] = steps[order.status];
  const canAdvance = !!next && seller === (order.status !== 'delivered');

  async function advance() {
    setBusy(true);
    setFailed(false);
    try {
      const { error } = await advanceOrder(order.order_number, next);
      if (error) throw error;
      if (next === 'received') onReceived?.();
      reload();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <View style={{ gap: 6 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
      <Text style={{ color: '#047857', fontWeight: '700' }}>{label}</Text>
      {canAdvance && <TouchableOpacity disabled={busy} onPress={advance}
        style={{ backgroundColor: '#0066FF', paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12 }}>
        <Text style={{ color: 'white', fontWeight: '700' }}>{busy ? 'Updating…' : action}</Text>
      </TouchableOpacity>}
    </View>
    {failed && <Text onPress={reload} style={{ color: '#B91C1C' }}>Could not update order. Tap to refresh.</Text>}
  </View>;
}
