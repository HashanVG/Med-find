import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, KeyboardAvoidingView, Modal, Platform, SafeAreaView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as Picker from 'expo-image-picker';
import { toByteArray } from 'base64-js';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../store/useAuthStore';
import { supabase } from '@backend/supabase';
import { chatAllowed, markMessagesRead } from '@backend/messaging';
import { useInbox } from './Messaging';
import OrderProgress, { type OrderState } from './OrderProgress';

const photos = supabase.storage.from('mf-chat-photos');
const isBackground = () => AppState.currentState === 'background';
type Message = { id: string; content: string; sender_id: string; created_at: string; photo_path: string | null; read_at: string | null; order_event: string | null };

function Photo({ path }: { path: string }) {
  const [url, setUrl] = useState('');
  const [full, setFull] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const sign = async () => {
      const { data, error } = await photos.createSignedUrl(path, 600);
      if (active) {
        setFailed(!!error);
        setUrl(data?.signedUrl ?? '');
      }
    };
    sign();
    const timer = setInterval(sign, 540000);
    return () => { active = false; clearInterval(timer); };
  }, [path]);
  if (failed) return <Text>Photo unavailable</Text>;
  if (!url) return <ActivityIndicator />;
  return <>
    <TouchableOpacity onPress={() => setFull(true)} accessibilityLabel="View photo">
      <Image source={{ uri: url }} style={{ width: 190, height: 180, borderRadius: 12 }} contentFit="contain" cachePolicy="memory" />
    </TouchableOpacity>
    <Modal visible={full} onRequestClose={() => setFull(false)} transparent>
      <TouchableOpacity style={{ flex: 1, backgroundColor: '#000E' }} onPress={() => setFull(false)} accessibilityLabel="Close photo">
        <Image source={{ uri: url }} style={{ flex: 1 }} contentFit="contain" cachePolicy="memory" />
        <Ionicons name="close-circle" color="white" size={34} style={{ position: 'absolute', right: 18, top: 50 }} />
      </TouchableOpacity>
    </Modal>
  </>;
}

export default function Chat() {
  const params = useLocalSearchParams<Record<string, string>>();
  const uid = useAuthStore(s => s.user?.id);
  const peer = params.peer || params.pharmacyId || params.customerId;
  const name = params.name || params.pharmacyName || params.customerName || 'Messages';
  const request = params.requestId || null;
  const orderNo = params.orderNo || null;
  if (!uid || !peer) return <Text>Conversation unavailable</Text>;
  return <Conversation key={[uid, peer, request, orderNo].join(':')} uid={uid} peer={peer} name={name} request={request} orderNo={orderNo} />;
}

