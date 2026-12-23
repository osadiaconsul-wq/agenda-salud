// src/pages/HistoriaClinicaPage.jsx
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useClinic } from "../context/ClinicContext";
import PatientSearchSelect from "../components/PatientSearchSelect";
import { useSubmitLock } from "../hooks/useSubmitLock";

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

function isNegativeText(value) {
  const clean = (value || "").toString().trim().toLowerCase();
  return !clean || ["ninguno", "ninguna", "no", "n/a", "sin alergias", "niega"].includes(clean);
}

function buildPrefillFromPatient(patient) {
  if (!patient) return EMPTY_FORM;

  const allergyNotes = (patient.allergy_notes || "").trim();
  const conditionNotes = (patient.condition_notes || "").trim();
  const medsText = (patient.current_medications || "").trim();
  const surgeriesText = (patient.surgeries || "").trim();
  const habitsText = (patient.habits_notes || "").trim();
  const pregnancyText = (patient.pregnancy_or_lactation || "").trim();

  const condLower = conditionNotes.toLowerCase();
  const allergyLower = allergyNotes.toLowerCase();

  const hasDiabetes = condLower.includes("diabetes");
  const hasHipertension =
    condLower.includes("hipertension") || condLower.includes("hipertensión");
  const hasCardiopatias =
    condLower.includes("cardiopatia") || condLower.includes("cardiopatía");
  const hasEpilepsia = condLower.includes("epilepsia");

  const allergyMedicamentos =
    allergyLower.includes("medicamento") ||
    allergyLower.includes("penicilina") ||
    allergyLower.includes("aines") ||
    allergyLower.includes("anestesia");
  const allergyLatex = allergyLower.includes("latex") || allergyLower.includes("látex");
  const allergyAlimentos =
    allergyLower.includes("alimento") ||
    allergyLower.includes("marisco") ||
    allergyLower.includes("huevo") ||
    allergyLower.includes("leche");

  const hasAllergies =
    Boolean(patient.has_allergies) ||
    !isNegativeText(allergyNotes) ||
    allergyMedicamentos ||
    allergyLatex ||
    allergyAlimentos;

  const hasConditions =
    Boolean(patient.has_conditions) ||
    !isNegativeText(conditionNotes) ||
    hasDiabetes ||
    hasHipertension ||
    hasCardiopatias ||
    hasEpilepsia;

  const hasMeds = !isNegativeText(medsText);
  const hasSurgeries = !isNegativeText(surgeriesText);

  const padecimientoParts = [];
  if (!isNegativeText(habitsText)) padecimientoParts.push(`Hábitos: ${habitsText}`);
  if (!isNegativeText(pregnancyText)) {
    padecimientoParts.push(`Embarazo/lactancia: ${pregnancyText}`);
  }

  return {
    ...EMPTY_FORM,
    motivo_consulta: (patient.chief_complaint || "").trim(),
    padecimiento_actual: padecimientoParts.join(" · "),
    tiene_enfermedades_cronicas: hasConditions ? true : conditionNotes ? false : null,
    has_diabetes: hasDiabetes,
    has_hipertension: hasHipertension,
    has_cardiopatias: hasCardiopatias,
    has_epilepsia: hasEpilepsia,
    otras_enfermedades: hasConditions && !isNegativeText(conditionNotes) ? conditionNotes : "",
    tiene_alergias: hasAllergies ? true : allergyNotes ? false : null,
    allergy_medicamentos: allergyMedicamentos,
    allergy_latex: allergyLatex,
    allergy_alimentos: allergyAlimentos,
    otras_alergias: hasAllergies && !isNegativeText(allergyNotes) ? allergyNotes : "",
    tiene_medicacion_actual: hasMeds ? true : medsText ? false : null,
    medicacion_actual: hasMeds ? medsText : "",
    tiene_cirugias: hasSurgeries ? true : surgeriesText ? false : null,
    cirugias_hospitalizaciones: hasSurgeries ? surgeriesText : "",
  };
}

