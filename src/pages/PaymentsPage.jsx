// src/pages/PaymentsPage.jsx
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useClinic } from "../context/ClinicContext";
import PatientSearchSelect from "../components/PatientSearchSelect";
import { useSubmitLock } from "../hooks/useSubmitLock";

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

function getTodayLocalYYYYMMDD() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatDDMMYYYY(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const [yyyy, mm, dd] = parts;
  if (!yyyy || !mm || !dd) return dateStr;
  return `${dd}-${mm}-${yyyy}`;
}

function toLocalDateInputValue(dateInput) {
  if (!dateInput) return "";
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function toDateTimeLocalValue(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

function getNowDateTimeLocal() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const hours = String(now.getHours()).padStart(2, "0");
  const minutes = String(now.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function isWithinRange(paidAt, startDate, endDate) {
  if (!startDate && !endDate) return true;
  if (!paidAt) return false;

  const paymentDayStr = toLocalDateInputValue(paidAt);
  if (!paymentDayStr) return false;

  if (startDate && paymentDayStr < startDate) return false;
  if (endDate && paymentDayStr > endDate) return false;

  return true;
}

function normalizeText(str) {
  return (str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const METHOD_OPTIONS = ["Efectivo", "Tarjeta", "Transferencia", "Depósito", "Otro"];

export default function PaymentsPage() {
  const {
    activeClinic,
    myRole,
    isClinicOwner,
    isClinicAdmin,
    membershipLoading,
  } = useClinic();
  const { isSubmitting: isSavingPayment, runLocked: runPaymentLock } = useSubmitLock();

  const [payments, setPayments] = useState([]);
  const [patients, setPatients] = useState([]);
  const [clinicNameById, setClinicNameById] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [deletingId, setDeletingId] = useState(null);

  const [startDate, setStartDate] = useState(() => getTodayLocalYYYYMMDD());
  const [endDate, setEndDate] = useState(() => getTodayLocalYYYYMMDD());
  const [filterPatientQuery, setFilterPatientQuery] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [mode, setMode] = useState("create");
  const [editingPayment, setEditingPayment] = useState(null);

  const [formPatientId, setFormPatientId] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formMethod, setFormMethod] = useState("Efectivo");
  const [formPaidAt, setFormPaidAt] = useState(getNowDateTimeLocal);
  const [formNotes, setFormNotes] = useState("");

  const canWritePayments = useMemo(() => {
    return (
      !!activeClinic &&
      (isClinicOwner ||
        isClinicAdmin ||
        ["dentist", "receptionist"].includes(myRole))
    );
  }, [activeClinic, isClinicOwner, isClinicAdmin, myRole]);

  const canDeletePayments = useMemo(() => {
    return !!activeClinic && (isClinicOwner || isClinicAdmin);
  }, [activeClinic, isClinicOwner, isClinicAdmin]);

  const canViewPayments = useMemo(() => {
    return !!activeClinic;
  }, [activeClinic]);

  useEffect(() => {
    if (!activeClinic) {
      setPayments([]);
      setPatients([]);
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
      if (!activeClinic) return;
      setIsLoading(true);
      setError("");

      const { data: linksData, error: linksError } = await supabase
        .from("patient_clinics")
        .select(
          `
          expediente,
          patient:patients ( id, name, expediente, clinic_id )
        `
        )
        .eq("clinic_id", activeClinic.id);

      if (linksError) throw linksError;

      const expedienteByPatientId = new Map();
      const mergedPatients = (linksData || [])
        .filter((row) => row.patient)
        .map((row) => {
          const exp = row.expediente ?? row.patient.expediente ?? "";
          expedienteByPatientId.set(row.patient.id, exp);
          return {
            ...row.patient,
            expediente: exp,
            clinic_id: activeClinic.id,
          };
        })
        .sort((a, b) => (a.name || "").localeCompare(b.name || "", "es"));

      const linkedPatientIds = mergedPatients.map((p) => p.id);

      const { data: paymentsData, error: paymentsError } =
        linkedPatientIds.length > 0
          ? await supabase
              .from("payments")
              .select(
                `
                id,
                patient_id,
                amount,
                method,
                paid_at,
                notes,
                created_at,
                clinic_id,
                patient:patients ( id, name, expediente, clinic_id )
              `
              )
              .in("patient_id", linkedPatientIds)
              .order("paid_at", { ascending: false })
          : { data: [], error: null };

      if (paymentsError) throw paymentsError;

      const clinicIds = Array.from(
        new Set(
          [
            activeClinic.id,
            ...(paymentsData || []).map((pay) => pay.clinic_id),
          ].filter(Boolean)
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

      const normalizedPayments = (paymentsData || []).map((pay) => ({
        ...pay,
        patient: pay.patient
          ? {
              ...pay.patient,
              expediente:
                expedienteByPatientId.get(pay.patient_id) ??
                pay.patient.expediente ??
                "",
            }
          : null,
      }));

      setPatients(mergedPatients);
      setPayments(normalizedPayments);
    } catch (err) {
      console.error("Error cargando pagos:", err);
      const msg =
        err?.message ||
        "Error al cargar los pagos. Revisa la consola para más detalles.";
      setError(msg);
      alert("Error al cargar los pagos: " + msg);
    } finally {
      setIsLoading(false);
    }
  };

  const openCreateModal = () => {
    if (!activeClinic) {
      alert("Primero selecciona una clínica en la sección Clínica.");
      return;
    }

    if (!canWritePayments) {
      alert("No tienes permiso para registrar pagos. Solo Admin/Owner, Dentista y Recepción pueden crear/editar.");
      return;
    }

    setError("");
    setMode("create");
    setEditingPayment(null);
    setFormPatientId("");
    setFormAmount("");
    setFormMethod("Efectivo");
    setFormPaidAt(getNowDateTimeLocal());
    setFormNotes("");
    setIsModalOpen(true);
  };

  const openEditModal = (payment) => {
    if (!canWritePayments) {
      alert("No tienes permiso para editar pagos. Solo Admin/Owner, Dentista y Recepción pueden crear/editar.");
      return;
    }

    setError("");
    setMode("edit");
    setEditingPayment(payment);
    setFormPatientId(payment.patient_id);
    setFormAmount(String(payment.amount || ""));
    setFormMethod(payment.method || "Efectivo");
    setFormPaidAt(toDateTimeLocalValue(payment.paid_at));
    setFormNotes(payment.notes || "");
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (isSavingPayment) return;
    setIsModalOpen(false);
  };

  const handleSubmitPayment = async (e) => {
    e.preventDefault();

    await runPaymentLock(async () => {
      if (!activeClinic) {
        alert("Selecciona una clínica antes de guardar pagos.");
        return;
      }

      if (!canWritePayments) {
        alert("No tienes permiso para guardar pagos.");
        return;
      }

      if (!formPatientId) {
        alert("Selecciona un paciente.");
        return;
      }
      if (!formAmount || Number(formAmount) <= 0) {
        alert("Ingresa un monto válido.");
        return;
      }
      if (!formPaidAt) {
        alert("Selecciona una fecha y hora de pago.");
        return;
      }

      const paidAtDate = new Date(formPaidAt);
      if (Number.isNaN(paidAtDate.getTime())) {
        alert("Fecha y hora de pago inválida.");
        return;
      }

      const payload = {
        patient_id: formPatientId,
        amount: Number(formAmount),
        method: formMethod || "Otro",
        paid_at: paidAtDate.toISOString(),
        notes: formNotes || null,
        clinic_id: activeClinic.id,
      };

      try {
        setError("");

        if (mode === "create") {
          const { error } = await supabase.from("payments").insert([payload]);
          if (error) throw error;
        } else if (mode === "edit" && editingPayment) {
          const { error } = await supabase
            .from("payments")
            .update(payload)
            .eq("id", editingPayment.id);
          if (error) throw error;
        }

        setIsModalOpen(false);
        await fetchAll();
      } catch (err) {
        console.error(
          `Error al ${mode === "create" ? "crear" : "actualizar"} el pago:`,
          err
        );

        const msg =
          err?.code === "42501" || /permission|denied|forbidden|rls/i.test(err?.message || "")
            ? "No tienes permiso para realizar esta acción en pagos."
            : err?.message || "Error al guardar el pago.";

        setError(msg);
        alert(
          `Error al ${mode === "create" ? "crear" : "actualizar"} el pago: ${msg}`
        );
      }
    });
  };

  const handleDeletePayment = async (payment) => {
    if (!canDeletePayments) {
      alert("No tienes permiso para borrar pagos. Solo Admin y Propietario pueden eliminar.");
      return;
    }

    const confirmDelete = window.confirm(
      `¿Seguro que deseas eliminar el pago de $${Number(payment.amount).toFixed(
        2
      )} de "${payment.patient?.name || "Paciente"}"?`
    );
    if (!confirmDelete) return;

    try {
      setError("");
      setDeletingId(payment.id);

      const { data, error } = await supabase
        .from("payments")
        .delete()
        .eq("id", payment.id)
        .select("id");

      if (error) {
        const msg =
          error.code === "42501" ||
          /permission|denied|forbidden|rls/i.test(error.message)
            ? "No tienes permiso para borrar pagos. Solo Admin y Propietario pueden eliminar."
            : error.message;

        setError(msg);
        await fetchAll();
        return;
      }

      const deletedCount = Array.isArray(data) ? data.length : 0;

      await fetchAll();

      if (deletedCount === 0) {
        setError(
          "No se pudo eliminar el pago (sin permisos o registro no accesible). Solo Admin y Propietario pueden eliminar."
        );
      }
    } catch (err) {
      console.error("Error al eliminar el pago:", err);
      setError(err?.message || "Error al eliminar el pago.");
      await fetchAll();
    } finally {
      setDeletingId(null);
    }
  };

  const handleTodayFilter = () => {
    const todayStr = getTodayLocalYYYYMMDD();
    setStartDate(todayStr);
    setEndDate(todayStr);
  };

  const filteredPayments = payments.filter((p) => {
    if (!isWithinRange(p.paid_at, startDate, endDate)) return false;

    const term = normalizeText(filterPatientQuery.trim());
    if (!term) return true;

    const nameMatch = normalizeText(p.patient?.name).includes(term);
    const expMatch = normalizeText(p.patient?.expediente).includes(term);
    return nameMatch || expMatch;
  });

  const totalAmount = filteredPayments.reduce(
    (sum, p) => sum + Number(p.amount || 0),
    0
  );

  const lastPayment =
    filteredPayments.length > 0
      ? filteredPayments
          .slice()
          .sort(
            (a, b) =>
              new Date(b.paid_at).getTime() - new Date(a.paid_at).getTime()
          )[0]
      : null;

  return (
    <div className="p-3 sm:p-6 md:p-8 min-w-0">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 mb-1">Pagos</h1>
          <p className="text-sm text-slate-500 break-words">
            Registra los pagos de tus pacientes y consulta el historial por rango de fechas.
          </p>

          {activeClinic ? (
            <p className="mt-2 text-xs text-slate-600 break-words">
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
          ) : (
            <p className="mt-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 inline-block px-3 py-1 rounded-full">
              Selecciona una clínica en la sección{" "}
              <span className="font-semibold">Clínica</span> para registrar y ver pagos.
            </p>
          )}
        </div>

        <button
          onClick={openCreateModal}
          disabled={!activeClinic || !canWritePayments}
          className={`whitespace-nowrap shrink-0 inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium shadow-sm transition self-start md:self-auto ${
            activeClinic && canWritePayments
              ? "bg-emerald-500 text-white hover:bg-emerald-600"
              : "bg-slate-200 text-slate-500 cursor-not-allowed"
          }`}
          title={
            !activeClinic
              ? "Selecciona una clínica"
              : !canWritePayments
              ? "Tu rol solo puede visualizar pagos"
              : "Registrar pago"
          }
        >
          + Registrar pago
        </button>
      </div>

      {!activeClinic ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
          Ve a la sección <span className="font-medium">Clínica</span>, crea o selecciona una clínica y después vuelve aquí.
        </div>
      ) : membershipLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Verificando permisos…
        </div>
      ) : !canViewPayments ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No tienes acceso a ver pagos en esta clínica.
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 sm:p-4 mb-6">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-3 sm:gap-4 flex-1">
                <button
                  type="button"
                  onClick={handleTodayFilter}
                  className="whitespace-nowrap px-3 py-2 text-xs font-medium rounded-xl border border-emerald-500 text-emerald-600 hover:bg-emerald-50 transition self-start sm:self-auto"
                >
                  Hoy
                </button>

                <div className="min-w-0 sm:min-w-[220px] flex-1">
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Buscar paciente (nombre o expediente)
                  </label>
                  <input
                    type="text"
                    value={filterPatientQuery}
                    onChange={(e) => setFilterPatientQuery(e.target.value)}
                    placeholder="Ej. Andrea o 0003..."
                    className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 sm:flex gap-3 sm:gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Desde
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-2.5 sm:px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Hasta
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-2.5 sm:px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                {(startDate || endDate) && (
                  <span className="text-xs text-slate-500 break-words">
                    Mostrando pagos entre{" "}
                    <strong>{startDate ? formatDDMMYYYY(startDate) : "…"}</strong> y{" "}
                    <strong>{endDate ? formatDDMMYYYY(endDate) : "…"}</strong>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setStartDate("");
                    setEndDate("");
                    setFilterPatientQuery("");
                  }}
                  className="whitespace-nowrap shrink-0 text-xs px-3 py-2 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50"
                >
                  Limpiar filtro
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm min-w-0">
              <div className="text-xs font-medium text-slate-500 mb-1">
                TOTAL COBRADO
              </div>
              <div className="text-2xl font-semibold text-slate-900 break-words">
                ${totalAmount.toFixed(2)}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Suma de todos los pagos del filtro seleccionado.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm min-w-0">
              <div className="text-xs font-medium text-slate-500 mb-1">
                PAGOS REALIZADOS
              </div>
              <div className="text-2xl font-semibold text-slate-900">
                {filteredPayments.length}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Número de pagos registrados con el filtro actual.
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm min-w-0">
              <div className="text-xs font-medium text-slate-500 mb-1">
                ÚLTIMO PAGO
              </div>
              {lastPayment ? (
                <>
                  <div className="text-sm font-semibold text-slate-900 break-words">
                    {lastPayment.patient?.name || "Paciente"}{" "}
                    <span className="text-xs font-medium text-slate-500">
                      · ${Number(lastPayment.amount).toFixed(2)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {formatDateTime(lastPayment.paid_at)}
                  </div>
                </>
              ) : (
                <div className="text-sm text-slate-400">Sin registros</div>
              )}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">
                Historial de pagos
              </h2>
              {isLoading && (
                <span className="text-xs text-slate-400">Cargando pagos…</span>
              )}
            </div>

            {error && (
              <div className="px-4 py-3 bg-red-50 text-red-700 text-sm border-b border-red-100 break-words">
                {error}
              </div>
            )}

            {!canWritePayments && (
              <div className="px-4 py-3 bg-slate-50 text-slate-600 text-sm border-b border-slate-100">
                Tu rol puede <span className="font-medium">visualizar</span> pagos, pero no crear/editar/eliminar.
              </div>
            )}

            {filteredPayments.length === 0 && !isLoading ? (
              <div className="px-6 py-10 text-center text-slate-500 text-sm">
                No hay pagos para mostrar con el filtro actual.
              </div>
            ) : (
              <div className="p-3 sm:p-0 sm:divide-y sm:divide-slate-100 space-y-3 sm:space-y-0 bg-slate-50/50 sm:bg-white">
                {filteredPayments.map((p) => {
                  const isDeleting = deletingId === p.id;
                  const clinicLabel = p.clinic_id ? clinicNameById[p.clinic_id] : null;

                  return (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl sm:rounded-none border border-slate-200/80 sm:border-0 p-4 sm:px-6 sm:py-3.5 flex flex-col md:flex-row md:items-center gap-2.5 min-w-0"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 break-words">
                            {p.patient?.name || "Paciente"}
                          </span>
                          {p.patient?.expediente && (
                            <span className="whitespace-nowrap text-[11px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                              Exp. {p.patient.expediente}
                            </span>
                          )}
                          {clinicLabel && (
                            <span className="whitespace-nowrap text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                              {clinicLabel}
                            </span>
                          )}
                          <span className="whitespace-nowrap text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {formatDateTime(p.paid_at)}
                          </span>
                          <span className="whitespace-nowrap text-xs px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 font-medium">
                            ${Number(p.amount).toFixed(2)} · {p.method || "—"}
                          </span>
                        </div>
                        {p.notes && (
                          <div className="text-xs text-slate-500 mt-1 break-words">
                            {p.notes}
                          </div>
                        )}
                      </div>

                      {canWritePayments ? (
                        <div className="flex items-center gap-2 justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            disabled={isDeleting || isSavingPayment}
                            className="whitespace-nowrap shrink-0 text-xs px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            Editar
                          </button>

                          {canDeletePayments && (
                            <button
                              type="button"
                              onClick={() => handleDeletePayment(p)}
                              disabled={isDeleting || isSavingPayment}
                              className="whitespace-nowrap shrink-0 text-xs px-3 py-1.5 rounded-xl border border-red-400 text-red-500 hover:bg-red-50 disabled:opacity-60"
                            >
                              {isDeleting ? "Eliminando…" : "Eliminar"}
                            </button>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {isModalOpen && canWritePayments && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
              <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
                <h2 className="text-lg sm:text-xl font-semibold text-slate-900 mb-4">
                  {mode === "create" ? "Registrar pago" : "Editar pago"}
                </h2>

                <form onSubmit={handleSubmitPayment} className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Paciente *
                    </label>
                    <PatientSearchSelect
                      patients={patients}
                      value={formPatientId}
                      onChange={(id) => setFormPatientId(id)}
                      placeholder="Escribe el nombre o expediente del paciente…"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Monto *
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={formAmount}
                        onChange={(e) => setFormAmount(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">
                        Método de pago *
                      </label>
                      <select
                        value={formMethod}
                        onChange={(e) => setFormMethod(e.target.value)}
                        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {METHOD_OPTIONS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Fecha y hora de pago *
                    </label>
                    <input
                      type="datetime-local"
                      value={formPaidAt}
                      onChange={(e) => setFormPaidAt(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">
                      Notas
                    </label>
                    <textarea
                      rows={3}
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      placeholder="Ej. Abono de ortodoncia, pago completo de tratamiento, etc."
                    />
                  </div>

                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      disabled={isSavingPayment}
                      onClick={closeModal}
                      className="whitespace-nowrap px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingPayment}
                      className="whitespace-nowrap px-4 py-2 text-sm rounded-lg bg-emerald-500 text-white font-medium hover:bg-emerald-600 disabled:opacity-50"
                    >
                      {isSavingPayment
                        ? "Guardando..."
                        : mode === "create"
                        ? "Guardar pago"
                        : "Guardar cambios"}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {isModalOpen && !canWritePayments && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-3 sm:p-4">
              <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-5 sm:p-6">
                <h2 className="text-lg font-semibold text-slate-900 mb-2">
                  Sin permisos
                </h2>
                <p className="text-sm text-slate-600">
                  Tu rol solo puede visualizar pagos. Pide a un Admin/Owner que te habilite.
                </p>
                <div className="flex justify-end mt-4">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="whitespace-nowrap px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}