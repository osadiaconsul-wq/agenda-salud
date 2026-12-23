// src/pages/PatientsPage.jsx
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../context/AuthContext";
import { useClinic } from "../context/ClinicContext";
import ConsentModal from "../components/ConsentModal";
import PatientHandoffModal, {
  getPersistedLockState,
  setPersistedLockState,
} from "../components/PatientHandoffModal";
import { useMobileLock } from "../hooks/useMobileLock";
import { useSubmitLock } from "../hooks/useSubmitLock";

const PIN_STORAGE_PREFIX = "agendasalud_pin_v1_";

async function hashPinLocal(pin, salt) {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}:${pin}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function getStoredPinRecordLocal(userId) {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(`${PIN_STORAGE_PREFIX}${userId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function savePinRecordLocal(userId, hashHex, salt) {
  if (!userId) return;
  localStorage.setItem(
    `${PIN_STORAGE_PREFIX}${userId}`,
    JSON.stringify({ hash: hashHex, salt, updatedAt: Date.now() })
  );
}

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

function normalizeExpediente(value) {
  const v = (value ?? "").toString().trim();
  if (!v) return null;
  if (v.toLowerCase() === "sin asignar") return null;
  return v;
}

function isDuplicateExpedienteError(err) {
  const msg = (err?.message || "").toLowerCase();
  return (
    err?.code === "23505" ||
    msg.includes("duplicate key value") ||
    msg.includes("patients_expediente_key") ||
    msg.includes("patients_expediente_by_clinic") ||
    msg.includes("patient_clinics")
  );
}

function joinUniqueText(parts) {
  return parts
    .map((p) => (p || "").toString().trim())
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .join(", ");
}

export default function PatientsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeClinic, myRole, isClinicAdmin, membershipLoading } = useClinic();
  const { isSubmitting: isSavingPatient, runLocked: runPatientLock } = useSubmitLock();

  const [patients, setPatients] = useState([]);
  const [dentists, setDentists] = useState([]);
  const [signedPrivacyIds, setSignedPrivacyIds] = useState(() => new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [mode, setMode] = useState("create");
  const [editingPatient, setEditingPatient] = useState(null);
  const [isPatientEntryMode, setIsPatientEntryMode] = useState(false);
  const [isCorrectingBeforeSign, setIsCorrectingBeforeSign] = useState(false);

  const [linkCandidates, setLinkCandidates] = useState([]);
  const [searchingLinks, setSearchingLinks] = useState(false);
  const [linkingPatientId, setLinkingPatientId] = useState(null);

  const [isPinGuardOpen, setIsPinGuardOpen] = useState(false);
  const [pinGuardAction, setPinGuardAction] = useState(null);
  const [pinGuardInput, setPinGuardInput] = useState("");
  const [pinGuardError, setPinGuardError] = useState("");
  const [pinGuardInfo, setPinGuardInfo] = useState("");
  const [newGuardPin, setNewGuardPin] = useState("");
  const [confirmGuardPin, setConfirmGuardPin] = useState("");
  const [needsPinSetup, setNeedsPinSetup] = useState(false);
  const [guardCodeMode, setGuardCodeMode] = useState(false);
  const [guardEmailCode, setGuardEmailCode] = useState("");
  const [, setGuardResetCodeData] = useState(null);
  const [guardCodeVerified, setGuardCodeVerified] = useState(false);
  const [sendingGuardCode, setSendingGuardCode] = useState(false);
  const [verifyingGuardCode, setVerifyingGuardCode] = useState(false);

  const [handoffCreatedPatient, setHandoffCreatedPatient] = useState(null);
  const [handoffInitialStep, setHandoffInitialStep] = useState("consent");
  const [isHandoffLockOpen, setIsHandoffLockOpen] = useState(false);

  const [mandatoryPrivacyPatient, setMandatoryPrivacyPatient] = useState(null);
  const [isMandatoryPrivacyOpen, setIsMandatoryPrivacyOpen] = useState(false);

  useMobileLock(Boolean(isPatientEntryMode || isHandoffLockOpen || isPinGuardOpen));

  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formSex, setFormSex] = useState("");
  const [formBirthdate, setFormBirthdate] = useState("");
  const [formExpediente, setFormExpediente] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formTags, setFormTags] = useState("");

  const [formAddress, setFormAddress] = useState("");
  const [formChiefComplaint, setFormChiefComplaint] = useState("");
  const [formCurrentMedications, setFormCurrentMedications] = useState("");
  const [formSurgeries, setFormSurgeries] = useState("");
  const [formPregnancyOrLactation, setFormPregnancyOrLactation] = useState("");
  const [formHabitsNotes, setFormHabitsNotes] = useState("");
  const [formEmergencyContactName, setFormEmergencyContactName] = useState("");
  const [formEmergencyContactPhone, setFormEmergencyContactPhone] = useState("");

  const [formHasChronicYesNo, setFormHasChronicYesNo] = useState(null);
  const [formChronicDiabetes, setFormChronicDiabetes] = useState(false);
  const [formChronicHipertension, setFormChronicHipertension] = useState(false);
  const [formChronicCardiopatias, setFormChronicCardiopatias] = useState(false);
  const [formChronicEpilepsia, setFormChronicEpilepsia] = useState(false);

  const [formAllergiesYesNo, setFormAllergiesYesNo] = useState(null);
  const [formAllergyMeds, setFormAllergyMeds] = useState(false);
  const [formAllergyLatex, setFormAllergyLatex] = useState(false);
  const [formAllergyFood, setFormAllergyFood] = useState(false);

  const [formMedsYesNo, setFormMedsYesNo] = useState(null);
  const [formSurgeriesYesNo, setFormSurgeriesYesNo] = useState(null);
  const [formPregnancyYesNo, setFormPregnancyYesNo] = useState(null);
  const [formHabitsYesNo, setFormHabitsYesNo] = useState(null);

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
      setSignedPrivacyIds(new Set());
      setIsLoading(false);
      return;
    }
    fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeClinic]);

  useEffect(() => {
    if (!user?.id) return;
    const restoreLock = () => {
      const savedLock = getPersistedLockState(user.id);
      if (savedLock?.patient) {
        setHandoffCreatedPatient(savedLock.patient);
        setHandoffInitialStep(
          savedLock.type === "paused" ? "paused" : savedLock.step || "paused"
        );
        setIsHandoffLockOpen(true);
      }
    };
    restoreLock();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        restoreLock();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [user?.id]);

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

      const { data: linksData, error: linksError } = await supabase
        .from("patient_clinics")
        .select(
          `
          id,
          clinic_id,
          patient_id,
          expediente,
          dentist_id,
          patient:patients (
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
            clinic_id,
            address,
            chief_complaint,
            current_medications,
            surgeries,
            pregnancy_or_lactation,
            habits_notes,
            emergency_contact_name,
            emergency_contact_phone
          )
        `
        )
        .eq("clinic_id", activeClinic.id);
      if (linksError) throw linksError;

      const { data: consentsData, error: consentsError } = await supabase
        .from("patient_consents")
        .select("patient_id")
        .eq("clinic_id", activeClinic.id)
        .eq("procedure_type", "aviso_privacidad");
      if (consentsError) {
        console.warn("No se pudo verificar estado de avisos de privacidad:", consentsError);
      }

      const signedSet = new Set(
        (consentsData || []).map((c) => c.patient_id).filter(Boolean)
      );

      const normalizedPatients = (linksData || [])
        .filter((row) => row.patient)
        .map((row) => {
          const p = row.patient;
          const tagsArray = (p.tags || "")
            .toString()
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean);
          return {
            ...p,
            clinic_id: activeClinic.id,
            expediente: row.expediente || null,
            dentist_id: row.dentist_id || null,
            patient_clinic_id: row.id,
            birthday: p.birthdate || null,
            allergyNotes: p.allergy_notes || "",
            conditionNotes: p.condition_notes || "",
            tags: tagsArray,
          };
        })
        .sort((a, b) => (a.name || "").localeCompare(b.name || "", "es"));

      setDentists(dentistsData || []);
      setPatients(normalizedPatients);
      setSignedPrivacyIds(signedSet);
    } catch (err) {
      console.error("Error cargando pacientes:", err);
      setError(err?.message || "Error al cargar los pacientes. Intenta de nuevo.");
    } finally {
      setIsLoading(false);
    }
  };

  const generateNextExpediente = async (offset = 0) => {
    if (!activeClinic) return String(Date.now());

    const [{ data: clinicRows, error: clinicErr }, { data: patientRows, error: patientErr }] =
      await Promise.all([
        supabase
          .from("patient_clinics")
          .select("expediente")
          .eq("clinic_id", activeClinic.id)
          .not("expediente", "is", null)
          .limit(500),
        supabase
          .from("patients")
          .select("expediente")
          .not("expediente", "is", null)
          .limit(500),
      ]);

    if (clinicErr) console.error("Error obteniendo expedientes de patient_clinics:", clinicErr);
    if (patientErr) console.error("Error obteniendo expedientes de patients:", patientErr);

    const allRows = [...(clinicRows || []), ...(patientRows || [])];
    const maxNum = allRows
      .map((r) => parseInt(String(r.expediente || "").trim(), 10))
      .filter((n) => Number.isFinite(n))
      .reduce((acc, n) => Math.max(acc, n), 0);

    return String(maxNum + 1 + offset).padStart(4, "0");
  };

  const handleSearchExistingPatients = async () => {
    if (!activeClinic) return;
    const phoneQuery = formPhone.trim();
    const nameQuery = formName.trim();
    if (!phoneQuery && nameQuery.length < 3) {
      alert("Escribe un teléfono o al menos 3 letras del nombre para buscar en otras clínicas.");
      return;
    }

    try {
      setSearchingLinks(true);
      setLinkCandidates([]);

      const { data: activeLinks, error: activeLinksError } = await supabase
        .from("patient_clinics")
        .select("patient_id")
        .eq("clinic_id", activeClinic.id);
      if (activeLinksError) throw activeLinksError;

      const alreadyLinkedIds = new Set([
        ...patients.map((p) => p.id),
        ...(activeLinks || []).map((r) => r.patient_id).filter(Boolean),
      ]);

      let query = supabase
        .from("patients")
        .select("id, name, phone, birthdate, sex, clinic_id")
        .limit(20);

      if (phoneQuery && nameQuery.length >= 3) {
        query = query.or(`phone.ilike.%${phoneQuery}%,name.ilike.%${nameQuery}%`);
      } else if (phoneQuery) {
        query = query.ilike("phone", `%${phoneQuery}%`);
      } else {
        query = query.ilike("name", `%${nameQuery}%`);
      }

      const { data, error } = await query;
      if (error) throw error;

      let filtered = (data || []).filter((p) => !alreadyLinkedIds.has(p.id));

      if (filtered.length === 0) {
        const searchText = phoneQuery || nameQuery;
        const { data: rpcData, error: rpcError } = await supabase.rpc(
          "search_linkable_patients",
          {
            p_target_clinic_id: activeClinic.id,
            p_query: searchText,
          }
        );

        if (!rpcError && Array.isArray(rpcData)) {
          filtered = rpcData.filter((p) => !alreadyLinkedIds.has(p.id));
        }
      }

      setLinkCandidates(filtered);

      if (filtered.length === 0) {
        alert("No se encontraron pacientes coincidentes en otras clínicas.");
      }
    } catch (err) {
      console.error("Error buscando pacientes existentes:", err);
      alert("No se pudo realizar la búsqueda en otras clínicas.");
    } finally {
      setSearchingLinks(false);
    }
  };

  const handleLinkExistingPatient = async (existingPatient) => {
    if (!activeClinic || !existingPatient?.id || linkingPatientId) return;
    try {
      setLinkingPatientId(existingPatient.id);
      const expedienteValue =
        normalizeExpediente(formExpediente) || (await generateNextExpediente());

      const { error: linkError } = await supabase.from("patient_clinics").upsert(
        {
          patient_id: existingPatient.id,
          clinic_id: activeClinic.id,
          expediente: expedienteValue,
          dentist_id: formDentistId || null,
        },
        { onConflict: "clinic_id,patient_id" }
      );
      if (linkError) throw linkError;

      const { data: fullPatient, error: fetchError } = await supabase
        .from("patients")
        .select("*")
        .eq("id", existingPatient.id)
        .single();
      if (fetchError) throw fetchError;

      const normalized = {
        ...fullPatient,
        clinic_id: activeClinic.id,
        expediente: expedienteValue,
        dentist_id: formDentistId || null,
        birthday: fullPatient.birthdate || null,
        allergyNotes: fullPatient.allergy_notes || "",
        conditionNotes: fullPatient.condition_notes || "",
        tags: (fullPatient.tags || "")
          .toString()
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      };

      setLinkCandidates([]);
      setIsModalOpen(false);
      await fetchAll();

      if (!signedPrivacyIds.has(normalized.id)) {
        setMandatoryPrivacyPatient(normalized);
        setIsMandatoryPrivacyOpen(true);
      } else {
        navigate(`/pacientes/${normalized.id}`);
      }
    } catch (err) {
      console.error("Error vinculando paciente:", err);
      alert(err?.message || "No se pudo vincular el paciente a esta clínica.");
    } finally {
      setLinkingPatientId(null);
    }
  };

  const resetForm = () => {
    setFormName("");
    setFormPhone("");
    setFormSex("");
    setFormBirthdate("");
    setFormExpediente("");
    setFormNotes("");
    setFormTags("");
    setFormAddress("");
    setFormChiefComplaint("");
    setFormCurrentMedications("");
    setFormSurgeries("");
    setFormPregnancyOrLactation("");
    setFormHabitsNotes("");
    setFormEmergencyContactName("");
    setFormEmergencyContactPhone("");

    setFormHasChronicYesNo(null);
    setFormChronicDiabetes(false);
    setFormChronicHipertension(false);
    setFormChronicCardiopatias(false);
    setFormChronicEpilepsia(false);

    setFormAllergiesYesNo(null);
    setFormAllergyMeds(false);
    setFormAllergyLatex(false);
    setFormAllergyFood(false);

    setFormMedsYesNo(null);
    setFormSurgeriesYesNo(null);
    setFormPregnancyYesNo(null);
    setFormHabitsYesNo(null);

    setFormHasAllergies(false);
    setFormAllergyNotes("");
    setFormHasConditions(false);
    setFormConditionNotes("");
    setFormDentistId("");
    setLinkCandidates([]);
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
    if (isHandoffLockOpen || isMandatoryPrivacyOpen) {
      alert("Debes terminar el proceso de firma del paciente actual.");
      return;
    }
    setMode("create");
    setEditingPatient(null);
    setIsPatientEntryMode(false);
    setIsCorrectingBeforeSign(false);
    setIsPinGuardOpen(false);
    resetForm();
    setIsModalOpen(true);
  };

  const openEditModal = (patient, options = {}) => {
    const { patientEntry = false, correctingBeforeSign = false } = options;
    if (!correctingBeforeSign && !canEditPatient) {
      alert("No tienes permisos para editar pacientes.");
      return;
    }
    setMode("edit");
    setEditingPatient(patient);
    setIsPatientEntryMode(patientEntry);
    setIsCorrectingBeforeSign(correctingBeforeSign);
    setIsPinGuardOpen(false);
    setLinkCandidates([]);

    const condText = patient.conditionNotes || patient.condition_notes || "";
    const allergyText = patient.allergyNotes || patient.allergy_notes || "";
    const medsText = patient.current_medications || "";
    const surgText = patient.surgeries || "";
    const pregText = patient.pregnancy_or_lactation || "";
    const habitsText = patient.habits_notes || "";
    const condLower = condText.toLowerCase();
    const allergyLower = allergyText.toLowerCase();

    setFormName(patient.name || "");
    setFormPhone(patient.phone || "");
    setFormSex(patient.sex || "");
    setFormBirthdate(patient.birthday || patient.birthdate || "");
    setFormExpediente(patient.expediente || "");
    setFormNotes(patient.notes || "");
    setFormTags((patient.tags || []).join(", "));

    setFormAddress(patient.address || "");
    setFormChiefComplaint(patient.chief_complaint || "");
    setFormCurrentMedications(medsText);
    setFormSurgeries(surgText);
    setFormPregnancyOrLactation(pregText);
    setFormHabitsNotes(habitsText);
    setFormEmergencyContactName(patient.emergency_contact_name || "");
    setFormEmergencyContactPhone(patient.emergency_contact_phone || "");

    const hasCond = Boolean(patient.has_conditions) || Boolean(condText.trim());
    const hasAll = Boolean(patient.has_allergies) || Boolean(allergyText.trim());

    setFormHasChronicYesNo(hasCond ? true : null);
    setFormChronicDiabetes(condLower.includes("diabetes"));
    setFormChronicHipertension(
      condLower.includes("hipertension") || condLower.includes("hipertensión")
    );
    setFormChronicCardiopatias(
      condLower.includes("cardiopatia") || condLower.includes("cardiopatía")
    );
    setFormChronicEpilepsia(condLower.includes("epilepsia"));

    setFormAllergiesYesNo(hasAll ? true : null);
    setFormAllergyMeds(
      allergyLower.includes("medicamento") || allergyLower.includes("penicilina")
    );
    setFormAllergyLatex(
      allergyLower.includes("latex") || allergyLower.includes("látex")
    );
    setFormAllergyFood(
      allergyLower.includes("alimento") || allergyLower.includes("marisco")
    );

    setFormMedsYesNo(medsText.trim() ? true : null);
    setFormSurgeriesYesNo(surgText.trim() ? true : null);
    setFormPregnancyYesNo(pregText.trim() ? true : null);
    setFormHabitsYesNo(habitsText.trim() ? true : null);

    setFormHasAllergies(hasAll);
    setFormAllergyNotes(allergyText);
    setFormHasConditions(hasCond);
    setFormConditionNotes(condText);
    setFormDentistId(patient.dentist_id || "");

    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (isSavingPatient) return;
    setIsPatientEntryMode(false);
    setIsCorrectingBeforeSign(false);
    setIsPinGuardOpen(false);
    setLinkCandidates([]);
    setIsModalOpen(false);
  };

  const requestPinVerification = (actionType) => {
    const record = getStoredPinRecordLocal(user?.id);
    setPinGuardAction(actionType);
    setNeedsPinSetup(!record?.hash || !record?.salt);
    setGuardCodeMode(false);
    setGuardEmailCode("");
    setGuardResetCodeData(null);
    setGuardCodeVerified(false);
    setPinGuardInput("");
    setNewGuardPin("");
    setConfirmGuardPin("");
    setPinGuardError("");
    setPinGuardInfo("");
    setIsPinGuardOpen(true);
  };

  const handleTogglePatientEntryMode = () => {
    if (isSavingPatient) return;
    if (isPatientEntryMode) {
      requestPinVerification("switch_staff");
      return;
    }
    const record = getStoredPinRecordLocal(user?.id);
    if (!record?.hash || !record?.salt) {
      requestPinVerification("enter_patient");
      return;
    }
    setIsPatientEntryMode(true);
  };

  const executeVerifiedAction = (actionType) => {
    setIsPinGuardOpen(false);
    setPinGuardInput("");
    setNewGuardPin("");
    setConfirmGuardPin("");
    setPinGuardError("");
    setPinGuardInfo("");
    setGuardCodeMode(false);
    setGuardResetCodeData(null);
    setGuardCodeVerified(false);

    if (actionType === "enter_patient") {
      setIsPatientEntryMode(true);
    } else if (actionType === "switch_staff") {
      setIsPatientEntryMode(false);
    } else if (actionType === "exit_modal") {
      if (user?.id) setPersistedLockState(user.id, null);
      setIsPatientEntryMode(false);
      setIsCorrectingBeforeSign(false);
      setIsModalOpen(false);
    }
  };

  const handleForgotGuardPinAutoSend = async () => {
    setPinGuardError("");
    setPinGuardInfo("");
    if (!user?.email) {
      setPinGuardError("No se encontró un correo electrónico en la cuenta activa.");
      return;
    }
    setGuardResetCodeData(null);
    setGuardCodeMode(true);
    setGuardCodeVerified(false);
    setGuardEmailCode("");
    try {
      setSendingGuardCode(true);
      const { data, error } = await supabase.functions.invoke("send-pin-code");
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      setPinGuardInfo(
        `Enviamos un código de 6 dígitos a ${user.email}. Revísalo y escríbelo aquí (vigente 10 min).`
      );
    } catch (err) {
      console.error("Error enviando código por correo:", err);
      setPinGuardError(err?.message || "No se pudo enviar el correo. Intenta de nuevo.");
    } finally {
      setSendingGuardCode(false);
    }
  };

  const handleVerifyGuardEmailCode = async (e) => {
    e.preventDefault();
    setPinGuardError("");
    setPinGuardInfo("");
    const cleanCode = guardEmailCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setPinGuardError("Ingresa un código numérico de 6 dígitos.");
      return;
    }
    try {
      setVerifyingGuardCode(true);
      const { data, error } = await supabase.functions.invoke("verify-pin-code", {
        body: { code: cleanCode },
      });
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.error || "Código inválido o expirado.");
      setGuardResetCodeData(null);
      setGuardCodeMode(false);
      setGuardCodeVerified(true);
      setNeedsPinSetup(true);
      setNewGuardPin("");
      setConfirmGuardPin("");
      setPinGuardInfo("Código verificado. Crea tu nuevo PIN.");
    } catch (err) {
      console.error("Error verificando código:", err);
      setPinGuardError(err?.message || "Código inválido o expirado. Solicita uno nuevo.");
    } finally {
      setVerifyingGuardCode(false);
    }
  };

  const handleVerifyGuardPinSubmit = async (e) => {
    e.preventDefault();
    setPinGuardError("");
    if (needsPinSetup) {
      const p1 = newGuardPin.trim();
      const p2 = confirmGuardPin.trim();
      if (!/^\d{4,6}$/.test(p1)) {
        setPinGuardError("El PIN debe tener entre 4 y 6 dígitos numéricos.");
        return;
      }
      if (p1 !== p2) {
        setPinGuardError("Los PIN no coinciden.");
        return;
      }
      if (!user?.id) {
        setPinGuardError("No hay usuario autenticado para guardar el PIN.");
        return;
      }
      const salt = `${user.id}_${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
      const hashHex = await hashPinLocal(p1, salt);
      savePinRecordLocal(user.id, hashHex, salt);
      executeVerifiedAction(pinGuardAction);
      return;
    }
    const record = getStoredPinRecordLocal(user?.id);
    if (!record?.hash || !record?.salt) {
      setNeedsPinSetup(true);
      return;
    }
    const candidate = await hashPinLocal(pinGuardInput.trim(), record.salt);
    if (candidate !== record.hash) {
      setPinGuardError("PIN incorrecto. Intenta de nuevo o pulsa ¿Olvidaste tu PIN?");
      return;
    }
    executeVerifiedAction(pinGuardAction);
  };

  const handleSavePatientInfoFromHandoff = async (formData) => {
    if (!handoffCreatedPatient?.id) return;
    const allergiesText = (formData.allergies || "").trim();
    const medicalText = (formData.medical_notes || "").trim();

    const { data: updated, error } = await supabase
      .from("patients")
      .update({
        name: formData.name.trim(),
        phone: formData.phone?.trim() || null,
        birthdate: formData.birthday || null,
        sex: formData.sex || null,
        address: formData.address?.trim() || null,
        has_allergies: Boolean(allergiesText),
        allergy_notes: allergiesText || null,
        has_conditions: Boolean(medicalText),
        condition_notes: medicalText || null,
        chief_complaint: formData.chief_complaint?.trim() || null,
        current_medications: formData.current_medications?.trim() || null,
        surgeries: formData.surgeries?.trim() || null,
        pregnancy_or_lactation: formData.pregnancy_or_lactation?.trim() || null,
        habits_notes: formData.habits_notes?.trim() || null,
        emergency_contact_name: formData.emergency_contact_name?.trim() || null,
        emergency_contact_phone: formData.emergency_contact_phone?.trim() || null,
      })
      .eq("id", handoffCreatedPatient.id)
      .select("*")
      .single();

    if (error) throw error;
    if (updated) {
      setHandoffCreatedPatient((prev) => ({
        ...prev,
        ...updated,
        clinic_id: activeClinic?.id || updated.clinic_id,
        birthday: updated.birthdate || null,
        allergyNotes: updated.allergy_notes || "",
        conditionNotes: updated.condition_notes || "",
      }));
    }
  };

  const handleSubmitPatient = async (e) => {
    e.preventDefault();

    await runPatientLock(async () => {
      if (!activeClinic) {
        alert("Selecciona una clínica antes de guardar pacientes.");
        return;
      }
      if (mode === "create" && !canCreatePatient) {
        alert("No tienes permisos para crear pacientes.");
        return;
      }
      if (mode === "edit" && !isCorrectingBeforeSign && !canEditPatient) {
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

        const condTags = [
          formChronicDiabetes && "Diabetes",
          formChronicHipertension && "Hipertensión",
          formChronicCardiopatias && "Cardiopatías",
          formChronicEpilepsia && "Epilepsia",
        ].filter(Boolean);

        const condCombined =
          formHasChronicYesNo === false
            ? ""
            : joinUniqueText([...condTags, formConditionNotes]);

        const finalHasConditions = formHasChronicYesNo === true && Boolean(condCombined);
        const finalConditionNotes = finalHasConditions ? condCombined : null;

        const allergyTags = [
          formAllergyMeds && "Medicamentos",
          formAllergyLatex && "Látex",
          formAllergyFood && "Alimentos",
        ].filter(Boolean);

        const allergyCombined =
          formAllergiesYesNo === false
            ? ""
            : joinUniqueText([...allergyTags, formAllergyNotes]);

        const finalHasAllergies = formAllergiesYesNo === true && Boolean(allergyCombined);
        const finalAllergyNotes = finalHasAllergies ? allergyCombined : null;

        const finalMeds =
          formMedsYesNo === true ? formCurrentMedications.trim() || null : null;
        const finalSurgeries =
          formSurgeriesYesNo === true ? formSurgeries.trim() || null : null;
        const finalPregnancy =
          formPregnancyYesNo === true ? formPregnancyOrLactation.trim() || null : null;
        const finalHabits =
          formHabitsYesNo === true ? formHabitsNotes.trim() || null : null;

        const payloadBase = {
          name: formName.trim(),
          phone: formPhone.trim() || null,
          sex: formSex || null,
          birthdate: formBirthdate || null,
          address: formAddress.trim() || null,
          chief_complaint: formChiefComplaint.trim() || null,
          current_medications: finalMeds,
          surgeries: finalSurgeries,
          pregnancy_or_lactation: finalPregnancy,
          habits_notes: finalHabits,
          emergency_contact_name: formEmergencyContactName.trim() || null,
          emergency_contact_phone: formEmergencyContactPhone.trim() || null,
          notes: isPatientEntryMode ? editingPatient?.notes || null : formNotes.trim() || null,
          tags: isPatientEntryMode
            ? (editingPatient?.tags || []).join(", ") || null
            : formTags.trim() || null,
          has_allergies: finalHasAllergies,
          allergy_notes: finalAllergyNotes,
          has_conditions: finalHasConditions,
          condition_notes: finalConditionNotes,
        };

        const targetDentistId = isPatientEntryMode
          ? editingPatient?.dentist_id || null
          : formDentistId || null;

        if (mode === "edit" && editingPatient) {
          const { data: updatedRow, error } = await supabase
            .from("patients")
            .update(payloadBase)
            .eq("id", editingPatient.id)
            .select("*")
            .single();
          if (error) throw error;

          const { error: linkUpdateErr } = await supabase
            .from("patient_clinics")
            .upsert(
              {
                patient_id: editingPatient.id,
                clinic_id: activeClinic.id,
                expediente: expedienteValue,
                dentist_id: targetDentistId,
              },
              { onConflict: "clinic_id,patient_id" }
            );
          if (linkUpdateErr) throw linkUpdateErr;

          if (isCorrectingBeforeSign && updatedRow) {
            const normalizedUpdated = {
              ...updatedRow,
              clinic_id: activeClinic.id,
              expediente: expedienteValue,
              dentist_id: targetDentistId,
              birthday: updatedRow.birthdate || null,
              allergyNotes: updatedRow.allergy_notes || "",
              conditionNotes: updatedRow.condition_notes || "",
              tags: (updatedRow.tags || "")
                .toString()
                .split(",")
                .map((t) => t.trim())
                .filter(Boolean),
            };
            const wasPatientEntry = isPatientEntryMode;
            setIsPatientEntryMode(false);
            setIsCorrectingBeforeSign(false);
            setIsPinGuardOpen(false);
            setIsModalOpen(false);

            if (wasPatientEntry) {
              setHandoffCreatedPatient(normalizedUpdated);
              setHandoffInitialStep("consent");
              setIsHandoffLockOpen(true);
            } else {
              setMandatoryPrivacyPatient(normalizedUpdated);
              setIsMandatoryPrivacyOpen(true);
            }
            return;
          }

          await fetchAll();
          setIsModalOpen(false);
          return;
        }

        if (mode === "create") {
          let createdPatient = null;
          let attempts = 0;

          while (attempts < 5) {
            const { data: insertedRow, error } = await supabase
              .from("patients")
              .insert([
                {
                  ...payloadBase,
                  clinic_id: activeClinic.id,
                  dentist_id: targetDentistId,
                  expediente: expedienteValue,
                },
              ])
              .select("*")
              .single();
            if (!error) {
              createdPatient = insertedRow;
              break;
            }
            if (isDuplicateExpedienteError(error)) {
              attempts += 1;
              expedienteValue = await generateNextExpediente(attempts);
              continue;
            }
            throw error;
          }

          if (!createdPatient) {
            throw new Error("No se pudo asignar un expediente único. Intenta de nuevo.");
          }

          const { error: linkErr } = await supabase.from("patient_clinics").upsert(
            {
              patient_id: createdPatient.id,
              clinic_id: activeClinic.id,
              expediente: expedienteValue,
              dentist_id: targetDentistId,
            },
            { onConflict: "clinic_id,patient_id" }
          );
          if (linkErr) throw linkErr;

          const normalizedCreated = {
            ...createdPatient,
            clinic_id: activeClinic.id,
            expediente: expedienteValue,
            dentist_id: targetDentistId,
            birthday: createdPatient.birthdate || null,
            allergyNotes: createdPatient.allergy_notes || "",
            conditionNotes: createdPatient.condition_notes || "",
            tags: (createdPatient.tags || "")
              .toString()
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          };

          const wasPatientEntry = isPatientEntryMode;
          setIsPatientEntryMode(false);
          setIsCorrectingBeforeSign(false);
          setIsPinGuardOpen(false);
          setIsModalOpen(false);

          if (wasPatientEntry) {
            setHandoffCreatedPatient(normalizedCreated);
            setHandoffInitialStep("consent");
            setIsHandoffLockOpen(true);
          } else {
            setMandatoryPrivacyPatient(normalizedCreated);
            setIsMandatoryPrivacyOpen(true);
          }
        }
      } catch (err) {
        console.error(err);
        alert(
          `Error al ${mode === "create" ? "crear" : "actualizar"} el paciente: ${
            err?.message || "revisa la consola del navegador."
          }`
        );
      }
    });
  };

  const handleBackToEditCreatedPatient = () => {
    if (!handoffCreatedPatient) return;
    if (user?.id) setPersistedLockState(user.id, null);
    const target = handoffCreatedPatient;
    setIsHandoffLockOpen(false);
    openEditModal(target, { patientEntry: true, correctingBeforeSign: true });
  };

  const handleCloseHandoffLock = async () => {
    if (user?.id) setPersistedLockState(user.id, null);
    setIsHandoffLockOpen(false);
    setHandoffCreatedPatient(null);
    setHandoffInitialStep("consent");
    await fetchAll();
  };

  const handleMandatoryPrivacySaved = async () => {
    setIsMandatoryPrivacyOpen(false);
    setMandatoryPrivacyPatient(null);
    await fetchAll();
  };

  const handleOpenPatientFicha = (patient) => {
    if (!signedPrivacyIds.has(patient.id)) {
      setMandatoryPrivacyPatient(patient);
      setIsMandatoryPrivacyOpen(true);
      return;
    }
    navigate(`/pacientes/${patient.id}`);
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
  const lockedByPatientEntry = isPatientEntryMode;

  return (
    <div className="p-3 sm:p-6 md:p-8 min-w-0">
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
            <p className="mt-2 text-xs text-slate-400">Tu rol no permite crear pacientes.</p>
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
            {isLoading && <span className="text-xs sm:text-sm text-slate-400">Cargando pacientes...</span>}
          </div>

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
                  const hasSignedPrivacy = signedPrivacyIds.has(p.id);

                  return (
                    <div
                      key={p.id}
                      className="bg-white rounded-2xl sm:rounded-none border border-slate-200/80 sm:border-0 p-4 sm:px-6 sm:py-4 flex flex-col md:flex-row md:items-center gap-3 cursor-pointer hover:bg-slate-50 min-w-0"
                      onClick={() => handleOpenPatientFicha(p)}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="font-semibold text-slate-900 break-words">{p.name}</span>
                          {p.expediente && (
                            <span className="whitespace-nowrap text-[11px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                              Exp.: {p.expediente}
                            </span>
                          )}
                          <span
                            className={`whitespace-nowrap text-[11px] px-2 py-0.5 rounded-full border ${
                              hasSignedPrivacy
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-amber-50 text-amber-800 border-amber-300 font-medium"
                            }`}
                          >
                            {hasSignedPrivacy ? "✓ Aviso firmado" : "Firma de aviso requerida"}
                          </span>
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
                        {p.notes && <p className="text-sm text-slate-500 mb-1 break-words">{p.notes}</p>}
                      </div>

                      <div
                        className="flex items-center gap-2 justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenPatientFicha(p)}
                          className="whitespace-nowrap shrink-0 text-xs px-3 py-1.5 rounded-xl border border-emerald-400 text-emerald-600 hover:bg-emerald-50"
                        >
                          {hasSignedPrivacy ? "Ver ficha" : "Firmar aviso"}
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

      {isModalOpen && activeClinic && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/30 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto overscroll-none">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="min-w-0">
                <h2 className="text-lg sm:text-xl font-semibold text-slate-900 truncate">
                  {isPatientEntryMode
                    ? isCorrectingBeforeSign
                      ? "Modo paciente · Corregir datos"
                      : "Modo paciente · Registro"
                    : mode === "create"
                    ? "Nuevo paciente"
                    : "Editar paciente"}
                </h2>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {mode === "create" && !lockedByPatientEntry && (
                  <button
                    type="button"
                    disabled={isSavingPatient}
                    onClick={handleTogglePatientEntryMode}
                    className="whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-medium border transition bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100"
                  >
                    Modo paciente
                  </button>
                )}
                {lockedByPatientEntry ? (
                  <button
                    type="button"
                    disabled={isSavingPatient}
                    onClick={() => requestPinVerification("exit_modal")}
                    className="whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    Salir con PIN
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isSavingPatient}
                    onClick={closeModal}
                    className="whitespace-nowrap px-3 py-1.5 rounded-lg text-xs border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Cerrar
                  </button>
                )}
              </div>
            </div>

            {lockedByPatientEntry && (
              <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-950">
                <span className="font-semibold">Modo paciente activo:</span> completa tus datos y al
                enviar firma el Aviso de Privacidad. Para salir se requiere el PIN del personal.
              </div>
            )}

            {mode === "create" && !isPatientEntryMode && (
              <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-600">
                    ¿El paciente ya se atendió en otra de tus clínicas? Escribe su nombre o teléfono y búscalo para vincularlo sin duplicar su ficha.
                  </p>
                  <button
                    type="button"
                    disabled={searchingLinks}
                    onClick={handleSearchExistingPatients}
                    className="whitespace-nowrap px-3 py-1.5 rounded-lg text-xs font-medium border border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    {searchingLinks ? "Buscando..." : "Buscar en otras clínicas"}
                  </button>
                </div>

                {linkCandidates.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {linkCandidates.map((cand) => (
                      <div
                        key={cand.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800">{cand.name}</span>
                          {cand.phone && (
                            <span className="text-slate-500"> · {cand.phone}</span>
                          )}
                          {cand.birthdate && (
                            <span className="text-slate-400"> · Nac. {cand.birthdate}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={linkingPatientId === cand.id}
                          onClick={() => handleLinkExistingPatient(cand)}
                          className="whitespace-nowrap px-3 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {linkingPatientId === cand.id ? "Vinculando..." : "Vincular a esta clínica"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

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
                  <label className="block text-sm font-medium text-slate-700 mb-1">Teléfono</label>
                  <input
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ej. 5512345678"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Sexo</label>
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

                {!isPatientEntryMode && (
                  <>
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
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Domicilio</label>
                  <input
                    type="text"
                    value={formAddress}
                    onChange={(e) => setFormAddress(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Calle, número, colonia..."
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Motivo de consulta
                  </label>
                  <input
                    type="text"
                    value={formChiefComplaint}
                    onChange={(e) => setFormChiefComplaint(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ej. Limpieza, dolor, revisión"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Contacto de emergencia
                  </label>
                  <input
                    type="text"
                    value={formEmergencyContactName}
                    onChange={(e) => setFormEmergencyContactName(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Nombre completo"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    Teléfono de emergencia
                  </label>
                  <input
                    type="tel"
                    value={formEmergencyContactPhone}
                    onChange={(e) => setFormEmergencyContactPhone(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    placeholder="Ej. 5512345678"
                  />
                </div>
              </div>

              {!isPatientEntryMode && (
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
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-slate-200 bg-slate-50/70 rounded-xl p-4 space-y-2.5">
                  <p className="text-sm font-medium text-slate-800">
                    ¿Enfermedades crónicas importantes?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFormHasChronicYesNo(true);
                        setFormHasConditions(true);
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formHasChronicYesNo === true
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormHasChronicYesNo(false);
                        setFormChronicDiabetes(false);
                        setFormChronicHipertension(false);
                        setFormChronicCardiopatias(false);
                        setFormChronicEpilepsia(false);
                        setFormHasConditions(false);
                        setFormConditionNotes("");
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formHasChronicYesNo === false
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      No
                    </button>
                  </div>
                  {formHasChronicYesNo === true && (
                    <div className="space-y-2 pt-1 text-xs text-slate-700">
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={formChronicDiabetes}
                            onChange={(e) => setFormChronicDiabetes(e.target.checked)}
                          />
                          Diabetes
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={formChronicHipertension}
                            onChange={(e) => setFormChronicHipertension(e.target.checked)}
                          />
                          Hipertensión
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={formChronicCardiopatias}
                            onChange={(e) => setFormChronicCardiopatias(e.target.checked)}
                          />
                          Cardiopatías
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={formChronicEpilepsia}
                            onChange={(e) => setFormChronicEpilepsia(e.target.checked)}
                          />
                          Epilepsia
                        </label>
                      </div>
                      <textarea
                        rows={2}
                        value={formConditionNotes}
                        onChange={(e) => setFormConditionNotes(e.target.value)}
                        placeholder="Anota otras enfermedades o comentarios..."
                        className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                  )}
                </div>

                <div className="border border-slate-200 bg-slate-50/70 rounded-xl p-4 space-y-2.5">
                  <p className="text-sm font-medium text-slate-800">¿Alergias importantes?</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFormAllergiesYesNo(true);
                        setFormHasAllergies(true);
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formAllergiesYesNo === true
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormAllergiesYesNo(false);
                        setFormAllergyMeds(false);
                        setFormAllergyLatex(false);
                        setFormAllergyFood(false);
                        setFormHasAllergies(false);
                        setFormAllergyNotes("");
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formAllergiesYesNo === false
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      No
                    </button>
                  </div>
                  {formAllergiesYesNo === true && (
                    <div className="space-y-2 pt-1 text-xs text-slate-700">
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={formAllergyMeds}
                            onChange={(e) => setFormAllergyMeds(e.target.checked)}
                          />
                          Medicamentos
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={formAllergyLatex}
                            onChange={(e) => setFormAllergyLatex(e.target.checked)}
                          />
                          Látex
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={formAllergyFood}
                            onChange={(e) => setFormAllergyFood(e.target.checked)}
                          />
                          Alimentos
                        </label>
                      </div>
                      <textarea
                        rows={2}
                        value={formAllergyNotes}
                        onChange={(e) => setFormAllergyNotes(e.target.value)}
                        placeholder="Anota otras alergias o anestésicos..."
                        className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                  )}
                </div>

                <div className="border border-slate-200 bg-slate-50/70 rounded-xl p-4 space-y-2.5">
                  <p className="text-sm font-medium text-slate-800">
                    ¿Toma medicación de forma habitual?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFormMedsYesNo(true)}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formMedsYesNo === true
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormMedsYesNo(false);
                        setFormCurrentMedications("");
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formMedsYesNo === false
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      No
                    </button>
                  </div>
                  {formMedsYesNo === true && (
                    <textarea
                      rows={2}
                      value={formCurrentMedications}
                      onChange={(e) => setFormCurrentMedications(e.target.value)}
                      placeholder="Anota medicamentos y dosis..."
                      className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm"
                    />
                  )}
                </div>

                <div className="border border-slate-200 bg-slate-50/70 rounded-xl p-4 space-y-2.5">
                  <p className="text-sm font-medium text-slate-800">
                    ¿Cirugías u hospitalizaciones relevantes?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFormSurgeriesYesNo(true)}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formSurgeriesYesNo === true
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormSurgeriesYesNo(false);
                        setFormSurgeries("");
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formSurgeriesYesNo === false
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      No
                    </button>
                  </div>
                  {formSurgeriesYesNo === true && (
                    <textarea
                      rows={2}
                      value={formSurgeries}
                      onChange={(e) => setFormSurgeries(e.target.value)}
                      placeholder="Anota cirugías o fecha aproximada..."
                      className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm"
                    />
                  )}
                </div>

                <div className="border border-slate-200 bg-slate-50/70 rounded-xl p-4 space-y-2.5">
                  <p className="text-sm font-medium text-slate-800">¿Embarazo o lactancia?</p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFormPregnancyYesNo(true)}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formPregnancyYesNo === true
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormPregnancyYesNo(false);
                        setFormPregnancyOrLactation("");
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formPregnancyYesNo === false
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      No
                    </button>
                  </div>
                  {formPregnancyYesNo === true && (
                    <textarea
                      rows={2}
                      value={formPregnancyOrLactation}
                      onChange={(e) => setFormPregnancyOrLactation(e.target.value)}
                      placeholder="Ej. Embarazo de 5 meses / Lactancia"
                      className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm"
                    />
                  )}
                </div>

                <div className="border border-slate-200 bg-slate-50/70 rounded-xl p-4 space-y-2.5">
                  <p className="text-sm font-medium text-slate-800">
                    ¿Hábitos (tabaco, alcohol, bruxismo)?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setFormHabitsYesNo(true)}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formHabitsYesNo === true
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      Sí
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormHabitsYesNo(false);
                        setFormHabitsNotes("");
                      }}
                      className={`px-3.5 py-1.5 rounded-full text-xs border ${
                        formHabitsYesNo === false
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-300"
                      }`}
                    >
                      No
                    </button>
                  </div>
                  {formHabitsYesNo === true && (
                    <textarea
                      rows={2}
                      value={formHabitsNotes}
                      onChange={(e) => setFormHabitsNotes(e.target.value)}
                      placeholder="Ej. Bruxismo nocturno, tabaco ocasional"
                      className="w-full border border-slate-200 bg-white rounded-lg px-3 py-2 text-sm"
                    />
                  )}
                </div>
              </div>

              {mode === "create" && !isPatientEntryMode && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900">
                  Al guardar los datos del paciente se abrirá de forma obligatoria el{" "}
                  <span className="font-semibold">Aviso de Privacidad</span> para su firma en
                  pantalla y se guardará directamente en su ficha.
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                {!lockedByPatientEntry && (
                  <button
                    type="button"
                    disabled={isSavingPatient}
                    onClick={closeModal}
                    className="whitespace-nowrap px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSavingPatient}
                  className="whitespace-nowrap px-4 py-2 text-sm rounded-lg bg-emerald-500 text-white font-medium hover:bg-emerald-600 disabled:opacity-50"
                >
                  {isSavingPatient
                    ? "Guardando..."
                    : isPatientEntryMode
                    ? "Guardar y firmar aviso"
                    : mode === "create" || isCorrectingBeforeSign
                    ? "Continuar a firma de aviso"
                    : "Guardar cambios"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isPinGuardOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4 select-none touch-none overscroll-none">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-5 space-y-3 border border-slate-200 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 text-center">
              {needsPinSetup
                ? guardCodeVerified
                  ? "Código verificado · Nuevo PIN"
                  : "Configura tu PIN de seguridad"
                : guardCodeMode
                ? "Verificación con código al correo"
                : "Ingresa tu PIN para salir del Modo paciente"}
            </h3>

            {pinGuardInfo && (
              <div className="rounded-xl bg-sky-50 border border-sky-200 p-2.5 text-sky-900 text-[11px]">
                {pinGuardInfo}
              </div>
            )}

            {guardCodeMode ? (
              <form onSubmit={handleVerifyGuardEmailCode} className="space-y-3">
                <div>
                  <label className="block text-slate-600 mb-1 text-center">
                    Código de 6 dígitos *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={guardEmailCode}
                    onChange={(e) => setGuardEmailCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-center tracking-widest text-base"
                    autoFocus
                    required
                  />
                </div>
                {pinGuardError && (
                  <p className="text-[11px] text-rose-600 font-medium text-center">
                    {pinGuardError}
                  </p>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setGuardCodeMode(false);
                      setPinGuardError("");
                      setPinGuardInfo("");
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600"
                  >
                    Volver
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={sendingGuardCode}
                      onClick={handleForgotGuardPinAutoSend}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-700"
                    >
                      {sendingGuardCode ? "Enviando..." : "Reenviar"}
                    </button>
                    <button
                      type="submit"
                      disabled={verifyingGuardCode || sendingGuardCode}
                      className="px-4 py-1.5 rounded-xl bg-slate-900 text-white font-medium disabled:opacity-50"
                    >
                      {verifyingGuardCode ? "Validando..." : "Validar código"}
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <>
                <form onSubmit={handleVerifyGuardPinSubmit} className="space-y-3">
                  {needsPinSetup ? (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-slate-600 mb-1">PIN (4-6 dígitos) *</label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={newGuardPin}
                          onChange={(e) => setNewGuardPin(e.target.value.replace(/\D/g, ""))}
                          placeholder="••••"
                          className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-center tracking-widest text-sm"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-slate-600 mb-1">Confirmar PIN *</label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={confirmGuardPin}
                          onChange={(e) => setConfirmGuardPin(e.target.value.replace(/\D/g, ""))}
                          placeholder="••••"
                          className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-center tracking-widest text-sm"
                          required
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={pinGuardInput}
                        onChange={(e) => setPinGuardInput(e.target.value.replace(/\D/g, ""))}
                        placeholder="••••"
                        className="w-full border border-slate-200 rounded-lg px-3 py-2 text-center tracking-widest text-base"
                        autoFocus
                        required
                      />
                    </div>
                  )}
                  {pinGuardError && (
                    <p className="text-[11px] text-rose-600 font-medium text-center">
                      {pinGuardError}
                    </p>
                  )}
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsPinGuardOpen(false)}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600"
                    >
                      Volver
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-1.5 rounded-xl bg-slate-900 text-white font-medium"
                    >
                      {needsPinSetup ? "Guardar y continuar" : "Verificar PIN"}
                    </button>
                  </div>
                </form>

                {!needsPinSetup && (
                  <div className="pt-2 border-t border-slate-100 text-center">
                    <button
                      type="button"
                      disabled={sendingGuardCode}
                      onClick={handleForgotGuardPinAutoSend}
                      className="text-[11px] text-emerald-700 hover:underline font-medium disabled:opacity-50"
                    >
                      {sendingGuardCode ? "Enviando código..." : "¿Olvidaste tu PIN?"}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {isHandoffLockOpen && handoffCreatedPatient && (
        <PatientHandoffModal
          isOpen={true}
          onClose={handleCloseHandoffLock}
          patient={handoffCreatedPatient}
          procedureType="aviso_privacidad"
          initialStep={handoffInitialStep}
          onSavePatientInfo={handleSavePatientInfoFromHandoff}
          onBackToForm={handleBackToEditCreatedPatient}
          onConsentCompleted={fetchAll}
        />
      )}

      <ConsentModal
        isOpen={isMandatoryPrivacyOpen}
        onClose={() => {}}
        patient={mandatoryPrivacyPatient}
        procedureType="aviso_privacidad"
        lockClose={true}
        onBackToForm={
          mandatoryPrivacyPatient
            ? () => {
                const target = mandatoryPrivacyPatient;
                setIsMandatoryPrivacyOpen(false);
                setMandatoryPrivacyPatient(null);
                openEditModal(target, { correctingBeforeSign: true });
              }
            : null
        }
        onSaved={handleMandatoryPrivacySaved}
      />
    </div>
  );
}