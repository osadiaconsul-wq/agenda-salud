// src/pages/HistoriaClinicaPage.jsx
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useClinic } from "../context/ClinicContext";
import PatientSearchSelect from "../components/PatientSearchSelect";

const EMPTY_FORM = {
  motivo_consulta: "",
  padecimiento_actual: "",

  // Sí / No
  tiene_enfermedades_cronicas: null,
  tiene_alergias: null,
  tiene_medicacion_actual: null,
  tiene_cirugias: null,

  // Detalle enfermedades
  has_diabetes: false,
  has_hipertension: false,
  has_cardiopatias: false,
  has_epilepsia: false,
  otras_enfermedades: "",

  // Detalle alergias
  allergy_medicamentos: false,
  allergy_latex: false,
  allergy_alimentos: false,
  otras_alergias: "",

  medicacion_actual: "",
  cirugias_hospitalizaciones: "",

  presion_arterial: "",
  frecuencia_cardiaca: "",

  exploracion_extraoral: "",
  exploracion_intraoral: "",
  diagnostico_principal: "",
  plan_tratamiento: "",
};

const UPPER_TEETH = [
  "18",
  "17",
  "16",
  "15",
  "14",
  "13",
  "12",
  "11",
  "21",
  "22",
  "23",
  "24",
  "25",
  "26",
  "27",
  "28",
];

const LOWER_TEETH = [
  "48",
  "47",
  "46",
  "45",
  "44",
  "43",
  "42",
  "41",
  "31",
  "32",
  "33",
  "34",
  "35",
  "36",
  "37",
  "38",
];

const TOOTH_STATUS_CODES = {
  R: {
    label: "Restaurado",
    className: "bg-blue-100 border-blue-500 text-blue-800",
  },
  E: {
    label: "Endodoncia",
    className: "bg-emerald-100 border-emerald-500 text-emerald-800",
  },
  P: {
    label: "Prótesis/corona",
    className: "bg-yellow-100 border-yellow-500 text-yellow-800",
  },
  X: {
    label: "Extraído/ausente",
    className: "bg-red-100 border-red-500 text-red-800",
  },
};

