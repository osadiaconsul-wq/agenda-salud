// src/components/PendingInvitesModal.jsx
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import { useClinic } from "../context/ClinicContext";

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

function roleLabel(role) {
  const r = normalizeRole(role);
  if (r === "dentist") return "Dentista";
  if (r === "receptionist") return "Recepcionista";
  return "Staff";
}

function safeName(profile) {
  const n = (profile?.full_name || "").trim();
  if (n) return n;
  const e = (profile?.email || "").trim();
  if (e) return e;
  return "Administrador";
}

export default function PendingInvitesModal() {
  const { user } = useAuth();
  const { reloadClinics } = useClinic();

  const myEmail = useMemo(() => normalizeEmail(user?.email), [user?.email]);

  const [open, setOpen] = useState(false);
  const [invites, setInvites] = useState([]);
  const [clinicsMap, setClinicsMap] = useState({});
  const [profilesMap, setProfilesMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [workingId, setWorkingId] = useState(null);
  const [msg, setMsg] = useState("");

  const loadInvites = async () => {
    if (!myEmail) return;

    try {
      setLoading(true);
      setMsg("");

      // 1) Invitaciones PENDING para mi correo
      const { data: invitesData, error: invitesError } = await supabase
        .from("clinic_invitations")
        .select("id, clinic_id, email, role, is_admin, status, created_at, invited_by")
        .eq("email", myEmail)
        .eq("status", "pending")
        .order("created_at", { ascending: true });

      if (invitesError) throw invitesError;

      const list = (invitesData || []).map((i) => ({
        ...i,
        role: normalizeRole(i.role),
      }));
      setInvites(list);

      // 2) Traer clínicas (id, name, user_id)
      const clinicIds = Array.from(new Set(list.map((i) => i.clinic_id).filter(Boolean)));

      let clinicsMapNext = {};
      if (clinicIds.length > 0) {
        const { data: clinicsData, error: clinicsError } = await supabase
          .from("clinics")
          .select("id, name, user_id")
          .in("id", clinicIds);

        if (clinicsError) throw clinicsError;

        clinicsMapNext = (clinicsData || []).reduce((acc, c) => {
          acc[c.id] = c;
          return acc;
        }, {});
      }
      setClinicsMap(clinicsMapNext);

      // 3) Traer perfiles del "invited_by" o del dueño (clinics.user_id) como fallback
      const inviterIds = list.map((i) => i.invited_by).filter(Boolean);
      const ownerIds = Object.values(clinicsMapNext).map((c) => c.user_id).filter(Boolean);

      const idsToFetch = Array.from(new Set([...inviterIds, ...ownerIds]));

      let profilesMapNext = {};
      if (idsToFetch.length > 0) {
        const { data: profilesData, error: profilesError } = await supabase
          .from("profiles")
          .select("user_id, full_name, email")
          .in("user_id", idsToFetch);

        if (profilesError) throw profilesError;

        profilesMapNext = (profilesData || []).reduce((acc, p) => {
          acc[p.user_id] = p;
          return acc;
        }, {});
      }
      setProfilesMap(profilesMapNext);

      // abrir modal si hay algo
      setOpen(list.length > 0);
    } catch (err) {
      console.error("[PendingInvitesModal] load error:", err);
      // si falla por permisos, no bloqueamos la app: lo ocultamos
      setInvites([]);
      setClinicsMap({});
      setProfilesMap({});
      setOpen(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!myEmail) return;

    loadInvites();

    const t = setInterval(loadInvites, 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myEmail]);

  const acceptInvite = async (invite) => {
    try {
      setWorkingId(invite.id);
      setMsg("");

      const { error } = await supabase.rpc("accept_clinic_invite", {
        invite_id: invite.id,
      });
      if (error) throw error;

      // ✅ refrescar clínicas del usuario (para que aparezca sin recargar)
      await reloadClinics();

      setInvites((prev) => prev.filter((x) => x.id !== invite.id));
      setMsg("✅ Invitación aceptada. Ya tienes acceso a la clínica.");
      await loadInvites();
    } catch (err) {
      console.error("[PendingInvitesModal] accept error:", err);
      setMsg(`❌ No se pudo aceptar: ${err.message}`);
    } finally {
      setWorkingId(null);
    }
  };

  const rejectInvite = async (invite) => {
    try {
      setWorkingId(invite.id);
      setMsg("");

      const { error } = await supabase.rpc("reject_clinic_invite", {
        invite_id: invite.id,
      });
      if (error) throw error;

      // ✅ opcional pero útil: mantiene UI consistente
      await reloadClinics();

      setInvites((prev) => prev.filter((x) => x.id !== invite.id));
      setMsg("Solicitud rechazada. Puedes cerrar esta ventana.");
      await loadInvites();
    } catch (err) {
      console.error("[PendingInvitesModal] reject error:", err);
      setMsg(`❌ No se pudo rechazar: ${err.message}`);
    } finally {
      setWorkingId(null);
    }
  };

  if (!user) return null;
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <div className="text-lg font-semibold text-slate-900">Invitación a clínica</div>
            <div className="text-xs text-slate-500 mt-1">
              Tienes {invites.length} invitación(es) pendiente(s).
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-slate-400 hover:text-slate-700 text-sm"
            title="Cerrar"
          >
            ✕
          </button>
        </div>

        <div className="px-5 py-4">
          {loading ? (
            <div className="text-sm text-slate-500">Cargando invitaciones…</div>
          ) : invites.length === 0 ? (
            <div className="text-sm text-slate-500">No hay invitaciones pendientes.</div>
          ) : (
            <div className="space-y-3">
              {invites.map((inv) => {
                const clinic = clinicsMap?.[inv.clinic_id] || null;
                const clinicName = (clinic?.name || "").trim() || "Clínica";

                const inviterId = inv.invited_by || clinic?.user_id || null;
                const inviterProfile = inviterId ? profilesMap?.[inviterId] : null;
                const inviterText = inviterProfile ? safeName(inviterProfile) : "Administrador";

                const busy = workingId === inv.id;

                return (
                  <div key={inv.id} className="border border-slate-200 rounded-xl p-4 bg-white">
                    <div className="text-sm font-semibold text-slate-900">{clinicName}</div>

                    <div className="mt-1 text-xs text-slate-500">
                      Te invitó:{" "}
                      <span className="font-medium text-slate-700">{inviterText}</span>
                    </div>

                    <div className="mt-2 text-xs text-slate-600 flex flex-wrap gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100">
                        Rol: {roleLabel(inv.role)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-slate-100">
                        Admin: {inv.is_admin ? "Sí" : "No"}
                      </span>
                    </div>

                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => rejectInvite(inv)}
                        className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        {busy ? "…" : "Rechazar"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => acceptInvite(inv)}
                        className="px-4 py-2 text-sm rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {busy ? "Aceptando…" : "Aceptar"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {msg && (
            <div className="mt-4 text-xs text-slate-700 bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg">
              {msg}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
