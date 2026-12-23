// src/components/PatientHandoffModal.jsx
import { useEffect, useState } from "react";
import ConsentModal from "./ConsentModal";
import { useAuth } from "../context/AuthContext";
import { supabase } from "../lib/supabaseClient";
import { useMobileLock } from "../hooks/useMobileLock";
import { useSubmitLock } from "../hooks/useSubmitLock";

const PIN_STORAGE_PREFIX = "agendasalud_pin_v1_";
const LOCK_STATE_PREFIX = "agendasalud_lock_v1_";

async function hashPin(pin, salt) {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}:${pin}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function getStoredPinRecord(userId) {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(`${PIN_STORAGE_PREFIX}${userId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function savePinRecord(userId, hashHex, salt) {
  if (!userId) return;
  localStorage.setItem(
    `${PIN_STORAGE_PREFIX}${userId}`,
    JSON.stringify({ hash: hashHex, salt, updatedAt: Date.now() })
  );
}

export function setPersistedLockState(userId, lockPayload) {
  if (!userId) return;
  try {
    if (!lockPayload) {
      localStorage.removeItem(`${LOCK_STATE_PREFIX}${userId}`);
    } else {
      localStorage.setItem(
        `${LOCK_STATE_PREFIX}${userId}`,
        JSON.stringify({ ...lockPayload, updatedAt: Date.now() })
      );
    }
  } catch (err) {
    console.warn("No se pudo guardar el estado de bloqueo:", err);
  }
}

export function getPersistedLockState(userId) {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(`${LOCK_STATE_PREFIX}${userId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function PatientHandoffModal({
  isOpen,
  onClose,
  patient,
  procedureType = "aviso_privacidad",
  initialStep = "form",
  onSavePatientInfo,
  onBackToForm = null,
  onConsentCompleted,
}) {
  const { user } = useAuth();
  const { isSubmitting: savingInfo, runLocked: runInfoLock } = useSubmitLock();

  const [step, setStep] = useState(initialStep); // "form" | "consent" | "paused"

  const [hasPin, setHasPin] = useState(false);
  const [authMode, setAuthMode] = useState("unlock"); // "unlock" | "code" | "setup"
  const [pinInput, setPinInput] = useState("");
  const [emailCodeInput, setEmailCodeInput] = useState("");
  const [, setResetCodeData] = useState(null);
  const [codeVerified, setCodeVerified] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [newPin, setNewPin] = useState("");
  const [confirmNewPin, setConfirmNewPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [pinInfo, setPinInfo] = useState("");

  useMobileLock(Boolean(isOpen && patient));

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    birthday: "",
    sex: "",
    address: "",
    allergies: "",
    medical_notes: "",
    chief_complaint: "",
    current_medications: "",
    surgeries: "",
    pregnancy_or_lactation: "",
    habits_notes: "",
    emergency_contact_name: "",
    emergency_contact_phone: "",
  });

  useEffect(() => {
    if (isOpen && patient) {
      setFormData({
        name: patient.name || "",
        phone: patient.phone || "",
        birthday: (patient.birthday || patient.birthdate || "").slice(0, 10),
        sex: patient.sex || "",
        address: patient.address || "",
        allergies: patient.allergies || patient.allergy_notes || "",
        medical_notes: patient.medical_notes || patient.condition_notes || "",
        chief_complaint: patient.chief_complaint || "",
        current_medications: patient.current_medications || "",
        surgeries: patient.surgeries || "",
        pregnancy_or_lactation: patient.pregnancy_or_lactation || "",
        habits_notes: patient.habits_notes || "",
        emergency_contact_name: patient.emergency_contact_name || "",
        emergency_contact_phone: patient.emergency_contact_phone || "",
      });
      setStep(initialStep || "form");
      setPinInput("");
      setEmailCodeInput("");
      setResetCodeData(null);
      setCodeVerified(false);
      setNewPin("");
      setConfirmNewPin("");
      setPinError("");
      setPinInfo("");
    }
  }, [isOpen, patient, initialStep]);

  useEffect(() => {
    const existing = getStoredPinRecord(user?.id);
    const configured = Boolean(existing?.hash && existing?.salt);
    setHasPin(configured);
    if (authMode !== "code" && !codeVerified) {
      setAuthMode(configured ? "unlock" : "setup");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, step]);

  // Persiste el estado de bloqueo en cualquier paso activo mientras el modal esté abierto
  useEffect(() => {
    if (!user?.id || !isOpen || !patient) return;
    setPersistedLockState(user.id, {
      type: step === "paused" ? "paused" : "handoff",
      step,
      patient: { ...patient, ...formData },
      procedureType,
    });
  }, [user?.id, isOpen, patient, formData, step, procedureType]);

  // Al minimizar/ocultar la pestaña o app y volver, asegura que siga bloqueada
  useEffect(() => {
    if (!user?.id) return;
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        const saved = getPersistedLockState(user.id);
        if (saved?.patient && isOpen) {
          if (saved.type === "paused") {
            setStep("paused");
          }
          const existing = getStoredPinRecord(user.id);
          setHasPin(Boolean(existing?.hash && existing?.salt));
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [user?.id, isOpen]);

  if (!isOpen || !patient) return null;

  const handleFieldChange = (field) => (e) => {
    setFormData((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleContinueToSignature = async (e) => {
    e.preventDefault();

    await runInfoLock(async () => {
      if (!formData.name.trim()) {
        alert("El nombre del paciente es obligatorio.");
        return;
      }

      try {
        if (onSavePatientInfo) {
          await onSavePatientInfo(formData);
        }
        setStep("consent");
      } catch (err) {
        console.error("Error guardando datos del paciente:", err);
        alert("No se pudieron guardar los datos. Intenta de nuevo.");
      }
    });
  };

  const handleConsentSaved = async (savedConsent) => {
    if (onConsentCompleted) {
      await onConsentCompleted(savedConsent);
    }
    const existing = getStoredPinRecord(user?.id);
    const configured = Boolean(existing?.hash && existing?.salt);
    setHasPin(configured);
    setAuthMode(configured ? "unlock" : "setup");
    setPinInput("");
    setEmailCodeInput("");
    setResetCodeData(null);
    setCodeVerified(false);
    setNewPin("");
    setConfirmNewPin("");
    setPinError("");
    setPinInfo("");
    setStep("paused");

    if (user?.id) {
      setPersistedLockState(user.id, {
        type: "paused",
        step: "paused",
        patient: { ...patient, ...formData },
        procedureType,
      });
    }
  };

  const handleForgotPinAutoSend = async () => {
    setPinError("");
    setPinInfo("");

    if (!user?.email) {
      setPinError("No se encontró un correo electrónico en la cuenta activa.");
      return;
    }

    setResetCodeData(null);
    setAuthMode("code");
    setCodeVerified(false);
    setEmailCodeInput("");

    try {
      setSendingCode(true);
      const { data, error } = await supabase.functions.invoke("send-pin-code");
      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      setPinInfo(
        `Enviamos un código de 6 dígitos a ${user.email}. Revísalo y escríbelo aquí (vigente 10 min).`
      );
    } catch (err) {
      console.error("Error enviando código por correo:", err);
      setPinError(
        err?.message || "No se pudo enviar el correo. Intenta de nuevo."
      );
    } finally {
      setSendingCode(false);
    }
  };

  const handleVerifyEmailCode = async (e) => {
    e.preventDefault();
    setPinError("");
    setPinInfo("");

    const cleanCode = emailCodeInput.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setPinError("Ingresa un código numérico de 6 dígitos.");
      return;
    }

    try {
      setVerifyingCode(true);
      const { data, error } = await supabase.functions.invoke("verify-pin-code", {
        body: { code: cleanCode },
      });
      if (error) throw error;
      if (!data?.ok) {
        throw new Error(data?.error || "Código inválido o expirado.");
      }

      setResetCodeData(null);
      setCodeVerified(true);
      setAuthMode("setup");
      setNewPin("");
      setConfirmNewPin("");
      setPinInfo("Código verificado correctamente. Crea tu nuevo PIN.");
    } catch (err) {
      console.error("Error verificando código:", err);
      setPinError(
        err?.message || "El código es incorrecto o ya expiró. Solicita uno nuevo."
      );
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleSetupOrResetPin = async (e) => {
    e.preventDefault();
    setPinError("");

    const cleanPin = newPin.trim();
    const cleanConfirm = confirmNewPin.trim();

    if (!/^\d{4,6}$/.test(cleanPin)) {
      setPinError("El PIN debe tener entre 4 y 6 dígitos numéricos.");
      return;
    }
    if (cleanPin !== cleanConfirm) {
      setPinError("Los PIN ingresados no coinciden.");
      return;
    }
    if (!user?.id) {
      setPinError("No hay usuario autenticado para guardar el PIN.");
      return;
    }

    const salt = `${user.id}_${crypto.randomUUID ? crypto.randomUUID() : Date.now()}`;
    const hashHex = await hashPin(cleanPin, salt);
    savePinRecord(user.id, hashHex, salt);

    setPersistedLockState(user.id, null);
    setHasPin(true);
    setNewPin("");
    setConfirmNewPin("");
    setPinInput("");
    setEmailCodeInput("");
    setResetCodeData(null);
    setCodeVerified(false);
    setPinInfo("");
    setAuthMode("unlock");
    onClose?.();
  };

  const handleUnlockWithPin = async (e) => {
    e.preventDefault();
    setPinError("");

    const record = getStoredPinRecord(user?.id);
    if (!record?.hash || !record?.salt) {
      setAuthMode("setup");
      return;
    }

    const candidateHash = await hashPin(pinInput.trim(), record.salt);
    if (candidateHash !== record.hash) {
      setPinError("PIN incorrecto. Intenta de nuevo o pulsa ¿Olvidaste tu PIN?");
      return;
    }

    if (user?.id) {
      setPersistedLockState(user.id, null);
    }
    setPinInput("");
    onClose?.();
  };

  const currentPatientForConsent = {
    ...patient,
    ...formData,
    has_allergies: Boolean(formData.allergies?.trim()),
    allergy_notes: formData.allergies?.trim() || null,
    has_conditions: Boolean(formData.medical_notes?.trim()),
    condition_notes: formData.medical_notes?.trim() || null,
  };

  if (step === "consent") {
    return (
      <ConsentModal
        isOpen={true}
        onClose={() => {}}
        patient={currentPatientForConsent}
        procedureType={procedureType}
        onBackToForm={onBackToForm}
        onSaved={handleConsentSaved}
        lockClose={true}
      />
    );
  }

  if (step === "paused") {
    return (
      <div className="fixed inset-0 z-[9999] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-4 select-none touch-none overscroll-none">
        <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 space-y-4 border border-slate-200">
          <div className="text-center space-y-1">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto text-lg font-bold">
              ✓
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              Documento firmado y guardado
            </h2>
            <p className="text-xs text-slate-500">
              Pantalla bloqueada. Entrega el teléfono al personal de la clínica
              para desbloquear con PIN.
            </p>
          </div>

          {!hasPin || (authMode === "setup" && (!hasPin || codeVerified)) ? (
            <form onSubmit={handleSetupOrResetPin} className="space-y-3 text-xs">
              <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-sky-900">
                {codeVerified
                  ? "Código verificado. Configura tu nuevo PIN (4 a 6 dígitos):"
                  : "Configura tu PIN de seguridad (4 a 6 dígitos) para desbloquear el modo paciente:"}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-slate-600 mb-1">Nuevo PIN *</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                    placeholder="••••"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-center tracking-widest text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Confirmar PIN *</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={confirmNewPin}
                    onChange={(e) =>
                      setConfirmNewPin(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder="••••"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-center tracking-widest text-sm"
                    required
                  />
                </div>
              </div>

              {pinError && (
                <p className="text-[11px] text-rose-600 font-medium">{pinError}</p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                {hasPin && !codeVerified && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("unlock");
                      setPinError("");
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600"
                  >
                    Volver al PIN
                  </button>
                )}
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-medium"
                >
                  Guardar PIN y desbloquear
                </button>
              </div>
            </form>
          ) : authMode === "code" ? (
            <form onSubmit={handleVerifyEmailCode} className="space-y-3 text-xs">
              <div className="rounded-xl bg-sky-50 border border-sky-200 p-3 text-sky-900">
                {sendingCode
                  ? `Enviando código a ${user?.email || "tu correo"}...`
                  : pinInfo ||
                    "Ingresa el código de 6 dígitos que enviamos a tu correo."}
              </div>

              <div>
                <label className="block text-slate-600 mb-1 text-center">
                  Código de verificación (6 dígitos) *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={emailCodeInput}
                  onChange={(e) =>
                    setEmailCodeInput(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="000000"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-center tracking-widest text-base"
                  autoFocus
                  required
                />
              </div>

              {pinError && (
                <p className="text-[11px] text-rose-600 font-medium text-center">
                  {pinError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("unlock");
                    setPinError("");
                    setPinInfo("");
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600"
                >
                  Volver
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={sendingCode}
                    onClick={handleForgotPinAutoSend}
                    className="px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {sendingCode ? "Enviando..." : "Reenviar"}
                  </button>
                  <button
                    type="submit"
                    disabled={verifyingCode || sendingCode}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 font-medium disabled:opacity-50"
                  >
                    {verifyingCode ? "Validando..." : "Validar código"}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <form onSubmit={handleUnlockWithPin} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1 text-center">
                  Ingresa tu PIN para desbloquear
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-center tracking-widest text-base"
                  autoFocus
                  required
                />
              </div>

              {pinError && (
                <p className="text-[11px] text-rose-600 font-medium text-center">
                  {pinError}
                </p>
              )}

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800 font-medium"
              >
                Desbloquear con PIN
              </button>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-center text-[11px]">
                <button
                  type="button"
                  disabled={sendingCode}
                  onClick={handleForgotPinAutoSend}
                  className="text-emerald-700 hover:underline font-medium disabled:opacity-50"
                >
                  {sendingCode ? "Enviando código..." : "¿Olvidaste tu PIN?"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overscroll-none">
      <div className="bg-white rounded-2xl shadow-xl max-w-xl w-full max-h-[90vh] flex flex-col border border-slate-200">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium bg-sky-50 text-sky-700 border border-sky-200 mb-1">
              Modo paciente
            </span>
            <h2 className="text-sm font-semibold text-slate-900">
              Completa tus datos e historia clínica antes de firmar
            </h2>
          </div>
        </div>

        <form
          onSubmit={handleContinueToSignature}
          className="px-6 py-4 overflow-y-auto space-y-3 text-xs"
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-600 mb-1">
                Nombre completo *
              </label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={handleFieldChange("name")}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">Teléfono</label>
              <input
                type="tel"
                value={formData.phone}
                onChange={handleFieldChange("phone")}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">
                Fecha de nacimiento
              </label>
              <input
                type="date"
                value={formData.birthday}
                onChange={handleFieldChange("birthday")}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">Sexo</label>
              <select
                value={formData.sex}
                onChange={handleFieldChange("sex")}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800 bg-white"
              >
                <option value="">Seleccionar...</option>
                <option value="F">Femenino</option>
                <option value="M">Masculino</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-slate-600 mb-1">Domicilio</label>
            <input
              type="text"
              value={formData.address}
              onChange={handleFieldChange("address")}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
            />
          </div>

          <div>
            <label className="block text-slate-600 mb-1">
              Motivo de consulta
            </label>
            <input
              type="text"
              value={formData.chief_complaint}
              onChange={handleFieldChange("chief_complaint")}
              placeholder="Ej. Limpieza dental, dolor en muela, revisión"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
            />
          </div>

          <div>
            <label className="block text-slate-600 mb-1">
              Alergias conocidas (medicamentos, anestesia, látex, etc.)
            </label>
            <input
              type="text"
              value={formData.allergies}
              onChange={handleFieldChange("allergies")}
              placeholder="Ej. Ninguna / Penicilina"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
            />
          </div>

          <div>
            <label className="block text-slate-600 mb-1">
              Enfermedades o condiciones médicas
            </label>
            <textarea
              rows={2}
              value={formData.medical_notes}
              onChange={handleFieldChange("medical_notes")}
              placeholder="Ej. Diabetes, hipertensión, asma"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-600 mb-1">
                Medicamentos actuales
              </label>
              <input
                type="text"
                value={formData.current_medications}
                onChange={handleFieldChange("current_medications")}
                placeholder="Ej. Losartán, metformina"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">
                Cirugías previas
              </label>
              <input
                type="text"
                value={formData.surgeries}
                onChange={handleFieldChange("surgeries")}
                placeholder="Ej. Apendicectomía, ninguna"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">
                Embarazo o lactancia
              </label>
              <input
                type="text"
                value={formData.pregnancy_or_lactation}
                onChange={handleFieldChange("pregnancy_or_lactation")}
                placeholder="Ej. No / Sí (meses o semanas)"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">
                Hábitos (tabaco, alcohol, bruxismo)
              </label>
              <input
                type="text"
                value={formData.habits_notes}
                onChange={handleFieldChange("habits_notes")}
                placeholder="Ej. Aprieta los dientes de noche"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-600 mb-1">
                Contacto de emergencia
              </label>
              <input
                type="text"
                value={formData.emergency_contact_name}
                onChange={handleFieldChange("emergency_contact_name")}
                placeholder="Nombre completo"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-slate-600 mb-1">
                Teléfono de emergencia
              </label>
              <input
                type="tel"
                value={formData.emergency_contact_phone}
                onChange={handleFieldChange("emergency_contact_phone")}
                placeholder="Ej. 5512345678"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
            <button
              type="submit"
              disabled={savingInfo}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 font-medium"
            >
              {savingInfo ? "Guardando..." : "Continuar a firma"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}