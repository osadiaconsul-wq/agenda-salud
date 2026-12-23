// src/components/ConsentModal.jsx
import { useState, useMemo, useEffect } from "react";
import SignaturePad from "./SignaturePad";
import {
  CONSENT_TEMPLATES,
  fillTemplate,
  isMinorFromBirthdate,
} from "../constants/consentTemplates";
import { supabase } from "../lib/supabaseClient";
import { generateConsentPdf } from "../utils/generateConsentPdf";
import { useClinic } from "../context/ClinicContext";
import { useSubmitLock } from "../hooks/useSubmitLock";

const GUARDIAN_RELATIONSHIPS = [
  "Madre",
  "Padre",
  "Tutor legal",
  "Abuelo(a)",
  "Otro familiar / representante legal",
];

export default function ConsentModal({
  isOpen,
  onClose,
  patient,
  procedureType = "extraccion",
  onSaved,
  onBackToForm = null,
  lockClose = false,
}) {
  const [signatureDataUrl, setSignatureDataUrl] = useState(null);
  const { isSubmitting: isSaving, runLocked: runConsentLock } = useSubmitLock();

  // Datos del tutor legal cuando el paciente es menor de edad
  const [guardianName, setGuardianName] = useState("");
  const [guardianRelationship, setGuardianRelationship] = useState("Tutor legal");

  // Odontólogos
  const [dentists, setDentists] = useState([]);
  const [selectedDentistId, setSelectedDentistId] = useState("");
  const [isLoadingDentists, setIsLoadingDentists] = useState(true);

  // Clínica activa
  const { activeClinic } = useClinic();

  const isPrivacyNotice = procedureType === "aviso_privacidad";
  const isMinor = useMemo(() => {
    return isMinorFromBirthdate(patient?.birthday || patient?.birthdate);
  }, [patient]);

  useEffect(() => {
    const loadDentists = async () => {
      if (!activeClinic?.id) {
        setDentists([]);
        setSelectedDentistId("");
        setIsLoadingDentists(false);
        return;
      }

      try {
        setIsLoadingDentists(true);
        const { data, error } = await supabase
          .from("dentists")
          .select("id, full_name, tipo")
          .eq("clinic_id", activeClinic.id)
          .order("full_name", { ascending: true });

        if (error) throw error;
        setDentists(data || []);
        if (data && data.length > 0) {
          setSelectedDentistId(data[0].id);
        } else {
          setSelectedDentistId("");
        }
      } catch (err) {
        console.error("Error cargando odontólogos:", err);
      } finally {
        setIsLoadingDentists(false);
      }
    };

    if (isOpen) {
      loadDentists();
      setSignatureDataUrl(null);
      setGuardianName("");
      setGuardianRelationship("Tutor legal");
    }
  }, [isOpen, activeClinic?.id]);

  const todayText = useMemo(
    () =>
      new Date().toLocaleDateString("es-MX", {
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
    []
  );

  const consentText = useMemo(() => {
    return fillTemplate({
      templateKey: procedureType,
      patientName: patient?.name || "",
      date: todayText,
      clinic: activeClinic || null,
      isMinor,
      guardianName,
      guardianRelationship,
    });
  }, [
    procedureType,
    patient,
    todayText,
    activeClinic,
    isMinor,
    guardianName,
    guardianRelationship,
  ]);

  if (!isOpen || !patient) return null;

  const handleAttemptClose = () => {
    if (lockClose || isSaving) return;
    onClose?.();
  };

  const handleGenerate = async () => {
    await runConsentLock(async () => {
      const cleanGuardian = guardianName.trim();

      if (isMinor && !cleanGuardian) {
        alert(
          "El paciente es menor de edad: debes ingresar el nombre completo del tutor legal."
        );
        return;
      }

      if (!signatureDataUrl) {
        alert(
          isMinor
            ? "El tutor legal debe firmar en el recuadro antes de guardar."
            : isPrivacyNotice
            ? "La firma del paciente en el Aviso de Privacidad es obligatoria para terminar el registro."
            : "Por favor pide al paciente que firme antes de generar el PDF."
        );
        return;
      }

      if (!isPrivacyNotice && !selectedDentistId) {
        alert("Selecciona el odontólogo que realiza el procedimiento.");
        return;
      }

      try {
        const finalContent = isMinor
          ? `${consentText}\n\n[Representación legal: Firmado por ${cleanGuardian} (${guardianRelationship}) en nombre del menor ${patient.name}. El paciente menor de edad no firma.]`
          : consentText;

        const payload = {
          patient_id: patient.id,
          procedure_type: procedureType,
          content: finalContent,
          signed_at: new Date().toISOString(),
          dentist_id: selectedDentistId || null,
          clinic_id: activeClinic?.id || patient.clinic_id || null,
          signature_data: signatureDataUrl,
        };

        const { data, error } = await supabase
          .from("patient_consents")
          .insert([payload])
          .select("*")
          .single();

        if (error) {
          console.error("Error guardando documento firmado:", error);
          alert("No se pudo guardar la firma en la base de datos.");
          return;
        }

        const insertedConsent = {
          ...data,
          is_minor: isMinor,
          guardian_name: isMinor ? cleanGuardian : null,
          guardian_relationship: isMinor ? guardianRelationship : null,
        };

        // El Aviso de Privacidad solo se guarda en la ficha (Consentimientos), sin abrir ni descargar PDF en automático
        if (!isPrivacyNotice) {
          await generateConsentPdf(
            insertedConsent,
            patient,
            activeClinic || null
          );
        }

        if (onSaved) {
          await onSaved(insertedConsent);
        }

        onClose?.();
      } catch (err) {
        console.error(err);
        alert("Ocurrió un error al guardar el documento.");
      }
    });
  };

  const canSubmit =
    !isSaving &&
    !!signatureDataUrl &&
    (!isMinor || !!guardianName.trim()) &&
    (isPrivacyNotice || dentists.length > 0);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 overscroll-none">
      <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">
              {isPrivacyNotice
                ? "Aviso de privacidad obligatorio · Registro de paciente"
                : `Consentimiento informado · ${
                    CONSENT_TEMPLATES[procedureType]?.label || procedureType
                  }`}
            </h2>
            {lockClose && (
              <p className="text-[11px] text-amber-700 mt-0.5">
                Requisito obligatorio: debes capturar la firma para concluir el alta.
              </p>
            )}
          </div>

          {!lockClose && (
            <button
              type="button"
              disabled={isSaving}
              onClick={handleAttemptClose}
              className="text-xs text-slate-400 hover:text-slate-600 disabled:opacity-50"
            >
              Cerrar
            </button>
          )}
        </div>

        <div className="px-6 py-4 overflow-y-auto space-y-4">
          {isMinor && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-3">
              <div className="font-semibold">
                Paciente menor de edad: el menor no firma este documento; todo lo realiza y firma su tutor legal.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-amber-900 mb-1">
                    Nombre completo del tutor legal *
                  </label>
                  <input
                    type="text"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="Ej. María López Hernández"
                    className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-amber-900 mb-1">
                    Parentesco / representación
                  </label>
                  <select
                    value={guardianRelationship}
                    onChange={(e) => setGuardianRelationship(e.target.value)}
                    className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {GUARDIAN_RELATIONSHIPS.map((rel) => (
                      <option key={rel} value={rel}>
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-slate-500 mb-1">
                Paciente:{" "}
                <span className="font-medium text-slate-800">
                  {patient.name}
                </span>
                {isMinor && (
                  <span className="ml-2 inline-flex px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-medium">
                    Menor de edad
                  </span>
                )}
              </p>
              <p className="text-slate-500">Fecha: {todayText}</p>
            </div>

            {!isPrivacyNotice ? (
              <div>
                <p className="text-slate-500 mb-1">
                  Odontólogo que realiza el procedimiento
                </p>
                {isLoadingDentists ? (
                  <p className="text-[11px] text-slate-400">
                    Cargando odontólogos...
                  </p>
                ) : dentists.length === 0 ? (
                  <p className="text-[11px] text-rose-500">
                    No hay odontólogos registrados. Ve a la sección Clínica y
                    agrega al menos uno.
                  </p>
                ) : (
                  <select
                    className="w-full border border-slate-200 rounded-lg px-2 py-1 bg-white text-slate-700 text-xs"
                    value={selectedDentistId}
                    onChange={(e) => setSelectedDentistId(e.target.value)}
                  >
                    {dentists.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name}
                        {d.tipo ? ` · ${d.tipo}` : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 text-[11px] text-emerald-900">
                Responsable:{" "}
                <span className="font-semibold">
                  {activeClinic?.name || "Clínica"}
                </span>
              </div>
            )}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700 whitespace-pre-line">
            {consentText}
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700 mb-1">
              {isMinor
                ? "Firma del tutor legal (obligatoria)"
                : "Firma del paciente"}
            </p>
            <p className="text-[11px] text-slate-500 mb-2">
              {isMinor
                ? "El paciente menor de edad no firma; pide al tutor legal que firme sobre la pantalla."
                : "Pide al paciente que firme con el dedo o un stylus sobre la pantalla."}
            </p>
            <SignaturePad onChange={setSignatureDataUrl} />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex justify-between items-center gap-2">
          <div>
            {isPrivacyNotice && typeof onBackToForm === "function" && !isSaving && (
              <button
                type="button"
                onClick={onBackToForm}
                className="text-xs px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 font-medium"
              >
                ← Corregir datos
              </button>
            )}
          </div>

          <div className="flex justify-end gap-2">
            {!lockClose && (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleAttemptClose}
                className="text-xs px-3 py-2 rounded-xl border border-slate-200 text-slate-600 disabled:opacity-50"
              >
                Cancelar
              </button>
            )}
            <button
              type="button"
              disabled={!canSubmit}
              onClick={handleGenerate}
              className="text-xs px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {isSaving
                ? "Guardando..."
                : isPrivacyNotice
                ? "Firmar Aviso y completar registro"
                : "Guardar y generar PDF"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}