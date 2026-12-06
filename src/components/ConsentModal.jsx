// src/components/ConsentModal.jsx
import { useState, useMemo, useEffect } from "react";
import SignaturePad from "./SignaturePad";
import {
  CONSENT_TEMPLATES,
  fillTemplate,
} from "../constants/consentTemplates";
import { supabase } from "../lib/supabaseClient";
import { generateConsentPdf } from "../utils/generateConsentPdf";
import { useClinic } from "../context/ClinicContext";

export default function ConsentModal({
  isOpen,
  onClose,
  patient,
  procedureType = "extraccion",
  onSaved,
}) {
  const [signatureDataUrl, setSignatureDataUrl] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  // Odontólogos
  const [dentists, setDentists] = useState([]);
  const [selectedDentistId, setSelectedDentistId] = useState("");
  const [isLoadingDentists, setIsLoadingDentists] = useState(true);

  // Clínica activa
  const { activeClinic } = useClinic();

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
      // limpiar firma al abrir
      setSignatureDataUrl(null);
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
    });
  }, [procedureType, patient, todayText]);

  if (!isOpen || !patient) return null;

  const handleGenerate = async () => {
    if (!signatureDataUrl) {
      alert("Por favor pide al paciente que firme antes de generar el PDF.");
      return;
    }

    if (!selectedDentistId) {
      alert("Selecciona el odontólogo que realiza el procedimiento.");
      return;
    }

    try {
      setIsSaving(true);

      // Payload para Supabase
      const payload = {
        patient_id: patient.id,
        procedure_type: procedureType,
        content: consentText,
        signed_at: new Date().toISOString(),
        dentist_id: selectedDentistId,
        clinic_id: activeClinic?.id || null,
        signature_data: signatureDataUrl,
      };

      // 1) Guardar consentimiento en Supabase y recuperar registro completo
      const { data, error } = await supabase
        .from("patient_consents")
        .insert([payload])
        .select("*")
        .single();

      if (error) {
        console.error("Error guardando consentimiento:", error);
        alert("No se pudo guardar el consentimiento en la base de datos.");
        setIsSaving(false);
        return;
      }

      const insertedConsent = data;

      // 2) Generar PDF (ya puede usar datos de la clínica)
      await generateConsentPdf(
        insertedConsent,
        patient,
        activeClinic || null
      );

      // 3) Refrescar lista en el padre
      if (onSaved) {
        await onSaved(insertedConsent);
      }

      // 4) Cerrar modal
      onClose();
    } catch (err) {
      console.error(err);
      alert("Ocurrió un error al generar el PDF.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center">
          <h2 className="text-sm font-semibold text-slate-800">
            Consentimiento informado ·{" "}
            {CONSENT_TEMPLATES[procedureType]?.label}
          </h2>
          <button
            onClick={onClose}
            className="text-xs text-slate-400 hover:text-slate-600"
          >
            Cerrar
          </button>
        </div>

        <div className="px-6 py-4 overflow-y-auto space-y-4">
          <div className="grid md:grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-slate-500 mb-1">
                Paciente:{" "}
                <span className="font-medium">{patient.name}</span>
              </p>
              <p className="text-slate-500">Fecha: {todayText}</p>
            </div>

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
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700 whitespace-pre-line">
            {consentText}
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700 mb-1">
              Firma del paciente
            </p>
            <p className="text-[11px] text-slate-500 mb-2">
              Pide al paciente que firme con el dedo o un stylus sobre la
              pantalla.
            </p>
            <SignaturePad onChange={setSignatureDataUrl} />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-3 py-2 rounded-xl border border-slate-200 text-slate-600"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isSaving || dentists.length === 0 || !signatureDataUrl}
            onClick={handleGenerate}
            className="text-xs px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {isSaving ? "Guardando..." : "Guardar y generar PDF"}
          </button>
        </div>
      </div>
    </div>
  );
}