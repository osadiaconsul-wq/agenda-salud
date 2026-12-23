import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  MessageCircle,
  Phone,
  ShieldAlert,
  User,
} from "lucide-react";
import { supabase } from "../lib/supabaseClient";

function formatMoney(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 2,
  }).format(num);
}

function formatDateTime(value) {
  if (!value) return "Por confirmar";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("es-MX", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatDateOnly(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function cleanPhoneForWhatsApp(rawPhone) {
  if (!rawPhone) return "";
  const digits = String(rawPhone).replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `52${digits}`;
  return digits;
}

function getStatusBadgeStyle(status) {
  const normalized = String(status || "").trim().toLowerCase();
  if (normalized.includes("cancel")) {
    return "bg-rose-50 text-rose-700 border border-rose-200";
  }
  if (normalized.includes("complet") || normalized.includes("realiz") || normalized.includes("atendid")) {
    return "bg-emerald-50 text-emerald-700 border border-emerald-200";
  }
  if (normalized.includes("confirm")) {
    return "bg-sky-50 text-sky-700 border border-sky-200";
  }
  return "bg-amber-50 text-amber-800 border border-amber-200";
}

export default function PatientCarnetPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;

    async function loadCarnet() {
      setLoading(true);
      setErrorMsg("");

      if (!token) {
        if (active) {
          setErrorMsg("Enlace de carnet no válido.");
          setLoading(false);
        }
        return;
      }

      const { data: rpcData, error } = await supabase.rpc("get_patient_carnet", {
        p_token: token,
      });

      if (!active) return;

      if (error) {
        console.error("Error RPC get_patient_carnet:", error);
        setErrorMsg(
          "No se pudo consultar el carnet en este momento. Intenta de nuevo o avisa a la clínica."
        );
        setLoading(false);
        return;
      }

      if (!rpcData?.patient) {
        setErrorMsg(
          "No se encontró este carnet o el enlace ya no está disponible. Solicita un nuevo código QR en tu clínica."
        );
        setLoading(false);
        return;
      }

      setData(rpcData);
      setLoading(false);
    }

    loadCarnet();
    return () => {
      active = false;
    };
  }, [token]);

  const {
    nextAppointment,
    futureAppointments,
    pastAppointments,
    totalPaid,
    payments,
    clinicsList,
  } = useMemo(() => {
    const appointments = Array.isArray(data?.appointments) ? data.appointments : [];
    const paymentList = Array.isArray(data?.payments) ? data.payments : [];
    const linkedClinics = Array.isArray(data?.clinics) ? data.clinics : [];
    const threshold = Date.now() - 30 * 60 * 1000;

    const upcoming = appointments
      .filter((a) => {
        const status = String(a.status || "").toLowerCase();
        const isCancelled = status.includes("cancel");
        const ts = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
        return !isCancelled && ts >= threshold;
      })
      .sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at));

    const nextAppt = upcoming[0] || null;
    const futureAppts = upcoming.filter((a) => !nextAppt || a.id !== nextAppt.id);
    const pastAppts = appointments
      .filter((a) => {
        if (nextAppt && a.id === nextAppt.id) return false;
        const status = String(a.status || "").toLowerCase();
        const isCancelled = status.includes("cancel");
        const ts = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
        return isCancelled || ts < threshold;
      })
      .sort((a, b) => new Date(b.scheduled_at) - new Date(a.scheduled_at));

    const paidSum = paymentList.reduce((acc, item) => acc + Number(item.amount || 0), 0);

    return {
      nextAppointment: nextAppt,
      futureAppointments: futureAppts,
      pastAppointments: pastAppts,
      totalPaid: paidSum,
      payments: paymentList,
      clinicsList: linkedClinics,
    };
  }, [data]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 max-w-sm w-full text-center">
          <div className="w-10 h-10 border-4 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-slate-700 font-medium">Cargando carnet digital...</p>
          <p className="text-xs text-slate-400 mt-1">Consultando expediente y citas</p>
        </div>
      </div>
    );
  }

  if (errorMsg || !data?.patient) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-sm border border-rose-200 p-6 max-w-md w-full text-center">
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-slate-800">Carnet no disponible</h1>
          <p className="text-sm text-slate-600 mt-2">{errorMsg}</p>
        </div>
      </div>
    );
  }

  const { patient, clinic, dentist } = data;
  const clinicById = new Map(clinicsList.map((c) => [c.id, c]));
  if (clinic?.id && !clinicById.has(clinic.id)) {
    clinicById.set(clinic.id, clinic);
  }

  const resolveClinic = (row) =>
    (row?.clinic_id && clinicById.get(row.clinic_id)) || clinic || null;

  const resolveClinicName = (row) =>
    row?.clinic_name || resolveClinic(row)?.name || "Clínica";

  const nextClinic = nextAppointment ? resolveClinic(nextAppointment) : clinic;
  const nextClinicName = nextAppointment ? resolveClinicName(nextAppointment) : clinic?.name;
  const nextClinicWhatsApp = cleanPhoneForWhatsApp(
    nextClinic?.whatsapp || nextClinic?.phone || clinic?.whatsapp || clinic?.phone
  );
  const nextClinicPhone = nextClinic?.phone || clinic?.phone || "";

  const buildWaUrl = (targetClinic, extraContext = "") => {
    const phone = cleanPhoneForWhatsApp(
      targetClinic?.whatsapp || targetClinic?.phone || clinic?.whatsapp || clinic?.phone
    );
    if (!phone) return "";
    const clinicLabel = targetClinic?.name || "clínica";
    const text = encodeURIComponent(
      `Hola ${clinicLabel}, soy ${patient.name} (Expediente: ${
        patient.expediente || "S/N"
      }). Les escribo desde mi Carnet Digital${extraContext}.`
    );
    return `https://wa.me/${phone}?text=${text}`;
  };

  const primaryWaUrl = buildWaUrl(clinic);
  const nextApptWaUrl = nextAppointment
    ? buildWaUrl(
        nextClinic,
        ` para reagendar o confirmar mi cita del ${formatDateTime(nextAppointment.scheduled_at)}`
      )
    : "";

  return (
    <div className="min-h-screen bg-gradient-to-b from-teal-900 via-slate-900 to-slate-100 pb-10">
      <div className="max-w-md mx-auto px-4 pt-6 space-y-4">
        {/* Encabezado de Clínica y Paciente */}
        <div className="bg-white rounded-3xl shadow-lg overflow-hidden border border-slate-200/80">
          <div className="bg-teal-700 text-white px-5 py-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] uppercase tracking-wider font-semibold bg-white/15 px-2.5 py-1 rounded-full">
                Carnet Digital del Paciente
              </span>
              {patient.expediente && (
                <span className="text-xs font-mono bg-black/20 px-2.5 py-1 rounded-full">
                  Exp. {patient.expediente}
                </span>
              )}
            </div>
            <h1 className="text-xl font-bold mt-2.5 leading-tight">
              {clinic?.name || "Consultorio Dental"}
            </h1>
            {clinic?.address && (
              <p className="text-xs text-teal-100 flex items-start gap-1.5 mt-1.5">
                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{clinic.address}</span>
              </p>
            )}
            {clinicsList.length > 1 && (
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {clinicsList.map((c) => (
                  <span
                    key={c.id}
                    className="text-[10px] bg-white/15 text-white px-2 py-0.5 rounded-full"
                  >
                    {c.name}
                    {c.expediente ? ` · Exp. ${c.expediente}` : ""}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                <User className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs text-slate-400 font-medium">Paciente</p>
                <p className="text-lg font-bold text-slate-900 leading-snug">{patient.name}</p>
                {dentist?.full_name && (
                  <p className="text-xs text-slate-600 mt-0.5">
                    Odontólogo: <span className="font-semibold">{dentist.full_name}</span>
                    {dentist.cedula ? ` · Céd. ${dentist.cedula}` : ""}
                  </p>
                )}
              </div>
            </div>

            {(patient.has_allergies || patient.has_conditions) && (
              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Aviso clínico registrado: </span>
                  {[
                    patient.has_allergies ? "Alergias" : null,
                    patient.has_conditions ? "Condiciones médicas" : null,
                  ]
                    .filter(Boolean)
                    .join(" y ")}
                  . Confírmalo siempre con tu odontólogo.
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {primaryWaUrl && (
                <a
                  href={primaryWaUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 px-3 rounded-xl transition"
                >
                  <MessageCircle className="w-4 h-4" />
                  WhatsApp clínica
                </a>
              )}
              {clinic?.phone && (
                <a
                  href={`tel:${clinic.phone}`}
                  className="flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold py-2.5 px-3 rounded-xl transition"
                >
                  <Phone className="w-4 h-4" />
                  Llamar
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Próxima Cita */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-teal-600" />
              Próxima cita
            </h2>
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              {nextAppointment && (
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {nextClinicName}
                </span>
              )}
              {nextAppointment?.status && (
                <span
                  className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${getStatusBadgeStyle(
                    nextAppointment.status
                  )}`}
                >
                  {nextAppointment.status}
                </span>
              )}
            </div>
          </div>

          {nextAppointment ? (
            <div className="bg-teal-50/70 border border-teal-100 rounded-xl p-3.5 space-y-2.5">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {formatDateTime(nextAppointment.scheduled_at)}
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  Motivo:{" "}
                  <span className="font-medium">{nextAppointment.reason || "Consulta dental"}</span>
                </p>
                <p className="text-[11px] text-slate-600 mt-1">
                  Sucursal: <span className="font-semibold">{nextClinicName}</span>
                </p>
                {nextClinic?.address && (
                  <p className="text-[11px] text-slate-500 flex items-start gap-1 mt-0.5">
                    <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-slate-400" />
                    <span>{nextClinic.address}</span>
                  </p>
                )}
              </div>

              {(nextApptWaUrl || nextClinicPhone) && (
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-teal-200/70">
                  {nextApptWaUrl && (
                    <a
                      href={nextApptWaUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold py-2 px-2.5 rounded-lg transition"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp sucursal
                    </a>
                  )}
                  {nextClinicPhone && (
                    <a
                      href={`tel:${nextClinicPhone}`}
                      className="flex items-center justify-center gap-1.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 text-[11px] font-semibold py-2 px-2.5 rounded-lg transition"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      Llamar sucursal
                    </a>
                  )}
                </div>
              )}
              {!nextClinicWhatsApp && !nextClinicPhone && (
                <p className="text-[11px] text-slate-400">
                  Sin teléfono directo registrado para esta sucursal.
                </p>
              )}
            </div>
          ) : (
            <div className="bg-slate-50 rounded-xl p-3.5 text-xs text-slate-500 flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400 shrink-0" />
              <span>No tienes una próxima cita agendada por el momento.</span>
            </div>
          )}

          {/* Citas futuras adicionales */}
          {futureAppointments.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-100">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-700 mb-2">
                Otras citas programadas ({futureAppointments.length})
              </p>
              <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                {futureAppointments.map((appt) => {
                  const apptClinic = resolveClinicName(appt);
                  return (
                    <div
                      key={appt.id}
                      className="flex items-center justify-between gap-2 text-xs bg-sky-50/50 border border-sky-100 rounded-lg px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800">
                          {formatDateTime(appt.scheduled_at)}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {appt.reason || "Consulta"}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                          {apptClinic}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${getStatusBadgeStyle(
                            appt.status
                          )}`}
                        >
                          {appt.status || "Programada"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Historial de citas pasadas o canceladas */}
          {pastAppointments.length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-100">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Historial pasado o cancelado ({pastAppointments.length})
              </p>
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {pastAppointments.map((appt) => {
                  const apptClinic = resolveClinicName(appt);
                  return (
                    <div
                      key={appt.id}
                      className="flex items-center justify-between gap-2 text-xs bg-slate-50 rounded-lg px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-700">
                          {formatDateTime(appt.scheduled_at)}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {appt.reason || "Consulta"}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                          {apptClinic}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${getStatusBadgeStyle(
                            appt.status
                          )}`}
                        >
                          {appt.status || "Completada"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Pagos Realizados */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-teal-600" />
              Pagos realizados
            </h2>
            <div className="text-right">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">Total abonado</p>
              <p className="text-sm font-extrabold text-emerald-700">{formatMoney(totalPaid)}</p>
            </div>
          </div>

          {payments.length === 0 ? (
            <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-3.5">
              Aún no hay pagos registrados en tu carnet.
            </p>
          ) : (
            <div className="space-y-2">
              {payments.map((pay) => {
                const payClinic = resolveClinicName(pay);
                return (
                  <div
                    key={pay.id}
                    className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-100 rounded-xl px-3.5 py-2.5"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-xs font-semibold text-slate-800">
                            {formatDateOnly(pay.paid_at)}
                            {pay.method ? ` · ${pay.method}` : ""}
                          </p>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                            {payClinic}
                          </span>
                        </div>
                        {pay.notes && (
                          <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                            {pay.notes}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-900 shrink-0">
                      {formatMoney(pay.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <p className="text-center text-[11px] text-slate-500 pt-1">
          Tip: Abre el menú de tu navegador y toca <strong>Agregar a pantalla de inicio</strong> para
          tener este carnet siempre a la mano.
        </p>
      </div>
    </div>
  );
}