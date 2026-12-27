import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.0'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  try {
    // The account to delete comes only from the verified token, never from the request body.
    const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
    if (!token) return json({ error: 'Unauthorized' }, 401)

    const { data, error: authError } = await admin.auth.getUser(token)
    if (authError || !data.user) return json({ error: 'Unauthorized' }, 401)

    // public.users and everything under it go with it through ON DELETE CASCADE.
    const { error } = await admin.auth.admin.deleteUser(data.user.id)
    if (error) throw error

    return json({ success: true })
  } catch (error) {
    console.error('delete-account failed', error)
    return json({ error: 'Could not delete the account' }, 500)
  }
})
