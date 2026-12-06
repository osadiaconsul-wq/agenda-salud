// src/components/RequireAdmin.jsx
import { Navigate, useLocation } from "react-router-dom";
import { useClinic } from "../context/ClinicContext";

export default function RequireAdmin({ children }) {
  const { isClinicAdmin, membershipLoading } = useClinic();
  const location = useLocation();

  // Mientras se carga la membresía/rol de la clínica activa
  if (membershipLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-sm text-slate-500">Verificando permisos…</div>
      </div>
    );
  }

  // Si NO es admin de la clínica activa → al inicio
  if (!isClinicAdmin) {
    return <Navigate to="/" state={{ from: location }} replace />;
  }

  return children;
}
