// src/lib/supabaseClient.js
import { createClient } from "@supabase/supabase-js";
import { Capacitor } from "@capacitor/core";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    "[supabaseClient] Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY en el archivo .env"
  );
}

const isNative = Capacitor.isNativePlatform();

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,

    // ✅ CLAVE: PKCE para que exista "code" y podamos usar exchangeCodeForSession()
    flowType: "pkce",

    // En web sirve para leer la URL; en nativo NO queremos que intente parsear la URL del WebView
    detectSessionInUrl: !isNative,
  },
});

// 👇 Solo para depurar en web
if (typeof window !== "undefined") {
  window.supabase = supabase;
}
