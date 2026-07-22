require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey);

async function changeRole() {
  // Get all users
  const { data: users, error } = await supabase.from('users').select('*');
  if (error) {
    console.error('Error fetching users:', error);
    return;
  }
  
  console.log(`Found ${users.length} users. Changing all to 'pharmacy' role for testing...`);
  
  for (const user of users) {
    const { error: updateError } = await supabase
      .from('users')
      .update({ role: 'pharmacy' })
      .eq('id', user.id);
      
    if (updateError) {
      console.error(`Failed to update user ${user.id}:`, updateError);
    } else {
      console.log(`Updated user ${user.email} to pharmacy.`);
      
      // Also ensure they have a pharmacy record
      const { data: pharmData } = await supabase
        .from('pharmacies')
        .select('*')
        .eq('user_id', user.id);
        
      if (!pharmData || pharmData.length === 0) {
        await supabase.from('pharmacies').insert({
          user_id: user.id,
          name: user.full_name + "'s Pharmacy",
          is_approved: true
        });
        console.log(`Created pharmacy record for ${user.email}`);
      } else {
        await supabase.from('pharmacies').update({ is_approved: true }).eq('user_id', user.id);
        console.log(`Approved pharmacy record for ${user.email}`);
      }
    }
  }
  console.log('Done!');
}

changeRole();
