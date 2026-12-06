// src/context/ClinicContext.jsx
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  useMemo,
} from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "./AuthContext";

const ClinicContext = createContext(null);

const ACTIVE_CLINIC_KEY = "activeClinicId";

function safeGetActiveClinicId() {
  try {
    return localStorage.getItem(ACTIVE_CLINIC_KEY);
  } catch {
    return null;
  }
}

function safeSetActiveClinicId(id) {
  try {
    if (id) localStorage.setItem(ACTIVE_CLINIC_KEY, id);
    else localStorage.removeItem(ACTIVE_CLINIC_KEY);
  } catch {
    // ignore
  }
}

export function ClinicProvider({ children }) {
  // ✅ IMPORTANTE: ya NO usamos isAdmin global para permisos de clínica
  const { user, loading: authLoading } = useAuth();

  const [clinics, setClinics] = useState([]);
  const [activeClinic, setActiveClinicState] = useState(null);
  const [loading, setLoading] = useState(false);

  // ✅ membership del usuario en la clínica activa
  const [myMembership, setMyMembership] = useState(null);
  const [membershipLoading, setMembershipLoading] = useState(false);

  const activeClinicIdRef = useRef(null);

  const setActiveClinic = useCallback((clinic) => {
    const next = clinic || null;

    setActiveClinicState(next);

    const nextId = next?.id || null;
    activeClinicIdRef.current = nextId;
    safeSetActiveClinicId(nextId);
  }, []);

  const loadClinicsForUser = useCallback(
    async (userId) => {
      if (!userId) {
        setClinics([]);
        setActiveClinic(null);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);

        // ✅ NO filtrar por user_id. RLS devuelve:
        // - clínicas donde soy owner
        // - clínicas donde soy member (via clinic_memberships)
        const { data, error } = await supabase
          .from("clinics")
          .select(
            `
            id,
            user_id,
            name,
            address,
            phone,
            whatsapp,
            email,
            schedule,
            notes,
            created_at
          `
          )
          .order("created_at", { ascending: true });

        if (error) throw error;

        const safeClinics = (data || []).map((c) => ({
          ...c,
          user_id: c?.user_id || null,
        }));

        setClinics(safeClinics);

        const savedId = safeGetActiveClinicId();
        const prevId = activeClinicIdRef.current;

        let next = null;

        if (!safeClinics.length) next = null;
        else if (savedId && safeClinics.some((c) => c.id === savedId))
          next = safeClinics.find((c) => c.id === savedId);
        else if (prevId && safeClinics.some((c) => c.id === prevId))
          next = safeClinics.find((c) => c.id === prevId);
        else next = safeClinics[0];

        setActiveClinic(next);
      } catch (err) {
        console.error("[ClinicContext] Error cargando clínicas:", err);
        setClinics([]);
        setActiveClinic(null);
      } finally {
        setLoading(false);
      }
    },
    [setActiveClinic]
  );

  const loadMembershipForActiveClinic = useCallback(async () => {
    if (!user?.id || !activeClinic?.id) {
      setMyMembership(null);
      setMembershipLoading(false);
      return;
    }

    try {
      setMembershipLoading(true);

      const { data, error, status } = await supabase
        .from("clinic_memberships")
        .select("id, clinic_id, user_id, role, is_admin, created_at")
        .eq("clinic_id", activeClinic.id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (error && status !== 406) throw error;

      setMyMembership(data || null);
    } catch (err) {
      console.error("[ClinicContext] Error cargando membership:", err);
      setMyMembership(null);
    } finally {
      setMembershipLoading(false);
    }
  }, [user?.id, activeClinic?.id]);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      setClinics([]);
      setActiveClinic(null);
      setLoading(false);
      activeClinicIdRef.current = null;
      safeSetActiveClinicId(null);

      setMyMembership(null);
      setMembershipLoading(false);
      return;
    }

    loadClinicsForUser(user.id);
  }, [user, authLoading, loadClinicsForUser, setActiveClinic]);

  // ✅ cada vez que cambia clínica activa, recarga membership
  useEffect(() => {
    if (authLoading) return;
    loadMembershipForActiveClinic();
  }, [authLoading, loadMembershipForActiveClinic]);

  const reloadClinics = useCallback(async () => {
    if (user?.id) await loadClinicsForUser(user.id);
  }, [user, loadClinicsForUser]);

  const isClinicOwner = useMemo(() => {
    return !!(
      user?.id &&
      activeClinic?.user_id &&
      user.id === activeClinic.user_id
    );
  }, [user?.id, activeClinic?.user_id]);

  const isClinicAdmin = useMemo(() => {
    // ✅ SOLO admin por clínica:
    // - owner
    // - membership is_admin
    return !!(isClinicOwner || myMembership?.is_admin);
  }, [isClinicOwner, myMembership?.is_admin]);

  const myRole = useMemo(() => {
    if (isClinicOwner) return "owner";
    return myMembership?.role || null; // dentist / receptionist / staff / assistant...
  }, [isClinicOwner, myMembership?.role]);

  // ✅ Helpers de permisos para UI (alineados con tu requerimiento)
  // staff: solo ver
  // receptionist: puede subir archivos y editar/crear paciente, pero NO consents, NO notas, NO delete
  // dentist: todo en ficha
  // admin/owner: todo
  const canManageClinical = useMemo(() => {
    return !!(isClinicAdmin || isClinicOwner || myRole === "dentist");
  }, [isClinicAdmin, isClinicOwner, myRole]);

  const canDeletePatient = useMemo(() => {
    return canManageClinical;
  }, [canManageClinical]);

  const canWriteClinicalNotes = useMemo(() => {
    return canManageClinical;
  }, [canManageClinical]);

  const canWriteConsents = useMemo(() => {
    return canManageClinical;
  }, [canManageClinical]);

  const canUploadPatientFiles = useMemo(() => {
    return !!(canManageClinical || myRole === "receptionist");
  }, [canManageClinical, myRole]);

  const canDeletePatientFiles = useMemo(() => {
    return canManageClinical;
  }, [canManageClinical]);

  const value = {
    clinics,
    activeClinic,
    setActiveClinic,
    loading,
    reloadClinics,

    myMembership,
    myRole,
    isClinicOwner,
    isClinicAdmin,
    membershipLoading,

    // ✅ permisos listos para usar
    canDeletePatient,
    canWriteClinicalNotes,
    canWriteConsents,
    canUploadPatientFiles,
    canDeletePatientFiles,
  };

  return (
    <ClinicContext.Provider value={value}>{children}</ClinicContext.Provider>
  );
}

export function useClinic() {
  const ctx = useContext(ClinicContext);
  if (!ctx) throw new Error("useClinic debe usarse dentro de <ClinicProvider>");
  return ctx;
}