export default function HistoriaClinicaPage() {
  const { activeClinic, myRole, isClinicAdmin, membershipLoading } = useClinic();

  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [currentHistory, setCurrentHistory] = useState(null);
  const [mode, setMode] = useState("view");

  const [loadingPatients, setLoadingPatients] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [odontograma, setOdontograma] = useState({});
  const [odontogramaId, setOdontogramaId] = useState(null);
  const [loadingOdonto, setLoadingOdonto] = useState(false);
  const [savingOdonto, setSavingOdonto] = useState(false);
  const [odontogramaVisible, setOdontogramaVisible] = useState(false);
  const [selectedTooth, setSelectedTooth] = useState(null);
  const [selectedToothNote, setSelectedToothNote] = useState("");
  const [selectedToothCode, setSelectedToothCode] = useState(null);

  const canEditHistory = useMemo(() => {
    if (!activeClinic) return false;
    if (membershipLoading) return false;
    if (isClinicAdmin) return true;
    return myRole === "dentist" || myRole === "owner";
  }, [activeClinic, membershipLoading, isClinicAdmin, myRole]);

  const canEditOdontograma = canEditHistory;

  useEffect(() => {
    const fetchPatients = async () => {
      if (!activeClinic) {
        setPatients([]);
        setLoadingPatients(false);
        return;
      }
      setLoadingPatients(true);
      setError("");
      try {
        const { data, error } = await supabase
          .from("patients")
          .select("id, name, expediente")
          .eq("clinic_id", activeClinic.id)
          .order("name", { ascending: true });

        if (error) throw error;
        setPatients(data || []);
      } catch (err) {
        console.error(err);
        setError("No se pudieron cargar los pacientes.");
      } finally {
        setLoadingPatients(false);
      }
    };

    fetchPatients();
  }, [activeClinic]);

  useEffect(() => {
    const fetchHistory = async () => {
      if (!selectedPatientId || !activeClinic) {
        setForm(EMPTY_FORM);
        setCurrentHistory(null);
        setMode("view");
        return;
      }
      setLoadingHistory(true);
      setMessage("");
      setError("");
      try {
        const { data, error } = await supabase
          .from("patient_histories")
          .select("*")
          .eq("clinic_id", activeClinic.id)
          .eq("patient_id", selectedPatientId)
          .maybeSingle();

        if (error) throw error;

        if (data) {
          setCurrentHistory(data);
          setForm({
            ...EMPTY_FORM,
            ...data,
          });
          setMode("view");
        } else {
          setCurrentHistory(null);
          setForm(EMPTY_FORM);
          setMode("new");
        }
      } catch (err) {
        console.error(err);
        setError("No se pudo cargar la historia clínica.");
      } finally {
        setLoadingHistory(false);
      }
    };

    fetchHistory();
  }, [selectedPatientId, activeClinic]);

  useEffect(() => {
    const fetchOdontograma = async () => {
      if (!selectedPatientId || !activeClinic) {
        setOdontograma({});
        setOdontogramaId(null);
        return;
      }
      setLoadingOdonto(true);
      try {
        const { data, error } = await supabase
          .from("patient_odontograms")
          .select("*")
          .eq("clinic_id", activeClinic.id)
          .eq("patient_id", selectedPatientId)
          .maybeSingle();

        if (error) throw error;

        if (data) {
          setOdontogramaId(data.id);
          setOdontograma(data.teeth || {});
        } else {
          setOdontogramaId(null);
          setOdontograma({});
        }
      } catch (err) {
        console.error(err);
        setError("No se pudo cargar el odontograma.");
      } finally {
        setLoadingOdonto(false);
      }
    };

    fetchOdontograma();
  }, [selectedPatientId, activeClinic]);

  const handleChange = (field) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleYesNo = (field, value) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!activeClinic) {
      setError("Selecciona primero una clínica.");
      return;
    }
    if (!selectedPatientId) {
      setError("Selecciona primero un paciente.");
      return;
    }
    if (!canEditHistory) {
      setError("Tu rol no permite editar la historia clínica.");
      return;
    }

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const payload = {
        ...form,
        clinic_id: activeClinic.id,
        patient_id: selectedPatientId,
      };

      const { data, error } = await supabase
        .from("patient_histories")
        .upsert(payload, { onConflict: "patient_id" })
        .select()
        .maybeSingle();

      if (error) throw error;

      setCurrentHistory(data);
      setMessage("Historia clínica guardada correctamente.");
      setMode("view");
    } catch (err) {
      console.error(err);
      setError(err?.message || "Ocurrió un problema al guardar la historia clínica.");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHistory = async () => {
    if (!selectedPatientId || !activeClinic) return;
    if (!canEditHistory) {
      setError("Tu rol no permite eliminar la historia clínica.");
      return;
    }

    const confirmar = window.confirm(
      "¿Eliminar la historia clínica de este paciente? Esta acción no se puede deshacer."
    );
    if (!confirmar) return;

    try {
      setSaving(true);
      setError("");
      setMessage("");

      const { error } = await supabase
        .from("patient_histories")
        .delete()
        .eq("clinic_id", activeClinic.id)
        .eq("patient_id", selectedPatientId);

      if (error) throw error;

      setCurrentHistory(null);
      setForm(EMPTY_FORM);
      setMode("new");
      setMessage("Historia clínica eliminada.");
    } catch (err) {
      console.error(err);
      setError("No se pudo eliminar la historia clínica.");
    } finally {
      setSaving(false);
    }
  };

  const handleClearHistoryForm = () => {
    setForm(EMPTY_FORM);
  };

  const handleSelectTooth = (tooth) => {
    const data = odontograma[tooth];

    if (data && typeof data === "object") {
      setSelectedToothCode(data.code || null);
      setSelectedToothNote(data.note || "");
    } else if (typeof data === "string") {
      setSelectedToothCode(null);
      setSelectedToothNote(data);
    } else {
      setSelectedToothCode(null);
      setSelectedToothNote("");
    }

    setSelectedTooth(tooth);
  };

  const handleChangeToothNote = (e) => {
    const note = e.target.value;
    setSelectedToothNote(note);
    setOdontograma((prev) => {
      if (!selectedTooth) return prev;
      const updated = { ...prev };
      const existing = updated[selectedTooth] || {};
      const code = existing.code || selectedToothCode || null;

      if (!note.trim() && !code) {
        delete updated[selectedTooth];
      } else {
        updated[selectedTooth] = { code, note };
      }
      return updated;
    });
  };

  const handleChangeToothCode = (code) => {
    setSelectedToothCode(code);
    setOdontograma((prev) => {
      if (!selectedTooth) return prev;
      const updated = { ...prev };
      const existing = updated[selectedTooth] || {};
      const note =
        typeof existing === "object" ? existing.note || selectedToothNote : selectedToothNote;

      if (!code && !note.trim()) {
        delete updated[selectedTooth];
      } else {
        updated[selectedTooth] = { code, note };
      }
      return updated;
    });
  };

  const handleClearOdontograma = () => {
    if (!canEditOdontograma) return;
    setOdontograma({});
    setSelectedTooth(null);
    setSelectedToothNote("");
    setSelectedToothCode(null);
  };

  const handleSaveOdontograma = async () => {
    if (!activeClinic || !selectedPatientId) {
      setError("Selecciona una clínica y un paciente.");
      return;
    }
    if (!canEditOdontograma) {
      setError("Tu rol no permite editar el odontograma.");
      return;
    }

    setSavingOdonto(true);
    setError("");
    setMessage("");

    try {
      const payload = {
        id: odontogramaId || undefined,
        clinic_id: activeClinic.id,
        patient_id: selectedPatientId,
        teeth: odontograma,
      };

      const { data, error } = await supabase
        .from("patient_odontograms")
        .upsert(payload, { onConflict: "patient_id" })
        .select()
        .maybeSingle();

      if (error) throw error;

      setOdontogramaId(data.id);
      setMessage("Odontograma guardado correctamente.");
    } catch (err) {
      console.error(err);
      setError("No se pudo guardar el odontograma.");
    } finally {
      setSavingOdonto(false);
    }
  };

  if (!activeClinic) {
    return (
      <div className="p-4 sm:p-6 md:p-8 min-w-0">
        <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 mb-1">Historia clínica</h1>
        <p className="text-sm text-slate-500 break-words">
          Primero configura y selecciona una clínica en la sección{" "}
          <span className="font-medium">Clínica</span>.
        </p>

        <p className="mt-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 inline-block px-3 py-1 rounded-full">
          Selecciona una clínica para administrar historias clínicas y odontogramas.
        </p>
      </div>
    );
  }

  const anyLoading = membershipLoading || loadingPatients || loadingHistory || loadingOdonto;

  return (
    <div className="p-3 sm:p-6 md:p-8 space-y-4 min-w-0">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-2">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 mb-1">Historia clínica</h1>
          <p className="text-sm text-slate-500 break-words">
            Selecciona un paciente y registra su historia clínica inicial y odontograma.
          </p>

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

          {!membershipLoading && !canEditHistory && (
            <p className="mt-2 text-xs text-slate-400">
              Tu rol permite solo visualizar la historia clínica (sin editar).
            </p>
          )}
        </div>

        {anyLoading && (
          <div className="whitespace-nowrap shrink-0 self-start inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Cargando datos...
          </div>
        )}
      </div>

      {/* Selección de paciente */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm min-w-0">
        <label className="block text-xs font-medium text-slate-600 mb-1.5">Paciente</label>

        {loadingPatients ? (
          <p className="text-xs text-slate-400">Cargando pacientes…</p>
        ) : patients.length === 0 ? (
          <p className="text-xs text-slate-500">
            No hay pacientes en esta clínica. Registra primero un paciente.
          </p>
        ) : (
          <PatientSearchSelect
            patients={patients}
            value={selectedPatientId}
            onChange={(id) => setSelectedPatientId(id)}
            placeholder="Escribe el nombre o número de expediente…"
          />
        )}
      </div>

      {/* Mensajes */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 break-words">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 break-words">
          {message}
        </div>
      )}

      {selectedPatientId && !loadingHistory && (
        <>
          {/* Barra de acciones */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-600 break-words">
              {currentHistory
                ? "Historia clínica registrada para este paciente."
                : "Este paciente aún no tiene historia clínica."}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!currentHistory && canEditHistory && (
                <button
                  type="button"
                  onClick={() => {
                    setForm(EMPTY_FORM);
                    setMode("new");
                  }}
                  className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl border border-emerald-600 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                >
                  Agregar historia clínica
                </button>
              )}

              {currentHistory && mode === "view" && canEditHistory && (
                <>
                  <button
                    type="button"
                    onClick={() => setMode("edit")}
                    className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteHistory}
                    className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl border border-red-300 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    Eliminar
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Formulario (nuevo / editar) */}
          {(mode === "new" || mode === "edit") && (
            <form
              onSubmit={handleSubmit}
              className="space-y-4 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm min-w-0"
            >
              <section className="grid gap-3 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Motivo de consulta
                  </label>
                  <textarea
                    rows={2}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ejemplo: Dolor intenso en muela superior derecha al masticar."
                    value={form.motivo_consulta}
                    onChange={handleChange("motivo_consulta")}
                    disabled={!canEditHistory}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Padecimiento actual
                  </label>
                  <textarea
                    rows={2}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ejemplo: Inició hace 3 días, aumenta con frío y caliente, no cede con analgésicos."
                    value={form.padecimiento_actual}
                    onChange={handleChange("padecimiento_actual")}
                    disabled={!canEditHistory}
                  />
                </div>
              </section>

              <section className="grid gap-4 md:grid-cols-2">
                <div className="bg-slate-50/70 rounded-xl p-3.5 border border-slate-100">
                  <p className="text-xs font-medium text-slate-700 mb-2">
                    ¿Enfermedades crónicas importantes?
                  </p>
                  <div className="flex gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => handleYesNo("tiene_enfermedades_cronicas", true)}
                      disabled={!canEditHistory}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs border disabled:opacity-60 ${
                        form.tiene_enfermedades_cronicas === true
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => handleYesNo("tiene_enfermedades_cronicas", false)}
                      disabled={!canEditHistory}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs border disabled:opacity-60 ${
                        form.tiene_enfermedades_cronicas === false
                          ? "bg-slate-800 text-white border-slate-800"
                          : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      No
                    </button>
                  </div>

                  {form.tiene_enfermedades_cronicas === true && (
                    <>
                      <div className="space-y-1.5 text-xs text-slate-600">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="rounded border-slate-300"
                            checked={form.has_diabetes}
                            onChange={handleChange("has_diabetes")}
                            disabled={!canEditHistory}
                          />
                          Diabetes
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="rounded border-slate-300"
                            checked={form.has_hipertension}
                            onChange={handleChange("has_hipertension")}
                            disabled={!canEditHistory}
                          />
                          Hipertensión
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="rounded border-slate-300"
                            checked={form.has_cardiopatias}
                            onChange={handleChange("has_cardiopatias")}
                            disabled={!canEditHistory}
                          />
                          Cardiopatías
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="rounded border-slate-300"
                            checked={form.has_epilepsia}
                            onChange={handleChange("has_epilepsia")}
                            disabled={!canEditHistory}
                          />
                          Epilepsia
                        </label>
                      </div>

                      <label className="block text-[11px] text-slate-500 mt-2 mb-1">
                        Otras / comentarios
                      </label>
                      <textarea
                        rows={2}
                        className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        placeholder="Ejemplo: Asma controlada, enfermedad tiroidea, etc."
                        value={form.otras_enfermedades}
                        onChange={handleChange("otras_enfermedades")}
                        disabled={!canEditHistory}
                      />
                    </>
                  )}
                </div>

                <div className="bg-slate-50/70 rounded-xl p-3.5 border border-slate-100">
                  <p className="text-xs font-medium text-slate-700 mb-2">
                    ¿Alergias importantes?
                  </p>
                  <div className="flex gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => handleYesNo("tiene_alergias", true)}
                      disabled={!canEditHistory}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs border disabled:opacity-60 ${
                        form.tiene_alergias === true
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => handleYesNo("tiene_alergias", false)}
                      disabled={!canEditHistory}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs border disabled:opacity-60 ${
                        form.tiene_alergias === false
                          ? "bg-slate-800 text-white border-slate-800"
                          : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      No
                    </button>
                  </div>

                  {form.tiene_alergias === true && (
                    <>
                      <div className="space-y-1.5 text-xs text-slate-600">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="rounded border-slate-300"
                            checked={form.allergy_medicamentos}
                            onChange={handleChange("allergy_medicamentos")}
                            disabled={!canEditHistory}
                          />
                          Medicamentos
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="rounded border-slate-300"
                            checked={form.allergy_latex}
                            onChange={handleChange("allergy_latex")}
                            disabled={!canEditHistory}
                          />
                          Látex
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            className="rounded border-slate-300"
                            checked={form.allergy_alimentos}
                            onChange={handleChange("allergy_alimentos")}
                            disabled={!canEditHistory}
                          />
                          Alimentos
                        </label>
                      </div>

                      <label className="block text-[11px] text-slate-500 mt-2 mb-1">
                        Otras / comentarios
                      </label>
                      <textarea
                        rows={2}
                        className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        placeholder="Ejemplo: Penicilina, AINES, mariscos, anestésicos locales, etc."
                        value={form.otras_alergias}
                        onChange={handleChange("otras_alergias")}
                        disabled={!canEditHistory}
                      />
                    </>
                  )}
                </div>
              </section>

              <section className="grid gap-4 md:grid-cols-2">
                <div className="bg-slate-50/70 rounded-xl p-3.5 border border-slate-100">
                  <p className="text-xs font-medium text-slate-700 mb-2">
                    ¿Toma medicación de forma habitual?
                  </p>
                  <div className="flex gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => handleYesNo("tiene_medicacion_actual", true)}
                      disabled={!canEditHistory}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs border disabled:opacity-60 ${
                        form.tiene_medicacion_actual === true
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => handleYesNo("tiene_medicacion_actual", false)}
                      disabled={!canEditHistory}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs border disabled:opacity-60 ${
                        form.tiene_medicacion_actual === false
                          ? "bg-slate-800 text-white border-slate-800"
                          : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      No
                    </button>
                  </div>

                  {form.tiene_medicacion_actual === true && (
                    <>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Medicación actual
                      </label>
                      <textarea
                        rows={2}
                        className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        placeholder="Ejemplo: Metformina 850 mg cada 12 h, Losartán 50 mg cada 24 h."
                        value={form.medicacion_actual}
                        onChange={handleChange("medicacion_actual")}
                        disabled={!canEditHistory}
                      />
                    </>
                  )}
                </div>

                <div className="bg-slate-50/70 rounded-xl p-3.5 border border-slate-100">
                  <p className="text-xs font-medium text-slate-700 mb-2">
                    ¿Cirugías u hospitalizaciones relevantes?
                  </p>
                  <div className="flex gap-2 mb-2">
                    <button
                      type="button"
                      onClick={() => handleYesNo("tiene_cirugias", true)}
                      disabled={!canEditHistory}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs border disabled:opacity-60 ${
                        form.tiene_cirugias === true
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => handleYesNo("tiene_cirugias", false)}
                      disabled={!canEditHistory}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-full text-xs border disabled:opacity-60 ${
                        form.tiene_cirugias === false
                          ? "bg-slate-800 text-white border-slate-800"
                          : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      No
                    </button>
                  </div>

                  {form.tiene_cirugias === true && (
                    <>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Cirugías / hospitalizaciones relevantes
                      </label>
                      <textarea
                        rows={2}
                        className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        placeholder="Ejemplo: Apendicectomía en 2015, hospitalización por neumonía en 2020."
                        value={form.cirugias_hospitalizaciones}
                        onChange={handleChange("cirugias_hospitalizaciones")}
                        disabled={!canEditHistory}
                      />
                    </>
                  )}
                </div>
              </section>

              <section className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Presión arterial
                  </label>
                  <input
                    type="text"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ejemplo: 120/80"
                    value={form.presion_arterial}
                    onChange={handleChange("presion_arterial")}
                    disabled={!canEditHistory}
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Frecuencia cardiaca (lpm)
                  </label>
                  <input
                    type="text"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ejemplo: 72"
                    value={form.frecuencia_cardiaca}
                    onChange={handleChange("frecuencia_cardiaca")}
                    disabled={!canEditHistory}
                  />
                </div>
              </section>

              <section className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Exploración extraoral (resumen)
                  </label>
                  <textarea
                    rows={2}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ejemplo: Asimetría facial leve, ganglios no palpables."
                    value={form.exploracion_extraoral}
                    onChange={handleChange("exploracion_extraoral")}
                    disabled={!canEditHistory}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Exploración intraoral (resumen)
                  </label>
                  <textarea
                    rows={2}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ejemplo: Placa generalizada, sangrado al sondaje."
                    value={form.exploracion_intraoral}
                    onChange={handleChange("exploracion_intraoral")}
                    disabled={!canEditHistory}
                  />
                </div>
              </section>

              <section className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Diagnóstico principal
                  </label>
                  <textarea
                    rows={2}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ejemplo: Caries profunda en 1.6 con compromiso pulpar."
                    value={form.diagnostico_principal}
                    onChange={handleChange("diagnostico_principal")}
                    disabled={!canEditHistory}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Plan de tratamiento (general)
                  </label>
                  <textarea
                    rows={3}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ejemplo: 1) Control del dolor, 2) Endodoncia 1.6, 3) Restauración definitiva."
                    value={form.plan_tratamiento}
                    onChange={handleChange("plan_tratamiento")}
                    disabled={!canEditHistory}
                  />
                </div>
              </section>

              <div className="pt-2 flex flex-wrap justify-end gap-2">
                {mode === "edit" && (
                  <button
                    type="button"
                    onClick={() => {
                      setForm({ ...EMPTY_FORM, ...currentHistory });
                      setMode("view");
                    }}
                    className="whitespace-nowrap px-4 py-2 rounded-xl border border-slate-300 text-xs text-slate-600 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleClearHistoryForm}
                  disabled={!canEditHistory}
                  className="whitespace-nowrap px-4 py-2 rounded-xl border border-slate-300 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                >
                  Limpiar historial
                </button>

                <button
                  type="submit"
                  disabled={saving || !canEditHistory}
                  className="whitespace-nowrap px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-medium hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? "Guardando..." : "Guardar historia clínica"}
                </button>
              </div>
            </form>
          )}

          {/* Vista solo lectura */}
          {currentHistory && mode === "view" && (
            <div className="space-y-4 bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm text-sm text-slate-700 min-w-0">
              <div className="grid gap-3 md:grid-cols-2">
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">Motivo de consulta</p>
                  <p className="break-words mt-0.5">{currentHistory.motivo_consulta || "—"}</p>
                </div>
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">Padecimiento actual</p>
                  <p className="break-words mt-0.5">{currentHistory.padecimiento_actual || "—"}</p>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 mb-1">Enfermedades crónicas</p>
                  {currentHistory.tiene_enfermedades_cronicas === false ? (
                    <p className="text-xs">Niega enfermedades crónicas importantes.</p>
                  ) : (
                    <>
                      <ul className="text-xs list-disc list-inside">
                        {currentHistory.has_diabetes && <li>Diabetes</li>}
                        {currentHistory.has_hipertension && <li>Hipertensión</li>}
                        {currentHistory.has_cardiopatias && <li>Cardiopatías</li>}
                        {currentHistory.has_epilepsia && <li>Epilepsia</li>}
                      </ul>
                      {currentHistory.otras_enfermedades && (
                        <p className="mt-1 text-xs break-words">
                          <span className="font-medium">Otras:</span> {currentHistory.otras_enfermedades}
                        </p>
                      )}
                      {!currentHistory.has_diabetes &&
                        !currentHistory.has_hipertension &&
                        !currentHistory.has_cardiopatias &&
                        !currentHistory.has_epilepsia &&
                        !currentHistory.otras_enfermedades &&
                        currentHistory.tiene_enfermedades_cronicas !== false && (
                          <p className="text-xs">Sin datos.</p>
                        )}
                    </>
                  )}
                </div>

                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 mb-1">Alergias</p>
                  {currentHistory.tiene_alergias === false ? (
                    <p className="text-xs">Niega alergias importantes.</p>
                  ) : (
                    <>
                      <ul className="text-xs list-disc list-inside">
                        {currentHistory.allergy_medicamentos && <li>Medicamentos</li>}
                        {currentHistory.allergy_latex && <li>Látex</li>}
                        {currentHistory.allergy_alimentos && <li>Alimentos</li>}
                      </ul>
                      {currentHistory.otras_alergias && (
                        <p className="mt-1 text-xs break-words">
                          <span className="font-medium">Otras:</span> {currentHistory.otras_alergias}
                        </p>
                      )}
                      {!currentHistory.allergy_medicamentos &&
                        !currentHistory.allergy_latex &&
                        !currentHistory.allergy_alimentos &&
                        !currentHistory.otras_alergias &&
                        currentHistory.tiene_alergias !== false && <p className="text-xs">Sin datos.</p>}
                    </>
                  )}
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 mb-1">Medicación actual</p>
                  {currentHistory.tiene_medicacion_actual === false ? (
                    <p className="text-xs">Niega medicación habitual.</p>
                  ) : (
                    <p className="break-words">{currentHistory.medicacion_actual || "Sin datos."}</p>
                  )}
                </div>
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 mb-1">Cirugías / hospitalizaciones</p>
                  {currentHistory.tiene_cirugias === false ? (
                    <p className="text-xs">Niega cirugías/hospitalizaciones relevantes.</p>
                  ) : (
                    <p className="break-words">{currentHistory.cirugias_hospitalizaciones || "Sin datos."}</p>
                  )}
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">Presión arterial</p>
                  <p className="break-words mt-0.5">{currentHistory.presion_arterial || "—"}</p>
                </div>
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">F. cardiaca</p>
                  <p className="break-words mt-0.5">{currentHistory.frecuencia_cardiaca || "—"}</p>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">Exploración extraoral</p>
                  <p className="break-words mt-0.5">{currentHistory.exploracion_extraoral || "—"}</p>
                </div>
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">Exploración intraoral</p>
                  <p className="break-words mt-0.5">{currentHistory.exploracion_intraoral || "—"}</p>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">Diagnóstico principal</p>
                  <p className="break-words mt-0.5">{currentHistory.diagnostico_principal || "—"}</p>
                </div>
                <div className="bg-slate-50/70 rounded-xl p-3 border border-slate-100 min-w-0">
                  <p className="text-[11px] font-medium text-slate-500">Plan de tratamiento</p>
                  <p className="break-words mt-0.5">{currentHistory.plan_tratamiento || "—"}</p>
                </div>
              </div>
            </div>
          )}

          {/* Botón y panel de odontograma */}
          <div>
            <button
              type="button"
              disabled={!selectedPatientId}
              onClick={() => setOdontogramaVisible((v) => !v)}
              className="whitespace-nowrap px-4 py-2.5 rounded-xl border border-emerald-600 text-xs sm:text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
            >
              {odontogramaVisible ? "Ocultar odontograma" : "Odontograma"}
            </button>
          </div>

          {odontogramaVisible && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm min-w-0">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2 mb-3">
                <h2 className="text-sm font-semibold text-slate-800">Odontograma</h2>
                <p className="text-[11px] text-slate-500 break-words">
                  Los dientes coloreados tienen código o nota; los demás se interpretan como sanos.
                </p>
              </div>

              {!canEditOdontograma && (
                <div className="mb-3 text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  Modo lectura: tu rol no permite modificar el odontograma.
                </div>
              )}

              {loadingOdonto ? (
                <p className="text-xs text-slate-400">Cargando odontograma…</p>
              ) : (
                <>
                  <div className="mb-4">
                    <p className="text-[11px] text-slate-500 mb-1.5">Arcada superior</p>
                    <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
                      {UPPER_TEETH.map((tooth) => {
                        const toothData = odontograma[tooth];
                        const toothObj =
                          toothData && typeof toothData === "object"
                            ? toothData
                            : toothData
                            ? { code: null, note: String(toothData) }
                            : null;

                        const hasIssue = !!toothObj;
                        const code = toothObj?.code || null;
                        const codeClass =
                          code && TOOTH_STATUS_CODES[code]
                            ? TOOTH_STATUS_CODES[code].className
                            : "bg-amber-100 border-amber-500";

                        const isSelected = selectedTooth === tooth;

                        return (
                          <button
                            key={tooth}
                            type="button"
                            onClick={() => handleSelectTooth(tooth)}
                            className="flex flex-col items-center gap-0.5"
                          >
                            <div
                              className={`w-7 h-9 rounded-b-[999px] rounded-t-[999px] border text-[10px] flex items-center justify-center ${
                                hasIssue ? codeClass : "bg-white border-slate-300"
                              } ${isSelected ? "ring-2 ring-emerald-500" : ""}`}
                            >
                              {code || ""}
                            </div>
                            <span className="text-[10px] text-slate-500">{tooth}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mb-3">
                    <p className="text-[11px] text-slate-500 mb-1.5">Arcada inferior</p>
                    <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
                      {LOWER_TEETH.map((tooth) => {
                        const toothData = odontograma[tooth];
                        const toothObj =
                          toothData && typeof toothData === "object"
                            ? toothData
                            : toothData
                            ? { code: null, note: String(toothData) }
                            : null;

                        const hasIssue = !!toothObj;
                        const code = toothObj?.code || null;
                        const codeClass =
                          code && TOOTH_STATUS_CODES[code]
                            ? TOOTH_STATUS_CODES[code].className
                            : "bg-amber-100 border-amber-500";

                        const isSelected = selectedTooth === tooth;

                        return (
                          <button
                            key={tooth}
                            type="button"
                            onClick={() => handleSelectTooth(tooth)}
                            className="flex flex-col items-center gap-0.5"
                          >
                            <div
                              className={`w-7 h-9 rounded-b-[999px] rounded-t-[999px] border text-[10px] flex items-center justify-center ${
                                hasIssue ? codeClass : "bg-white border-slate-300"
                              } ${isSelected ? "ring-2 ring-emerald-500" : ""}`}
                            >
                              {code || ""}
                            </div>
                            <span className="text-[10px] text-slate-500">{tooth}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {selectedTooth && (
                    <div className="mt-3 border-t border-slate-200 pt-3 space-y-3">
                      <p className="text-xs font-medium text-slate-600 mb-1">
                        Diente {selectedTooth} — nota / diagnóstico
                      </p>

                      <textarea
                        rows={2}
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60"
                        placeholder="Ejemplo: Caries oclusal, restauración, movilidad, etc."
                        value={selectedToothNote}
                        onChange={handleChangeToothNote}
                        disabled={!canEditOdontograma}
                      />

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="text-slate-500">Código rápido:</span>

                        {Object.entries(TOOTH_STATUS_CODES).map(([codeKey, cfg]) => (
                          <button
                            key={codeKey}
                            type="button"
                            onClick={() => handleChangeToothCode(codeKey)}
                            disabled={!canEditOdontograma}
                            className={`whitespace-nowrap px-2.5 py-1 rounded-full border text-xs disabled:opacity-60 ${
                              selectedToothCode === codeKey
                                ? cfg.className + " border-transparent"
                                : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {codeKey} — {cfg.label}
                          </button>
                        ))}

                        <button
                          type="button"
                          onClick={() => handleChangeToothCode(null)}
                          disabled={!canEditOdontograma}
                          className={`whitespace-nowrap px-2.5 py-1 rounded-full border text-xs disabled:opacity-60 ${
                            !selectedToothCode
                              ? "bg-slate-800 text-white border-slate-800"
                              : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          S (sano)
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={handleClearOdontograma}
                      disabled={!canEditOdontograma}
                      className="whitespace-nowrap px-4 py-2 rounded-xl border border-slate-300 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                    >
                      Limpiar odontograma
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveOdontograma}
                      disabled={savingOdonto || !canEditOdontograma}
                      className="whitespace-nowrap px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-medium hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {savingOdonto ? "Guardando odontograma..." : "Guardar odontograma"}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}