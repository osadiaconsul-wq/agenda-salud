// src/pages/ClinicPage.jsx
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import { useClinic } from "../context/ClinicContext";

// Opciones de tipo de odontólogo
const DENTIST_TYPES = [
  "Cirujano dentista",
  "Especialista",
  "Ortodoncia",
  "Endodoncia",
  "Periodoncia",
  "Implantología",
  "Odontopediatría",
  "Otro",
];

// Días para el horario
const DAYS = [
  { id: "monday", label: "Lunes", short: "Lun" },
  { id: "tuesday", label: "Martes", short: "Mar" },
  { id: "wednesday", label: "Miércoles", short: "Mié" },
  { id: "thursday", label: "Jueves", short: "Jue" },
  { id: "friday", label: "Viernes", short: "Vie" },
  { id: "saturday", label: "Sábado", short: "Sáb" },
  { id: "sunday", label: "Domingo", short: "Dom" },
];

// Estado vacío para el horario
const createEmptySchedule = () => {
  const base = {};
  DAYS.forEach((d) => {
    base[d.id] = { enabled: false, open: "", close: "" };
  });
  return base;
};

// Resumen bonito del horario para la tarjeta de clínica
const renderScheduleSummary = (scheduleValue) => {
  if (!scheduleValue) return "";

  try {
    const parsed = typeof scheduleValue === "string" ? JSON.parse(scheduleValue) : scheduleValue;

    const parts = [];
    DAYS.forEach((d) => {
      const day = parsed?.[d.id];
      if (day && day.enabled && day.open && day.close) {
        parts.push(`${d.short}: ${day.open}–${day.close}`);
      }
    });

    return parts.join(" · ");
  } catch {
    return typeof scheduleValue === "string" ? scheduleValue : "";
  }
};

