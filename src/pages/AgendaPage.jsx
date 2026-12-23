// src/pages/AgendaPage.jsx
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useClinic } from "../context/ClinicContext";
import PatientSearchSelect from "../components/PatientSearchSelect";
import { useSubmitLock } from "../hooks/useSubmitLock";

function normalizeText(str) {
  return (str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const STATUS_OPTIONS = [
  { value: "Programada", label: "Programada" },
  { value: "Confirmada", label: "Confirmada" },
  { value: "Atendida", label: "Atendida" },
  { value: "Cancelada", label: "Cancelada" },
];

function formatDateTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);

  const fecha = date.toLocaleDateString("es-MX", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const hora = date.toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return `${fecha} · ${hora}`;
}

function getLocalYYYYMMDD(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getTodayLocalYYYYMMDD() {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, "0");
  const dd = String(today.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function toDateTimeLocalValue(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);

  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");

  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

function fromLocalDateToInputValue(date) {
  if (!date) return "";
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}`;
}

function fromDateTimeLocalToISO(localValue) {
  if (!localValue) return null;
  const d = new Date(localValue);
  return d.toISOString();
}

function normalizePhoneForWhatsApp(phone) {
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return "52" + digits;
  return digits;
}

function isWithinNextHours(isoString, hours = 48) {
  if (!isoString) return false;
  const now = Date.now();
  const apptTime = new Date(isoString).getTime();
  const diffMs = apptTime - now;
  return diffMs > 0 && diffMs <= hours * 60 * 60 * 1000;
}

function getStatusBadgeClass(status) {
  switch (status) {
    case "Confirmada":
      return "bg-emerald-50 text-emerald-700 border border-emerald-200";
    case "Atendida":
      return "bg-sky-50 text-sky-700 border border-sky-200";
    case "Cancelada":
      return "bg-rose-50 text-rose-700 border border-rose-200";
    case "Programada":
    default:
      return "bg-slate-100 text-slate-700 border border-slate-200";
  }
}

function getStatusCardBorderClass(status) {
  switch (status) {
    case "Confirmada":
      return "border-emerald-200";
    case "Atendida":
      return "border-sky-200";
    case "Cancelada":
      return "border-rose-200 opacity-70";
    case "Programada":
    default:
      return "border-slate-200";
  }
}

// ================== HELPERS CALENDARIO ==================

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function startOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function isSameCalendarDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

// Vista DÍA
function DayCalendar({
  date,
  appointments,
  onPrev,
  onNext,
  onToday,
  isLoading,
  onSlotClick,
  onWhatsappReminder,
  canWrite,
}) {
  const HOURS_START = 8;
  const HOURS_END = 20;

  const dayAppointments = appointments
    .map((appt) => ({ ...appt, dateObj: new Date(appt.scheduled_at) }))
    .filter(({ dateObj }) => isSameCalendarDay(dateObj, date))
    .sort((a, b) => a.dateObj - b.dateObj);

  const hours = [];
  for (let h = HOURS_START; h <= HOURS_END; h++) hours.push(h);

  const dayLabel = date.toLocaleDateString("es-MX", {
    weekday: "long",
    day: "2-digit",
    month: "short",
  });

  const formatHour = (h) => `${String(h).padStart(2, "0")}:00`;

  return (
    <div className="p-3 sm:p-4 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPrev}
            className="whitespace-nowrap px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
          >
            ◀ Anterior
          </button>
          <button
            type="button"
            onClick={onToday}
            className="whitespace-nowrap px-3 py-1.5 rounded-lg border border-emerald-200 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={onNext}
            className="whitespace-nowrap px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
          >
            Siguiente ▶
          </button>
        </div>
        <div className="text-sm font-semibold text-slate-700 capitalize">{dayLabel}</div>
      </div>

      <div className="border-t border-slate-200">
        {hours.map((hour) => {
          const slotAppointments = dayAppointments.filter((a) => a.dateObj.getHours() === hour);
          const hasAppt = slotAppointments.length > 0;

          const slotDateTime = new Date(date);
          slotDateTime.setHours(hour, 0, 0, 0);

          return (
            <div key={hour} className="flex border-b border-slate-100 last:border-b-0">
              <div className="w-12 sm:w-14 pr-2 py-2.5 text-right text-[11px] text-slate-400 shrink-0">
                {formatHour(hour)}
              </div>

              <div
                className={`flex-1 min-w-0 py-2 px-2 min-h-[44px] rounded-md ${hasAppt ? "bg-emerald-50/60" : ""} ${
                  canWrite && !hasAppt ? "cursor-pointer hover:bg-slate-50" : ""
                }`}
                onClick={() => {
                  if (!hasAppt && canWrite && onSlotClick) onSlotClick(slotDateTime);
                }}
              >
                {hasAppt ? (
                  <div className="space-y-1.5">
                    {slotAppointments.map((appt) => {
                      const status = appt.status || "Programada";
                      const statusBadgeClass = getStatusBadgeClass(status);
                      const cardBorderClass = getStatusCardBorderClass(status);

                      const canShowWhatsappBtn =
                        canWrite &&
                        status === "Programada" &&
                        isWithinNextHours(appt.scheduled_at, 48);

                      return (
                        <div
                          key={appt.id}
                          className={`rounded-xl bg-white border ${cardBorderClass} p-2.5 text-xs shadow-sm`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <div className="font-semibold text-slate-800 break-words">
                                {appt.patientName || "Paciente"}
                              </div>
                              <div className="text-[11px] text-slate-500 break-words">
                                {appt.dateObj.toLocaleTimeString("es-MX", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}{" "}
                                · {appt.reason || "Sin motivo"}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                {appt.clinicName && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                    {appt.clinicName}
                                  </span>
                                )}
                                {appt.dentistName && (
                                  <span className="text-[10px] text-slate-400 break-words">
                                    {appt.dentistName}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap sm:flex-col items-start sm:items-end gap-1.5">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] whitespace-nowrap ${statusBadgeClass}`}>
                                {status}
                              </span>

                              {canShowWhatsappBtn &&
                                (appt.whatsapp_reminded_at ? (
                                  <span className="inline-flex items-center whitespace-nowrap text-[11px] px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    ✅ Recordatorio enviado
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onWhatsappReminder && onWhatsappReminder(appt)}
                                    className="inline-flex items-center whitespace-nowrap text-[11px] px-2.5 py-1 rounded-full border border-emerald-500 text-emerald-600 hover:bg-emerald-50"
                                  >
                                    📲 Recordar WhatsApp
                                  </button>
                                ))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-300">
                    {canWrite ? "— Libre (clic para agendar) —" : "— Libre —"}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {dayAppointments.length === 0 && !isLoading && (
        <p className="mt-3 text-[11px] text-slate-400">No hay citas para este día. Todos los horarios están libres.</p>
      )}
    </div>
  );
}

