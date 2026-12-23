// supabase/functions/verify-pin-code/index.ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

async function sha256Hex(input: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      },
    });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const pepper = Deno.env.get("PIN_RESET_PEPPER")!;

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user },
    error: userErr,
  } = await userClient.auth.getUser();
  if (userErr || !user) {
    return new Response(JSON.stringify({ error: "No autorizado" }), {
      status: 401,
      headers: corsHeaders,
    });
  }

  const { code } = await req.json().catch(() => ({}));
  const cleanCode = String(code ?? "").trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return new Response(JSON.stringify({ error: "Código inválido" }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  const admin = createClient(supabaseUrl, serviceKey);
  const { data: rows } = await admin
    .from("pin_reset_codes")
    .select("id, code_hash, expires_at")
    .eq("user_id", user.id)
    .is("used_at", null)
    .order("created_at", { ascending: false })
    .limit(1);

  const record = rows?.[0];
  if (!record) {
    return new Response(JSON.stringify({ error: "No hay código activo. Solicita uno nuevo." }), {
      status: 400,
      headers: corsHeaders,
    });
  }
  if (new Date(record.expires_at).getTime() < Date.now()) {
    return new Response(JSON.stringify({ error: "El código expiró." }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  const candidateHash = await sha256Hex(`${user.id}:${cleanCode}:${pepper}`);
  if (candidateHash !== record.code_hash) {
    return new Response(JSON.stringify({ error: "Código incorrecto." }), {
      status: 400,
      headers: corsHeaders,
    });
  }

  await admin
    .from("pin_reset_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("id", record.id);

  return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders });
});