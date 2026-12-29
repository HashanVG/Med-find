import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { createSessionStorage } from '../backend/sessionStorage.ts';
import { isRecentActivity } from '../frontend/utils/sessionTime.ts';

for (const remember of [false, true]) {
  test('Supabase login, refresh and restart with Remember me ' + (remember ? 'on' : 'off'), async () => {
    const persisted = new Map();
    const device = {
      getItem: async key => persisted.get(key) ?? null,
      setItem: async (key, value) => { persisted.set(key, value); },
      removeItem: async key => { persisted.delete(key); },
    };
    let counter = 0;
    function start() {
      const storage = createSessionStorage(device);
      const {auth} = createClient('https://example.supabase.co', 'test-key', {
        auth: {storage, autoRefreshToken:false, detectSessionInUrl:false, persistSession:true},
        global: {fetch: async url => {
          if (String(url).includes('/logout')) return new Response(null,{status:204});
          assert.ok(String(url).includes('/token'));
          counter++;
          return Response.json({access_token:'token-'+counter, refresh_token:'refresh-'+counter,
            token_type:'bearer',expires_in:3600,user:{id:'test-user'}});
        }},
      });
      return {auth,storage};
    }
    const {auth,storage} = start();
    await auth.getSession();
    storage.setPersistent(true);
    const login = await auth.signInWithPassword({email:'test@example.com',password:'test-only-password'});
    assert.equal(login.error,null);
    await storage.saveLoginEmail('test@example.com',remember);
    assert.equal((await auth.getSession()).data.session.user.id,'test-user');
    assert.equal((await auth.refreshSession()).error,null);
    assert.equal((await auth.getSession()).data.session.access_token,'token-2');
    assert.ok(!JSON.stringify([...persisted]).includes('test-only-password'));
    const restarted = start();
    const session = (await restarted.auth.getSession()).data.session;
    assert.equal(session.access_token,'token-2');
    assert.equal(await restarted.storage.getLoginEmail(),remember ? 'test@example.com' : null);
    const last = Date.now();
    assert.ok(isRecentActivity(last,last+3600000));
    assert.equal(isRecentActivity(last,last+3600001),false);
    await restarted.storage.saveLoginEmail('',false);
    assert.equal(await restarted.storage.getLoginEmail(),null);
    assert.equal((await start().auth.getSession()).data.session.access_token,'token-2');
    await auth.signOut({scope:'local'});
    assert.equal((await start().auth.getSession()).data.session,null);
  });
}