function Conversation({ uid, peer, name, request, orderNo }: { uid: string; peer: string; name: string; request: string | null; orderNo: string | null }) {
  const [order, setOrder] = useState<OrderState | null>(null);
  const router = useRouter();
  const { refresh } = useInbox();
  const [messages, setMessages] = useState<Message[]>([]);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<Picker.ImagePickerAsset | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState(false);
  const [limit, setLimit] = useState(60);
  const version = useRef(0);
  const focused = useRef(false);
  const lock = useRef(false);

  const load = useCallback(async () => {
    if (!focused.current || isBackground()) return;
    const id = ++version.current;
    let query = supabase.from('messages').select('id,content,sender_id,created_at,photo_path,read_at,order_event')
      .or(`and(sender_id.eq.${uid},receiver_id.eq.${peer}),and(sender_id.eq.${peer},receiver_id.eq.${uid})`);
    query = request ? query.eq('request_id', request) : query.is('request_id', null);
    query = orderNo ? query.eq('order_number', orderNo) : query.is('order_number', null);
    const [list, permission, delivery] = await Promise.all([
      query.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit),
      chatAllowed(peer),
      orderNo ? supabase.from('delivery_orders').select('order_number,status,customer_id,pharmacy_user_id')
        .eq('order_number', orderNo).single() : null,
    ]);
    if (id !== version.current || !focused.current || isBackground()) return;
    const info = delivery?.data;
    const matches = info && ((info.customer_id === uid && info.pharmacy_user_id === peer)
      || (info.customer_id === peer && info.pharmacy_user_id === uid));
    setOrder(matches ? info : null);
    setLoadError(!!list.error || !!permission.error || (!!orderNo && !matches));
    setAllowed(permission.data === true);
    if (!list.data) return;
    setMessages(list.data);
    const unread = list.data.filter(m => m.sender_id === peer && !m.read_at).map(m => String(m.id));
    if (unread.length) {
      await markMessagesRead(unread);
      refresh();
    }
  }, [uid, peer, request, orderNo, limit, refresh]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    load();
    const timer = setInterval(load, 4000);
    return () => { focused.current = false; version.current++; clearInterval(timer); };
  }, [load]));

  async function attach() {
    setError('');
    try {
      const result = await Picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, base64: true });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset.base64 || asset.base64.length > 6990508) throw new Error();
      setPhoto(asset);
    } catch {
      setError('Choose a JPG, PNG or WebP image up to 5 MB.');
    }
  }

  async function send() {
    if (!allowed || lock.current || (!text.trim() && !photo)) return;
    lock.current = true;
    setSending(true);
    setError('');
    try {
      let path = null;
      if (photo?.base64) {
        const bytes = toByteArray(photo.base64);
        const type = bytes[0] === 255 && bytes[1] === 216 ? 'jpeg' : bytes[0] === 137 && bytes[1] === 80 ? 'png'
          : String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP' ? 'webp' : null;
        if (!type || bytes.byteLength > 5242880) {
          setError('Choose a JPG, PNG or WebP image up to 5 MB.');
          return;
        }
        path = `${uid}/${peer}/${Date.now()}-${Math.random().toString(36).slice(2)}.${type}`;
        const upload = await photos.upload(path, bytes.slice().buffer, { contentType: 'image/' + type });
        if (upload.error) throw upload.error;
      }
      const result = await supabase.from('messages').insert({
        sender_id: uid, receiver_id: peer, request_id: request, order_number: orderNo, content: text.trim(), photo_path: path,
      });
      if (result.error) throw result.error;
      setText('');
      setPhoto(null);
      refresh();
      await load();
    } catch {
      setError('Message not sent. Check the connection and messaging availability.');
      load();
    } finally {
      lock.current = false;
      setSending(false);
    }
  }

  return <SafeAreaView style={styles.safeArea}>
    <View style={styles.header}>
      <TouchableOpacity onPress={() => router.back()} style={styles.backButton} accessibilityLabel="Back">
        <Ionicons name="arrow-back" size={24} color="#0F172A" />
      </TouchableOpacity>
      <Text style={[styles.headerTitle, { flex: 1 }]} numberOfLines={1}>{orderNo ? '#MF-' + orderNo + ' · ' : ''}{name}</Text>
    </View>
    {order && <View style={{ backgroundColor: 'white', paddingHorizontal: 16, paddingVertical: 10 }}>
      <OrderProgress order={order} seller={uid === order.pharmacy_user_id} reload={() => { load(); refresh(); }} />
    </View>}
    <FlatList inverted data={messages} keyExtractor={item => String(item.id)}
      contentContainerStyle={styles.messageList}
      ListFooterComponent={messages.length === limit ?
        <TouchableOpacity onPress={() => setLimit(n => n + 60)}><Text>Older messages</Text></TouchableOpacity> : null}
      renderItem={({ item }) => {
        if (item.order_event) return <View style={{ alignSelf: 'center', marginVertical: 8, backgroundColor: '#DBEAFE', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 }}>
          <Text style={{ color: '#1E40AF', fontWeight: '700', textAlign: 'center' }}>{item.content}</Text>
          <Text style={{ color: '#475569', fontSize: 11, textAlign: 'center' }}>{new Date(item.created_at).toLocaleString()}</Text>
        </View>;
        const me = item.sender_id === uid;
        return <View style={[styles.messageWrapper, me ? styles.myMessageWrapper : styles.theirMessageWrapper]}>
          <View style={[styles.messageBubble, me ? styles.myMessage : styles.theirMessage]}>
            {item.photo_path && <Photo path={item.photo_path} />}
            {!!item.content && <Text selectable style={[styles.messageText, me ? styles.myMessageText : styles.theirMessageText]}>{item.content}</Text>}
            <Text style={[styles.messageTime, me ? styles.myMessageTime : styles.theirMessageTime]}>
              {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </View>
        </View>;
      }} />
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={90}>
      {!!error && <Text style={{ color: '#B91C1C', padding: 10 }}>{error}</Text>}
      {allowed === null ? <ActivityIndicator /> : !allowed || loadError ?
        <Text style={{ padding: 20, textAlign: 'center', color: '#475569' }}>
          {loadError ? 'Could not load chat. Retrying…' : 'Messaging is off for this pharmacy.'}
        </Text> : <>
        {photo && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10 }}>
          <Image source={{ uri: photo.uri }} style={{ width: 80, height: 80, borderRadius: 12 }} />
          <TouchableOpacity disabled={sending} onPress={() => setPhoto(null)}><Text>Remove photo</Text></TouchableOpacity>
        </View>}
        <View style={styles.inputContainer}>
          <TouchableOpacity disabled={sending} accessibilityLabel="Attach photo" onPress={attach} style={{ paddingRight: 12 }}>
            <Ionicons name="image-outline" size={26} color="#0066FF" />
          </TouchableOpacity>
          <TextInput style={styles.input} value={text} onChangeText={setText} editable={!sending} maxLength={2000}
            placeholder="Type a message…" placeholderTextColor="#64748B" multiline />
          <TouchableOpacity accessibilityLabel="Send message" onPress={send} disabled={sending || (!text.trim() && !photo)}
            style={[styles.sendButton, !text.trim() && !photo && styles.sendButtonDisabled]}>
            {sending ? <ActivityIndicator color="white" /> : <Ionicons name="send" size={19} color="white" />}
          </TouchableOpacity>
        </View>
      </>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: '#FFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9'
  },
  backButton: { marginRight: 16 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  messageList: { padding: 16, paddingBottom: 32 },
  messageWrapper: { flexDirection: 'row', marginBottom: 16 },
  myMessageWrapper: { justifyContent: 'flex-end' },
  theirMessageWrapper: { justifyContent: 'flex-start' },
  messageBubble: {
    maxWidth: '80%',
    padding: 12,
    borderRadius: 20
  },
  myMessage: {
    backgroundColor: '#0066FF',
    borderBottomRightRadius: 4
  },
  theirMessage: {
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 4,
    shadowColor: '#64748B',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2
  },
  messageText: { fontSize: 15, lineHeight: 20 },
  myMessageText: { color: '#FFFFFF' },
  theirMessageText: { color: '#0F172A' },
  messageTime: { fontSize: 10, marginTop: 4, alignSelf: 'flex-end' },
  myMessageTime: { color: 'rgba(255,255,255,0.7)' },
  theirMessageTime: { color: '#94A3B8' },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingBottom: Platform.OS === 'ios' ? 32 : 16
  },
  input: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 15,
    color: '#0F172A',
    maxHeight: 100
  },
  sendButton: {
    backgroundColor: '#0066FF',
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12
  },
  sendButtonDisabled: { backgroundColor: '#CBD5E1' }
});
