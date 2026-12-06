// src/pages/TeamPage.jsx
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import { useClinic } from "../context/ClinicContext";

const ROLE_OPTIONS = [
  { value: "dentist", label: "Dentista" },
  { value: "receptionist", label: "Recepcionista" },
  { value: "staff", label: "Staff" },
];

function normalizeEmail(v) {
  return (v || "").trim().toLowerCase();
}

// 🔁 backward compatible: "assistant" => "receptionist"
function normalizeRole(v) {
  const r = (v || "").trim().toLowerCase();
  if (r === "assistant") return "receptionist";
  const ok = ROLE_OPTIONS.some((x) => x.value === r);
  return ok ? r : "staff";
}

function roleLabel(role) {
  const r = normalizeRole(role);
  const found = ROLE_OPTIONS.find((x) => x.value === r);
  return found?.label || "Staff";
}

function formatDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("es-MX");
  } catch {
    return iso;
  }
}

function friendlySupabaseError(err) {
  const msg = String(err?.message || "");
  const code = String(err?.code || "");
  const details = String(err?.details || "");

  if (
    code === "42501" ||
    msg.toLowerCase().includes("row-level security") ||
    msg.includes("403")
  ) {
    return "No tienes permiso (RLS). Verifica policies de clinic_memberships / clinic_invitations.";
  }

  if (code === "23505" || msg.toLowerCase().includes("duplicate")) {
    return "Ya existe una invitación pendiente para ese correo en esta clínica.";
  }

  return details || msg || "Ocurrió un error.";
}

