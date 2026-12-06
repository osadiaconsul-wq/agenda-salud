// src/pages/UpdatePasswordPage.jsx
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";

export default function UpdatePasswordPage() {
  const { user } = useAuth();
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [infoMessage, setInfoMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!password || !passwordConfirm) {
      setErrorMessage("Escribe y confirma tu nueva contraseña.");
      return;
    }

    if (password.length < 6) {
      setErrorMessage("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    if (password !== passwordConfirm) {
      setErrorMessage("Las contraseñas no coinciden.");
      return;
    }

    try {
      setIsSubmitting(true);
      setErrorMessage("");
      setInfoMessage("");

      // Usa el token del enlace de recuperación (ya manejado por Supabase)
      const { error } = await supabase.auth.updateUser({ password });

      if (error) {
        console.error(error);
        setErrorMessage(
          error.message ||
            "No se pudo actualizar la contraseña. Intenta de nuevo."
        );
        return;
      }

      setInfoMessage(
        "Tu contraseña se actualizó correctamente. Ahora puedes iniciar sesión con la nueva contraseña."
      );

      // Redirige al login/dashboard tras unos segundos
      setTimeout(() => {
        navigate("/");
      }, 2000);
    } catch (err) {
      console.error(err);
      setErrorMessage("Ocurrió un problema. Intenta de nuevo.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Si no hay usuario, el enlace probablemente no es válido
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-slate-200 p-8 text-center">
          <h1 className="text-lg font-semibold text-slate-900 mb-2">
            Enlace no válido
          </h1>
          <p className="text-sm text-slate-500 mb-4">
            El enlace para restablecer tu contraseña es inválido o ya fue
            utilizado. Vuelve a solicitar un nuevo enlace desde la pantalla de
            acceso.
          </p>
          <button
            onClick={() => navigate("/")}
            className="px-4 py-2 text-sm rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
          >
            Volver a iniciar sesión
          </button>
        </div>
      </div>
    );
  }

  // Si hay usuario (sesión creada por el enlace de Supabase o ya estaba dentro)
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-slate-200 p-8">
        <div className="mb-6 text-center">
          <div className="text-xl font-semibold text-slate-900">
            Agenda<span className="text-emerald-500">Salud</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Define una nueva contraseña para tu cuenta.
          </p>
        </div>

        {errorMessage && (
          <p className="mb-3 text-[11px] text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {errorMessage}
          </p>
        )}

        {infoMessage && (
          <p className="mb-3 text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            {infoMessage}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Nueva contraseña
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="Mínimo 6 caracteres"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Confirmar nueva contraseña
            </label>
            <input
              type="password"
              value={passwordConfirm}
              onChange={(e) => setPasswordConfirm(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="Vuelve a escribirla"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full mt-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-60"
          >
            {isSubmitting ? "Guardando..." : "Guardar nueva contraseña"}
          </button>
        </form>
      </div>
    </div>
  );
}
