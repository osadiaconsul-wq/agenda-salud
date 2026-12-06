// src/utils/generateConsentPdf.js
import { jsPDF } from "jspdf";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { supabase } from "../lib/supabaseClient";
import { CONSENT_TEMPLATES } from "../constants/consentTemplates";

/**
 * Genera el PDF de consentimiento.
 * @param {Object} consent  Registro de patient_consents.
 * @param {Object} patient  Paciente ya normalizado (el mismo que usas en PatientDetailPage).
 * @param {Object|null} clinic Clínica activa (opcional). Ideal: pasar activeClinic del contexto.
 */
export async function generateConsentPdf(consent, patient, clinic = null) {
  try {
    const dateObj = consent.signed_at
      ? new Date(consent.signed_at)
      : new Date(consent.created_at);

    const fechaTextoCorta = dateObj.toLocaleDateString("es-MX", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

    // ---------- Datos de odontólogo ----------
    let dentistLine = "";
    if (consent.dentist_id) {
      const { data: dentist, error } = await supabase
        .from("dentists")
        .select("full_name, tipo, cedula")
        .eq("id", consent.dentist_id)
        .single();

      if (!error && dentist) {
        const tipoTexto = dentist.tipo ? ` (${dentist.tipo})` : "";
        const cedulaTexto = dentist.cedula ? ` · Cédula: ${dentist.cedula}` : "";
        dentistLine = `Odontólogo: ${dentist.full_name}${tipoTexto}${cedulaTexto}`;
      }
    }

    // ---------- Datos de clínica ----------
    const clinicName =
      clinic?.name || clinic?.nombre || "Clínica dental";
    const clinicAddress =
      clinic?.address || clinic?.direccion || "";
    const clinicPhone =
      clinic?.phone || clinic?.telefono || clinic?.tel || "";
    const clinicEmail = clinic?.email || "";
    const clinicWebsite =
      clinic?.website || clinic?.sitio_web || clinic?.web || "";

    // ---------- Datos esenciales del paciente ----------
    const calculateAgeLocal = (dateValue) => {
      if (!dateValue) return null;
      const birth = new Date(dateValue);
      if (Number.isNaN(birth.getTime())) return null;
      const today = new Date();
      let age = today.getFullYear() - birth.getFullYear();
      const m = today.getMonth() - birth.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
      return age;
    };

    const edad = calculateAgeLocal(patient.birthday);
    const sexoTexto =
      patient.sex === "M"
        ? "Masculino"
        : patient.sex === "F"
        ? "Femenino"
        : "No especificado";

    const templateInfo = CONSENT_TEMPLATES[consent.procedure_type];

    // ---------- Crear PDF ----------
    const doc = new jsPDF({
      unit: "pt",
      format: "letter",
    });

    const left = 50;
    const pageWidth = doc.internal.pageSize.getWidth();
    const right = pageWidth - 50;
    let top = 60;

    // Encabezado: clínica
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(14);
    doc.text(clinicName, pageWidth / 2, top, { align: "center" });

    if (clinicAddress) {
      doc.setFontSize(10);
      doc.setFont("Helvetica", "normal");
      top += 14;
      doc.text(clinicAddress, pageWidth / 2, top, { align: "center" });
    }

    top += 22;
    doc.setDrawColor(210);
    doc.setLineWidth(0.7);
    doc.line(left, top, right, top);
    top += 24;

    // Título
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(16);
    doc.text("Consentimiento informado", pageWidth / 2, top, {
      align: "center",
    });

    top += 30;

    // ---------- Bloque datos paciente ----------
    doc.setFontSize(11);
    doc.setFont("Helvetica", "normal");

    doc.setDrawColor(220);
    doc.setLineWidth(0.5);
    doc.roundedRect(left - 5, top - 18, right - left + 10, 70, 4, 4);

    let rowTop = top;
    const colMiddle = left + (right - left) / 2;

    // Fila 1
    doc.setFont("Helvetica", "bold");
    doc.text("Paciente:", left, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(patient.name || "", left + 70, rowTop);

    doc.setFont("Helvetica", "bold");
    doc.text("Expediente:", colMiddle, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(patient.expediente || "—", colMiddle + 80, rowTop);

    // Fila 2
    rowTop += 16;
    doc.setFont("Helvetica", "bold");
    doc.text("Edad:", left, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(edad != null ? `${edad} años` : "—", left + 70, rowTop);

    doc.setFont("Helvetica", "bold");
    doc.text("Sexo:", colMiddle, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(sexoTexto, colMiddle + 80, rowTop);

    // Fila 3
    rowTop += 16;
    doc.setFont("Helvetica", "bold");
    doc.text("Teléfono:", left, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(patient.phone || "—", left + 70, rowTop);

    doc.setFont("Helvetica", "bold");
    doc.text("Fecha:", colMiddle, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(fechaTextoCorta, colMiddle + 80, rowTop);

    top = rowTop + 30;

    // Odontólogo
    if (dentistLine) {
      doc.setFont("Helvetica", "bold");
      doc.text("Odontólogo responsable:", left, top);
      doc.setFont("Helvetica", "normal");
      const linesOd = doc.splitTextToSize(dentistLine, right - left - 160);
      doc.text(linesOd, left + 160, top);
      top += linesOd.length * 14 + 10;
    }

    // Procedimiento
    if (templateInfo) {
      doc.setFont("Helvetica", "bold");
      doc.text("Procedimiento:", left, top);
      doc.setFont("Helvetica", "normal");
      const procText = templateInfo.procedimiento || "";
      const linesProc = doc.splitTextToSize(procText, right - left - 110);
      doc.text(linesProc, left + 110, top);
      top += linesProc.length * 14 + 15;
    }

    // Separador
    doc.setDrawColor(230);
    doc.line(left, top, right, top);
    top += 20;

    // Cuerpo
    doc.setFont("Helvetica", "normal");
    doc.setFontSize(11);
    const textWidth = right - left;
    const cuerpo = consent.content || "";
    const lines = doc.splitTextToSize(cuerpo, textWidth);
    doc.text(lines, left, top);
    top += lines.length * 14 + 30;

    // Firma del paciente (si existe)
    if (consent.signature_data) {
      const pageHeight = doc.internal.pageSize.getHeight();
      if (top > pageHeight - 150) {
        doc.addPage();
        top = 80;
      }

      doc.setFont("Helvetica", "bold");
      doc.text("Firma del paciente:", left, top);
      top += 10;

      const imgWidth = 200;
      const imgHeight = 60;
      doc.addImage(
        consent.signature_data,
        "PNG",
        left,
        top,
        imgWidth,
        imgHeight,
        undefined,
        "FAST"
      );
      top += imgHeight + 20;
    }

    // Pie con clínica
    const pageHeight = doc.internal.pageSize.getHeight();
    const footerTop = pageHeight - 70;

    doc.setDrawColor(210);
    doc.setLineWidth(0.5);
    doc.line(left, footerTop - 10, right, footerTop - 10);

    doc.setFont("Helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(60);
    doc.text(clinicName, left, footerTop);

    doc.setFont("Helvetica", "normal");
    doc.setTextColor(90);
    const l2 = [];
    if (clinicAddress) l2.push(clinicAddress);
    if (l2.length) doc.text(l2.join(" · "), left, footerTop + 14);

    const l3 = [];
    if (clinicPhone) l3.push(`Tel: ${clinicPhone}`);
    if (clinicEmail) l3.push(clinicEmail);
    if (clinicWebsite) l3.push(clinicWebsite);
    if (l3.length) doc.text(l3.join(" · "), left, footerTop + 28);

    const safeName = (patient.name || "Paciente")
      .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, "_")
      .replace(/_+/g, "_");
    const safeDate = fechaTextoCorta.replace(/\//g, "-");
    const fileName = `Consentimiento_${safeName}_${safeDate}.pdf`;

    if (Capacitor.isNativePlatform()) {
      const dataUri = doc.output("datauristring");
      const base64Data = dataUri.split(",")[1];

      const savedFile = await Filesystem.writeFile({
        path: fileName,
        data: base64Data,
        directory: Directory.Cache,
      });

      await Share.share({
        title: "Consentimiento informado",
        text: `Consentimiento informado - ${patient.name || ""}`,
        url: savedFile.uri,
        dialogTitle: "Abrir o compartir consentimiento PDF",
      });
      return;
    }

    const blobUrl = doc.output("bloburl");
    window.open(blobUrl);
    doc.save(fileName);
  } catch (err) {
    console.error("Error al generar PDF de consentimiento:", err);
    alert("No se pudo generar el PDF del consentimiento.");
  }
}