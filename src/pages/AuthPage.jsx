// src/pages/AuthPage.jsx
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { Capacitor } from "@capacitor/core";

export default function AuthPage() {
  const {
    signInWithEmail,
    signUpWithEmail,
    signInWithGoogle,
    resetPassword,
  } = useAuth();

  const [mode, setMode] = useState("login"); // "login" | "register"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [infoMessage, setInfoMessage] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!email || !password) {
      alert("Ingresa tu correo y contraseña.");
      return;
    }

    try {
      setIsSubmitting(true);
      setInfoMessage("");

      if (mode === "login") {
        const { error } = await signInWithEmail(email, password);
        if (error) throw error;
      } else {
        const { error } = await signUpWithEmail(email, password);
        if (error) throw error;
        setInfoMessage(
          "Cuenta creada. Revisa tu correo si Supabase pide confirmación."
        );
      }
    } catch (err) {
      console.error(err);
      alert(err.message || "Error al autenticarse.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    try {
      setIsSubmitting(true);
      setInfoMessage("");

      await signInWithGoogle();

      if (Capacitor.isNativePlatform()) {
        setIsSubmitting(false);
        setInfoMessage("Abriendo Google… Si no regresa, revisa permisos/red.");
      }
    } catch (err) {
      console.error(err);
      alert(err.message || "No se pudo iniciar sesión con Google.");
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email) {
      alert("Escribe primero el correo con el que registraste tu cuenta.");
      return;
    }

    try {
      setIsSubmitting(true);
      setInfoMessage("");

      const { error } = await resetPassword(email);
      if (error) {
        console.error(error);
        alert(error.message || "No se pudo enviar el correo de recuperación.");
        return;
      }

      setInfoMessage(
        "Te enviamos un correo con instrucciones para restablecer tu contraseña."
      );
    } catch (err) {
      console.error(err);
      alert("Ocurrió un problema al enviar el correo, intenta de nuevo.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-slate-200 p-6 sm:p-8 min-w-0">
        <div className="mb-6 text-center">
          <div className="text-xl font-bold text-slate-900">
            Agenda<span className="text-emerald-500">Salud</span>
          </div>
          <p className="text-xs text-slate-500 mt-1 break-words">
            {mode === "login"
              ? "Inicia sesión para ver tu panel."
              : "Crea tu cuenta para administrar tu clínica."}
          </p>
        </div>

        {infoMessage && (
          <p className="mb-4 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 break-words">
            {infoMessage}
          </p>
        )}

        <button
          type="button"
          onClick={handleGoogle}
          disabled={isSubmitting}
          className="whitespace-nowrap w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 border border-slate-300 rounded-xl text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-60"
        >
          <span className="inline-flex items-center justify-center h-5 w-5 rounded-[2px] bg-white shrink-0">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 48 48"
              className="h-5 w-5"
            >
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6 1.54 7.38 2.84l5.42-5.42C33.64 3.5 29.3 1.5 24 1.5 14.94 1.5 7.16 6.98 3.9 14.86l6.61 5.14C12.18 14.38 17.56 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.5 24.5c0-1.57-.14-3.08-.41-4.5H24v9h12.7c-.55 2.84-2.18 5.24-4.64 6.86l7.23 5.61C43.93 37.82 46.5 31.7 46.5 24.5z"
              />
              <path
                fill="#FBBC05"
                d="M10.51 28.36A14.5 14.5 0 0 1 9.5 24c0-1.52.26-2.99.73-4.36l-6.61-5.14A22.4 22.4 0 0 0 1.5 24c0 3.61.86 7.02 2.38 10.04l6.63-5.68z"
              />
              <path
                fill="#34A853"
                d="M24 46.5c5.7 0 10.49-1.88 13.98-5.11l-7.23-5.61C29.03 36.79 26.7 37.5 24 37.5c-6.44 0-11.82-4.88-13.49-11.36l-6.63 5.68C7.16 41.02 14.94 46.5 24 46.5z"
              />
            </svg>
          </span>

          <span>Continuar con Google</span>
        </button>

        <div className="flex items-center my-4">
          <div className="flex-1 h-px bg-slate-200" />
          <span className="px-2 text-[11px] text-slate-400 whitespace-nowrap">o con tu correo</span>
          <div className="flex-1 h-px bg-slate-200" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Correo electrónico
            </label>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="tu-correo@ejemplo.com"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Contraseña
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="Mínimo 6 caracteres"
            />

            {mode === "login" && (
              <div className="flex justify-end mt-1">
                <button
                  type="button"
                  onClick={handleForgotPassword}
                  className="text-xs text-emerald-600 hover:underline"
                  disabled={isSubmitting}
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="whitespace-nowrap w-full mt-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-60"
          >
            {isSubmitting
              ? "Procesando..."
              : mode === "login"
              ? "Iniciar sesión"
              : "Crear cuenta"}
          </button>
        </form>

        <div className="mt-4 text-center text-xs text-slate-500">
          {mode === "login" ? (
            <>
              ¿No tienes cuenta?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setInfoMessage("");
                }}
                className="text-emerald-600 font-medium hover:underline"
              >
                Regístrate
              </button>
            </>
          ) : (
            <>
              ¿Ya tienes cuenta?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setInfoMessage("");
                }}
                className="text-emerald-600 font-medium hover:underline"
              >
                Inicia sesión
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}