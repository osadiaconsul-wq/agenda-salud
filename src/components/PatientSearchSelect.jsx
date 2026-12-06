// src/components/PatientSearchSelect.jsx
import { useEffect, useMemo, useRef, useState } from "react";

function normalizeText(str) {
  return (str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export default function PatientSearchSelect({
  patients = [],
  value = "",
  onChange,
  placeholder = "Escribe el nombre o expediente del paciente…",
  disabled = false,
}) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === value) || null,
    [patients, value]
  );

  // Sincroniza el texto del input si cambia el paciente seleccionado desde afuera
  useEffect(() => {
    if (selectedPatient) {
      setQuery(
        selectedPatient.expediente
          ? `${selectedPatient.name} — Exp. ${selectedPatient.expediente}`
          : selectedPatient.name
      );
    } else {
      setQuery("");
    }
  }, [selectedPatient]);

  // Cierra la lista al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredPatients = useMemo(() => {
    const term = normalizeText(query.trim());
    if (!term) return patients;

    return patients.filter((p) => {
      const nameMatch = normalizeText(p.name).includes(term);
      const expMatch = normalizeText(p.expediente).includes(term);
      return nameMatch || expMatch;
    });
  }, [patients, query]);

  const handleSelect = (patient) => {
    onChange?.(patient.id);
    setQuery(
      patient.expediente
        ? `${patient.name} — Exp. ${patient.expediente}`
        : patient.name
    );
    setIsOpen(false);
  };

  const handleClear = () => {
    setQuery("");
    onChange?.("");
    setIsOpen(true);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative">
        <input
          type="text"
          value={query}
          disabled={disabled}
          placeholder={placeholder}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
            if (value) onChange?.("");
          }}
          className="w-full border border-slate-200 rounded-lg pl-3 pr-9 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-50"
        />

        {query && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            title="Limpiar búsqueda"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1"
          >
            ✕
          </button>
        )}
      </div>

      {isOpen && !disabled && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto">
          {filteredPatients.length === 0 ? (
            <div className="px-3 py-3 text-xs text-slate-500">
              No se encontraron pacientes con &quot;{query}&quot;.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredPatients.map((p) => {
                const isSelected = p.id === value;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => handleSelect(p)}
                      className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between hover:bg-emerald-50 transition ${
                        isSelected
                          ? "bg-emerald-50 text-emerald-700 font-medium"
                          : "text-slate-700"
                      }`}
                    >
                      <span className="truncate">{p.name}</span>
                      {p.expediente && (
                        <span className="ml-2 shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          Exp. {p.expediente}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}