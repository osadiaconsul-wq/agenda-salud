// src/pages/AuditLogPage.jsx
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useClinic } from "../context/ClinicContext";

function formatDateTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  return date.toLocaleString("es-MX", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function safeParseJson(value) {
  if (!value) return null;
  try {
    return typeof value === "string" ? JSON.parse(value) : value;
  } catch {
    return null;
  }
}

function JsonPreview({ value }) {
  if (!value) return <span className="text-slate-400">—</span>;

  let text = "";
  try {
    const obj = typeof value === "string" ? JSON.parse(value) : value;
    text = JSON.stringify(obj, null, 2);
  } catch {
    text = String(value);
  }

  const short = text.length > 240 ? text.slice(0, 240) + "…" : text;

  return (
    <pre className="text-[11px] leading-snug text-slate-700 whitespace-pre-wrap break-all">
      {short}
    </pre>
  );
}

function buildLabelFromLog(log) {
  if (log.note) return log.note;

  const newData = safeParseJson(log.new_data);
  const oldData = safeParseJson(log.old_data);
  const data = newData || oldData || {};

  let entityLabel = "";
  let entityName = "";

  switch (log.table_name) {
    case "patients":
      entityLabel = "Paciente";
      entityName = data.name || "";
      break;
    case "clinics":
      entityLabel = "Clínica";
      entityName = data.name || "";
      break;
    case "dentists":
      entityLabel = "Odontólogo";
      entityName = data.full_name || "";
      break;
    case "payments":
      entityLabel = "Pago";
      entityName = data.concept || data.description || "";
      break;
    default:
      entityLabel = "Registro";
      entityName = data.name || data.full_name || "";
      break;
  }

  const base =
    entityName && entityName.trim().length > 0
      ? `${entityLabel}: ${entityName}`
      : `${entityLabel} ${log.row_id || ""}`.trim();

  return base || "Cambio";
}

export default function AuditLogPage() {
  const { activeClinic, myRole, membershipLoading } = useClinic();
  const clinicId = activeClinic?.id || null;

  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const fetchLogs = async () => {
      if (!clinicId) {
        setLogs([]);
        setLoading(false);
        return;
      }

      if (membershipLoading) return;

      try {
        setLoading(true);
        setErrorMsg("");

        const { data, error } = await supabase
          .from("audit_logs")
          .select("*")
          .eq("clinic_id", clinicId)
          .order("changed_at", { ascending: false })
          .limit(300);

        if (error) throw error;

        setLogs(data || []);
      } catch (err) {
        console.error("Error cargando audit_logs:", err);
        const msg = String(err?.message || "");
        setErrorMsg(
          msg
            ? `Error al cargar la bitácora de cambios: ${msg}`
            : "Error al cargar la bitácora de cambios."
        );
      } finally {
        setLoading(false);
      }
    };

    fetchLogs();
  }, [clinicId, membershipLoading]);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredLogs = useMemo(() => {
    if (!normalizedSearch) return logs;

    return logs.filter((log) => {
      const label = buildLabelFromLog(log).toLowerCase();
      const table = (log.table_name || "").toLowerCase();
      const action = (log.action || "").toLowerCase();
      const email = (log.changed_by_email || "").toLowerCase();

      return (
        label.includes(normalizedSearch) ||
        table.includes(normalizedSearch) ||
        action.includes(normalizedSearch) ||
        email.includes(normalizedSearch)
      );
    });
  }, [logs, normalizedSearch]);

  return (
    <div className="p-3 sm:p-6 md:p-8 min-w-0">
      {/* Encabezado */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 mb-1">
            Bitácora de cambios
          </h1>
          <p className="text-sm text-slate-500 break-words">
            Revisa quién cambió qué y cuándo dentro de tu clínica.
          </p>

          {activeClinic ? (
            <p className="mt-2 text-xs text-slate-600 break-words">
              Clínica activa:{" "}
              <span className="font-semibold">{activeClinic.name}</span>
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
              <span className="font-semibold">Clínica</span> para ver la bitácora.
            </p>
          )}
        </div>

        {/* Buscador */}
        <div className="w-full md:w-72 shrink-0">
          <label className="block text-[11px] font-medium text-slate-500 mb-1">
            Buscar en la bitácora
          </label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Paciente, usuario, tabla…"
            className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          {normalizedSearch && (
            <div className="mt-1 text-[10px] text-slate-400">
              Resultados: {filteredLogs.length} de {logs.length}
            </div>
          )}
        </div>
      </div>

      {/* Estados */}
      {!clinicId ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
          Ve a la sección <span className="font-medium">Clínica</span>, selecciona una clínica y después vuelve aquí.
        </div>
      ) : membershipLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Verificando permisos…
        </div>
      ) : (
        <>
          {loading && <div className="text-sm text-slate-500">Cargando cambios…</div>}

          {errorMsg && (
            <div className="mb-4 text-sm text-rose-700 bg-rose-50 border border-rose-100 px-4 py-3 rounded-xl break-words">
              {errorMsg}
            </div>
          )}

          {!loading && !errorMsg && logs.length === 0 && (
            <div className="text-sm text-slate-500">No hay registros para esta clínica.</div>
          )}

          {!loading && !errorMsg && logs.length > 0 && filteredLogs.length === 0 && (
            <div className="text-sm text-slate-500">
              No se encontraron resultados para &quot;{search}&quot;.
            </div>
          )}

          {!loading && !errorMsg && filteredLogs.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden min-w-0">
              {/* Cabecera solo en escritorio */}
              <div className="hidden md:flex px-4 py-2.5 border-b border-slate-100 bg-slate-50 text-[11px] font-medium text-slate-500">
                <div className="w-40 shrink-0">Fecha</div>
                <div className="w-28 shrink-0">Tabla</div>
                <div className="w-24 shrink-0">Acción</div>
                <div className="flex-1 min-w-0">Detalle</div>
              </div>

              <div className="p-3 sm:p-0 md:divide-y md:divide-slate-100 space-y-3 md:space-y-0 bg-slate-50/50 md:bg-white">
                {filteredLogs.map((log) => {
                  const isExpanded = expandedId === log.id;
                  const label = buildLabelFromLog(log);

                  const actionBadge = (
                    <span
                      className={`whitespace-nowrap inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium
                        ${
                          log.action === "INSERT"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                            : log.action === "UPDATE"
                            ? "bg-sky-50 text-sky-700 border border-sky-100"
                            : log.action === "DELETE"
                            ? "bg-rose-50 text-rose-700 border border-rose-100"
                            : "bg-slate-100 text-slate-600 border border-slate-200"
                        }
                      `}
                    >
                      {log.action}
                    </span>
                  );

                  return (
                    <div
                      key={log.id}
                      className={`bg-white md:bg-transparent rounded-2xl md:rounded-none border border-slate-200/80 md:border-0 p-3.5 sm:p-4 text-xs cursor-pointer hover:bg-slate-50 min-w-0 ${
                        isExpanded ? "bg-slate-50" : ""
                      }`}
                      onClick={() =>
                        setExpandedId((prev) => (prev === log.id ? null : log.id))
                      }
                    >
                      {/* Vista móvil (tarjeta) */}
                      <div className="md:hidden space-y-2 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            {formatDateTime(log.changed_at)}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                              {log.table_name}
                            </span>
                            {actionBadge}
                          </div>
                        </div>

                        <div className="font-medium text-slate-800 break-words">
                          {label}
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                          {log.changed_by_email ? (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 truncate">
                              usuario: {log.changed_by_email}
                            </span>
                          ) : (
                            <span />
                          )}
                          <span className="whitespace-nowrap shrink-0">
                            {isExpanded ? "Ocultar ▴" : "Ver más ▾"}
                          </span>
                        </div>
                      </div>

                      {/* Vista escritorio (fila) */}
                      <div className="hidden md:flex items-start gap-3 min-w-0">
                        <div className="w-40 shrink-0 text-[11px] text-slate-500">
                          {formatDateTime(log.changed_at)}
                        </div>

                        <div className="w-28 shrink-0 font-medium text-slate-700 truncate">
                          {log.table_name}
                        </div>

                        <div className="w-24 shrink-0">{actionBadge}</div>

                        <div className="flex-1 min-w-0 text-slate-700">
                          <div className="flex items-center justify-between gap-2">
                            <div className="truncate">{label}</div>
                            <div className="ml-2 text-[10px] text-slate-400 whitespace-nowrap shrink-0">
                              {isExpanded ? "Ocultar ▴" : "Ver más ▾"}
                            </div>
                          </div>

                          <div className="mt-1 text-[10px] text-slate-400 flex flex-wrap gap-2">
                            {log.changed_by_email && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 break-all">
                                usuario: {log.changed_by_email}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="mt-3 md:ml-40 border-t border-dashed border-slate-200 pt-3 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0">
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold text-slate-500 mb-1">
                              Datos anteriores (old_data)
                            </div>
                            <div className="border border-slate-200 rounded-lg bg-slate-50 px-2.5 py-2 overflow-x-auto">
                              <JsonPreview value={log.old_data} />
                            </div>
                          </div>

                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold text-slate-500 mb-1">
                              Datos nuevos (new_data)
                            </div>
                            <div className="border border-slate-200 rounded-lg bg-slate-50 px-2.5 py-2 overflow-x-auto">
                              <JsonPreview value={log.new_data} />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}