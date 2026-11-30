// Mints a personal token for the quick-add-expense function. Shown once.
//
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... EMAIL=... PASSWORD=... \
//     node scripts/create-quick-token.mjs "POCO X7 Pro"
//
// Uses the anon key and your own login, so RLS applies. Never pass the service key.
import { createClient } from '@supabase/supabase-js'

const { SUPABASE_URL, SUPABASE_ANON_KEY, EMAIL, PASSWORD } = process.env
if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !EMAIL || !PASSWORD) {
  console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY, EMAIL and PASSWORD.')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
const { error: signInError } = await supabase.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })
if (signInError) {
  console.error('Login failed:', signInError.message)
  process.exit(1)
}

const { data, error } = await supabase.rpc('create_quick_add_token', { p_label: process.argv[2] ?? null })
if (error) {
  console.error('Could not create token:', error.message)
  process.exit(1)
}
console.log('Token (save it now, it will not be shown again):\n' + data)
