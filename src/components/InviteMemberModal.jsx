// src/components/InviteMemberModal.jsx
import { useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";

function normalizeEmail(v) {
  return (v || "").trim().toLowerCase();
}

// 🔁 backward compatible: "assistant" => "receptionist"
function normalizeRole(v) {
  const r = (v || "").trim().toLowerCase();
  if (r === "assistant") return "receptionist";
  if (["dentist", "receptionist", "staff"].includes(r)) return r;
  return "staff";
}

export default function InviteMemberModal({
  open,
  onClose,
  clinicId,
  isAdmin,
  onInvited,
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("dentist");
  const [makeAdmin, setMakeAdmin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const canInvite = useMemo(() => !!clinicId && !!isAdmin, [clinicId, isAdmin]);

  const submit = async (e) => {
    e.preventDefault();
    if (!canInvite) return;

    const clean = normalizeEmail(email);
    if (!clean || !clean.includes("@")) {
      setErrorMsg("Ingresa un correo válido.");
      return;
    }

    try {
      setSaving(true);
      setErrorMsg("");

      const safeRole = normalizeRole(role);

      const { data, error } = await supabase.rpc("create_clinic_invitation", {
        p_clinic_id: clinicId,
        p_email: clean,
        p_role: safeRole, // ✅ ahora manda receptionist
        p_is_admin: !!makeAdmin,
      });

      if (error) throw error;

      alert("Invitación enviada.");
      setEmail("");
      setRole("dentist");
      setMakeAdmin(false);

      onInvited?.(data);
      onClose?.();
    } catch (err) {
      console.error(err);
      setErrorMsg(err?.message || "No se pudo enviar la invitación.");
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-slate-200 p-5">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Invitar</h3>
            <p className="text-xs text-slate-500">
              Envía una invitación por correo para unirse a esta clínica.
            </p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-700">
            ✕
          </button>
        </div>

        {!canInvite && (
          <div className="mb-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg">
            Solo el owner o un admin pueden invitar.
          </div>
        )}

        {errorMsg && (
          <div className="mb-3 text-xs text-rose-700 bg-rose-50 border border-rose-100 px-3 py-2 rounded-lg">
            {errorMsg}
          </div>
        )}

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Correo
            </label>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              placeholder="correo@ejemplo.com"
              disabled={!canInvite || saving}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Rol
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
              disabled={!canInvite || saving}
            >
              <option value="dentist">Dentista</option>
              <option value="receptionist">Recepcionista</option>
              <option value="staff">Staff</option>
            </select>

            <div className="mt-1 text-[11px] text-slate-400">
              Se guardará como: <span className="font-medium">{normalizeRole(role)}</span>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={makeAdmin}
              onChange={(e) => setMakeAdmin(e.target.checked)}
              disabled={!canInvite || saving}
            />
            Dar permisos de admin
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700"
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium disabled:opacity-60"
              disabled={!canInvite || saving}
            >
              {saving ? "Enviando…" : "Enviar invitación"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
