// src/pages/PatientDetailPage.jsx
import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { supabase } from "../lib/supabaseClient";
import ConsentModal from "../components/ConsentModal";
import { CONSENT_TEMPLATES } from "../constants/consentTemplates";
import { generateConsentPdf } from "../utils/generateConsentPdf";
import { useClinic } from "../context/ClinicContext";
import { useSubmitLock } from "../hooks/useSubmitLock";

const CARNET_BASE_URL = "https://agenda-salud-one.vercel.app";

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
  return `${fecha}, ${hora}`;
}

function parseDateOnly(dateValue) {
  if (!dateValue) return null;

  if (dateValue instanceof Date) return dateValue;

  if (typeof dateValue === "string") {
    const [year, month, day] = dateValue.split("-").map(Number);
    if (year && month && day) {
      return new Date(year, month - 1, day);
    }
  }

  const d = new Date(dateValue);
  return Number.isNaN(d.getTime()) ? null : d;
}

function calculateAge(dateValue) {
  const birth = parseDateOnly(dateValue);
  if (!birth) return null;

  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();

  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

function formatWhatsAppPhone(rawPhone) {
  if (!rawPhone) return "";
  const digits = String(rawPhone).replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `52${digits}`;
  return digits;
}

export default function PatientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const {
    activeClinic,
    myRole,
    canDeletePatient,
    canWriteClinicalNotes,
    canWriteConsents,
    canUploadPatientFiles,
    canDeletePatientFiles,
  } = useClinic();

  const { isSubmitting: savingNote, runLocked: runNoteLock } = useSubmitLock();
  const { isSubmitting: uploadingFile, runLocked: runFileLock } = useSubmitLock();
  const { isSubmitting: deletingPatient, runLocked: runDeleteLock } = useSubmitLock();
  const { isSubmitting: busyAction, runLocked: runActionLock } = useSubmitLock();

  const [patient, setPatient] = useState(null);
  const [clinicNameById, setClinicNameById] = useState({});
  const [appointments, setAppointments] = useState([]);
  const [payments, setPayments] = useState([]);
  const [consents, setConsents] = useState([]);
  const [isConsentOpen, setIsConsentOpen] = useState(false);
  const [procedureType, setProcedureType] = useState("extraccion");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const [clinicalNotes, setClinicalNotes] = useState([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [newNote, setNewNote] = useState("");

  const [files, setFiles] = useState([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [fileError, setFileError] = useState("");

  const [isQrOpen, setIsQrOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const guardNoPerm = (msg = "No tienes permisos para realizar esta acción.") => {
    alert(msg);
    return false;
  };

  const refreshConsents = async () => {
    if (!patient?.id) return;
    const { data, error } = await supabase
      .from("patient_consents")
      .select(
        "id, procedure_type, signed_at, created_at, content, dentist_id, signature_data, clinic_id"
      )
      .eq("patient_id", patient.id)
      .order("created_at", { ascending: false });

    if (!error && data) {
      setConsents(data);
    }
  };

  const ensureCarnetToken = async (targetPatient) => {
    if (targetPatient?.carnet_token) return targetPatient.carnet_token;

    const newToken =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    const { error } = await supabase
      .from("patients")
      .update({ carnet_token: newToken })
      .eq("id", targetPatient.id);

    if (error) {
      console.error("Error asignando carnet_token:", error);
      throw error;
    }

    setPatient((prev) => (prev ? { ...prev, carnet_token: newToken } : prev));
    return newToken;
  };

  const handleOpenQrModal = async () => {
    if (!patient) return;
    try {
      await ensureCarnetToken(patient);
      setCopiedLink(false);
      setIsQrOpen(true);
    } catch {
      alert("No se pudo generar el enlace del Carnet QR.");
    }
  };

  const carnetUrl = patient?.carnet_token
    ? `${CARNET_BASE_URL}/carnet/${patient.carnet_token}`
    : "";

  const handleCopyCarnetUrl = async () => {
    if (!carnetUrl) return;
    try {
      await navigator.clipboard.writeText(carnetUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      alert(`Enlace del carnet: ${carnetUrl}`);
    }
  };

  const handleShareWhatsApp = () => {
    if (!carnetUrl || !patient) return;
    const phone = formatWhatsAppPhone(patient.phone);
    const message = encodeURIComponent(
      `Hola ${patient.name}, aquí tienes tu Carnet Digital de ${
        activeClinic?.name || "tu clínica"
      } para consultar tu próxima cita y pagos:\n${carnetUrl}`
    );
    const url = phone
      ? `https://wa.me/${phone}?text=${message}`
      : `https://wa.me/?text=${message}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleDeleteConsent = async (consentId) => {
    if (!canWriteConsents) return guardNoPerm("No tienes permisos para eliminar consentimientos.");

    const confirmar = window.confirm(
      "¿Seguro que deseas eliminar este consentimiento? Esta acción no se puede deshacer."
    );
    if (!confirmar) return;

    await runActionLock(async () => {
      try {
        const { error } = await supabase
          .from("patient_consents")
          .delete()
          .eq("id", consentId);

        if (error) {
          console.error("Error eliminando consentimiento:", error);
          alert("No se pudo eliminar el consentimiento.");
          return;
        }

        setConsents((prev) => prev.filter((c) => c.id !== consentId));
      } catch (err) {
        console.error("Error eliminando consentimiento:", err);
        alert("Ocurrió un error al eliminar el consentimiento.");
      }
    });
  };

  const handleViewConsent = async (consent) => {
    if (!patient) return;
    const consentClinic =
      (consent?.clinic_id && clinicNameById[consent.clinic_id]
        ? { id: consent.clinic_id, name: clinicNameById[consent.clinic_id] }
        : null) || activeClinic || null;
    await generateConsentPdf(consent, patient, consentClinic);
  };

  const handleAddClinicalNote = async () => {
    if (!canWriteClinicalNotes) return guardNoPerm("No tienes permisos para agregar notas de evolución.");
    if (!activeClinic || !patient) return;
    if (!newNote.trim()) return;

    await runNoteLock(async () => {
      try {
        const payload = {
          clinic_id: activeClinic.id,
          patient_id: patient.id,
          dentist_id: patient.dentist_id || null,
          note: newNote.trim(),
        };

        const { data, error } = await supabase
          .from("clinical_notes")
          .insert([payload])
          .select()
          .maybeSingle();

        if (error) throw error;

        setClinicalNotes((prev) => (data ? [data, ...prev] : prev));
        setNewNote("");
      } catch (err) {
        console.error("Error guardando nota clínica:", err);
        alert("No se pudo guardar la nota clínica.");
      }
    });
  };

  const handleDeleteClinicalNote = async (noteId) => {
    if (!canWriteClinicalNotes) return guardNoPerm("No tienes permisos para eliminar notas de evolución.");

    const confirmar = window.confirm(
      "¿Eliminar esta nota de evolución? Esta acción no se puede deshacer."
    );
    if (!confirmar) return;

    await runActionLock(async () => {
      try {
        const { error } = await supabase
          .from("clinical_notes")
          .delete()
          .eq("id", noteId);

        if (error) throw error;

        setClinicalNotes((prev) => prev.filter((n) => n.id !== noteId));
      } catch (err) {
        console.error("Error eliminando nota clínica:", err);
        alert("No se pudo eliminar la nota clínica.");
      }
    });
  };

  const handleUploadFile = async (event) => {
    if (!canUploadPatientFiles) {
      event.target.value = "";
      return guardNoPerm("No tienes permisos para subir archivos.");
    }

    const selectedFiles = Array.from(event.target.files || []);
    if (!selectedFiles.length) return;

    if (!patient || !activeClinic) {
      alert("Selecciona una clínica y un paciente válidos.");
      event.target.value = "";
      return;
    }

    const remainingSlots = 15 - files.length;
    if (remainingSlots <= 0) {
      const msg =
        "Este paciente ya tiene el máximo de 15 archivos. Elimina alguno para subir uno nuevo.";
      alert(msg);
      setFileError(msg);
      event.target.value = "";
      return;
    }

    const filesToUpload = selectedFiles.slice(0, remainingSlots);
    if (selectedFiles.length > remainingSlots) {
      alert(
        `Solo se subirán ${remainingSlots} archivo(s) porque el límite es de 15 por paciente.`
      );
    }

    setFileError("");

    await runFileLock(async () => {
      try {
        const uploaded = [];

        for (const file of filesToUpload) {
          const path = `${activeClinic.id}/${patient.id}/${Date.now()}-${file.name}`;

          const { error: uploadError } = await supabase.storage
            .from("patient-files")
            .upload(path, file);

          if (uploadError) {
            console.error("Error de Storage:", uploadError);
            throw uploadError;
          }

          const { data, error: insertError } = await supabase
            .from("patient_files")
            .insert({
              clinic_id: activeClinic.id,
              patient_id: patient.id,
              file_name: file.name,
              file_type: file.type,
              file_size: file.size,
              storage_path: path,
            })
            .select()
            .maybeSingle();

          if (insertError) {
            console.error("Error insertando en patient_files:", insertError);
            throw insertError;
          }

          if (data) uploaded.push(data);
        }

        setFiles((prev) => [...uploaded, ...prev]);
      } catch (err) {
        console.error("Error al subir archivo(s):", err);
        const msg =
          err?.message ||
          "No se pudo subir el archivo. Revisa la consola para más detalles.";
        setFileError(msg);
        alert(msg);
      } finally {
        event.target.value = "";
      }
    });
  };

  const handleDownloadFile = async (file) => {
    try {
      const { data, error } = await supabase.storage
        .from("patient-files")
        .createSignedUrl(file.storage_path, 60);

      if (error) throw error;

      window.open(data.signedUrl, "_blank");
    } catch (err) {
      console.error("Error al descargar archivo:", err);
      alert("No se pudo descargar el archivo.");
    }
  };

  const handleDeletePatient = async () => {
    if (!canDeletePatient) return guardNoPerm("No tienes permisos para eliminar pacientes.");
    if (!patient || !activeClinic) return;

    const confirmar = window.confirm(
      `¿Eliminar al paciente "${patient.name}" de esta clínica? Esta acción no se puede deshacer.`
    );
    if (!confirmar) return;

    await runDeleteLock(async () => {
      try {
        const { error: linkError } = await supabase
          .from("patient_clinics")
          .delete()
          .eq("patient_id", patient.id)
          .eq("clinic_id", activeClinic.id);

        if (linkError) {
          console.error("Error quitando vínculo en patient_clinics:", linkError);
          throw new Error("No se pudo desvincular el paciente de la clínica.");
        }

        const { data: remainingLinks, error: remainingError } = await supabase
          .from("patient_clinics")
          .select("id")
          .eq("patient_id", patient.id)
          .limit(1);

        if (!remainingError && (!remainingLinks || remainingLinks.length === 0)) {
          const { data: patientFiles, error: filesError } = await supabase
            .from("patient_files")
            .select("id, storage_path")
            .eq("patient_id", patient.id);

          if (!filesError && patientFiles && patientFiles.length > 0) {
            const paths = patientFiles.map((f) => f.storage_path).filter(Boolean);
            if (paths.length > 0) {
              await supabase.storage.from("patient-files").remove(paths);
            }
          }

          const { error: patientError } = await supabase
            .from("patients")
            .delete()
            .eq("id", patient.id);

          if (patientError) {
            console.error("Error borrando paciente:", patientError);
            throw new Error("No se pudo borrar el paciente.");
          }
        }

        alert("Paciente desvinculado de esta clínica correctamente.");
        navigate("/pacientes");
      } catch (err) {
        console.error("Error en la eliminación del paciente:", err);
        alert(err.message || "Ocurrió un error al borrar el paciente.");
      }
    });
  };

  const handleDeleteFile = async (file) => {
    if (!canDeletePatientFiles) return guardNoPerm("No tienes permisos para eliminar archivos.");

    const confirmar = window.confirm(
      `¿Seguro que deseas eliminar el archivo "${file.file_name}"?`
    );
    if (!confirmar) return;

    await runActionLock(async () => {
      try {
        const { error: storageError } = await supabase.storage
          .from("patient-files")
          .remove([file.storage_path]);

        if (storageError) throw storageError;

        const { error: dbError } = await supabase
          .from("patient_files")
          .delete()
          .eq("id", file.id);

        if (dbError) throw dbError;

        setFiles((prev) => prev.filter((f) => f.id !== file.id));
      } catch (err) {
        console.error("Error al eliminar archivo:", err);
        alert("No se pudo eliminar el archivo.");
      }
    });
  };

  useEffect(() => {
    const loadAll = async () => {
      try {
        setLoading(true);
        setErrorMsg("");

        if (!activeClinic) {
          setPatient(null);
          setClinicNameById({});
          setAppointments([]);
          setPayments([]);
          setConsents([]);
          setClinicalNotes([]);
          setFiles([]);
          setErrorMsg(
            "Selecciona una clínica activa en el módulo Clínica para ver esta ficha."
          );
          return;
        }

        const { data: linkData, error: linkError } = await supabase
          .from("patient_clinics")
          .select("expediente, dentist_id")
          .eq("patient_id", id)
          .eq("clinic_id", activeClinic.id)
          .maybeSingle();

        if (linkError) {
          console.error("Error verificando vínculo en patient_clinics:", linkError);
          setErrorMsg("No se pudo verificar la pertenencia del paciente a la clínica.");
          return;
        }

        const { data: patientData, error: patientError } = await supabase
          .from("patients")
          .select(
            `
            id,
            name,
            phone,
            sex,
            expediente,
            birthdate,
            has_allergies,
            allergy_notes,
            has_conditions,
            condition_notes,
            notes,
            tags,
            dentist_id,
            clinic_id,
            carnet_token,
            created_at,
            address,
            chief_complaint,
            current_medications,
            surgeries,
            pregnancy_or_lactation,
            habits_notes,
            emergency_contact_name,
            emergency_contact_phone
          `
          )
          .eq("id", id)
          .maybeSingle();

        if (patientError) {
          console.error("Error cargando paciente:", patientError);
          setErrorMsg("No se pudo cargar la información del paciente.");
          return;
        }

        const belongsToActiveClinic =
          Boolean(linkData) || patientData?.clinic_id === activeClinic.id;

        if (!patientData || !belongsToActiveClinic) {
          setErrorMsg("El paciente no pertenece a la clínica activa.");
          setPatient(null);
          return;
        }

        const effectiveDentistId = linkData?.dentist_id ?? patientData.dentist_id ?? null;
        const effectiveExpediente = linkData?.expediente ?? patientData.expediente ?? null;

        let dentistName = null;
        let dentistCedula = null;
        if (effectiveDentistId) {
          const { data: dentist, error: dentistError } = await supabase
            .from("dentists")
            .select("full_name, cedula")
            .eq("id", effectiveDentistId)
            .maybeSingle();

          if (!dentistError && dentist) {
            dentistName = dentist.full_name;
            dentistCedula = dentist.cedula || null;
          }
        }

        setPatient({
          ...patientData,
          clinic_id: activeClinic.id,
          expediente: effectiveExpediente,
          dentist_id: effectiveDentistId,
          birthday: patientData.birthdate || null,
          allergyNotes: patientData.allergy_notes || "",
          conditionNotes: patientData.condition_notes || "",
          dentistName,
          dentistCedula,
          tags: (patientData.tags || "")
            .toString()
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        });

        const [
          { data: apptsData, error: apptsError },
          { data: paysData, error: paysError },
          { data: consentsData, error: consentsError },
          { data: notesData, error: notesError },
          { data: filesData, error: filesError },
        ] = await Promise.all([
          supabase
            .from("appointments")
            .select("id, scheduled_at, reason, status, clinic_id")
            .eq("patient_id", id)
            .order("scheduled_at", { ascending: false }),
          supabase
            .from("payments")
            .select("id, amount, method, paid_at, notes, clinic_id")
            .eq("patient_id", id)
            .order("paid_at", { ascending: false }),
          supabase
            .from("patient_consents")
            .select(
              "id, procedure_type, signed_at, created_at, content, dentist_id, signature_data, clinic_id"
            )
            .eq("patient_id", id)
            .order("created_at", { ascending: false }),
          supabase
            .from("clinical_notes")
            .select("id, note, created_at, clinic_id, patient_id")
            .eq("patient_id", id)
            .order("created_at", { ascending: false }),
          supabase
            .from("patient_files")
            .select(
              "id, file_name, file_type, file_size, storage_path, created_at, clinic_id, patient_id"
            )
            .eq("patient_id", id)
            .order("created_at", { ascending: false }),
        ]);

        if (apptsError) console.error("Error cargando citas:", apptsError);
        else setAppointments(apptsData || []);

        if (paysError) console.error("Error cargando pagos:", paysError);
        else setPayments(paysData || []);

        if (consentsError) console.error("Error cargando consentimientos:", consentsError);
        else setConsents(consentsData || []);

        setLoadingNotes(true);
        if (notesError) console.error("Error cargando notas clínicas:", notesError);
        else setClinicalNotes(notesData || []);
        setLoadingNotes(false);

        setFilesLoading(true);
        setFileError("");
        if (filesError) {
          console.error("Error cargando archivos:", filesError);
          setFileError("No se pudieron cargar los archivos adjuntos.");
        } else {
          setFiles(filesData || []);
        }
        setFilesLoading(false);

        const clinicIds = Array.from(
          new Set(
            [
              activeClinic.id,
              ...(apptsData || []).map((r) => r.clinic_id),
              ...(paysData || []).map((r) => r.clinic_id),
              ...(consentsData || []).map((r) => r.clinic_id),
              ...(notesData || []).map((r) => r.clinic_id),
              ...(filesData || []).map((r) => r.clinic_id),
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
      } catch (e) {
        console.error("Error inesperado:", e);
        setErrorMsg("No se pudo cargar la información del paciente.");
        setLoadingNotes(false);
        setFilesLoading(false);
      } finally {
        setLoading(false);
      }
    };

    if (id) loadAll();
  }, [id, activeClinic]);

  if (loading) {
    return (
      <div className="p-4 sm:p-6 md:p-8 min-w-0">
        <button className="text-sm text-emerald-600 mb-4" onClick={() => navigate(-1)}>
          ← Volver a pacientes
        </button>
        <p className="text-slate-500 text-sm">Cargando paciente...</p>
      </div>
    );
  }

  if (errorMsg || !patient) {
    return (
      <div className="p-4 sm:p-6 md:p-8 min-w-0">
        <button className="text-sm text-emerald-600 mb-4" onClick={() => navigate(-1)}>
          ← Volver a pacientes
        </button>
        <div className="bg-red-50 border border-red-100 text-red-700 px-4 py-3 rounded-xl text-sm break-words">
          {errorMsg || "No se pudo cargar la información del paciente."}
        </div>
      </div>
    );
  }

  const age = calculateAge(patient.birthday);
  const hasAlerts = patient.has_allergies || patient.has_conditions;
  const birthDateParsed = parseDateOnly(patient.birthday);
  const showRoleHint = myRole === "staff" || myRole === "receptionist";

  const renderClinicBadge = (clinicId) => {
    const label = clinicId ? clinicNameById[clinicId] || "Sucursal" : null;
    if (!label) return null;
    return (
      <span className="whitespace-nowrap text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
        {label}
      </span>
    );
  };

  return (
    <div className="p-3 sm:p-6 md:p-8 max-w-6xl mx-auto min-w-0">
      <button className="text-sm text-emerald-600 mb-4" onClick={() => navigate(-1)}>
        ← Volver a pacientes
      </button>

      {showRoleHint && (
        <div className="mb-4 bg-slate-50 border border-slate-200 text-slate-700 px-4 py-3 rounded-xl text-xs break-words">
          Estás en modo <span className="font-semibold">{myRole}</span>. Algunas acciones están deshabilitadas según permisos.
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl md:text-3xl font-semibold text-slate-900 break-words">
            {patient.name}
          </h1>
          <p className="text-sm text-slate-500 break-words">
            Historial clínico y financiero unificado del paciente.
          </p>

          {activeClinic && (
            <p className="text-[11px] text-slate-500 mt-1 break-words">
              Clínica activa: <span className="font-medium">{activeClinic.name}</span>
            </p>
          )}

          {hasAlerts && (
            <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
              <span>⚠</span>
              <span>
                {patient.has_allergies && patient.has_conditions
                  ? "Tiene alergias y enfermedades importantes"
                  : patient.has_allergies
                  ? "Tiene alergias"
                  : "Tiene enfermedades importantes"}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col items-start md:items-end gap-1.5 text-xs text-slate-500 shrink-0">
          {patient.expediente && (
            <div>
              Expediente: <span className="font-medium">{patient.expediente}</span>
            </div>
          )}
          {patient.phone && <div>Tel: {patient.phone}</div>}
          {patient.dentistName && (
            <div className="break-words">
              Odontólogo responsable: <span className="font-medium">{patient.dentistName}</span>
            </div>
          )}
          {patient.dentistCedula && <div>Cédula profesional: {patient.dentistCedula}</div>}
          {patient.created_at && (
            <div>
              Registrado el{" "}
              {new Date(patient.created_at).toLocaleDateString("es-MX", {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 mt-2">
            <button
              type="button"
              onClick={handleOpenQrModal}
              className="whitespace-nowrap inline-flex items-center rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700"
            >
              Carnet QR
            </button>

            {canDeletePatient && (
              <button
                type="button"
                onClick={handleDeletePatient}
                disabled={deletingPatient}
                className="whitespace-nowrap inline-flex items-center rounded-xl border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
              >
                {deletingPatient ? "Eliminando…" : "Eliminar paciente"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tarjetas principales */}
      <div className="grid md:grid-cols-3 gap-4 mb-6">
        <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 min-w-0">
          <h2 className="text-sm font-semibold text-slate-700 mb-3">Información general</h2>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400">Nombre</dt>
              <dd className="text-slate-800 break-words">{patient.name}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400">Teléfono</dt>
              <dd className="text-slate-800 break-words">{patient.phone || "—"}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400">Sexo</dt>
              <dd className="text-slate-800">
                {patient.sex === "M" ? "Masculino" : patient.sex === "F" ? "Femenino" : "No registrado"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400">Fecha de nacimiento</dt>
              <dd className="text-slate-800">
                {birthDateParsed
                  ? birthDateParsed.toLocaleDateString("es-MX", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })
                  : "No registrado"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400">Edad</dt>
              <dd className="text-slate-800">{age !== null ? `${age} años` : "—"}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400">Núm. de expediente</dt>
              <dd className="text-slate-800 break-words">{patient.expediente || "No asignado"}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400">Odontólogo responsable</dt>
              <dd className="text-slate-800 break-words">{patient.dentistName || "No asignado"}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400">Cédula profesional</dt>
              <dd className="text-slate-800 break-words">{patient.dentistCedula || "No registrada"}</dd>
            </div>
            <div className="sm:col-span-2 min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400">Domicilio</dt>
              <dd className="text-slate-800 break-words">{patient.address || "No registrado"}</dd>
            </div>
            <div className="sm:col-span-2 min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400">Contacto de emergencia</dt>
              <dd className="text-slate-800 break-words">
                {patient.emergency_contact_name
                  ? `${patient.emergency_contact_name}${
                      patient.emergency_contact_phone ? ` · ${patient.emergency_contact_phone}` : ""
                    }`
                  : "No registrado"}
              </dd>
            </div>
            <div className="sm:col-span-2 min-w-0">
              <dt className="text-xs uppercase tracking-wide text-slate-400 mb-1">Etiquetas</dt>
              <dd>
                {patient.tags && patient.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {patient.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-full text-xs bg-emerald-50 text-emerald-700 border border-emerald-100 break-words"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-slate-500 text-sm">Sin etiquetas</span>
                )}
              </dd>
            </div>
          </dl>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 min-w-0">
          <h2 className="text-sm font-semibold text-slate-700 mb-3">Notas clínicas</h2>
          <div className="space-y-3 text-sm text-slate-700">
            {patient.has_allergies && (
              <div className="border border-amber-200 bg-amber-50 text-amber-900 rounded-xl px-3 py-2 text-xs flex gap-2">
                <span className="shrink-0">⚠</span>
                <div className="min-w-0 break-words">
                  <div className="font-semibold">Alergias</div>
                  <div>{patient.allergyNotes || "No especificadas."}</div>
                </div>
              </div>
            )}
            {patient.has_conditions && (
              <div className="border border-amber-200 bg-amber-50 text-amber-900 rounded-xl px-3 py-2 text-xs flex gap-2">
                <span className="shrink-0">⚠</span>
                <div className="min-w-0 break-words">
                  <div className="font-semibold">Enfermedades / condiciones</div>
                  <div>{patient.conditionNotes || "No especificadas."}</div>
                </div>
              </div>
            )}
            {patient.notes && (
              <div className="min-w-0">
                <div className="text-xs uppercase tracking-wide text-slate-400 mb-1">Observaciones</div>
                <p className="text-slate-700 whitespace-pre-line break-words">{patient.notes}</p>
              </div>
            )}
            {!patient.notes && !patient.has_allergies && !patient.has_conditions && (
              <p className="text-xs text-slate-400">Sin notas clínicas registradas.</p>
            )}
          </div>
        </div>
      </div>

      {/* Secciones de historial unificado */}
      <div className="grid md:grid-cols-2 gap-4">
        {/* Historial de citas */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-700">Historial de citas</h2>
            <Link to="/agenda" className="whitespace-nowrap text-xs text-emerald-600 hover:underline">
              Ir a agenda
            </Link>
          </div>
          {appointments.length === 0 ? (
            <p className="text-xs text-slate-400">Aún no hay citas registradas para este paciente.</p>
          ) : (
            <div className="space-y-2.5 text-sm max-h-72 overflow-y-auto pr-1">
              {appointments.map((appt) => (
                <div
                  key={appt.id}
                  className="border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 min-w-0"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 break-words">
                      {appt.reason || "Cita sin descripción"}
                    </div>
                    <div className="text-xs text-slate-500">{formatDateTime(appt.scheduled_at)}</div>
                  </div>
                  <div className="flex flex-wrap sm:flex-col items-start sm:items-end gap-1 shrink-0">
                    {renderClinicBadge(appt.clinic_id)}
                    <span
                      className={`whitespace-nowrap text-xs px-2 py-0.5 rounded-full ${
                        appt.status === "Atendida"
                          ? "bg-emerald-50 text-emerald-700"
                          : appt.status === "Cancelada"
                          ? "bg-rose-50 text-rose-700"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {appt.status || "Programada"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Historial de pagos */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-700">Historial de pagos</h2>
            <Link to="/pagos" className="whitespace-nowrap text-xs text-emerald-600 hover:underline">
              Ir a módulo de pagos
            </Link>
          </div>
          {payments.length === 0 ? (
            <p className="text-xs text-slate-400">Aún no hay pagos registrados para este paciente.</p>
          ) : (
            <div className="space-y-2.5 text-sm max-h-72 overflow-y-auto pr-1">
              {payments.map((pay) => (
                <div
                  key={pay.id}
                  className="border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2 min-w-0"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-800">
                        ${Number(pay.amount).toFixed(2)} MXN
                      </span>
                      {renderClinicBadge(pay.clinic_id)}
                    </div>
                    <div className="text-xs text-slate-500 break-words">
                      {pay.method} · {pay.paid_at ? formatDateTime(pay.paid_at) : "Sin fecha"}
                    </div>
                    {pay.notes && <div className="text-xs text-slate-500 break-words mt-0.5">{pay.notes}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Consentimientos informados */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 mb-3">
            <h2 className="text-sm font-semibold text-slate-700">Consentimientos informados</h2>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-600 bg-white max-w-full"
                value={procedureType}
                onChange={(e) => setProcedureType(e.target.value)}
              >
                {Object.entries(CONSENT_TEMPLATES).map(([key, value]) => (
                  <option key={key} value={key}>
                    {value.label}
                  </option>
                ))}
              </select>
              {canWriteConsents && (
                <button
                  type="button"
                  onClick={() => setIsConsentOpen(true)}
                  className="whitespace-nowrap shrink-0 text-xs px-3 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  Nuevo consentimiento
                </button>
              )}
            </div>
          </div>

          {consents.length === 0 ? (
            <p className="text-xs text-slate-400">Aún no hay consentimientos registrados para este paciente.</p>
          ) : (
            <div className="space-y-2.5 text-xs max-h-72 overflow-y-auto pr-1">
              {consents.map((c) => (
                <div
                  key={c.id}
                  className="border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-800 break-words">
                        {CONSENT_TEMPLATES[c.procedure_type]?.label || c.procedure_type}
                      </span>
                      {renderClinicBadge(c.clinic_id)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Firmado:{" "}
                      {c.signed_at
                        ? new Date(c.signed_at).toLocaleString("es-MX", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "Sin fecha"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleViewConsent(c)}
                      className="whitespace-nowrap text-xs px-3 py-1.5 rounded-xl border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                    >
                      Visualizar
                    </button>
                    {canWriteConsents && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleDeleteConsent(c.id)}
                        className="whitespace-nowrap text-xs px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Notas de evolución */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-700">Notas de evolución</h2>
            {loadingNotes && <span className="text-[11px] text-slate-400">Cargando notas…</span>}
          </div>

          {canWriteClinicalNotes && (
            <div className="mb-3">
              <textarea
                rows={2}
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Escribe una nota breve de la evolución de esta consulta o tratamiento…"
              />
              <div className="flex justify-end mt-2">
                <button
                  type="button"
                  onClick={handleAddClinicalNote}
                  disabled={savingNote || !newNote.trim()}
                  className="whitespace-nowrap text-xs px-3 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {savingNote ? "Guardando…" : "Agregar nota"}
                </button>
              </div>
            </div>
          )}

          {clinicalNotes.length === 0 ? (
            <p className="text-xs text-slate-400">Aún no hay notas de evolución para este paciente.</p>
          ) : (
            <div className="space-y-2.5 text-xs max-h-72 overflow-y-auto pr-1">
              {clinicalNotes.map((n) => (
                <div key={n.id} className="border border-slate-200 rounded-xl p-3 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-slate-500">{formatDateTime(n.created_at)}</span>
                      {renderClinicBadge(n.clinic_id)}
                    </div>
                    {canWriteClinicalNotes && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleDeleteClinicalNote(n.id)}
                        className="whitespace-nowrap text-xs text-rose-600 hover:text-rose-700 disabled:opacity-60"
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                  <p className="text-slate-700 whitespace-pre-line break-words">{n.note}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Archivos adjuntos */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 md:col-span-2 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 mb-3">
            <h2 className="text-sm font-semibold text-slate-700">Archivos adjuntos</h2>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
              <span className="whitespace-nowrap">{files.length} / 15 archivos</span>
              {canUploadPatientFiles ? (
                <label className="whitespace-nowrap shrink-0 inline-flex items-center px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 cursor-pointer">
                  {uploadingFile ? "Subiendo..." : "Subir archivo(s)"}
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleUploadFile}
                    disabled={uploadingFile || files.length >= 15}
                  />
                </label>
              ) : (
                <span className="text-[11px] text-slate-400">No tienes permisos para subir archivos.</span>
              )}
            </div>
          </div>

          {fileError && <p className="text-[11px] text-red-600 mb-2 break-words">{fileError}</p>}

          {filesLoading ? (
            <p className="text-xs text-slate-400">Cargando archivos…</p>
          ) : files.length === 0 ? (
            <p className="text-xs text-slate-400">Aún no hay archivos adjuntos para este paciente.</p>
          ) : (
            <ul className="space-y-2.5 text-xs max-h-72 overflow-y-auto pr-1">
              {files.map((f) => (
                <li
                  key={f.id}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border border-slate-200 rounded-xl p-3 min-w-0"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-800 truncate">{f.file_name}</span>
                      {renderClinicBadge(f.clinic_id)}
                    </div>
                    <div className="text-[11px] text-slate-500 break-words">
                      {f.file_type || "Tipo desconocido"} ·{" "}
                      {f.file_size ? `${(f.file_size / 1024).toFixed(1)} KB` : "Tamaño desconocido"} ·{" "}
                      {f.created_at
                        ? new Date(f.created_at).toLocaleString("es-MX", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDownloadFile(f)}
                      className="whitespace-nowrap text-xs px-3 py-1.5 rounded-xl border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                    >
                      Ver / descargar
                    </button>
                    {canDeletePatientFiles && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleDeleteFile(f)}
                        className="whitespace-nowrap text-xs px-3 py-1.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Modal Carnet QR */}
      {isQrOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-sm w-full p-5 text-center space-y-4">
            <div className="flex items-start justify-between gap-2 text-left">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Carnet Digital del Paciente</h3>
                <p className="text-xs text-slate-500">{patient.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsQrOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-sm px-2 py-0.5 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col items-center justify-center">
              {carnetUrl && <QRCodeSVG value={carnetUrl} size={180} level="M" />}
              <p className="text-[11px] text-slate-500 mt-3 break-all">{carnetUrl}</p>
            </div>

            <p className="text-xs text-slate-600">
              Al escanear este código desde su celular, el paciente verá su próxima cita y pagos realizados sin iniciar sesión.
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleCopyCarnetUrl}
                className="text-xs font-medium px-3 py-2 rounded-xl border border-slate-300 text-slate-800 hover:bg-slate-50"
              >
                {copiedLink ? "¡Copiado!" : "Copiar enlace"}
              </button>

              <button
                type="button"
                onClick={handleShareWhatsApp}
                className="text-xs font-medium px-3 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
              >
                Enviar por WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      {isConsentOpen && canWriteConsents && (
        <ConsentModal
          isOpen={isConsentOpen}
          onClose={() => setIsConsentOpen(false)}
          patient={patient}
          procedureType={procedureType}
          onSaved={refreshConsents}
        />
      )}
    </div>
  );
}