export default function TeamPage() {
  const { user } = useAuth();
  const { activeClinic, myRole, membershipLoading } = useClinic();

  const [members, setMembers] = useState([]);
  const [invites, setInvites] = useState([]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [savingId, setSavingId] = useState(null);

  // Modal invitar
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("dentist");
  const [inviteIsAdmin, setInviteIsAdmin] = useState(false);

  const clinicId = activeClinic?.id || null;
  const ownerId = activeClinic?.user_id || null;

  const loadTeam = useCallback(async () => {
    if (!clinicId) {
      setMembers([]);
      setInvites([]);
      setLoading(false);
      return;
    }

    if (membershipLoading) return;

    try {
      setLoading(true);
      setErrorMsg("");

      // 1) Miembros
      const { data: membersData, error: membersError } = await supabase
        .from("clinic_memberships")
        .select("id, clinic_id, user_id, role, is_admin, created_at")
        .eq("clinic_id", clinicId)
        .order("created_at", { ascending: true });

      if (membersError) throw membersError;

      const safeMembers = (membersData || []).map((m) => ({
        ...m,
        role: normalizeRole(m.role),
      }));

      // 2) Invitaciones
      const { data: invitesData, error: invitesError } = await supabase
        .from("clinic_invitations")
        .select(
          "id, clinic_id, email, role, is_admin, status, created_at, invited_by"
        )
        .eq("clinic_id", clinicId)
        .order("created_at", { ascending: false });

      if (invitesError) throw invitesError;

      const safeInvites = (invitesData || []).map((i) => ({
        ...i,
        role: normalizeRole(i.role),
      }));

      // 3) perfiles (members + owner)
      const memberUserIds = safeMembers.map((m) => m.user_id).filter(Boolean);
      const userIds = Array.from(
        new Set([...(memberUserIds || []), ownerId].filter(Boolean))
      );

      let profilesMap = {};
      if (userIds.length > 0) {
        const { data: profilesData, error: profilesError } = await supabase
          .from("profiles")
          .select("user_id, full_name, email")
          .in("user_id", userIds);

        if (profilesError) throw profilesError;

        profilesMap = (profilesData || []).reduce((acc, p) => {
          acc[p.user_id] = p;
          return acc;
        }, {});
      }

      const membersWithProfiles = safeMembers.map((m) => ({
        ...m,
        profile: profilesMap[m.user_id] || null,
        _kind: "member",
      }));

      // owner row fijo
      const ownerProfile = profilesMap[ownerId] || null;
      const ownerRow = ownerId
        ? {
            id: `owner-${ownerId}`,
            clinic_id: clinicId,
            user_id: ownerId,
            role: "owner",
            is_admin: true,
            created_at: activeClinic?.created_at || null,
            profile: ownerProfile,
            _kind: "owner",
          }
        : null;

      const filteredMembers = membersWithProfiles.filter(
        (m) => m.user_id !== ownerId
      );

      setMembers(ownerRow ? [ownerRow, ...filteredMembers] : filteredMembers);
      setInvites(safeInvites);
    } catch (err) {
      console.error("[TeamPage] Error cargando equipo:", err);
      setErrorMsg(friendlySupabaseError(err));
      setMembers([]);
      setInvites([]);
    } finally {
      setLoading(false);
    }
  }, [clinicId, ownerId, activeClinic?.created_at, membershipLoading]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const myMemberRow = useMemo(() => {
    return members.find((m) => m.user_id === user?.id) || null;
  }, [members, user?.id]);

  const iAmOwner = useMemo(() => {
    return ownerId && user?.id && ownerId === user.id;
  }, [ownerId, user?.id]);

  const iAmAdmin = useMemo(() => {
    return iAmOwner || !!myMemberRow?.is_admin;
  }, [iAmOwner, myMemberRow?.is_admin]);

  // ====== ACCIONES MIEMBROS ======
  const setMemberAdmin = async (member, makeAdmin) => {
    if (!iAmAdmin) return;
    if (member._kind === "owner") return;

    if (member.user_id === user?.id) {
      alert("No puedes cambiar tu propio admin aquí.");
      return;
    }

    try {
      setSavingId(member.id);
      setErrorMsg("");

      const { error } = await supabase
        .from("clinic_memberships")
        .update({ is_admin: makeAdmin })
        .eq("id", member.id);

      if (error) throw error;

      await loadTeam();
    } catch (err) {
      console.error("[TeamPage] Error cambiando admin:", err);
      setErrorMsg(friendlySupabaseError(err));
    } finally {
      setSavingId(null);
    }
  };

  const setMemberRole = async (member, role) => {
    if (!iAmAdmin) return;
    if (member._kind === "owner") return;

    try {
      setSavingId(member.id);
      setErrorMsg("");

      const safeRole = normalizeRole(role);

      const { error } = await supabase
        .from("clinic_memberships")
        .update({ role: safeRole })
        .eq("id", member.id);

      if (error) throw error;

      await loadTeam();
    } catch (err) {
      console.error("[TeamPage] Error cambiando rol:", err);
      setErrorMsg(friendlySupabaseError(err));
    } finally {
      setSavingId(null);
    }
  };

  const removeMember = async (member) => {
    if (!iAmAdmin) return;
    if (member._kind === "owner") return;

    if (member.user_id === user?.id) {
      alert("No puedes removerte a ti mismo desde aquí.");
      return;
    }

    const ok = window.confirm(
      "¿Seguro que quieres remover a este miembro del equipo? Perderá acceso a esta clínica."
    );
    if (!ok) return;

    try {
      setSavingId(member.id);
      setErrorMsg("");

      const { error } = await supabase
        .from("clinic_memberships")
        .delete()
        .eq("id", member.id);

      if (error) throw error;

      await loadTeam();
    } catch (err) {
      console.error("[TeamPage] Error removiendo miembro:", err);
      setErrorMsg(friendlySupabaseError(err));
    } finally {
      setSavingId(null);
    }
  };

  // ====== INVITAR ======
  const openInviteModal = () => {
    if (!iAmAdmin) return;
    setInviteEmail("");
    setInviteRole("dentist");
    setInviteIsAdmin(false);
    setInviteOpen(true);
  };

  const submitInvite = async (e) => {
    e.preventDefault();
    if (!clinicId) return;
    if (!iAmAdmin) return;

    const email = normalizeEmail(inviteEmail);
    if (!email || !email.includes("@")) {
      alert("Ingresa un correo válido.");
      return;
    }

    const myEmail = normalizeEmail(user?.email);
    if (myEmail && email === myEmail) {
      alert("Ese es tu correo. No puedes invitarte a ti mismo.");
      return;
    }

    const safeRole = normalizeRole(inviteRole);

    const alreadyInvitedPending = invites.some((inv) => {
      const invEmail = normalizeEmail(inv.email);
      const status = (inv.status || "pending").toLowerCase();
      return invEmail === email && status === "pending";
    });

    if (alreadyInvitedPending) {
      alert("Ese correo ya tiene una invitación pendiente.");
      return;
    }

    const alreadyMemberByEmail = members.some((m) => {
      const mEmail = normalizeEmail(m.profile?.email);
      return mEmail && mEmail === email;
    });

    if (alreadyMemberByEmail) {
      alert("Ese correo ya pertenece a un miembro del equipo.");
      return;
    }

    try {
      setSavingId("invite");
      setErrorMsg("");

      // ✅ Intentamos con invited_by y si la columna no existe, reintentamos sin ella
      const basePayload = {
        clinic_id: clinicId,
        email,
        role: safeRole,
        is_admin: !!inviteIsAdmin,
        status: "pending",
      };

      let { error } = await supabase
        .from("clinic_invitations")
        .insert([{ ...basePayload, invited_by: user?.id || null }]);

      // si falla por columna invited_by inexistente
      if (
        error &&
        String(error.message || "").toLowerCase().includes("invited_by")
      ) {
        const retry = await supabase
          .from("clinic_invitations")
          .insert([basePayload]);
        error = retry.error;
      }

      if (error) throw error;

      setInviteOpen(false);
      await loadTeam();
      alert("Invitación enviada.");
    } catch (err) {
      console.error("[TeamPage] Error enviando invitación:", err);
      setErrorMsg(friendlySupabaseError(err));
    } finally {
      setSavingId(null);
    }
  };

  const deleteInvite = async (invite) => {
    if (!iAmAdmin) return;

    const status = (invite.status || "pending").toLowerCase();
    const ok = window.confirm(
      status === "pending"
        ? "¿Cancelar esta invitación? (Ya no podrá aceptarse)"
        : "¿Eliminar esta invitación del historial? (Podrás reenviarla después)"
    );
    if (!ok) return;

    try {
      setSavingId(invite.id);
      setErrorMsg("");

      const { error } = await supabase
        .from("clinic_invitations")
        .delete()
        .eq("id", invite.id);

      if (error) throw error;

      await loadTeam();
    } catch (err) {
      console.error("[TeamPage] Error al eliminar/cancelar invitación:", err);
      setErrorMsg(friendlySupabaseError(err));
    } finally {
      setSavingId(null);
    }
  };

  // ====== UI ======
  if (!activeClinic) {
    return (
      <div className="p-8">
        <h1 className="text-3xl font-semibold text-slate-900 mb-1">Equipo</h1>
        <p className="text-slate-500">
          Administra los miembros y las invitaciones de tu clínica.
        </p>

        <p className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 inline-block px-3 py-1 rounded-full">
          Selecciona una clínica en la sección{" "}
          <span className="font-semibold">Clínica</span> para administrar el
          equipo.
        </p>
      </div>
    );
  }

  return (
    <div className="p-8">
      {/* Encabezado estilo “Pagos / Bitácora” (sin repetir clínica) */}
      <div className="mb-6 flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-slate-900 mb-1">Equipo</h1>
          <p className="text-slate-500">
            Administra los miembros y las invitaciones de tu clínica.
          </p>

          <p className="mt-2 text-xs text-slate-600">
            Clínica activa:{" "}
            <span className="font-semibold">{activeClinic.name}</span>
            {myRole ? (
              <>
                {" "}
                <span className="text-slate-400">·</span>{" "}
                <span className="font-medium">Rol:</span>{" "}
                <span className="font-semibold">{myRole}</span>
              </>
            ) : null}
          </p>
        </div>

        <button
          type="button"
          className={`px-4 py-2 rounded-xl text-sm font-medium ${
            iAmAdmin
              ? "bg-emerald-600 text-white hover:bg-emerald-700"
              : "bg-slate-200 text-slate-500 cursor-not-allowed"
          }`}
          disabled={!iAmAdmin || membershipLoading}
          onClick={openInviteModal}
          title={
            membershipLoading
              ? "Verificando permisos…"
              : !iAmAdmin
              ? "Solo admins pueden invitar"
              : ""
          }
        >
          + Invitar
        </button>
      </div>

      {membershipLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Verificando permisos…
        </div>
      ) : (
        <>
          {errorMsg && (
            <div className="mb-4 text-sm text-rose-700 bg-rose-50 border border-rose-100 px-4 py-3 rounded-lg">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="text-sm text-slate-500">Cargando equipo…</div>
          ) : (
            <>
              {/* Miembros */}
              <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden mb-6">
                <div className="px-4 py-2 border-b border-slate-100 bg-slate-50 text-[11px] text-slate-500 flex">
                  <div className="w-80">Usuario</div>
                  <div className="w-44">Rol</div>
                  <div className="w-40">Admin</div>
                  <div className="flex-1">Creado</div>
                  <div className="w-28 text-right">Acciones</div>
                </div>

                <div className="divide-y divide-slate-100 text-xs">
                  {members.length === 0 ? (
                    <div className="px-4 py-6 text-slate-500">
                      No hay miembros en esta clínica.
                    </div>
                  ) : (
                    members.map((m) => {
                      const isMe = m.user_id === user?.id;
                      const isSaving = savingId === m.id;
                      const isOwnerRow = m._kind === "owner";

                      const name =
                        (m.profile?.full_name || "").trim() ||
                        (isOwnerRow ? "Propietario" : "Sin nombre");
                      const email = (m.profile?.email || "").trim() || m.user_id;

                      const canEdit = iAmAdmin && !isOwnerRow && !isSaving;

                      return (
                        <div
                          key={m.id}
                          className="px-4 py-3 flex items-center gap-3"
                        >
                          <div className="w-80 min-w-0">
                            <div className="text-xs font-medium text-slate-800 truncate">
                              {name}
                              {isMe && (
                                <span className="ml-2 inline-flex px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px]">
                                  Tú
                                </span>
                              )}
                              {isOwnerRow && (
                                <span className="ml-2 inline-flex px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px]">
                                  Owner
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {email}
                            </div>
                          </div>

                          <div className="w-44">
                            <select
                              value={m.role}
                              disabled={!canEdit}
                              onChange={(e) => setMemberRole(m, e.target.value)}
                              className="w-full border border-slate-200 rounded-lg px-2 py-1 text-xs bg-white disabled:opacity-60"
                            >
                              {isOwnerRow ? (
                                <option value="owner">Propietario</option>
                              ) : (
                                ROLE_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))
                              )}
                            </select>
                          </div>

                          <div className="w-40">
                            {isOwnerRow ? (
                              <span className="inline-flex px-3 py-1 rounded-full text-[11px] border bg-emerald-50 text-emerald-700 border-emerald-100">
                                Admin (fijo)
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={!iAmAdmin || isMe || isSaving}
                                onClick={() => setMemberAdmin(m, !m.is_admin)}
                                className={`px-3 py-1 rounded-full text-[11px] border ${
                                  m.is_admin
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-100"
                                    : "bg-slate-50 text-slate-600 border-slate-200"
                                } disabled:opacity-60`}
                                title={
                                  !iAmAdmin
                                    ? "Solo admins"
                                    : isMe
                                    ? "No puedes cambiar tu propio admin"
                                    : ""
                                }
                              >
                                {isSaving
                                  ? "Guardando…"
                                  : m.is_admin
                                  ? "Quitar admin"
                                  : "Hacer admin"}
                              </button>
                            )}
                          </div>

                          <div className="flex-1 text-[11px] text-slate-500">
                            {formatDateTime(m.created_at)}
                          </div>

                          <div className="w-28 flex justify-end">
                            {isOwnerRow ? (
                              <span className="text-[11px] text-slate-400">
                                —
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={!iAmAdmin || isMe || isSaving}
                                onClick={() => removeMember(m)}
                                className="text-[11px] px-3 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                                title={
                                  !iAmAdmin
                                    ? "Solo admins"
                                    : isMe
                                    ? "No puedes removerte a ti mismo aquí"
                                    : ""
                                }
                              >
                                Remover
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Invitaciones */}
              <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                <div className="px-4 py-2 border-b border-slate-100 bg-slate-50 text-[11px] text-slate-500 flex">
                  <div className="w-80">Email</div>
                  <div className="w-44">Rol</div>
                  <div className="w-32">Admin</div>
                  <div className="flex-1">Estado</div>
                  <div className="w-28 text-right">Acciones</div>
                </div>

                <div className="divide-y divide-slate-100 text-xs">
                  {invites.length === 0 ? (
                    <div className="px-4 py-6 text-slate-500">
                      No hay invitaciones.
                    </div>
                  ) : (
                    invites.map((i) => {
                      const isSaving = savingId === i.id;
                      const status = (i.status || "pending").toLowerCase();
                      const canDelete = iAmAdmin;

                      const actionLabel =
                        status === "pending" ? "Cancelar" : "Eliminar";
                      const actionStyle =
                        status === "pending"
                          ? "border-slate-200 text-slate-700 hover:bg-slate-50"
                          : "border-rose-200 text-rose-700 hover:bg-rose-50";

                      return (
                        <div
                          key={i.id}
                          className="px-4 py-3 flex items-center gap-3"
                        >
                          <div className="w-80 truncate font-medium text-slate-800">
                            {normalizeEmail(i.email)}
                          </div>

                          <div className="w-44 text-slate-700">
                            {roleLabel(i.role)}
                          </div>

                          <div className="w-32 text-slate-700">
                            {i.is_admin ? "Sí" : "No"}
                          </div>

                          <div className="flex-1 text-slate-500">
                            <div className="flex flex-col">
                              <span className="text-slate-700">{status}</span>
                              <span className="text-[10px] text-slate-400">
                                {formatDateTime(i.created_at)}
                              </span>
                            </div>
                          </div>

                          <div className="w-28 flex justify-end">
                            <button
                              type="button"
                              disabled={!canDelete || isSaving}
                              onClick={() => deleteInvite(i)}
                              className={`text-[11px] px-3 py-1 rounded-lg border ${actionStyle} disabled:opacity-60`}
                              title={!iAmAdmin ? "Solo admins" : ""}
                            >
                              {isSaving ? "…" : actionLabel}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {!iAmAdmin && (
                <div className="mt-4 text-xs text-slate-500">
                  Nota: solo administradores pueden invitar, cancelar/eliminar
                  invitaciones o cambiar permisos.
                </div>
              )}
            </>
          )}

          {/* ================= MODAL INVITAR ================= */}
          {inviteOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-4">
              <div className="w-full max-w-lg bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100">
                  <div className="text-lg font-semibold text-slate-900">
                    Invitar a alguien
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Se enviará una invitación para unirse a la clínica{" "}
                    <span className="font-medium">{activeClinic.name}</span>.
                  </div>
                </div>

                <form onSubmit={submitInvite} className="px-5 py-4 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Email a invitar
                    </label>
                    <input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      placeholder="correo@ejemplo.com"
                      required
                    />
                    <div className="mt-1 text-[11px] text-slate-400">
                      Se guardará como:{" "}
                      <span className="font-medium">
                        {normalizeEmail(inviteEmail) || "—"}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Rol
                      </label>
                      <select
                        value={inviteRole}
                        onChange={(e) => setInviteRole(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end">
                      <label className="inline-flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={inviteIsAdmin}
                          onChange={(e) => setInviteIsAdmin(e.target.checked)}
                          className="h-4 w-4"
                        />
                        Dar permisos de admin
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setInviteOpen(false)}
                      className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                      disabled={savingId === "invite"}
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 text-sm rounded-lg bg-emerald-600 text-white font-medium hover:bg-emerald-700 disabled:opacity-60"
                      disabled={savingId === "invite"}
                    >
                      {savingId === "invite" ? "Enviando…" : "Enviar invitación"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
