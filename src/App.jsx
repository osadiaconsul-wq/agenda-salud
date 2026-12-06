// src/App.jsx
import { useEffect, useState } from "react";
import { Routes, Route, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { useClinic } from "./context/ClinicContext";

import AgendaPage from "./pages/AgendaPage";
import PatientsPage from "./pages/PatientsPage";
import PaymentsPage from "./pages/PaymentsPage";
import PatientDetailPage from "./pages/PatientDetailPage";
import PatientCarnetPage from "./pages/PatientCarnetPage";
import ClinicPage from "./pages/ClinicPage";
import AuthPage from "./pages/AuthPage";
import HistoriaClinicaPage from "./pages/HistoriaClinicaPage";
import UpdatePasswordPage from "./pages/UpdatePasswordPage";
import AuditLogPage from "./pages/AuditLogPage";
import TeamPage from "./pages/TeamPage";

import RequireAdmin from "./components/RequireAdmin";
import PendingInvitesModal from "./components/PendingInvitesModal";

function formatRoleLabel(role) {
  const r = (role || "").toLowerCase();
  if (r === "owner") return "Propietario";
  if (r === "dentist") return "Dentista";
  if (r === "receptionist" || r === "assistant") return "Recepcionista";
  if (r === "staff") return "Staff";
  return "Sin rol";
}

function SidebarContent({ onNavigate }) {
  const { user, signOut } = useAuth();

  const {
    activeClinic,
    myRole,
    isClinicOwner,
    isClinicAdmin,
    loading: clinicsLoading,
    membershipLoading,
  } = useClinic();

  const displayName =
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email ||
    "Usuario";

  const email = user?.email || "";

  const initials =
    (displayName || "")
      .split(" ")
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?";

  const showAdminLinks = !membershipLoading && !!isClinicAdmin;

  const linkClass = ({ isActive }) =>
    `flex items-center gap-2.5 min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
      isActive
        ? "bg-emerald-50 text-emerald-700 font-semibold"
        : "text-slate-600 hover:bg-slate-50"
    }`;

  return (
    <div className="h-full flex flex-col bg-white">
      {/* Logo / título */}
      <div className="px-5 pt-[calc(env(safe-area-inset-top)+1rem)] md:pt-5 pb-4 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-base font-bold text-slate-800 truncate">
            Agenda<span className="text-emerald-500">Salud</span>
          </div>
          <p className="text-xs text-slate-500 truncate">Panel para personal de salud</p>
        </div>

        {onNavigate && (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Cerrar menú"
            className="md:hidden min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 text-slate-600 flex items-center justify-center hover:bg-slate-50 shrink-0"
          >
            ✕
          </button>
        )}
      </div>

      {/* Resumen de clínica activa */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
        {clinicsLoading || membershipLoading ? (
          <div className="text-[11px] text-slate-400 animate-pulse">
            Cargando clínica y permisos…
          </div>
        ) : !activeClinic ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2">
            <div className="text-[11px] font-medium text-amber-800">
              Sin clínica activa
            </div>
            <div className="text-[10px] text-amber-700 mt-0.5">
              Selecciona o crea una en Clínica.
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Clínica activa
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap ${
                  isClinicOwner
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-sky-50 text-sky-700 border border-sky-200"
                }`}
              >
                {isClinicOwner ? "Tu clínica" : "Invitado"}
              </span>
            </div>

            <div
              className="text-xs font-semibold text-slate-800 truncate"
              title={activeClinic.name}
            >
              {activeClinic.name || "Clínica sin nombre"}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-medium text-slate-700">
                Rol: {formatRoleLabel(myRole)}
              </span>

              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-medium border ${
                  isClinicAdmin
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-slate-100 text-slate-500 border-slate-200"
                }`}
              >
                {isClinicAdmin ? "Admin" : "No admin"}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Navegación */}
      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <NavLink to="/" end onClick={onNavigate} className={linkClass}>
          Clínica y odontólogos
        </NavLink>

        <NavLink to="/agenda" onClick={onNavigate} className={linkClass}>
          Agenda
        </NavLink>

        <NavLink to="/pacientes" onClick={onNavigate} className={linkClass}>
          Pacientes
        </NavLink>

        <NavLink
          to="/historia-clinica"
          onClick={onNavigate}
          className={linkClass}
        >
          Historia clínica
        </NavLink>

        <NavLink to="/pagos" onClick={onNavigate} className={linkClass}>
          Pagos
        </NavLink>

        {showAdminLinks && (
          <>
            <NavLink to="/bitacora" onClick={onNavigate} className={linkClass}>
              Bitácora de cambios
            </NavLink>

            <NavLink to="/equipo" onClick={onNavigate} className={linkClass}>
              Equipo
            </NavLink>
          </>
        )}
      </nav>

      {/* Usuario + Cerrar sesión */}
      <div className="mt-auto border-t border-slate-200 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] md:pb-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs font-semibold shrink-0">
            {initials}
          </div>

          <div className="flex-1 min-w-0">
            <div className="text-xs font-medium text-slate-800 truncate">
              {displayName}
            </div>
            {email && (
              <div className="text-[11px] text-slate-400 truncate">
                {email}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={async () => {
            if (onNavigate) onNavigate();
            await signOut();
          }}
          className="mt-3 min-h-[44px] inline-flex items-center justify-center px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 w-full"
        >
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}

function AppLayout({ children }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { activeClinic } = useClinic();
  const location = useLocation();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const bottomNavClass = ({ isActive }) =>
    `flex-1 min-h-[48px] flex flex-col items-center justify-center py-1.5 px-1 rounded-xl text-[11px] font-medium transition-colors ${
      isActive
        ? "text-emerald-700 bg-emerald-50/80 font-semibold"
        : "text-slate-500 hover:text-slate-800"
    }`;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Barra superior limpia en móvil (con espacio para status bar) */}
      <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-3 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-base font-bold text-slate-800 truncate">
            Agenda<span className="text-emerald-500">Salud</span>
          </div>
          <div className="text-xs text-slate-500 truncate">
            {activeClinic?.name || "Panel para personal de salud"}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Abrir menú"
          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 flex items-center gap-1.5 active:bg-slate-100 shrink-0 whitespace-nowrap"
        >
          <span>☰</span>
          <span>Menú</span>
        </button>
      </header>

      {/* Menú deslizable en móvil */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[84vw] h-full border-l border-slate-200 shadow-xl">
            <SidebarContent onNavigate={() => setMobileMenuOpen(false)} />
          </aside>
        </div>
      )}

      {/* Sidebar fijo en escritorio */}
      <aside className="hidden md:block w-64 shrink-0 border-r border-slate-200 bg-white">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Contenido principal */}
      <main className="flex-1 min-w-0 px-3 py-4 sm:px-6 md:px-8 md:py-6 pb-28 md:pb-8">
        {children}

        {/* Modal global: invitaciones pendientes */}
        <PendingInvitesModal />
      </main>

      {/* Barra inferior rápida en móvil */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 px-1.5 pt-1.5 pb-[calc(env(safe-area-inset-bottom)+0.35rem)] flex items-center gap-1">
        <NavLink to="/" end className={bottomNavClass}>
          <span className="text-base leading-none mb-1">🏥</span>
          <span className="truncate">Clínica</span>
        </NavLink>

        <NavLink to="/agenda" className={bottomNavClass}>
          <span className="text-base leading-none mb-1">📅</span>
          <span className="truncate">Agenda</span>
        </NavLink>

        <NavLink to="/pacientes" className={bottomNavClass}>
          <span className="text-base leading-none mb-1">👥</span>
          <span className="truncate">Pacientes</span>
        </NavLink>

        <NavLink to="/historia-clinica" className={bottomNavClass}>
          <span className="text-base leading-none mb-1">📋</span>
          <span className="truncate">Historia</span>
        </NavLink>

        <NavLink to="/pagos" className={bottomNavClass}>
          <span className="text-base leading-none mb-1">💳</span>
          <span className="truncate">Pagos</span>
        </NavLink>
      </nav>
    </div>
  );
}

// ================== APP PRINCIPAL ==================

export default function App() {
  const { user } = useAuth();

  if (!user) {
    return (
      <Routes>
        <Route path="/carnet/:token" element={<PatientCarnetPage />} />
        <Route path="/auth/update-password" element={<UpdatePasswordPage />} />
        <Route path="*" element={<AuthPage />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/carnet/:token" element={<PatientCarnetPage />} />
      <Route
        path="*"
        element={
          <AppLayout>
            <Routes>
              <Route path="/" element={<ClinicPage />} />
              <Route path="/agenda" element={<AgendaPage />} />
              <Route path="/pacientes" element={<PatientsPage />} />
              <Route path="/pacientes/:id" element={<PatientDetailPage />} />
              <Route path="/historia-clinica" element={<HistoriaClinicaPage />} />
              <Route path="/pagos" element={<PaymentsPage />} />

              <Route
                path="/bitacora"
                element={
                  <RequireAdmin>
                    <AuditLogPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="/equipo"
                element={
                  <RequireAdmin>
                    <TeamPage />
                  </RequireAdmin>
                }
              />
            </Routes>
          </AppLayout>
        }
      />
    </Routes>
  );
}