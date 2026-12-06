// src/pages/PatientsPage.jsx
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { useClinic } from "../context/ClinicContext";

// 👉 Helper para parsear "YYYY-MM-DD" como fecha local (sin recorrer un día)
function parseLocalDate(dateStr) {
  if (!dateStr) return null;

  if (typeof dateStr !== "string") {
    const d = new Date(dateStr);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const parts = dateStr.split("-");
  if (parts.length !== 3) {
    const d = new Date(dateStr);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return null;

  return new Date(y, m - 1, d);
}

function getTodayYYYYMMDD() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function validateBirthdate(dateStr) {
  if (!dateStr) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return "La fecha de nacimiento debe tener un año válido de 4 dígitos.";
  }

  const birth = parseLocalDate(dateStr);
  if (!birth) return "Fecha de nacimiento inválida.";

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (birth > today) return "La fecha de nacimiento no puede ser futura.";
  if (birth.getFullYear() < 1900) return "El año de nacimiento debe ser 1900 o posterior.";

  return null;
}

// ✅ Normaliza expediente (vacío / "Sin asignar" => null)
function normalizeExpediente(value) {
  const v = (value ?? "").toString().trim();
  if (!v) return null;
  if (v.toLowerCase() === "sin asignar") return null;
  return v;
}

// ✅ Detecta error de duplicado de expediente
function isDuplicateExpedienteError(err) {
  const msg = (err?.message || "").toLowerCase();
  return (
    err?.code === "23505" ||
    msg.includes("duplicate key value") ||
    msg.includes("patients_expediente_key") ||
    msg.includes("patients_expediente_by_clinic")
  );
}

export default function PatientsPage() {
  const navigate = useNavigate();

  const { activeClinic, myRole, isClinicAdmin, membershipLoading } = useClinic();

  const [patients, setPatients] = useState([]);
  const [dentists, setDentists] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchTerm, setSearchTerm] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [mode, setMode] = useState("create"); // "create" | "edit"
  const [editingPatient, setEditingPatient] = useState(null);

  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formSex, setFormSex] = useState("");
  const [formBirthdate, setFormBirthdate] = useState("");
  const [formExpediente, setFormExpediente] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formTags, setFormTags] = useState("");

  const [formHasAllergies, setFormHasAllergies] = useState(false);
  const [formAllergyNotes, setFormAllergyNotes] = useState("");

  const [formHasConditions, setFormHasConditions] = useState(false);
  const [formConditionNotes, setFormConditionNotes] = useState("");

  const [formDentistId, setFormDentistId] = useState("");

  const canCreatePatient = useMemo(() => {
    if (!activeClinic) return false;
    if (membershipLoading) return false;
    if (isClinicAdmin) return true;
    return myRole === "dentist" || myRole === "receptionist";
  }, [activeClinic, membershipLoading, isClinicAdmin, myRole]);

  const canEditPatient = useMemo(() => {
    if (!activeClinic) return false;
    if (membershipLoading) return false;
    if (isClinicAdmin) return true;
    return myRole === "dentist";
  }, [activeClinic, membershipLoading, isClinicAdmin, myRole]);

  useEffect(() => {
    if (!activeClinic) {
      setPatients([]);
      setDentists([]);
      setIsLoading(false);
      return;
    }
    fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeClinic]);

  const fetchAll = async () => {
    try {
      if (!activeClinic) return;
      setIsLoading(true);
      setError("");

      const { data: dentistsData, error: dentistsError } = await supabase
        .from("dentists")
        .select("id, full_name, clinic_id")
        .eq("clinic_id", activeClinic.id)
        .order("full_name", { ascending: true });

      if (dentistsError) throw dentistsError;

      const { data: patientsData, error: patientsError } = await supabase
        .from("patients")
        .select(
          `
          id,
          name,
          phone,
          notes,
          tags,
          has_allergies,
          allergy_notes,
          has_conditions,
          condition_notes,
          birthdate,
          sex,
          expediente,
          dentist_id,
          clinic_id
        `
        )
        .eq("clinic_id", activeClinic.id)
        .order("name", { ascending: true });

      if (patientsError) throw patientsError;

      const normalizedPatients = (patientsData || []).map((p) => {
        const tagsArray = (p.tags || "")
          .toString()
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);

        const birthday = p.birthdate || null;
        const allergyNotes = p.allergy_notes || "";
        const conditionNotes = p.condition_notes || "";

        return {
          ...p,
          birthday,
          allergyNotes,
          conditionNotes,
          tags: tagsArray,
        };
      });

      setDentists(dentistsData || []);
      setPatients(normalizedPatients);
    } catch (err) {
      console.error("Error cargando pacientes:", err);
      setError(err?.message || "Error al cargar los pacientes. Intenta de nuevo.");
    } finally {
      setIsLoading(false);
    }
  };

  const generateNextExpediente = async () => {
    if (!activeClinic) return String(Date.now());

    const { data, error } = await supabase
      .from("patients")
      .select("expediente, clinic_id, created_at")
      .eq("clinic_id", activeClinic.id)
      .not("expediente", "is", null)
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      console.error("Error obteniendo expedientes:", error);
      return String(Date.now());
    }

    const maxNum = (data || [])
      .map((r) => parseInt(String(r.expediente || "").trim(), 10))
      .filter((n) => Number.isFinite(n))
      .reduce((acc, n) => Math.max(acc, n), 0);

    const next = maxNum + 1;
    return String(next).padStart(4, "0");
  };

  const resetForm = () => {
    setFormName("");
    setFormPhone("");
    setFormSex("");
    setFormBirthdate("");
    setFormExpediente("");
    setFormNotes("");
    setFormTags("");
    setFormHasAllergies(false);
    setFormAllergyNotes("");
    setFormHasConditions(false);
    setFormConditionNotes("");
    setFormDentistId("");
  };

  const openCreateModal = () => {
    if (!activeClinic) {
      alert("Primero selecciona una clínica en la sección Clínica.");
      return;
    }
    if (!canCreatePatient) {
      alert("No tienes permisos para crear pacientes.");
      return;
    }
    setMode("create");
    setEditingPatient(null);
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (patient) => {
    if (!canEditPatient) {
      alert("No tienes permisos para editar pacientes.");
      return;
    }
    setMode("edit");
    setEditingPatient(patient);

    setFormName(patient.name || "");
    setFormPhone(patient.phone || "");
    setFormSex(patient.sex || "");
    setFormBirthdate(patient.birthday || "");
    setFormExpediente(patient.expediente || "");
    setFormNotes(patient.notes || "");
    setFormTags((patient.tags || []).join(", "));

    setFormHasAllergies(!!patient.has_allergies);
    setFormAllergyNotes(patient.allergyNotes || "");

    setFormHasConditions(!!patient.has_conditions);
    setFormConditionNotes(patient.conditionNotes || "");

    setFormDentistId(patient.dentist_id || "");

    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
  };

  const handleSubmitPatient = async (e) => {
    e.preventDefault();

    if (!activeClinic) {
      alert("Selecciona una clínica antes de guardar pacientes.");
      return;
    }

    if (mode === "create" && !canCreatePatient) {
      alert("No tienes permisos para crear pacientes.");
      return;
    }
    if (mode === "edit" && !canEditPatient) {
      alert("No tienes permisos para editar pacientes.");
      return;
    }

    if (!formName.trim()) {
      alert("El nombre del paciente es obligatorio.");
      return;
    }

    const birthdateError = validateBirthdate(formBirthdate);
    if (birthdateError) {
      alert(birthdateError);
      return;
    }

    try {
      let expedienteValue = normalizeExpediente(formExpediente);

      if (mode === "create" && !expedienteValue) {
        expedienteValue = await generateNextExpediente();
      }

      const payloadBase = {
        name: formName.trim(),
        phone: formPhone.trim() || null,
        sex: formSex || null,
        birthdate: formBirthdate || null,
        notes: formNotes.trim() || null,
        tags: formTags.trim() || null,
        has_allergies: !!formHasAllergies,
        allergy_notes: formAllergyNotes.trim() || null,
        has_conditions: !!formHasConditions,
        condition_notes: formConditionNotes.trim() || null,
        dentist_id: formDentistId || null,
        clinic_id: activeClinic.id,
      };

      if (mode === "edit" && editingPatient) {
        const payload = { ...payloadBase, expediente: expedienteValue };

        const { error } = await supabase
          .from("patients")
          .update(payload)
          .eq("id", editingPatient.id);

        if (error) throw error;
      }

      if (mode === "create") {
        let attempts = 0;
        while (attempts < 5) {
          const payload = { ...payloadBase, expediente: expedienteValue };

          const { error } = await supabase.from("patients").insert([payload]);

          if (!error) break;

          if (isDuplicateExpedienteError(error)) {
            attempts += 1;
            expedienteValue = await generateNextExpediente();
            continue;
          }

          throw error;
        }

        if (attempts >= 5) {
          throw new Error("No se pudo asignar un expediente único. Intenta de nuevo.");
        }
      }

      await fetchAll();
      closeModal();
    } catch (err) {
      console.error(err);
      alert(
        `Error al ${mode === "create" ? "crear" : "actualizar"} el paciente: ${
          err?.message || "revisa la consola del navegador."
        }`
      );
    }
  };

  const filteredPatients = patients.filter((p) => {
    if (!searchTerm.trim()) return true;
    const t = searchTerm.toLowerCase();
    return (
      p.name?.toLowerCase().includes(t) ||
      p.phone?.toLowerCase().includes(t) ||
      p.expediente?.toLowerCase().includes(t) ||
      (p.tags || []).join(", ").toLowerCase().includes(t)
    );
  });

  const anyLoading = membershipLoading || isLoading;

  return (
    <div className="p-3 sm:p-6 md:p-8 min-w-0">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 mb-1">Pacientes</h1>
          <p className="text-sm text-slate-500 break-words">
            Gestiona la información básica y clínica de tus pacientes.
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
              Selecciona una clínica en la sección{" "}
              <span className="font-semibold">Clínica</span> para empezar a registrar pacientes.
            </p>
          )}

          {activeClinic && !membershipLoading && !canCreatePatient && (
            <p className="mt-2 text-xs text-slate-400">
              Tu rol no permite crear pacientes.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center md:flex-col md:items-end gap-2">
          <button
            onClick={openCreateModal}
            disabled={!canCreatePatient}
            className={`whitespace-nowrap shrink-0 inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs sm:text-sm font-medium shadow-sm transition ${
              canCreatePatient
                ? "bg-emerald-500 text-white hover:bg-emerald-600"
                : "bg-slate-200 text-slate-500 cursor-not-allowed"
            }`}
            title={
              !canCreatePatient
                ? "No tienes permisos para crear pacientes"
                : "Nuevo paciente"
            }
          >
            + Nuevo paciente
          </button>

          {anyLoading && (
            <div className="whitespace-nowrap inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Cargando datos...
            </div>
          )}
        </div>
      </div>

      {!activeClinic ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
          Ve a la sección <span className="font-medium">Clínica</span>, crea o selecciona una clínica y después vuelve aquí.
        </div>
      ) : (
        <>
          {/* Barra de búsqueda */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <input
                type="text"
                placeholder="Buscar por nombre, teléfono, expediente o tags..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-sm border border-slate-200 rounded-xl px-3.5 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {isLoading && (
              <span className="text-xs sm:text-sm text-slate-400">Cargando pacientes...</span>
            )}
          </div>

          {/* Contenido */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
            {error && (
              <div className="px-4 py-3 bg-red-50 text-red-700 text-sm border-b border-red-100 break-words">
                {error}
              </div>
            )}

            {filteredPatients.length === 0 && !isLoading ? (
              <div className="px-6 py-10 text-center text-slate-500 text-sm">
                Aún no hay pacientes para mostrar en esta clínica.
              </div>
            ) : (
              <div className="p-3 sm:p-0 sm:divide-y sm:divide-slate-100 space-y-3 sm:space-y-0 bg-slate-50/50 sm:bg-white">
                {filteredPatients.map((p) => {
                  const dentistName =
                    dentists.find((d) => d.id === p.dentist_id)?.full_name || null;

                  return (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl sm:rounded-none border border-slate-200/80 sm:border-0 p-4 sm:px-6 sm:py-4 flex flex-col md:flex-row md:items-center gap-3 cursor-pointer hover:bg-slate-50 min-w-0"
                      onClick={() => navigate(`/pacientes/${p.id}`)}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="font-semibold text-slate-900 break-words">{p.name}</span>

                          {p.expediente && (
                            <span className="whitespace-nowrap text-[11px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                              Exp.: {p.expediente}
                            </span>
                          )}

                          {p.sex && (
                            <span className="whitespace-nowrap text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {p.sex === "M" ? "Masculino" : "Femenino"}
                            </span>
                          )}

                          {p.birthday && (
                            <span className="whitespace-nowrap text-[11px] px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                              Nac.:{" "}
                              {(() => {
                                const d = parseLocalDate(p.birthday);
                                return d
                                  ? d.toLocaleDateString("es-MX", {
                                      year: "numeric",
                                      month: "short",
                                      day: "numeric",
                                    })
                                  : p.birthday;
                              })()}
                            </span>
                          )}

                          {p.has_allergies && (
                            <span className="whitespace-nowrap inline-flex items-center text-[11px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                              ⚠ Alergias
                            </span>
                          )}
                          {p.has_conditions && (
                            <span className="whitespace-nowrap inline-flex items-center text-[11px] px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                              ⚠ Enfermedades / condiciones
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mb-1 break-words">
                          {p.phone && <span className="whitespace-nowrap">📞 {p.phone}</span>}
                          {dentistName && <span className="break-words">🦷 Odontólogo: {dentistName}</span>}
                          {p.tags && p.tags.length > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 break-words">
                              {p.tags.join(", ")}
                            </span>
                          )}
                        </div>

                        {p.notes && (
                          <p className="text-sm text-slate-500 mb-1 break-words">{p.notes}</p>
                        )}
                      </div>

                      {/* Acciones */}
                      <div
                        className="flex items-center gap-2 justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => navigate(`/pacientes/${p.id}`)}
                          className="whitespace-nowrap shrink-0 text-xs px-3 py-1.5 rounded-xl border border-emerald-400 text-emerald-600 hover:bg-emerald-50"
                        >
                          Ver ficha
                        </button>

                        {canEditPatient && (
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="whitespace-nowrap shrink-0 text-xs px-3 py-1.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50"
                          >
                            Editar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal Crear / Editar Paciente */}
      {isModalOpen && activeClinic && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-lg sm:text-xl font-semibold text-slate-900">
                {mode === "create" ? "Nuevo paciente" : "Editar paciente"}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                className="whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleSubmitPatient} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Nombre completo *
                  </label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Teléfono
                  </label>
                  <input
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ej. 5512345678"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Sexo
                  </label>
                  <select
                    value={formSex}
                    onChange={(e) => setFormSex(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">Selecciona una opción</option>
                    <option value="M">Masculino</option>
                    <option value="F">Femenino</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Fecha de nacimiento
                  </label>
                  <input
                    type="date"
                    min="1900-01-01"
                    max={getTodayYYYYMMDD()}
                    value={formBirthdate || ""}
                    onChange={(e) => setFormBirthdate(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Núm. de expediente
                  </label>
                  <input
                    type="text"
                    value={formExpediente}
                    onChange={(e) => setFormExpediente(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Dejar vacío para asignar uno automático"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Odontólogo responsable
                  </label>
                  <select
                    value={formDentistId}
                    onChange={(e) => setFormDentistId(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">Sin asignar</option>
                    {dentists.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Tags (palabras clave)
                  </label>
                  <input
                    type="text"
                    value={formTags}
                    onChange={(e) => setFormTags(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ej. ortodoncia, alineadores, VIP..."
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Notas generales
                  </label>
                  <textarea
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    rows={3}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Hábitos, preferencias, información relevante..."
                  />
                </div>
              </div>

              <div className="border border-amber-100 bg-amber-50/60 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <input
                    id="hasAllergies"
                    type="checkbox"
                    checked={formHasAllergies}
                    onChange={(e) => setFormHasAllergies(e.target.checked)}
                    className="h-4 w-4 text-amber-600 border-amber-300 rounded"
                  />
                  <label
                    htmlFor="hasAllergies"
                    className="text-sm font-medium text-amber-800"
                  >
                    El paciente tiene alergias
                  </label>
                </div>
                <textarea
                  value={formAllergyNotes}
                  onChange={(e) => setFormAllergyNotes(e.target.value)}
                  rows={2}
                  disabled={!formHasAllergies}
                  className="w-full border border-amber-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-amber-50 disabled:text-amber-400"
                  placeholder="Especifica medicamentos, alimentos, látex, etc."
                />
              </div>

              <div className="border border-rose-100 bg-rose-50/60 rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <input
                    id="hasConditions"
                    type="checkbox"
                    checked={formHasConditions}
                    onChange={(e) => setFormHasConditions(e.target.checked)}
                    className="h-4 w-4 text-rose-600 border-rose-300 rounded"
                  />
                  <label
                    htmlFor="hasConditions"
                    className="text-sm font-medium text-rose-800"
                  >
                    El paciente tiene enfermedades / condiciones sistémicas
                  </label>
                </div>
                <textarea
                  value={formConditionNotes}
                  onChange={(e) => setFormConditionNotes(e.target.value)}
                  rows={2}
                  disabled={!formHasConditions}
                  className="w-full border border-rose-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500 disabled:bg-rose-50 disabled:text-rose-400"
                  placeholder="Ej. diabetes, hipertensión, cardiopatías, epilepsia..."
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="whitespace-nowrap px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="whitespace-nowrap px-4 py-2 text-sm rounded-lg bg-emerald-500 text-white font-medium hover:bg-emerald-600"
                >
                  {mode === "create" ? "Guardar paciente" : "Guardar cambios"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}