function Badge({ children, color = "emerald" }) {
  const colorClasses =
    color === "emerald"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-100"
      : "bg-slate-50 text-slate-700 ring-slate-100";

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${colorClasses}`}
    >
      {children}
    </span>
  );
}

export default function ClinicPage() {
  const { user } = useAuth();
  const {
    clinics,
    activeClinic,
    setActiveClinic,
    loading: loadingClinics,
    reloadClinics,
    myRole,
    isClinicAdmin,
    membershipLoading,
  } = useClinic();

  const canManageDentists = !!activeClinic && !membershipLoading && !!isClinicAdmin;

  const [error, setError] = useState("");
  const [leavingClinicId, setLeavingClinicId] = useState(null);

  // --------- ESTADO LOCAL SOLO PARA DENTISTS ---------
  const [dentists, setDentists] = useState([]);
  const [loadingDentists, setLoadingDentists] = useState(false);

  // --------- MODALES / FORMS CLÍNICA ---------
  const [isClinicModalOpen, setIsClinicModalOpen] = useState(false);
  const [clinicMode, setClinicMode] = useState("create"); // "create" | "edit"
  const [editingClinic, setEditingClinic] = useState(null);
  const [isSavingClinic, setIsSavingClinic] = useState(false);

  const [clinicName, setClinicName] = useState("");
  const [clinicAddress, setClinicAddress] = useState("");
  const [clinicPhone, setClinicPhone] = useState("");
  const [clinicWhatsApp, setClinicWhatsApp] = useState("");
  const [clinicEmail, setClinicEmail] = useState("");
  const [clinicNotes, setClinicNotes] = useState("");
  const [scheduleDays, setScheduleDays] = useState(() => createEmptySchedule());

  // --------- MODALES / FORMS ODONTÓLOGO ---------
  const [isDentistModalOpen, setIsDentistModalOpen] = useState(false);
  const [dentistMode, setDentistMode] = useState("create"); // "create" | "edit"
  const [editingDentist, setEditingDentist] = useState(null);
  const [dentistName, setDentistName] = useState("");
  const [dentistCedula, setDentistCedula] = useState("");
  const [dentistType, setDentistType] = useState("Cirujano dentista");
  const [dentistPhone, setDentistPhone] = useState("");
  const [dentistEmail, setDentistEmail] = useState("");
  const [isSavingDentist, setIsSavingDentist] = useState(false);

  // =====================================================
  //   1) CARGAR ODONTÓLOGOS (REUSABLE) + useEffect
  // =====================================================
  const fetchDentists = useCallback(async () => {
    setError("");

    if (!activeClinic?.id) {
      setDentists([]);
      return;
    }

    try {
      setLoadingDentists(true);

      const { data, error: dentistsError } = await supabase
        .from("dentists")
        .select(
          `
          id,
          full_name,
          cedula,
          tipo,
          phone,
          email,
          clinic_id,
          created_at
        `
        )
        .eq("clinic_id", activeClinic.id)
        .order("full_name", { ascending: true });

      if (dentistsError) throw dentistsError;

      setDentists(data || []);
    } catch (err) {
      console.error("Error cargando odontólogos:", err);
      setError(err?.message || "No se pudieron cargar los odontólogos de la clínica.");
    } finally {
      setLoadingDentists(false);
    }
  }, [activeClinic?.id]);

  useEffect(() => {
    fetchDentists();
  }, [fetchDentists]);

  // =====================================================
  //   2) CRUD CLÍNICA + SALIR DE CLÍNICA INVITADA
  // =====================================================

  const openCreateClinicModal = () => {
    setClinicMode("create");
    setEditingClinic(null);
    setClinicName("");
    setClinicAddress("");
    setClinicPhone("");
    setClinicWhatsApp("");
    setClinicEmail("");
    setClinicNotes("");
    setScheduleDays(createEmptySchedule());
    setIsClinicModalOpen(true);
  };

  const openEditClinicModal = (clinic) => {
    const canEditThisClinic =
      clinic?.user_id === user?.id || (activeClinic?.id === clinic?.id && isClinicAdmin);
    if (!canEditThisClinic) {
      alert("No tienes permisos para editar esta clínica.");
      return;
    }

    setClinicMode("edit");
    setEditingClinic(clinic);
    setClinicName(clinic?.name || "");
    setClinicAddress(clinic?.address || "");
    setClinicPhone(clinic?.phone || "");
    setClinicWhatsApp(clinic?.whatsapp || "");
    setClinicEmail(clinic?.email || "");
    setClinicNotes(clinic?.notes || "");

    let loaded = createEmptySchedule();
    if (clinic?.schedule) {
      try {
        const parsed = typeof clinic.schedule === "string" ? JSON.parse(clinic.schedule) : clinic.schedule;

        DAYS.forEach((d) => {
          if (parsed?.[d.id]) {
            loaded[d.id] = {
              enabled: !!parsed[d.id].enabled,
              open: parsed[d.id].open || "",
              close: parsed[d.id].close || "",
            };
          }
        });
      } catch {
        // si no es JSON, mantenemos el horario vacío
      }
    }
    setScheduleDays(loaded);

    setIsClinicModalOpen(true);
  };

  const closeClinicModal = () => {
    setIsClinicModalOpen(false);
  };

  const handleScheduleCheckbox = (dayId, checked) => {
    setScheduleDays((prev) => ({
      ...prev,
      [dayId]: { ...prev[dayId], enabled: checked },
    }));
  };

  const handleScheduleTimeChange = (dayId, field, value) => {
    setScheduleDays((prev) => ({
      ...prev,
      [dayId]: { ...prev[dayId], [field]: value },
    }));
  };

  const handleSaveClinic = async (e) => {
    e.preventDefault();
    setIsSavingClinic(true);
    setError("");

    const hasAnyDay = Object.values(scheduleDays).some((d) => d.enabled && d.open && d.close);
    const schedulePayload = hasAnyDay ? JSON.stringify(scheduleDays) : null;

    const payload = {
      name: clinicName.trim() || null,
      address: clinicAddress.trim() || null,
      phone: clinicPhone.trim() || null,
      whatsapp: clinicWhatsApp.trim() || null,
      email: clinicEmail.trim() || null,
      schedule: schedulePayload,
      notes: clinicNotes.trim() || null,
    };

    try {
      if (clinicMode === "edit" && editingClinic) {
        const { data, error: updateError } = await supabase
          .from("clinics")
          .update(payload)
          .eq("id", editingClinic.id)
          .select();

        if (updateError) throw updateError;

        const updated = data?.[0];
        await reloadClinics();
        if (updated && activeClinic?.id === editingClinic.id) {
          setActiveClinic(updated);
        }

        alert("Clínica actualizada correctamente.");
      } else {
        const { data: userRes, error: userErr } = await supabase.auth.getUser();
        const currentUser = userRes?.user;
        if (userErr) throw userErr;
        if (!currentUser) throw new Error("No hay usuario autenticado.");

        const payloadCreate = { ...payload, user_id: currentUser.id };

        const { data, error: insertError } = await supabase
          .from("clinics")
          .insert([payloadCreate])
          .select();

        if (insertError) throw insertError;

        const created = data?.[0];
        await reloadClinics();
        if (created) setActiveClinic(created);

        alert("Clínica agregada correctamente.");
      }

      closeClinicModal();
    } catch (err) {
      console.error("[ClinicPage] Supabase error (save clinic) =>", {
        message: err?.message,
        code: err?.code,
        details: err?.details,
        hint: err?.hint,
      });

      setError(err?.message || "No se pudieron guardar los datos de la clínica.");
      alert("Error al guardar la clínica: " + (err?.message || "revisa la consola del navegador."));
    } finally {
      setIsSavingClinic(false);
    }
  };

  const handleDeleteClinic = async (clinic) => {
    const canDeleteThisClinic =
      clinic?.user_id === user?.id || (activeClinic?.id === clinic?.id && isClinicAdmin);
    if (!canDeleteThisClinic) {
      alert("No tienes permisos para eliminar esta clínica.");
      return;
    }

    const confirmar = window.confirm(
      "¿Eliminar esta clínica? Se borrarán también sus archivos adjuntos y esta acción no se puede deshacer."
    );
    if (!confirmar) return;

    try {
      setError("");

      // 1) Obtener todas las rutas de archivos de la clínica
      const { data: clinicFiles, error: filesError } = await supabase
        .from("patient_files")
        .select("storage_path")
        .eq("clinic_id", clinic.id);

      if (filesError) throw filesError;

      // 2) Borrar archivos en Storage (en lotes de 100 por seguridad)
      const paths = (clinicFiles || []).map((f) => f.storage_path).filter(Boolean);
      for (let i = 0; i < paths.length; i += 100) {
        const batch = paths.slice(i, i + 100);
        const { error: storageError } = await supabase.storage
          .from("patient-files")
          .remove(batch);

        if (storageError) throw storageError;
      }

      // 3) Borrar la clínica
      const { error: deleteError } = await supabase
        .from("clinics")
        .delete()
        .eq("id", clinic.id);

      if (deleteError) throw deleteError;

      await reloadClinics();

      if (activeClinic?.id === clinic.id) {
        setActiveClinic(null);
      }

      alert("Clínica y sus archivos eliminados correctamente.");
    } catch (err) {
      console.error("Error al eliminar clínica:", err);
      setError(err?.message || "No se pudo eliminar la clínica.");
      alert("Error al eliminar la clínica: " + (err?.message || "revisa la consola del navegador."));
    }
  };

  const handleLeaveClinic = async (clinic) => {
    if (!user?.id || !clinic?.id) return;
    if (clinic.user_id === user.id) {
      alert("Eres el propietario de esta clínica. Si ya no la usarás, puedes eliminarla.");
      return;
    }

    const confirmar = window.confirm(
      `¿Seguro que quieres salir de "${clinic.name || "esta clínica"}"? Perderás el acceso hasta que te vuelvan a invitar.`
    );
    if (!confirmar) return;

    try {
      setLeavingClinicId(clinic.id);
      setError("");

      const { data: deletedRows, error: leaveError } = await supabase
        .from("clinic_memberships")
        .delete()
        .eq("clinic_id", clinic.id)
        .eq("user_id", user.id)
        .select();

      if (leaveError) throw leaveError;

      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          "No se eliminó ninguna membresía. Verifica la política DELETE en clinic_memberships."
        );
      }

      await reloadClinics();

      if (activeClinic?.id === clinic.id) {
        setActiveClinic(null);
      }

      alert("Saliste de la clínica correctamente.");
    } catch (err) {
      console.error("Error al salir de la clínica:", err);
      setError(
        err?.message ||
          "No se pudo salir de la clínica. Revisa las políticas RLS de clinic_memberships."
      );
      alert(
        "No se pudo salir de la clínica: " +
          (err?.message || "verifica que tengas permiso para eliminar tu propia membresía.")
      );
    } finally {
      setLeavingClinicId(null);
    }
  };

  // =====================================================
  //   3) CRUD ODONTÓLOGOS
  // =====================================================

  const openCreateDentistModal = () => {
    if (!activeClinic) {
      alert("Primero selecciona una clínica para asociar al odontólogo.");
      return;
    }
    if (!canManageDentists) {
      alert("Solo administradores o el propietario pueden agregar odontólogos.");
      return;
    }

    setDentistMode("create");
    setEditingDentist(null);
    setDentistName("");
    setDentistCedula("");
    setDentistType("Cirujano dentista");
    setDentistPhone("");
    setDentistEmail("");
    setIsDentistModalOpen(true);
  };

  const openEditDentistModal = (dentist) => {
    if (!canManageDentists) {
      alert("Solo administradores o el propietario pueden editar odontólogos.");
      return;
    }

    setDentistMode("edit");
    setEditingDentist(dentist);
    setDentistName(dentist?.full_name || "");
    setDentistCedula(dentist?.cedula || "");
    setDentistType(dentist?.tipo || "Cirujano dentista");
    setDentistPhone(dentist?.phone || "");
    setDentistEmail(dentist?.email || "");
    setIsDentistModalOpen(true);
  };

  const closeDentistModal = () => {
    setIsDentistModalOpen(false);
  };

  const handleSaveDentist = async (e) => {
    e.preventDefault();
    setError("");

    if (!activeClinic) {
      alert("Selecciona una clínica antes de guardar al odontólogo.");
      return;
    }
    if (!canManageDentists) {
      alert("No tienes permisos para guardar odontólogos.");
      return;
    }

    if (!dentistName.trim()) {
      alert("El nombre del odontólogo es obligatorio.");
      return;
    }

    if (isSavingDentist) return;
    setIsSavingDentist(true);

    const payload = {
      full_name: dentistName.trim(),
      cedula: dentistCedula.trim() || null,
      tipo: dentistType || null,
      phone: dentistPhone.trim() || null,
      email: dentistEmail.trim() || null,
      clinic_id: activeClinic.id,
    };

    try {
      if (dentistMode === "edit" && editingDentist) {
        const { error: updateError } = await supabase
          .from("dentists")
          .update(payload)
          .eq("id", editingDentist.id)
          .select();

        if (updateError) throw updateError;

        await fetchDentists();
        alert("Odontólogo actualizado correctamente.");
      } else {
        const { error: insertError } = await supabase.from("dentists").insert([payload]).select();

        if (insertError) throw insertError;

        await fetchDentists();
        alert("Odontólogo agregado correctamente.");
      }

      closeDentistModal();
    } catch (err) {
      console.error("[ClinicPage] Supabase error (save dentist) =>", {
        message: err?.message,
        code: err?.code,
        details: err?.details,
        hint: err?.hint,
      });

      setError(err?.message || "No se pudo guardar la información del odontólogo.");
      alert("Error al guardar el odontólogo: " + (err?.message || "revisa la consola del navegador."));
    } finally {
      setIsSavingDentist(false);
    }
  };

  const handleDeleteDentist = async (dentistId) => {
    if (!canManageDentists) {
      alert("Solo administradores o el propietario pueden eliminar odontólogos.");
      return;
    }

    const confirmar = window.confirm("¿Eliminar este odontólogo? Esta acción no se puede deshacer.");
    if (!confirmar) return;

    try {
      const { error: deleteError } = await supabase.from("dentists").delete().eq("id", dentistId);

      if (deleteError) throw deleteError;

      await fetchDentists();
      alert("Odontólogo eliminado correctamente.");
    } catch (err) {
      console.error("Error al eliminar odontólogo:", err);
      setError(err?.message || "No se pudo eliminar la información del odontólogo.");
      alert("Error al eliminar odontólogo: " + (err?.message || "revisa la consola del navegador."));
    }
  };

  const anyLoading = loadingClinics || loadingDentists || membershipLoading;

  // =====================================================
  //   4) RENDER
  // =====================================================
  return (
    <div className="p-3 sm:p-6 md:p-8 min-w-0">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 mb-1">Clínica</h1>
          <p className="text-sm text-slate-500 break-words">
            Administra las clínicas donde atiendes y registra a los odontólogos de tu equipo.
          </p>

          {activeClinic ? (
            <p className="mt-2 text-xs text-slate-600 break-words">
              Clínica activa: <span className="font-semibold">{activeClinic.name}</span>
              {myRole ? (
                <>
                  {" "}
                  <span className="text-slate-400">·</span>{" "}
                  <span className="font-medium">Rol:</span>{" "}
                  <span className="font-semibold">{myRole}</span>
                </>
              ) : null}
            </p>
          ) : (
            <p className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 inline-block px-3 py-1 rounded-full">
              Selecciona una clínica para administrar odontólogos y configuraciones.
            </p>
          )}
        </div>

        {anyLoading && (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs whitespace-nowrap shrink-0 self-start">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Cargando datos...
          </div>
        )}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 break-words">
          {error}
        </div>
      )}

      {/* Sección de clínicas */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 mb-6 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-800 mb-1">Clínicas</h2>
            <p className="text-xs text-slate-500 break-words">
              Puedes registrar una o varias clínicas y actualizar sus datos cuando lo necesites.
            </p>
          </div>

          <button
            type="button"
            onClick={openCreateClinicModal}
            className="inline-flex items-center justify-center whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl text-xs font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 self-start sm:self-auto"
          >
            <span className="mr-1 text-sm leading-none">+</span> Agregar clínica
          </button>
        </div>

        {clinics.length === 0 ? (
          <div className="border border-dashed border-slate-200 rounded-xl p-4 text-center text-xs text-slate-500">
            Aún no has registrado clínicas. Haz clic en{" "}
            <span className="font-medium">“Agregar clínica”</span> para capturar la primera.
          </div>
        ) : (
          <ul className="space-y-3">
            {clinics.map((clinic) => {
              const scheduleSummary = renderScheduleSummary(clinic.schedule);
              const isActive = activeClinic?.id === clinic.id;
              const isOwner = clinic.user_id === user?.id;
              const canManageThisClinic =
                isOwner || (isActive && !membershipLoading && isClinicAdmin);

              return (
                <li
                  key={clinic.id}
                  className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border border-slate-200/80 rounded-xl p-4 bg-slate-50/30 min-w-0"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-sm text-slate-900 break-words">
                        {clinic.name || "Clínica sin nombre"}
                      </p>

                      {isActive && <Badge>Clínica activa</Badge>}

                      {!isOwner && <Badge color="slate">Invitado</Badge>}

                      {clinic.email && (
                        <span className="inline-flex items-center max-w-full rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset bg-slate-50 text-slate-700 ring-slate-200 break-all">
                          {clinic.email}
                        </span>
                      )}
                      {clinic.whatsapp && (
                        <Badge>WhatsApp: {clinic.whatsapp}</Badge>
                      )}
                    </div>

                    {clinic.address && (
                      <p className="text-xs text-slate-600 break-words">{clinic.address}</p>
                    )}

                    <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-1 break-words">
                      {clinic.phone && <span className="whitespace-nowrap">Tel: {clinic.phone}</span>}
                      {scheduleSummary && <span className="break-words">Horario: {scheduleSummary}</span>}
                    </div>

                    {clinic.notes && (
                      <p className="text-[11px] text-slate-400 break-words">Notas: {clinic.notes}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-1 lg:pt-0 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveClinic(clinic)}
                      disabled={isActive}
                      className={`col-span-2 sm:col-span-1 whitespace-nowrap shrink-0 px-3 py-2 rounded-xl text-xs font-medium border text-center ${
                        isActive
                          ? "border-emerald-200 text-emerald-700 bg-emerald-50 cursor-default"
                          : "border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
                      }`}
                    >
                      {isActive ? "Usando esta clínica" : "Usar esta clínica"}
                    </button>

                    {canManageThisClinic && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditClinicModal(clinic)}
                          className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-center"
                        >
                          Editar
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteClinic(clinic)}
                          className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl text-xs font-medium border border-red-200 bg-white text-red-600 hover:bg-red-50 text-center"
                        >
                          Eliminar
                        </button>
                      </>
                    )}

                    {!isOwner && (
                      <button
                        type="button"
                        disabled={leavingClinicId === clinic.id}
                        onClick={() => handleLeaveClinic(clinic)}
                        className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl text-xs font-medium border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 disabled:opacity-60 text-center"
                      >
                        {leavingClinicId === clinic.id ? "Saliendo..." : "Salir de la clínica"}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Sección de odontólogos */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-6 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-800 mb-1">Odontólogos</h2>
            <p className="text-xs text-slate-500 break-words">
              Registra a los odontólogos que atienden en la clínica activa.
            </p>
          </div>

          {canManageDentists && (
            <button
              type="button"
              onClick={openCreateDentistModal}
              className="inline-flex items-center justify-center whitespace-nowrap shrink-0 px-3.5 py-2 rounded-xl text-xs font-medium bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 self-start sm:self-auto"
            >
              <span className="mr-1 text-sm leading-none">+</span> Agregar odontólogo
            </button>
          )}
        </div>

        {!activeClinic ? (
          <div className="border border-dashed border-slate-200 rounded-xl p-4 text-center text-xs text-slate-500">
            Selecciona primero una clínica para ver y registrar odontólogos.
          </div>
        ) : dentists.length === 0 ? (
          <div className="border border-dashed border-slate-200 rounded-xl p-4 text-center text-xs text-slate-500">
            Aún no has registrado odontólogos en esta clínica. Agrega al menos uno para vincular a tus pacientes.
          </div>
        ) : (
          <ul className="space-y-3">
            {dentists.map((dentist) => (
              <li
                key={dentist.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border border-slate-200/80 rounded-xl p-4 bg-slate-50/30 min-w-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-sm text-slate-900 break-words">{dentist.full_name}</p>
                    {dentist.tipo && <Badge>{dentist.tipo}</Badge>}
                    {dentist.cedula && <Badge color="slate">Cédula: {dentist.cedula}</Badge>}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-1 break-words">
                    {dentist.phone && <span className="whitespace-nowrap">Tel: {dentist.phone}</span>}
                    {dentist.email && <span className="break-all">Correo: {dentist.email}</span>}
                  </div>
                </div>

                {canManageDentists && (
                  <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditDentistModal(dentist)}
                      className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-center"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDentist(dentist.id)}
                      className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl text-xs font-medium border border-red-200 bg-white text-red-600 hover:bg-red-50 text-center"
                    >
                      Eliminar
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* =========================
          MODAL DE CLÍNICA (CON SCROLL)
         ========================= */}
      {isClinicModalOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 p-3 sm:p-4 overflow-y-auto"
          onClick={closeClinicModal}
        >
          <div className="min-h-full flex items-start justify-center py-4 sm:py-6">
            <div
              className="w-full max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-semibold text-slate-900">
                    {clinicMode === "edit" ? "Editar clínica" : "Agregar clínica"}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Captura la información básica y el horario (opcional).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closeClinicModal}
                  className="whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  Cerrar
                </button>
              </div>

              <form onSubmit={handleSaveClinic} className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Nombre *</label>
                    <input
                      value={clinicName}
                      onChange={(e) => setClinicName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="Ej. OSADÍA Consultorio Dental"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Teléfono</label>
                    <input
                      value={clinicPhone}
                      onChange={(e) => setClinicPhone(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="Ej. 55..."
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">WhatsApp</label>
                    <input
                      value={clinicWhatsApp}
                      onChange={(e) => setClinicWhatsApp(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="Ej. 55..."
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Correo</label>
                    <input
                      value={clinicEmail}
                      onChange={(e) => setClinicEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="correo@clinica.com"
                      type="email"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Dirección</label>
                    <input
                      value={clinicAddress}
                      onChange={(e) => setClinicAddress(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="Calle, número, colonia, ciudad..."
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-2">Horario (opcional)</label>

                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="grid grid-cols-12 px-3 sm:px-4 py-2 text-[11px] bg-slate-50 border-b border-slate-100 text-slate-500">
                        <div className="col-span-4">Día</div>
                        <div className="col-span-4">Apertura</div>
                        <div className="col-span-4">Cierre</div>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {DAYS.map((d) => (
                          <div key={d.id} className="grid grid-cols-12 px-3 sm:px-4 py-3 items-center gap-2">
                            <div className="col-span-4 flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={!!scheduleDays[d.id]?.enabled}
                                onChange={(e) => handleScheduleCheckbox(d.id, e.target.checked)}
                              />
                              <span className="text-xs sm:text-sm text-slate-800 truncate">{d.label}</span>
                            </div>

                            <div className="col-span-4">
                              <input
                                type="time"
                                disabled={!scheduleDays[d.id]?.enabled}
                                value={scheduleDays[d.id]?.open || ""}
                                onChange={(e) => handleScheduleTimeChange(d.id, "open", e.target.value)}
                                className="w-full rounded-lg border border-slate-200 px-2 sm:px-3 py-2 text-xs sm:text-sm disabled:opacity-60"
                              />
                            </div>

                            <div className="col-span-4">
                              <input
                                type="time"
                                disabled={!scheduleDays[d.id]?.enabled}
                                value={scheduleDays[d.id]?.close || ""}
                                onChange={(e) => handleScheduleTimeChange(d.id, "close", e.target.value)}
                                className="w-full rounded-lg border border-slate-200 px-2 sm:px-3 py-2 text-xs sm:text-sm disabled:opacity-60"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <p className="mt-2 text-[11px] text-slate-500">
                      Activa un día y selecciona horas para que se guarde como JSON en la clínica.
                    </p>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Notas</label>
                    <textarea
                      value={clinicNotes}
                      onChange={(e) => setClinicNotes(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm min-h-[90px]"
                      placeholder="Notas internas..."
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeClinicModal}
                    className="whitespace-nowrap px-4 py-2 rounded-lg text-sm border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={isSavingClinic}
                    className="whitespace-nowrap px-4 py-2 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {isSavingClinic ? "Guardando..." : "Guardar"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* =========================
          MODAL DE ODONTÓLOGO (CON SCROLL)
         ========================= */}
      {isDentistModalOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 p-3 sm:p-4 overflow-y-auto"
          onClick={closeDentistModal}
        >
          <div className="min-h-full flex items-start justify-center py-4 sm:py-6">
            <div
              className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-semibold text-slate-900">
                    {dentistMode === "edit" ? "Editar odontólogo" : "Agregar odontólogo"}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 truncate">
                    Se asociará a la clínica activa:{" "}
                    <span className="font-medium">{activeClinic?.name}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={closeDentistModal}
                  className="whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  Cerrar
                </button>
              </div>

              <form onSubmit={handleSaveDentist} className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">Nombre completo *</label>
                    <input
                      value={dentistName}
                      onChange={(e) => setDentistName(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="Ej. Dr. Juan Pérez"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Tipo</label>
                    <select
                      value={dentistType}
                      onChange={(e) => setDentistType(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm bg-white"
                    >
                      {DENTIST_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Cédula</label>
                    <input
                      value={dentistCedula}
                      onChange={(e) => setDentistCedula(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="Opcional"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Teléfono</label>
                    <input
                      value={dentistPhone}
                      onChange={(e) => setDentistPhone(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="Ej. 55..."
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Correo</label>
                    <input
                      value={dentistEmail}
                      onChange={(e) => setDentistEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                      placeholder="correo@ejemplo.com"
                      type="email"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeDentistModal}
                    className="whitespace-nowrap px-4 py-2 rounded-lg text-sm border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    disabled={isSavingDentist}
                    className="whitespace-nowrap px-4 py-2 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {isSavingDentist ? "Guardando..." : "Guardar"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}