import { supabase } from './supabase';

export function fetchInbox() {
  return supabase.rpc('mf_inbox_v2');
}

export function chatAllowed(peer: string) {
  return supabase.rpc('mf_chat_allowed', { peer });
}

export function markMessagesRead(ids: string[]) {
  return supabase.rpc('mf_mark_read', { message_ids: ids });
}
