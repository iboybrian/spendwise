-- Personal tokens for the quick-add-expense edge function (phone shortcuts, MCP).
--
-- Why not the service_role key or the user's password on the phone: a token is
-- scoped to ONE user, can be revoked on its own, and only its SHA-256 hash is
-- stored, so a database leak doesn't leak working tokens.
--
-- Run once in the Supabase SQL editor. Then create a token with
-- scripts/create-quick-token.mjs (the raw token is shown once and never again).

CREATE TABLE IF NOT EXISTS public.quick_add_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  label TEXT,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

ALTER TABLE public.quick_add_tokens ENABLE ROW LEVEL SECURITY;

-- Users can list their tokens and revoke them (set revoked_at). There is no
-- INSERT policy on purpose: tokens are only minted by create_quick_add_token().
CREATE POLICY "Users can view own quick tokens" ON public.quick_add_tokens
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can revoke own quick tokens" ON public.quick_add_tokens
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.create_quick_add_token(p_label TEXT DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  raw TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated';
  END IF;
  raw := 'sw_' || encode(gen_random_bytes(32), 'hex');
  INSERT INTO public.quick_add_tokens (user_id, label, token_hash)
  VALUES (auth.uid(), p_label, encode(digest(raw, 'sha256'), 'hex'));
  RETURN raw;
END;
$$;

REVOKE ALL ON FUNCTION public.create_quick_add_token(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_quick_add_token(TEXT) TO authenticated;
