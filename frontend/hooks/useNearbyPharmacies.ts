import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@backend/supabase';
import { nearestPharmacies, sortByDistance, type Coordinates } from '../utils/location';

export type Pharmacy = {
  id: string;
  name: string;
  address: string | null;
  location: unknown;
  users: { avatar_url: string | null } | null;
};
export type Stock = { id: string; name: string; pharmacy_id: string; price: number; stock: number };

async function searchInventory(query: string, signal: AbortSignal) {
  const items: Stock[] = [];
  const pattern = query.replace(/[\\%_]/g, '\\$&').replace(/\s+/g, '%');
  const pageSize = 500;
  while (!signal.aborted) {
    const { data, error } = await supabase.from('inventory')
      .select('id, name, pharmacy_id, stock, price')
      .ilike('name', `%${pattern}%`).gt('stock', 0)
      .order('name').order('id')
      .range(items.length, items.length + pageSize - 1)
      .abortSignal(signal);
    if (error) return null;
    items.push(...data);
    if (data.length < pageSize) break;
  }
  return items;
}

// Rank after reading all pages so a nearby pharmacy cannot be lost to the API row limit.
export async function fetchPharmacies(signal: AbortSignal, deliveryOnly = false) {
  const rows: Pharmacy[] = [];
  const pageSize = 500;
  while (!signal.aborted) {
    let query = supabase.from('pharmacies')
      .select('id, name, address, location, users(avatar_url)')
      .eq('is_approved', true);
    if (deliveryOnly) query = query.eq('delivery_enabled', true);
    const { data, error } = await query.order('name').order('id')
      .range(rows.length, rows.length + pageSize - 1)
      .abortSignal(signal);
    if (error) throw error;
    for (const row of data) {
      rows.push({ ...row, users: Array.isArray(row.users) ? row.users[0] : row.users });
    }
    if (data.length < pageSize) break;
  }
  return rows;
}

export function useNearbyPharmacies(area: Coordinates | null, query: string) {
  const [rows, setRows] = useState<Pharmacy[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const stock = useInventorySearch(query);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetchPharmacies(controller.signal).then(data => {
      if (!controller.signal.aborted) setRows(data);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [attempt]);

  const nearby = useMemo(() => area && rows ? nearestPharmacies(rows, area) : [], [area, rows]);
  const matches = useMemo(() => {
    if (!rows || stock?.query !== query || !stock.items) return [];
    const byPharmacy = new Map<string, Stock[]>();
    for (const item of stock.items) {
      const items = byPharmacy.get(item.pharmacy_id) ?? [];
      items.push(item);
      byPharmacy.set(item.pharmacy_id, items);
    }
    const found = rows.filter(row => byPharmacy.has(row.id));
    // Medicine availability is useful even if a store has not placed a pin yet.
    const sorted = sortByDistance(found, area).slice(0, 5);
    return sorted.flatMap(pharmacy => byPharmacy.get(pharmacy.id)!.map(item => ({ pharmacy, item })));
  }, [area, rows, stock, query]);

  return {
    nearby, matches, failed, retry: () => setAttempt(n => n + 1),
    loadingNearby: !rows && !failed,
    loadingSearch: !!query && !failed && (!rows || stock?.query !== query),
    searchFailed: failed || (stock?.query === query && !stock.items),
  };
}

export function useInventorySearch(query: string) {
  const [stock, setStock] = useState<{ query: string; items: Stock[] | null } | null>(null);
  useEffect(() => {
    setStock(null);
    if (!query) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const items = await searchInventory(query, controller.signal).catch(() => null);
      if (!controller.signal.aborted) setStock({ query, items });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  return stock?.query === query ? stock : null;
}