// Vista SEMANA
function WeekCalendar({ date, appointments, onPrev, onNext, onToday, isLoading, onDayEmptyClick, canWrite }) {
  const start = startOfWeek(date);
  const days = [];
  for (let i = 0; i < 7; i++) days.push(addDays(start, i));

  const apptsWithDate = appointments.map((appt) => ({
    ...appt,
    dateObj: new Date(appt.scheduled_at),
  }));

  const weekLabel = `${days[0].toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
  })} - ${days[6].toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
  })}`;

  return (
    <div className="p-3 sm:p-4 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPrev}
            className="whitespace-nowrap px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
          >
            ◀ Anterior
          </button>
          <button
            type="button"
            onClick={onToday}
            className="whitespace-nowrap px-3 py-1.5 rounded-lg border border-emerald-200 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
          >
            Esta semana
          </button>
          <button
            type="button"
            onClick={onNext}
            className="whitespace-nowrap px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50"
          >
            Siguiente ▶
          </button>
        </div>
        <div className="text-sm font-semibold text-slate-700">{weekLabel}</div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-7 gap-3 border-t border-slate-200 pt-3">
        {days.map((day) => {
          const dayAppts = apptsWithDate
            .filter((a) => isSameCalendarDay(a.dateObj, day))
            .sort((a, b) => a.dateObj - b.dateObj);

          const dayName = day.toLocaleDateString("es-MX", { weekday: "short" });
          const dayNum = day.toLocaleDateString("es-MX", { day: "2-digit", month: "short" });
          const today = new Date();
          const isToday = isSameCalendarDay(day, today);

          return (
            <div
              key={day.toISOString()}
              className={`rounded-xl border px-3 py-2.5 min-h-[110px] md:min-h-[140px] ${canWrite ? "cursor-pointer" : "cursor-default"} ${
                isToday ? "border-emerald-400 bg-emerald-50/60" : "border-slate-200 bg-slate-50/60"
              }`}
              onClick={(e) => {
                if (!canWrite) return;
                if (e.target === e.currentTarget && onDayEmptyClick) {
                  const dayDate = new Date(day);
                  dayDate.setHours(10, 0, 0, 0);
                  onDayEmptyClick(dayDate);
                }
              }}
            >
              <div className="flex items-baseline justify-between mb-1.5">
                <div className="text-[11px] uppercase tracking-wide text-slate-500">{dayName}</div>
                <div className="text-xs font-semibold text-slate-800">{dayNum}</div>
              </div>

              {dayAppts.length === 0 ? (
                <p className="text-[11px] text-slate-400">{canWrite ? "Sin citas (clic para agendar)" : "Sin citas"}</p>
              ) : (
                <div className="space-y-1.5">
                  {dayAppts.map((appt) => (
                    <div
                      key={appt.id}
                      className="rounded-lg bg-white shadow-sm border border-slate-200 px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="font-medium text-slate-800 break-words">{appt.patientName || "Paciente"}</div>
                      <div className="text-[11px] text-slate-500 break-words">
                        {appt.dateObj.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })} ·{" "}
                        {appt.reason || "Sin motivo"}
                      </div>
                      {appt.clinicName && (
                        <div className="text-[10px] text-slate-500 break-words">{appt.clinicName}</div>
                      )}
                      {appt.dentistName && (
                        <div className="text-[10px] text-slate-400 break-words">{appt.dentistName}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {appointments.length === 0 && !isLoading && (
        <p className="mt-3 text-[11px] text-slate-400">No hay citas dentro del rango seleccionado.</p>
      )}
    </div>
  );
}

export default function AgendaPage() {
  const { activeClinic, myRole, isClinicOwner, isClinicAdmin, membershipLoading } = useClinic();
  const { isSubmitting: isSavingAppointment, runLocked: runAppointmentLock } = useSubmitLock();

  const canWriteAppointments = useMemo(() => {
    return !!activeClinic && (isClinicOwner || isClinicAdmin || ["dentist", "receptionist"].includes(myRole));
  }, [activeClinic, isClinicOwner, isClinicAdmin, myRole]);

  const canDeleteAppointments = useMemo(() => {
    return !!activeClinic && (isClinicOwner || isClinicAdmin || myRole === "dentist");
  }, [activeClinic, isClinicOwner, isClinicAdmin, myRole]);

  const [appointments, setAppointments] = useState([]);
  const [patients, setPatients] = useState([]);
  const [dentists, setDentists] = useState([]);
  const [clinicNameById, setClinicNameById] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [mode, setMode] = useState("create");
  const [editingAppt, setEditingAppt] = useState(null);

  const [formPatientId, setFormPatientId] = useState("");
  const [formDateTime, setFormDateTime] = useState("");
  const [formReason, setFormReason] = useState("");
  const [formDentistId, setFormDentistId] = useState("");

  const [filterStatus, setFilterStatus] = useState("todas");
  const [filterDateFrom, setFilterDateFrom] = useState(() => getTodayLocalYYYYMMDD());
  const [filterDateTo, setFilterDateTo] = useState(() => getTodayLocalYYYYMMDD());
  const [filterDentistId, setFilterDentistId] = useState("todos");
  const [filterPatientQuery, setFilterPatientQuery] = useState("");

  const [viewMode, setViewMode] = useState("list");
  const [calendarDate, setCalendarDate] = useState(() => new Date());

  const [deletingId, setDeletingId] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);

  const handleTodayFilter = () => {
    const todayStr = getTodayLocalYYYYMMDD();
    setFilterDateFrom(todayStr);
    setFilterDateTo(todayStr);
  };

  const handleClearFilters = () => {
    setFilterStatus("todas");
    setFilterDateFrom("");
    setFilterDateTo("");
    setFilterDentistId("todos");
    setFilterPatientQuery("");
  };

  useEffect(() => {
    if (!activeClinic) {
      setPatients([]);
      setDentists([]);
      setAppointments([]);
      setClinicNameById({});
      setIsLoading(false);
      return;
    }
    if (membershipLoading) return;
    fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeClinic, membershipLoading]);

  const fetchAll = async () => {
    try {
      setIsLoading(true);
      setError("");

      if (!activeClinic) {
        setPatients([]);
        setDentists([]);
        setAppointments([]);
        setClinicNameById({});
        setIsLoading(false);
        return;
      }

      const { data: linksData, error: linksError } = await supabase
        .from("patient_clinics")
        .select(
          `
          expediente,
          dentist_id,
          patient:patients (
            id,
            name,
            expediente,
            phone,
            has_allergies,
            has_conditions,
            clinic_id
          )
        `
        )
        .eq("clinic_id", activeClinic.id);
      if (linksError) throw linksError;

      const mergedPatients = (linksData || [])
        .filter((row) => row.patient)
        .map((row) => ({
          ...row.patient,
          expediente: row.expediente ?? row.patient.expediente ?? "",
          clinic_id: activeClinic.id,
        }))
        .sort((a, b) => (a.name || "").localeCompare(b.name || "", "es"));

      const linkedPatientIds = mergedPatients.map((p) => p.id);

      const { data: dentistsData, error: dentistsError } = await supabase
        .from("dentists")
        .select("id, full_name, clinic_id")
        .eq("clinic_id", activeClinic.id)
        .order("full_name", { ascending: true });
      if (dentistsError) throw dentistsError;

      const { data: apptData, error: apptError } =
        linkedPatientIds.length > 0
          ? await supabase
              .from("appointments")
              .select(
                "id, patient_id, scheduled_at, reason, status, whatsapp_reminded_at, dentist_id, clinic_id"
              )
              .in("patient_id", linkedPatientIds)
              .order("scheduled_at", { ascending: true })
          : { data: [], error: null };
      if (apptError) throw apptError;

      const clinicIds = Array.from(
        new Set(
          [activeClinic.id, ...(apptData || []).map((a) => a.clinic_id)].filter(Boolean)
        )
      );
      if (clinicIds.length > 0) {
        const { data: clinicsData } = await supabase
          .from("clinics")
          .select("id, name")
          .in("id", clinicIds);
        const map = {};
        (clinicsData || []).forEach((c) => {
          map[c.id] = c.name;
        });
        setClinicNameById(map);
      }

      setPatients(mergedPatients);
      setDentists(dentistsData || []);
      setAppointments(apptData || []);
    } catch (err) {
      console.error("Error cargando agenda:", err);
      setError(err?.message || "Error al cargar la agenda. Intenta de nuevo.");
    } finally {
      setIsLoading(false);
    }
  };

  const openCreateModal = () => {
    if (!activeClinic) return alert("Primero selecciona una clínica en la sección Clínica.");
    if (!canWriteAppointments) return alert("No tienes permiso para crear/editar citas.");

    setMode("create");
    setEditingAppt(null);
    setFormPatientId("");
    setFormReason("");

    if (dentists.length === 1) setFormDentistId(dentists[0].id);
    else setFormDentistId("");

    setFormDateTime("");
    setIsModalOpen(true);
  };

  const openCreateAt = (dateObj) => {
    if (!activeClinic) return alert("Primero selecciona una clínica en la sección Clínica.");
    if (!canWriteAppointments) return;

    setMode("create");
    setEditingAppt(null);
    setFormPatientId("");
    setFormReason("");

    if (dentists.length === 1) setFormDentistId(dentists[0].id);
    else setFormDentistId("");

    setFormDateTime(fromLocalDateToInputValue(dateObj));
    setIsModalOpen(true);
  };

  const openEditModal = (appt) => {
    if (!canWriteAppointments) return alert("No tienes permiso para editar citas.");

    setMode("edit");
    setEditingAppt(appt);
    setFormPatientId(appt.patient_id);
    setFormDateTime(toDateTimeLocalValue(appt.scheduled_at));
    setFormReason(appt.reason || "");
    setFormDentistId(appt.dentist_id || "");
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (isSavingAppointment) return;
    setIsModalOpen(false);
  };

  const handleSubmitAppointment = async (e) => {
    e.preventDefault();

    await runAppointmentLock(async () => {
      if (!activeClinic) return alert("Selecciona una clínica antes de guardar la cita.");
      if (!canWriteAppointments) return alert("No tienes permiso para crear/editar citas.");
      if (!formPatientId || !formDateTime) return alert("Selecciona un paciente y una fecha/hora.");

      const scheduledAtISO = fromDateTimeLocalToISO(formDateTime);
      if (!scheduledAtISO) return alert("Fecha/hora inválida.");

      const basePayload = {
        patient_id: formPatientId,
        scheduled_at: scheduledAtISO,
        reason: formReason || null,
        dentist_id: formDentistId || null,
        clinic_id: activeClinic.id,
      };

      try {
        setError("");

        if (mode === "create") {
          const payload = { ...basePayload, status: "Programada" };
          const { error } = await supabase.from("appointments").insert([payload]);
          if (error) throw error;
        } else if (mode === "edit" && editingAppt) {
          const { error } = await supabase
            .from("appointments")
            .update(basePayload)
            .eq("id", editingAppt.id);
          if (error) throw error;
        }

        setIsModalOpen(false);
        await fetchAll();
      } catch (err) {
        console.error(err);
        const msg =
          err?.code === "42501" || /permission|denied|forbidden|rls/i.test(err?.message || "")
            ? "No tienes permiso para guardar citas en esta clínica."
            : err?.message || "Error al guardar la cita.";
        alert(msg);
        setError(msg);
      }
    });
  };

  const handleStatusChange = async (appointmentId, newStatus) => {
    if (!canWriteAppointments) return;

    try {
      setUpdatingId(appointmentId);
      setError("");

      const { data, error } = await supabase
        .from("appointments")
        .update({ status: newStatus })
        .eq("id", appointmentId)
        .select("id");

      if (error) {
        const msg =
          error?.code === "42501" || /permission|denied|forbidden|rls/i.test(error.message || "")
            ? "No tienes permiso para cambiar el estado."
            : error.message;
        setError(msg);
        await fetchAll();
        return;
      }

      const updatedCount = Array.isArray(data) ? data.length : 0;
      await fetchAll();

      if (updatedCount === 0) setError("No se pudo cambiar el estado (sin permisos o registro no accesible).");
    } catch (err) {
      console.error(err);
      setError(err?.message || "Error al actualizar el estado.");
      await fetchAll();
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteAppointment = async (appt) => {
    if (!canDeleteAppointments) {
      alert("No tienes permiso para eliminar citas. Solo Admin/Owner o Dentista.");
      return;
    }

    const confirmDelete = window.confirm(
      `¿Seguro que deseas eliminar la cita de "${appt.patientName}" del ${formatDateTime(appt.scheduled_at)}?`
    );
    if (!confirmDelete) return;

    try {
      setDeletingId(appt.id);
      setError("");

      const { data, error } = await supabase.from("appointments").delete().eq("id", appt.id).select("id");

      if (error) {
        const msg =
          error?.code === "42501" || /permission|denied|forbidden|rls/i.test(error.message || "")
            ? "No tienes permiso para eliminar citas."
            : error.message;
        setError(msg);
        await fetchAll();
        return;
      }

      const deletedCount = Array.isArray(data) ? data.length : 0;
      await fetchAll();

      if (deletedCount === 0) setError("No se pudo eliminar la cita (sin permisos o registro no accesible).");
    } catch (err) {
      console.error(err);
      setError(err?.message || "Error al eliminar la cita.");
      await fetchAll();
    } finally {
      setDeletingId(null);
    }
  };

  const handleWhatsappReminder = async (appt) => {
    if (!canWriteAppointments) return;
    if (appt.status !== "Programada") return;
    if (!isWithinNextHours(appt.scheduled_at, 48)) return;

    const patient = patients.find((p) => p.id === appt.patient_id);
    if (!patient) return alert("No se encontró información del paciente.");

    const waPhone = normalizePhoneForWhatsApp(patient.phone || "");
    if (!waPhone) return alert("Este paciente no tiene un teléfono válido registrado para WhatsApp.");

    const clinicName = activeClinic?.name || "el consultorio";
    const dateText = formatDateTime(appt.scheduled_at);
    const name = patient.name || "paciente";

    const message = `Hola ${name}, te recordamos tu cita el ${dateText} en ${clinicName}. Por favor responde este mensaje para confirmar tu asistencia.`;

    const url = `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, "_blank");

    const nowIso = new Date().toISOString();

    try {
      const { data, error } = await supabase
        .from("appointments")
        .update({ whatsapp_reminded_at: nowIso })
        .eq("id", appt.id)
        .select("id");

      if (error) throw error;

      const updatedCount = Array.isArray(data) ? data.length : 0;
      await fetchAll();

      if (updatedCount === 0) {
        setError("Se abrió WhatsApp, pero no se pudo marcar el recordatorio (sin permisos).");
      }
    } catch (err) {
      console.error("Error marcando recordatorio:", err);
      setError("El mensaje se abrió, pero no se pudo marcar el recordatorio en la agenda.");
    }
  };

  const appointmentsWithInfo = useMemo(() => {
    return (appointments || []).map((appt) => {
      const patient = patients.find((p) => p.id === appt.patient_id);
      const dentist = dentists.find((d) => d.id === appt.dentist_id);
      return {
        ...appt,
        status: appt.status || "Programada",
        patientName: patient?.name || "Paciente sin nombre",
        patientExpediente: patient?.expediente || "",
        phone: patient?.phone || "",
        hasAllergies: !!patient?.has_allergies,
        hasConditions: !!patient?.has_conditions,
        clinicName: appt.clinic_id ? clinicNameById[appt.clinic_id] || null : null,
        dentistName: dentist?.full_name || null,
      };
    });
  }, [appointments, patients, dentists, clinicNameById]);

  const filteredAppointments = useMemo(() => {
    const term = normalizeText(filterPatientQuery.trim());

    return appointmentsWithInfo.filter((appt) => {
      if (filterStatus !== "todas" && appt.status !== filterStatus) return false;
      if (filterDentistId !== "todos" && appt.dentist_id !== filterDentistId) return false;

      const apptDate = getLocalYYYYMMDD(appt.scheduled_at);
      if (filterDateFrom && apptDate < filterDateFrom) return false;
      if (filterDateTo && apptDate > filterDateTo) return false;

      if (term) {
        const nameMatch = normalizeText(appt.patientName).includes(term);
        const expMatch = normalizeText(appt.patientExpediente).includes(term);
        if (!nameMatch && !expMatch) return false;
      }

      return true;
    });
  }, [appointmentsWithInfo, filterStatus, filterDentistId, filterDateFrom, filterDateTo, filterPatientQuery]);

  const canCreateAppointment = !!activeClinic && canWriteAppointments;

  return (
    <div className="p-3 sm:p-6 md:p-8 min-w-0">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 mb-1">Agenda</h1>
          <p className="text-sm text-slate-500 break-words">
            Citas por fecha y hora. Puedes crear, actualizar, eliminar y enviar recordatorios (según tu rol).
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
              Selecciona una clínica en <span className="font-semibold">Clínica</span> para ver y crear citas.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between md:justify-end gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium overflow-hidden">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`whitespace-nowrap px-3 py-2 ${
                viewMode === "list" ? "bg-white text-emerald-700 font-semibold" : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              Lista
            </button>
            <button
              type="button"
              onClick={() => setViewMode("day")}
              className={`whitespace-nowrap px-3 py-2 border-l border-slate-200 ${
                viewMode === "day" ? "bg-white text-emerald-700 font-semibold" : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              Día
            </button>
            <button
              type="button"
              onClick={() => setViewMode("week")}
              className={`whitespace-nowrap px-3 py-2 border-l border-slate-200 ${
                viewMode === "week" ? "bg-white text-emerald-700 font-semibold" : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              Semana
            </button>
          </div>

          <button
            onClick={openCreateModal}
            disabled={!canCreateAppointment}
            className={`whitespace-nowrap shrink-0 inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs sm:text-sm font-medium shadow-sm transition ${
              canCreateAppointment ? "bg-emerald-500 text-white hover:bg-emerald-600" : "bg-slate-200 text-slate-500 cursor-not-allowed"
            }`}
            title={!activeClinic ? "Selecciona clínica" : !canWriteAppointments ? "Tu rol solo puede ver" : "Nueva cita"}
          >
            + Nueva cita
          </button>
        </div>
      </div>

      {!activeClinic ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
          Ve a <span className="font-medium">Clínica</span>, crea o selecciona una clínica y vuelve aquí.
        </div>
      ) : membershipLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Verificando permisos…
        </div>
      ) : (
        <>
          {!canWriteAppointments && (
            <div className="mb-4 bg-slate-50 text-slate-700 border border-slate-200 rounded-2xl p-4 text-sm">
              Tu rol puede <span className="font-medium">visualizar</span> la agenda, pero no crear/editar/cambiar estado/enviar WhatsApp.
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 mb-4 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-3">
              <button
                type="button"
                onClick={handleTodayFilter}
                className="whitespace-nowrap px-3 py-2 text-xs font-medium rounded-xl border border-emerald-500 text-emerald-600 hover:bg-emerald-50 transition self-start sm:self-auto"
              >
                Hoy
              </button>

              <div className="flex flex-col flex-1 min-w-[180px]">
                <label className="text-[11px] font-medium text-slate-500 mb-1">
                  Paciente (nombre o exp.)
                </label>
                <input
                  type="text"
                  value={filterPatientQuery}
                  onChange={(e) => setFilterPatientQuery(e.target.value)}
                  placeholder="Ej. Andrea o 0003..."
                  className="border border-slate-300 rounded-xl px-3 py-2 text-xs w-full focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 sm:flex gap-3">
                <div className="flex flex-col">
                  <label className="text-[11px] font-medium text-slate-500 mb-1">Desde</label>
                  <input
                    type="date"
                    value={filterDateFrom}
                    onChange={(e) => setFilterDateFrom(e.target.value)}
                    className="border border-slate-300 rounded-xl px-2.5 py-2 text-xs w-full focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex flex-col">
                  <label className="text-[11px] font-medium text-slate-500 mb-1">Hasta</label>
                  <input
                    type="date"
                    value={filterDateTo}
                    onChange={(e) => setFilterDateTo(e.target.value)}
                    className="border border-slate-300 rounded-xl px-2.5 py-2 text-xs w-full focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={handleClearFilters}
                className="whitespace-nowrap px-3 py-2 text-xs font-medium rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50 transition self-start sm:self-auto"
              >
                Borrar filtros
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:flex md:flex-wrap md:items-center gap-3 pt-1 border-t border-slate-100">
              <div className="flex items-center justify-between sm:justify-start gap-2">
                <span className="text-xs sm:text-sm text-slate-600">Estado:</span>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="text-xs sm:text-sm border border-slate-200 rounded-xl px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="todas">Todos</option>
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between sm:justify-start gap-2">
                <span className="text-xs sm:text-sm text-slate-600">Odontólogo:</span>
                <select
                  value={filterDentistId}
                  onChange={(e) => setFilterDentistId(e.target.value)}
                  className="text-xs sm:text-sm border border-slate-200 rounded-xl px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="todos">Todos</option>
                  {dentists.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name}
                    </option>
                  ))}
                </select>
              </div>

              {isLoading && <span className="text-xs text-slate-400">Cargando citas...</span>}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
            {error && (
              <div className="px-4 py-3 bg-red-50 text-red-700 text-sm border-b border-red-100 break-words">
                {error}
              </div>
            )}

            {viewMode === "list" && (
              <>
                {filteredAppointments.length === 0 && !isLoading ? (
                  <div className="px-6 py-10 text-center text-slate-500 text-sm">Aún no hay citas para mostrar.</div>
                ) : (
                  <div className="p-3 sm:p-0 sm:divide-y sm:divide-slate-100 space-y-3 sm:space-y-0 bg-slate-50/50 sm:bg-white">
                    {isLoading ? (
                      <div className="p-6 text-sm text-slate-500">Cargando citas...</div>
                    ) : (
                      filteredAppointments.map((appt) => {
                        const isDeleting = deletingId === appt.id;
                        const isUpdating = updatingId === appt.id;

                        const canShowReminder =
                          canWriteAppointments &&
                          appt.status === "Programada" &&
                          isWithinNextHours(appt.scheduled_at, 48);

                        return (
                          <div
                            key={appt.id}
                            className="bg-white rounded-2xl sm:rounded-none border border-slate-200/80 sm:border-0 p-4 sm:px-6 sm:py-4 flex flex-col lg:flex-row lg:items-center gap-3 min-w-0"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span className="font-semibold text-slate-900 break-words">{appt.patientName}</span>

                                {appt.patientExpediente && (
                                  <span className="whitespace-nowrap text-[11px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                                    Exp. {appt.patientExpediente}
                                  </span>
                                )}

                                <span className="whitespace-nowrap text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                  {formatDateTime(appt.scheduled_at)}
                                </span>

                                {appt.clinicName && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 break-words">
                                    {appt.clinicName}
                                  </span>
                                )}

                                {appt.dentistName && (
                                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 break-words">
                                    🦷 {appt.dentistName}
                                  </span>
                                )}

                                {appt.hasAllergies && (
                                  <span className="whitespace-nowrap inline-flex items-center text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                    ⚠ Tiene alergias
                                  </span>
                                )}

                                {appt.hasConditions && (
                                  <span className="whitespace-nowrap inline-flex items-center text-[11px] px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                    ⚠ Tiene enfermedades
                                  </span>
                                )}
                              </div>

                              {appt.reason && <p className="text-sm text-slate-500 break-words">{appt.reason}</p>}
                            </div>

                            <div className="flex flex-col sm:flex-row sm:items-center lg:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                              <div className="flex items-center justify-between sm:justify-start gap-2">
                                <div className="text-xs text-slate-500">Estado:</div>
                                <select
                                  value={appt.status || "Programada"}
                                  onChange={(e) => handleStatusChange(appt.id, e.target.value)}
                                  disabled={!canWriteAppointments || isUpdating || isDeleting}
                                  className="text-xs sm:text-sm border border-slate-200 rounded-xl px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60"
                                >
                                  {STATUS_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                {canShowReminder &&
                                  (appt.whatsapp_reminded_at ? (
                                    <span className="whitespace-nowrap text-[11px] px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      ✅ Recordatorio enviado
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isDeleting || isUpdating}
                                      onClick={() => handleWhatsappReminder(appt)}
                                      className="whitespace-nowrap text-xs px-3 py-1.5 rounded-xl border border-emerald-500 text-emerald-600 hover:bg-emerald-50 disabled:opacity-60"
                                    >
                                      Recordatorio WhatsApp
                                    </button>
                                  ))}

                                <button
                                  type="button"
                                  onClick={() => openEditModal(appt)}
                                  disabled={!canWriteAppointments || isDeleting || isUpdating}
                                  className="whitespace-nowrap text-xs px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                                >
                                  Editar
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteAppointment(appt)}
                                  disabled={!canDeleteAppointments || isDeleting || isUpdating}
                                  className="whitespace-nowrap text-xs px-3 py-1.5 rounded-xl border border-red-400 text-red-500 hover:bg-red-50 disabled:opacity-60"
                                >
                                  {isDeleting ? "Eliminando…" : "Eliminar"}
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </>
            )}

            {viewMode === "day" && (
              <DayCalendar
                date={calendarDate}
                appointments={filteredAppointments}
                isLoading={isLoading}
                onPrev={() => setCalendarDate((prev) => addDays(prev, -1))}
                onNext={() => setCalendarDate((prev) => addDays(prev, 1))}
                onToday={() => setCalendarDate(new Date())}
                onSlotClick={openCreateAt}
                onWhatsappReminder={handleWhatsappReminder}
                canWrite={canWriteAppointments}
              />
            )}

            {viewMode === "week" && (
              <WeekCalendar
                date={calendarDate}
                appointments={filteredAppointments}
                isLoading={isLoading}
                onPrev={() => setCalendarDate((prev) => addDays(prev, -7))}
                onNext={() => setCalendarDate((prev) => addDays(prev, 7))}
                onToday={() => setCalendarDate(new Date())}
                onDayEmptyClick={openCreateAt}
                canWrite={canWriteAppointments}
              />
            )}
          </div>

          {isModalOpen && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-3 sm:p-4">
              <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-5 sm:p-6 max-h-[90vh] overflow-y-auto">
                <h2 className="text-xl font-semibold text-slate-900 mb-4">
                  {mode === "create" ? "Nueva cita" : "Editar cita"}
                </h2>

                {!canWriteAppointments ? (
                  <>
                    <p className="text-sm text-slate-600">Tu rol no tiene permiso para crear/editar citas.</p>
                    <div className="flex justify-end pt-4">
                      <button
                        type="button"
                        onClick={closeModal}
                        className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                      >
                        Cerrar
                      </button>
                    </div>
                  </>
                ) : (
                  <form onSubmit={handleSubmitAppointment} className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Paciente *</label>
                      <PatientSearchSelect
                        patients={patients}
                        value={formPatientId}
                        onChange={(id) => setFormPatientId(id)}
                        placeholder="Escribe el nombre o expediente del paciente…"
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Odontólogo</label>
                      <select
                        value={formDentistId}
                        onChange={(e) => setFormDentistId(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        <option value="">Sin asignar</option>
                        {dentists.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.full_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Fecha y hora *</label>
                      <input
                        type="datetime-local"
                        value={formDateTime}
                        onChange={(e) => setFormDateTime(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Motivo de la cita</label>
                      <textarea
                        value={formReason}
                        onChange={(e) => setFormReason(e.target.value)}
                        rows={3}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        placeholder="Ej. Revisión de brackets, control de tratamiento, etc."
                      />
                    </div>

                    <div className="flex justify-end gap-3 pt-2">
                      <button
                        type="button"
                        disabled={isSavingAppointment}
                        onClick={closeModal}
                        className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingAppointment}
                        className="px-4 py-2 text-sm rounded-lg bg-emerald-500 text-white font-medium hover:bg-emerald-600 disabled:opacity-50"
                      >
                        {isSavingAppointment
                          ? "Guardando..."
                          : mode === "create"
                          ? "Guardar cita"
                          : "Guardar cambios"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}