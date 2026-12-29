import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { supabase } from '@backend/supabase';
import { fetchInbox } from '@backend/messaging';
import { useAuthStore } from '../store/useAuthStore';

type Thread = {
  order_no: number | null;
  peer_id: string; peer_name: string; avatar?: string; request_key: string | null;
  unread: number; preview: string; sent_at: string; mine: boolean;
};
type Shop = { user_id: string; name: string; address: string };
const Inbox = createContext<{ rows: Thread[] | null; failed: boolean; refresh: () => void }>({
  rows: null, failed: false, refresh: () => {},
});
export const useInbox = () => useContext(Inbox);

export function MessagingProvider({ children }: React.PropsWithChildren) {
  const uid = useAuthStore(s => s.user?.id);
  const [rows, setRows] = useState<Thread[] | null>(null);
  const [failed, setFailed] = useState(false);
  const version = useRef(0);
  const refresh = useCallback(async () => {
    if (!uid || AppState.currentState === 'background') return;
    const current = ++version.current;
    const { data, error } = await fetchInbox();
    if (current !== version.current) return;
    setFailed(!!error);
    if (!error) setRows(data ?? []);
  }, [uid]);

  useEffect(() => {
    setRows(null);
    if (!uid) return;
    refresh();
    const interval = setInterval(refresh, 6000);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => { version.current++; clearInterval(interval); listener.remove(); };
  }, [uid, refresh]);

  return <Inbox.Provider value={{ rows, failed, refresh }}>{children}</Inbox.Provider>;
}

export function MessageBadge() {
  const { rows } = useInbox();
  const count = rows?.reduce((n, row) => n + Number(row.unread), 0) ?? 0;
  if (!count) return null;
  return <View pointerEvents="none" style={[s.badge, { position: 'absolute', top: -4, right: -4 }]}>
    <Text accessibilityLabel={count + ' unread messages'} style={s.badgeText}>{count > 99 ? '99+' : count}</Text>
  </View>;
}

export function Messages({ seller = false }: { seller?: boolean }) {
  const router = useRouter();
  const { rows, failed, refresh } = useInbox();
  const [query, setQuery] = useState('');
  const term = query.trim();
  const [results, setResults] = useState<Shop[] | null>(null);
  const [searchError, setSearchError] = useState(false);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));
  useFocusEffect(useCallback(() => {
    if (seller || !term) return;
    const controller = new AbortController();
    setResults(null);
    setSearchError(false);
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.from('pharmacies').select('user_id,name,address')
        .eq('is_approved', true).eq('messaging_enabled', true)
        .ilike('name', '%' + term.replace(/[\\%_]/g, '\\$&') + '%')
        .order('name').limit(40).abortSignal(controller.signal);
      if (!controller.signal.aborted) {
        setResults(data ?? []);
        setSearchError(!!error);
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term, seller]));

  function open(peer: string, name: string, request?: string | null, order?: number | null) {
    const params = { peer, name, requestId: request ?? '', orderNo: String(order ?? '') };
    router.push({ pathname: seller ? '/(pharmacy)/chat' : '/(customer)/chat', params });
    setQuery('');
  }

  return <View style={s.screen}>
    <View style={s.header}>
      <Text style={s.title}>Messages</Text>
      {!seller && <View nativeID="messages-search-row" style={s.search}>
        <Ionicons name="search" size={20} color="#64748B" />
        <TextInput nativeID="messages-search" underlineColorAndroid="transparent"
          style={{ flex: 1, height: 46, color: '#0F172A', fontSize: 15 }}
          placeholder="Search pharmacies by name" placeholderTextColor="#64748B"
          autoCorrect={false} value={query} onChangeText={setQuery} />
        {!!query && <TouchableOpacity accessibilityLabel="Clear search" onPress={() => setQuery('')}>
          <Ionicons name="close-circle" size={22} color="#64748B" />
        </TouchableOpacity>}
      </View>}
    </View>
    {term ? (
      <FlatList data={results} keyboardShouldPersistTaps="handled" contentContainerStyle={s.list}
        keyExtractor={shop => shop.user_id}
        ListEmptyComponent={!results ? <ActivityIndicator color="#0066FF" /> :
          <Text style={s.empty}>{searchError ? 'Search unavailable. Try again.' : 'No matching pharmacies with messaging enabled.'}</Text>}
        renderItem={({ item }) => <TouchableOpacity style={s.card} onPress={() => open(item.user_id, item.name)}>
          <Ionicons name="storefront-outline" size={23} color="#0066FF" />
          <View style={s.body}><Text style={s.name}>{item.name}</Text><Text style={s.preview}>{item.address}</Text></View>
          <Ionicons name="chatbubble-outline" size={21} color="#0066FF" />
        </TouchableOpacity>} />
    ) : (
      <FlatList data={rows} contentContainerStyle={s.list} onRefresh={refresh} refreshing={false}
        keyExtractor={row => [row.peer_id, row.request_key, row.order_no].join(':')}
        ListEmptyComponent={failed ? <TouchableOpacity onPress={refresh}><Text style={s.empty}>Cannot load messages. Tap to retry.</Text></TouchableOpacity>
          : !rows ? <ActivityIndicator color="#0066FF" /> : <Text style={s.empty}>
            {seller ? 'New customer messages will appear here.' : 'Search for a pharmacy above to start a conversation.'}
          </Text>}
        renderItem={({ item }) => <TouchableOpacity style={s.card} onPress={() => open(item.peer_id, item.peer_name, item.request_key, item.order_no)}>
          {item.avatar ? <Image source={{ uri: item.avatar }} style={s.avatar} /> :
            <View style={s.avatar}><Ionicons name={seller ? 'person' : 'storefront'} color="#0066FF" size={21} /></View>}
          <View style={s.body}>
            <Text numberOfLines={1} style={s.name}>{item.order_no ? '#MF-' + item.order_no + ' · ' : ''}{item.peer_name}</Text>
            <Text numberOfLines={1} style={[s.preview, item.unread > 0 && { color: '#0066FF', fontWeight: '700' }]}>
              {item.request_key ? 'Request · ' : ''}{item.mine ? 'You: ' : ''}{item.preview}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 5 }}>
            <Text style={{ fontSize: 11, color: '#64748B' }}>{new Date(item.sent_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
            {item.unread > 0 && <View style={s.badge}><Text style={s.badgeText}>{item.unread}</Text></View>}
          </View>
        </TouchableOpacity>} />
    )}
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { padding: 20, backgroundColor: '#FFF', gap: 14 },
  title: { fontSize: 24, fontWeight: '800', color: '#0F172A' },
  search: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F1F5F9', gap: 10, paddingHorizontal: 14, borderRadius: 14 },
  list: { padding: 16, paddingBottom: 145, gap: 10 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF', padding: 16, gap: 12, borderRadius: 18, borderWidth: 1, borderColor: '#E2E8F0' },
  avatar: { height: 44, width: 44, borderRadius: 22, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 5 },
  name: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  preview: { fontSize: 14, color: '#64748B' },
  empty: { marginTop: 45, textAlign: 'center', color: '#64748B', lineHeight: 22 },
  badge: { backgroundColor: '#DC2626', borderRadius: 12, minWidth: 19, paddingHorizontal: 5, height: 19, justifyContent: 'center', alignItems: 'center' },
  badgeText: { color: 'white', fontWeight: '700', fontSize: 11 },
});
