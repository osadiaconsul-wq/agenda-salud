// supabase/functions/send-pin-code/index.ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";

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
  const gmailUser = Deno.env.get("GMAIL_USER")!;
  const gmailPass = Deno.env.get("GMAIL_APP_PASSWORD")!;
  const pepper = Deno.env.get("PIN_RESET_PEPPER")!;

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user },
    error: userErr,
  } = await userClient.auth.getUser();
  if (userErr || !user?.email) {
    return new Response(JSON.stringify({ error: "No autorizado" }), {
      status: 401,
      headers: corsHeaders,
    });
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const codeHash = await sha256Hex(`${user.id}:${code}:${pepper}`);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const admin = createClient(supabaseUrl, serviceKey);
  await admin
    .from("pin_reset_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("used_at", null);

  const { error: insErr } = await admin.from("pin_reset_codes").insert({
    user_id: user.id,
    email: user.email,
    code_hash: codeHash,
    expires_at: expiresAt,
  });

  if (insErr) {
    return new Response(JSON.stringify({ error: insErr.message }), {
      status: 500,
      headers: corsHeaders,
    });
  }

  try {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    await transporter.sendMail({
      from: `AgendaSalud <${gmailUser}>`,
      to: user.email,
      subject: "Código para desbloquear o cambiar tu PIN",
      html: `<p>Tu código de verificación es: <strong style="font-size:20px;letter-spacing:4px;">${code}</strong></p><p>Vence en 10 minutos.</p>`,
    });

    return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: `Error enviando correo: ${err?.message || err}` }),
      { status: 502, headers: corsHeaders }
    );
  }
});