const UPPER_TEETH = [
  "18", "17", "16", "15", "14", "13", "12", "11",
  "21", "22", "23", "24", "25", "26", "27", "28",
];

const LOWER_TEETH = [
  "48", "47", "46", "45", "44", "43", "42", "41",
  "31", "32", "33", "34", "35", "36", "37", "38",
];

const PRIMARY_UPPER_TEETH = ["55", "54", "53", "52", "51", "61", "62", "63", "64", "65"];
const PRIMARY_LOWER_TEETH = ["85", "84", "83", "82", "81", "71", "72", "73", "74", "75"];
const ALL_PRIMARY_TEETH = [...PRIMARY_UPPER_TEETH, ...PRIMARY_LOWER_TEETH];

const MOLAR_TEETH = [
  "18", "17", "16",
  "26", "27", "28",
  "48", "47", "46",
  "36", "37", "38",
];

const QUICK_NOTE_CHIPS = [
  "Caries oclusal",
  "Filtración marginal",
  "Movilidad",
  "Corona desajustada",
  "Sensibilidad",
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

function normalizeToothEntry(raw) {
  if (raw && typeof raw === "object") {
    return { code: raw.code || null, note: raw.note || "" };
  }
  if (typeof raw === "string" && raw.trim()) {
    return { code: null, note: raw };
  }
  return { code: null, note: "" };
}

export default function HistoriaClinicaPage() {
  const { activeClinic, myRole, isClinicAdmin, membershipLoading } = useClinic();
  const { isSubmitting: saving, runLocked: runHistoryLock } = useSubmitLock();
  const { isSubmitting: savingOdonto, runLocked: runOdontoLock } = useSubmitLock();

  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [currentHistory, setCurrentHistory] = useState(null);
  const [mode, setMode] = useState("view");

  const [loadingPatients, setLoadingPatients] = useState(true);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [odontograma, setOdontograma] = useState({});
  const [odontogramaId, setOdontogramaId] = useState(null);
  const [loadingOdonto, setLoadingOdonto] = useState(false);
  const [odontogramaVisible, setOdontogramaVisible] = useState(false);
  const [showPrimaryTeeth, setShowPrimaryTeeth] = useState(false);

  // Selección múltiple + modo brocha
  const [selectedTeeth, setSelectedTeeth] = useState([]);
  const [interactionMode, setInteractionMode] = useState("select"); // "select" | "brush"
  const [brushCode, setBrushCode] = useState("R"); // "R" | "E" | "P" | "X" | null (S)
  const [batchNote, setBatchNote] = useState("");

  const canEditHistory = useMemo(() => {
    if (!activeClinic) return false;
    if (membershipLoading) return false;
    if (isClinicAdmin) return true;
    return myRole === "dentist" || myRole === "owner";
  }, [activeClinic, membershipLoading, isClinicAdmin, myRole]);

  const canEditOdontograma = canEditHistory;

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || null,
    [patients, selectedPatientId]
  );

  const prefillNotice = useMemo(() => {
    if (!selectedPatient || currentHistory) return "";
    const noHabits = isNegativeText(selectedPatient.habits_notes);
    const noPreg = isNegativeText(selectedPatient.pregnancy_or_lactation);
    if (noHabits && noPreg) {
      return "Sin hábitos ni embarazo/lactancia reportados en Modo paciente (Padecimiento actual listo para completar).";
    }
    return "";
  }, [selectedPatient, currentHistory]);

  const statusCounts = useMemo(() => {
    const counts = { R: 0, E: 0, P: 0, X: 0 };
    Object.values(odontograma || {}).forEach((raw) => {
      const { code } = normalizeToothEntry(raw);
      if (code && counts[code] !== undefined) counts[code] += 1;
    });
    return counts;
  }, [odontograma]);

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
              chief_complaint,
              current_medications,
              surgeries,
              pregnancy_or_lactation,
              habits_notes,
              has_allergies,
              allergy_notes,
              has_conditions,
              condition_notes
            )
          `
          )
          .eq("clinic_id", activeClinic.id);

        if (linksError) throw linksError;

        const merged = (linksData || [])
          .filter((row) => row.patient)
          .map((row) => ({
            ...row.patient,
            expediente: row.expediente ?? row.patient.expediente ?? null,
            dentist_id: row.dentist_id ?? null,
          }))
          .sort((a, b) => (a.name || "").localeCompare(b.name || "", "es"));

        setPatients(merged);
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
          setForm(buildPrefillFromPatient(selectedPatient));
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPatientId, activeClinic?.id]);

  useEffect(() => {
    const fetchOdontograma = async () => {
      if (!selectedPatientId || !activeClinic) {
        setOdontograma({});
        setOdontogramaId(null);
        setShowPrimaryTeeth(false);
        setSelectedTeeth([]);
        setBatchNote("");
        return;
      }
      setLoadingOdonto(true);
      try {
        const { data, error } = await supabase
          .from("patient_odontograms")
          .select("*")
          .eq("patient_id", selectedPatientId)
          .maybeSingle();

        if (error) throw error;

        if (data) {
          const loadedTeeth = data.teeth || {};
          setOdontogramaId(data.id);
          setOdontograma(loadedTeeth);
          setShowPrimaryTeeth(ALL_PRIMARY_TEETH.some((code) => Boolean(loadedTeeth[code])));
        } else {
          setOdontogramaId(null);
          setOdontograma({});
          setShowPrimaryTeeth(false);
        }
        setSelectedTeeth([]);
        setBatchNote("");
      } catch (err) {
        console.error(err);
        setError("No se pudo cargar el odontograma.");
      } finally {
        setLoadingOdonto(false);
      }
    };

    fetchOdontograma();
  }, [selectedPatientId, activeClinic?.id]);

  const syncBatchNoteFromSelection = (teethList, mapObj) => {
    if (teethList.length === 1) {
      setBatchNote(normalizeToothEntry(mapObj[teethList[0]]).note);
    } else if (teethList.length === 0) {
      setBatchNote("");
    } else {
      const notes = teethList.map((t) => normalizeToothEntry(mapObj[t]).note.trim());
      const allSame = notes.every((n) => n === notes[0]);
      setBatchNote(allSame ? notes[0] : "");
    }
  };

  const handleToothClick = (tooth) => {
    if (canEditOdontograma && interactionMode === "brush") {
      setOdontograma((prev) => {
        const next = { ...prev };
        const { note } = normalizeToothEntry(next[tooth]);
        if (!brushCode && !note.trim()) {
          delete next[tooth];
        } else {
          next[tooth] = { code: brushCode, note };
        }
        return next;
      });
      return;
    }

    setSelectedTeeth((prev) => {
      const exists = prev.includes(tooth);
      const nextSelection = exists ? prev.filter((t) => t !== tooth) : [...prev, tooth];
      syncBatchNoteFromSelection(nextSelection, odontograma);
      return nextSelection;
    });
  };

  const handleSelectGroup = (teethGroup) => {
    setInteractionMode("select");
    const uniqueGroup = Array.from(new Set(teethGroup));
    setSelectedTeeth((prev) => {
      const allAlreadySelected = uniqueGroup.every((t) => prev.includes(t));
      const nextSelection = allAlreadySelected
        ? prev.filter((t) => !uniqueGroup.includes(t))
        : Array.from(new Set([...prev, ...uniqueGroup]));
      syncBatchNoteFromSelection(nextSelection, odontograma);
      return nextSelection;
    });
  };

  const handleApplyCodeToSelected = (code) => {
    if (!canEditOdontograma || selectedTeeth.length === 0) return;
    setOdontograma((prev) => {
      const next = { ...prev };
      for (const tooth of selectedTeeth) {
        const { note } = normalizeToothEntry(next[tooth]);
        if (!code && !note.trim()) {
          delete next[tooth];
        } else {
          next[tooth] = { code, note };
        }
      }
      return next;
    });
  };

  const handleChangeBatchNote = (e) => {
    const note = e.target.value;
    setBatchNote(note);
    if (!canEditOdontograma || selectedTeeth.length === 0) return;

    setOdontograma((prev) => {
      const next = { ...prev };
      for (const tooth of selectedTeeth) {
        const { code } = normalizeToothEntry(next[tooth]);
        if (!note.trim() && !code) {
          delete next[tooth];
        } else {
          next[tooth] = { code, note };
        }
      }
      return next;
    });
  };

  const handleAppendQuickNote = (snippet) => {
    if (!canEditOdontograma || selectedTeeth.length === 0) return;
    setOdontograma((prev) => {
      const next = { ...prev };
      let lastNote = "";
      for (const tooth of selectedTeeth) {
        const { code, note } = normalizeToothEntry(next[tooth]);
        const parts = note
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean);
        if (!parts.some((p) => p.toLowerCase() === snippet.toLowerCase())) {
          parts.push(snippet);
        }
        const merged = parts.join("; ");
        next[tooth] = { code, note: merged };
        lastNote = merged;
      }
      setBatchNote(lastNote);
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedTeeth([]);
    setBatchNote("");
  };

  const handleClearOdontograma = () => {
    if (!canEditOdontograma) return;
    setOdontograma({});
    setShowPrimaryTeeth(false);
    setSelectedTeeth([]);
    setBatchNote("");
  };

  const renderToothButton = (tooth) => {
    const { code, note } = normalizeToothEntry(odontograma[tooth]);
    const hasIssue = Boolean(code || note.trim());
    const codeClass =
      code && TOOTH_STATUS_CODES[code]
        ? TOOTH_STATUS_CODES[code].className
        : "bg-amber-100 border-amber-500";
    const isSelected = selectedTeeth.includes(tooth);

    return (
      <button
        key={tooth}
        type="button"
        onClick={() => handleToothClick(tooth)}
        className="flex flex-col items-center gap-0.5"
      >
        <div
          className={`w-7 h-9 rounded-b-[999px] rounded-t-[999px] border text-[10px] flex items-center justify-center ${
            hasIssue ? codeClass : "bg-white border-slate-300"
          } ${isSelected ? "ring-2 ring-emerald-600 border-emerald-600" : ""}`}
        >
          {code || ""}
        </div>
        <span
          className={`text-[10px] ${
            isSelected ? "text-emerald-700 font-semibold" : "text-slate-500"
          }`}
        >
          {tooth}
        </span>
      </button>
    );
  };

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

    await runHistoryLock(async () => {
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

      setError("");
      setMessage("");

      try {
        const payload = {
          ...form,
          clinic_id: currentHistory?.clinic_id || activeClinic.id,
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
      }
    });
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

    await runHistoryLock(async () => {
      setError("");
      setMessage("");

      try {
        const { error } = await supabase
          .from("patient_histories")
          .delete()
          .eq("patient_id", selectedPatientId);

        if (error) throw error;

        setCurrentHistory(null);
        setForm(buildPrefillFromPatient(selectedPatient));
        setMode("new");
        setMessage("Historia clínica eliminada.");
      } catch (err) {
        console.error(err);
        setError("No se pudo eliminar la historia clínica.");
      }
    });
  };

  const handleClearHistoryForm = () => {
    setForm(EMPTY_FORM);
  };

  const handleSaveOdontograma = async () => {
    await runOdontoLock(async () => {
      if (!activeClinic || !selectedPatientId) {
        setError("Selecciona una clínica y un paciente.");
        return;
      }
      if (!canEditOdontograma) {
        setError("Tu rol no permite editar el odontograma.");
        return;
      }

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
      }
    });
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
  const selectedCodes = Array.from(
    new Set(selectedTeeth.map((t) => normalizeToothEntry(odontograma[t]).code).filter(Boolean))
  );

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
              {currentHistory ? (
                "Historia clínica registrada para este paciente."
              ) : (
                <>
                  Este paciente aún no tiene historia clínica (se prellenaron los datos reportados en Modo paciente).
                  {prefillNotice ? <span className="text-slate-400"> · {prefillNotice}</span> : null}
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!currentHistory && canEditHistory && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setForm(buildPrefillFromPatient(selectedPatient));
                    setMode("new");
                  }}
                  className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl border border-emerald-600 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                >
                  Agregar historia clínica
                </button>
              )}

              {currentHistory && mode === "view" && canEditHistory && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setMode("edit")}
                    className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleDeleteHistory}
                    className="whitespace-nowrap shrink-0 px-3 py-2 rounded-xl border border-red-300 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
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
                    disabled={saving}
                    onClick={() => {
                      setForm({ ...EMPTY_FORM, ...currentHistory });
                      setMode("view");
                    }}
                    className="whitespace-nowrap px-4 py-2 rounded-xl border border-slate-300 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                  >
                    Cancelar
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleClearHistoryForm}
                  disabled={!canEditHistory || saving}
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
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm min-w-0 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-800">Odontograma</h2>
                  <p className="text-[11px] text-slate-500 break-words">
                    Selecciona uno o varios dientes para editar en lote o activa Brocha para pintar rápido.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                    R: {statusCounts.R}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    E: {statusCounts.E}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    P: {statusCounts.P}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                    X: {statusCounts.X}
                  </span>
                </div>
              </div>

              {!canEditOdontograma && (
                <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  Modo lectura: tu rol no permite modificar el odontograma.
                </div>
              )}

              {/* Controles de modo, grupos y brocha */}
              <div className="rounded-xl bg-slate-50/80 border border-slate-200/80 p-3 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!canEditOdontograma}
                      onClick={() => setInteractionMode("select")}
                      className={`px-3 py-1.5 rounded-lg border font-medium disabled:opacity-60 ${
                        interactionMode === "select"
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      Selección múltiple
                    </button>
                    <button
                      type="button"
                      disabled={!canEditOdontograma}
                      onClick={() => setInteractionMode("brush")}
                      className={`px-3 py-1.5 rounded-lg border font-medium disabled:opacity-60 ${
                        interactionMode === "brush"
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      Brocha rápida
                    </button>
                    <button
                      type="button"
                      disabled={!canEditOdontograma}
                      onClick={() => setShowPrimaryTeeth((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg border font-medium disabled:opacity-60 ${
                        showPrimaryTeeth
                          ? "bg-amber-50 text-amber-800 border-amber-300"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      {showPrimaryTeeth ? "Ocultar dientes infantiles" : "+ Dientes infantiles"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => handleSelectGroup(UPPER_TEETH)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    >
                      Arcada sup.
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectGroup(LOWER_TEETH)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    >
                      Arcada inf.
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectGroup(MOLAR_TEETH)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    >
                      Molares
                    </button>
                    {selectedTeeth.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearSelection}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100"
                      >
                        Quitar selección ({selectedTeeth.length})
                      </button>
                    )}
                  </div>
                </div>

                {interactionMode === "brush" && canEditOdontograma && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/70 text-[11px]">
                    <span className="text-slate-500">Color de brocha:</span>
                    {Object.entries(TOOTH_STATUS_CODES).map(([codeKey, cfg]) => (
                      <button
                        key={codeKey}
                        type="button"
                        onClick={() => setBrushCode(codeKey)}
                        className={`px-2.5 py-1 rounded-full border ${
                          brushCode === codeKey
                            ? `${cfg.className} ring-2 ring-emerald-500`
                            : "bg-white text-slate-600 border-slate-300"
                        }`}
                      >
                        {codeKey} · {cfg.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setBrushCode(null)}
                      className={`px-2.5 py-1 rounded-full border ${
                        brushCode === null
                          ? "bg-slate-800 text-white border-slate-800 ring-2 ring-emerald-500"
                          : "bg-white text-slate-600 border-slate-300"
                      }`}
                    >
                      S · Sano
                    </button>
                  </div>
                )}
              </div>

              {loadingOdonto ? (
                <p className="text-xs text-slate-400">Cargando odontograma…</p>
              ) : (
                <>
                  <div className="mb-3">
                    <p className="text-[11px] text-slate-500 mb-1.5">Arcada superior</p>
                    <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
                      {UPPER_TEETH.map((tooth) => renderToothButton(tooth))}
                    </div>
                  </div>

                  <div>
                    <p className="text-[11px] text-slate-500 mb-1.5">Arcada inferior</p>
                    <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
                      {LOWER_TEETH.map((tooth) => renderToothButton(tooth))}
                    </div>
                  </div>

                  {showPrimaryTeeth && (
                    <div className="mt-4 pt-4 border-t border-dashed border-slate-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] font-medium text-amber-800">
                          Dentición temporal (infantil)
                        </p>
                        <div className="flex gap-1.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleSelectGroup(PRIMARY_UPPER_TEETH)}
                            className="px-2 py-0.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          >
                            Infantil sup.
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectGroup(PRIMARY_LOWER_TEETH)}
                            className="px-2 py-0.5 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                          >
                            Infantil inf.
                          </button>
                        </div>
                      </div>

                      <div>
                        <p className="text-[11px] text-slate-500 mb-1.5">Arcada superior temporal</p>
                        <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
                          {PRIMARY_UPPER_TEETH.map((tooth) => renderToothButton(tooth))}
                        </div>
                      </div>

                      <div>
                        <p className="text-[11px] text-slate-500 mb-1.5">Arcada inferior temporal</p>
                        <div className="flex flex-wrap justify-center gap-1.5 sm:gap-2">
                          {PRIMARY_LOWER_TEETH.map((tooth) => renderToothButton(tooth))}
                        </div>
                      </div>
                    </div>
                  )}

                  {selectedTeeth.length > 0 && (
                    <div className="mt-3 border-t border-slate-200 pt-3 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-medium text-slate-700">
                          {selectedTeeth.length === 1
                            ? `Diente ${selectedTeeth[0]} — nota / diagnóstico`
                            : `${selectedTeeth.length} dientes seleccionados (${selectedTeeth.join(", ")})`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="text-slate-500">Aplicar código:</span>

                        {Object.entries(TOOTH_STATUS_CODES).map(([codeKey, cfg]) => (
                          <button
                            key={codeKey}
                            type="button"
                            onClick={() => handleApplyCodeToSelected(codeKey)}
                            disabled={!canEditOdontograma}
                            className={`whitespace-nowrap px-2.5 py-1 rounded-full border text-xs disabled:opacity-60 ${
                              selectedCodes.length === 1 && selectedCodes[0] === codeKey
                                ? `${cfg.className} border-transparent`
                                : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            {codeKey} — {cfg.label}
                          </button>
                        ))}

                        <button
                          type="button"
                          onClick={() => handleApplyCodeToSelected(null)}
                          disabled={!canEditOdontograma}
                          className={`whitespace-nowrap px-2.5 py-1 rounded-full border text-xs disabled:opacity-60 ${
                            selectedCodes.length === 0
                              ? "bg-slate-800 text-white border-slate-800"
                              : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          S (sano)
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-slate-500">Notas rápidas:</span>
                        {QUICK_NOTE_CHIPS.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            disabled={!canEditOdontograma}
                            onClick={() => handleAppendQuickNote(chip)}
                            className="px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 disabled:opacity-60"
                          >
                            + {chip}
                          </button>
                        ))}
                      </div>

                      <textarea
                        rows={2}
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-60"
                        placeholder={
                          selectedTeeth.length > 1
                            ? "Escribe una nota para aplicar a todos los dientes seleccionados…"
                            : "Ejemplo: Caries oclusal, restauración, movilidad, etc."
                        }
                        value={batchNote}
                        onChange={handleChangeBatchNote}
                        disabled={!canEditOdontograma}
                      />
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={handleClearOdontograma}
                      disabled={!canEditOdontograma || savingOdonto}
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