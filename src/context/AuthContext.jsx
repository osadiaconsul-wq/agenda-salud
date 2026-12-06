// src/context/AuthContext.jsx
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabaseClient";

import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";

const AuthContext = createContext(null);

const OAUTH_CALLBACK_URL = "agendasalud://auth/callback";

const isNative = () => Capacitor.isNativePlatform();

function parseHashParams(url) {
  try {
    const hash = url.split("#")[1] || "";
    const params = new URLSearchParams(hash);
    const access_token = params.get("access_token");
    const refresh_token = params.get("refresh_token");
    return { access_token, refresh_token };
  } catch {
    return { access_token: null, refresh_token: null };
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);

  const syncingUserIdRef = useRef(null);
  const handledUrlsRef = useRef(new Set());

  const syncProfileBasics = async (sessionUser) => {
    if (!sessionUser) return;

    const fullName =
      sessionUser.user_metadata?.full_name ||
      sessionUser.user_metadata?.name ||
      "";
    const email = sessionUser.email || "";

    const patch = { full_name: fullName || null, email: email || null };

    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update(patch)
      .eq("user_id", sessionUser.id)
      .select("user_id")
      .maybeSingle();

    if (updateError) {
      console.warn("[AuthContext] UPDATE profiles falló:", updateError);
      return;
    }

    if (!updated) {
      const { error: insertError } = await supabase.from("profiles").insert({
        user_id: sessionUser.id,
        ...patch,
      });
      if (insertError) {
        console.warn("[AuthContext] INSERT profiles falló:", insertError);
      }
    }
  };

  const acceptInvites = async () => {
    try {
      const { error } = await supabase.rpc("accept_invites");
      if (error) throw error;
    } catch (err) {
      console.warn("[AuthContext] accept_invites falló:", err);
    }
  };

  const loadProfile = async (sessionUser) => {
    if (!sessionUser) {
      setProfile(null);
      setIsAdmin(false);
      return;
    }

    try {
      const { data, error, status } = await supabase
        .from("profiles")
        .select("user_id, role, plan, is_admin, full_name, email")
        .eq("user_id", sessionUser.id)
        .maybeSingle();

      if (error && status !== 406) throw error;

      setProfile(data || null);
      setIsAdmin(!!data?.is_admin);
    } catch (err) {
      console.error("[AuthContext] Error cargando profile:", err);
      setProfile(null);
      setIsAdmin(false);
    }
  };

  const applySession = async (session) => {
    const sessionUser = session?.user ?? null;
    setUser(sessionUser);

    if (!sessionUser) {
      setProfile(null);
      setIsAdmin(false);
      return;
    }

    if (syncingUserIdRef.current === sessionUser.id) {
      return;
    }

    syncingUserIdRef.current = sessionUser.id;
    try {
      await syncProfileBasics(sessionUser);
      await acceptInvites();
      await loadProfile(sessionUser);
    } finally {
      if (syncingUserIdRef.current === sessionUser.id) {
        syncingUserIdRef.current = null;
      }
    }
  };

  const handleOAuthCallbackUrl = async (url) => {
    if (!url || !url.toLowerCase().startsWith(OAUTH_CALLBACK_URL)) return;
    if (handledUrlsRef.current.has(url)) return;
    handledUrlsRef.current.add(url);

    try {
      console.log("[AuthContext] Procesando callback URL:", url);

      let parsedUrl = null;
      try {
        parsedUrl = new URL(url);
      } catch {
        parsedUrl = null;
      }

      const errorDesc =
        parsedUrl?.searchParams.get("error_description") ||
        parsedUrl?.searchParams.get("error");

      if (errorDesc) {
        console.error("[AuthContext] OAuth error en URL:", errorDesc);
        alert("Error al iniciar sesión con Google: " + errorDesc);
        return;
      }

      const code = parsedUrl?.searchParams.get("code");

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          console.error("[AuthContext] exchangeCodeForSession:", error);
          alert("No se pudo completar el inicio de sesión: " + error.message);
        }
      } else {
        const { access_token, refresh_token } = parseHashParams(url);
        if (access_token && refresh_token) {
          const { error } = await supabase.auth.setSession({
            access_token,
            refresh_token,
          });
          if (error) {
            console.error("[AuthContext] setSession:", error);
            alert("Error guardando sesión: " + error.message);
          }
        } else {
          console.warn("[AuthContext] Callback sin code ni tokens:", url);
        }
      }

      try {
        await Browser.close();
      } catch {}

      const { data } = await supabase.auth.getSession();
      await applySession(data.session);
    } catch (err) {
      console.error("[AuthContext] handleOAuthCallbackUrl error:", err);
      alert("Error procesando regreso de Google: " + (err?.message || String(err)));
    }
  };

  // ✅ Escucha tanto apertura en frío (getLaunchUrl) como regreso en caliente (appUrlOpen)
  useEffect(() => {
    if (!isNative()) return;

    let activeListener = null;
    let isCancelled = false;

    const initDeepLinks = async () => {
      try {
        const launch = await App.getLaunchUrl();
        if (launch?.url) {
          await handleOAuthCallbackUrl(launch.url);
        }
      } catch (err) {
        console.warn("[AuthContext] getLaunchUrl:", err);
      }

      const listener = await App.addListener("appUrlOpen", async ({ url }) => {
        await handleOAuthCallbackUrl(url);
      });

      if (isCancelled) {
        await listener.remove();
      } else {
        activeListener = listener;
      }
    };

    initDeepLinks();

    return () => {
      isCancelled = true;
      if (activeListener) {
        activeListener.remove().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        setLoading(true);
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!mounted) return;
        await applySession(data.session);
      } catch (err) {
        console.error("[AuthContext] sesión inicial:", err);
        if (!mounted) return;
        setUser(null);
        setProfile(null);
        setIsAdmin(false);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);

      if (!session?.user) {
        setProfile(null);
        setIsAdmin(false);
        return;
      }

      setTimeout(() => {
        if (mounted) applySession(session);
      }, 0);
    });

    init();
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signInWithEmail = (email, password) =>
    supabase.auth.signInWithPassword({ email, password });

  const signUpWithEmail = (email, password) =>
    supabase.auth.signUp({ email, password });

  const signInWithGoogle = async () => {
    if (!isNative()) {
      return supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
    }

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: OAUTH_CALLBACK_URL,
        skipBrowserRedirect: true,
      },
    });

    if (error) throw error;
    if (!data?.url) throw new Error("No se recibió URL de OAuth.");

    await Browser.open({ url: data.url, windowName: "_self" });
    return { data, error: null };
  };

  const resetPassword = (email) =>
    supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/update-password`,
    });

  const signOut = async () => {
    setUser(null);
    setProfile(null);
    setIsAdmin(false);

    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch (err) {
      console.error("[AuthContext] Error al cerrar sesión:", err);
    }
  };

  const value = useMemo(
    () => ({
      user,
      profile,
      isAdmin,
      loading,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      resetPassword,
      signOut,
    }),
    [user, profile, isAdmin, loading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);