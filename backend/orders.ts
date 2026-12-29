import { supabase } from './supabase';

type Checkout = {
  p_pharmacy: string;
  p_recipient: string;
  p_address: string;
  p_phone: string;
  p_payment: 'demo_card' | 'demo_wallet';
  p_checkout_key: string;
  p_items: { id: string; price: number; qty: number }[];
};

export function placeDeliveryOrder(checkout: Checkout) {
  return supabase.rpc('place_delivery_order', checkout);
}

export function advanceOrder(orderNumber: number, status: string) {
  return supabase.rpc('mf_advance_order', { p_order: orderNumber, p_status: status });
}

export function hideFinishedOrder(orderNumber: number) {
  return supabase.rpc('mf_hide_finished_order', { p_order: orderNumber });
}
