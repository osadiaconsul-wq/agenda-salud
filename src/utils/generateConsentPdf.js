// src/utils/generateConsentPdf.js
import { jsPDF } from "jspdf";
import { Capacitor } from "@capacitor/core";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { supabase } from "../lib/supabaseClient";
import { CONSENT_TEMPLATES } from "../constants/consentTemplates";

function extractGuardianFromContent(content = "") {
  if (!content) return null;
  const match = content.match(
    /\[Representación legal:\s*Firmado por\s+(.+?)\s*\((.+?)\)/i
  );
  if (!match) return null;
  return {
    name: match[1].trim(),
    relationship: match[2].trim(),
  };
}

/**
 * Genera el PDF de consentimiento o aviso de privacidad en una sola hoja.
 * @param {Object} consent  Registro de patient_consents.
 * @param {Object} patient  Paciente ya normalizado.
 * @param {Object|null} clinic Clínica activa (opcional).
 */
export async function generateConsentPdf(consent, patient, clinic = null) {
  try {
    const isPrivacyNotice = consent.procedure_type === "aviso_privacidad";
    const docTitle = isPrivacyNotice
      ? "Aviso de privacidad"
      : "Consentimiento informado";
    const subjectLabel = isPrivacyNotice ? "Documento:" : "Procedimiento:";
    const filePrefix = isPrivacyNotice ? "Aviso_Privacidad" : "Consentimiento";

    const parsedGuardian = extractGuardianFromContent(consent.content || "");
    const guardianName = consent.guardian_name || parsedGuardian?.name || "";
    const guardianRelationship =
      consent.guardian_relationship || parsedGuardian?.relationship || "";
    const isMinorSigner =
      Boolean(consent.is_minor) ||
      Boolean(guardianName) ||
      /El paciente menor de edad no firma/i.test(consent.content || "");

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
    const clinicName = clinic?.name || clinic?.nombre || "Clínica dental";
    const clinicAddress = clinic?.address || clinic?.direccion || "";
    const clinicPhone = clinic?.phone || clinic?.telefono || clinic?.tel || "";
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

    const edad = calculateAgeLocal(patient.birthday || patient.birthdate);
    const sexoTexto =
      patient.sex === "M"
        ? "Masculino"
        : patient.sex === "F"
        ? "Femenino"
        : "No especificado";

    const templateInfo = CONSENT_TEMPLATES[consent.procedure_type];

    // ---------- Crear PDF (1 sola hoja) ----------
    const doc = new jsPDF({
      unit: "pt",
      format: "letter",
    });

    const left = 45;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const right = pageWidth - 45;
    const footerTop = pageHeight - 54;
    const bottomLimit = footerTop - 10;
    let top = 36;

    // Encabezado: clínica
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(13);
    doc.text(clinicName, pageWidth / 2, top, { align: "center" });

    if (clinicAddress) {
      doc.setFontSize(9);
      doc.setFont("Helvetica", "normal");
      top += 12;
      doc.text(clinicAddress, pageWidth / 2, top, { align: "center" });
    }

    top += 12;
    doc.setDrawColor(210);
    doc.setLineWidth(0.6);
    doc.line(left, top, right, top);
    top += 18;

    // Título
    doc.setFont("Helvetica", "bold");
    doc.setFontSize(14);
    doc.text(docTitle, pageWidth / 2, top, { align: "center" });

    top += 22;

    // ---------- Bloque datos paciente ----------
    const boxHeight = 54;
    doc.setDrawColor(220);
    doc.setLineWidth(0.5);
    doc.roundedRect(left, top - 12, right - left, boxHeight, 4, 4);

    doc.setFontSize(9.5);
    let rowTop = top;
    const colMiddle = left + (right - left) / 2;

    // Fila 1
    doc.setFont("Helvetica", "bold");
    doc.text("Paciente:", left + 8, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(
      doc.splitTextToSize(patient.name || "", colMiddle - left - 68)[0] || "",
      left + 62,
      rowTop
    );

    doc.setFont("Helvetica", "bold");
    doc.text("Expediente:", colMiddle + 6, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(patient.expediente || "—", colMiddle + 74, rowTop);

    // Fila 2
    rowTop += 14;
    doc.setFont("Helvetica", "bold");
    doc.text("Edad:", left + 8, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(edad != null ? `${edad} años` : "—", left + 62, rowTop);

    doc.setFont("Helvetica", "bold");
    doc.text("Sexo:", colMiddle + 6, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(sexoTexto, colMiddle + 74, rowTop);

    // Fila 3
    rowTop += 14;
    doc.setFont("Helvetica", "bold");
    doc.text("Teléfono:", left + 8, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(patient.phone || "—", left + 62, rowTop);

    doc.setFont("Helvetica", "bold");
    doc.text("Fecha:", colMiddle + 6, rowTop);
    doc.setFont("Helvetica", "normal");
    doc.text(fechaTextoCorta, colMiddle + 74, rowTop);

    top += boxHeight + 4;

    // Odontólogo
    if (dentistLine) {
      doc.setFontSize(9.5);
      doc.setFont("Helvetica", "bold");
      doc.text("Responsable:", left, top);
      doc.setFont("Helvetica", "normal");
      const linesOd = doc.splitTextToSize(dentistLine, right - left - 85);
      doc.text(linesOd, left + 78, top);
      top += linesOd.length * 12 + 4;
    }

    // Procedimiento / Documento
    if (templateInfo) {
      doc.setFontSize(9.5);
      doc.setFont("Helvetica", "bold");
      doc.text(subjectLabel, left, top);
      doc.setFont("Helvetica", "normal");
      const procText = templateInfo.procedimiento || "";
      const linesProc = doc.splitTextToSize(procText, right - left - 85);
      doc.text(linesProc, left + 78, top);
      top += linesProc.length * 12 + 6;
    }

    // Separador
    doc.setDrawColor(230);
    doc.line(left, top, right, top);
    top += 12;

    // ---------- Cuerpo (ajustado para caber en 1 sola hoja) ----------
    const textWidth = right - left;
    const cuerpo = consent.content || "";
    const bodyFontSize = isPrivacyNotice ? 9 : 10;
    const lineHeight = isPrivacyNotice ? 11.2 : 12.6;

    doc.setFont("Helvetica", "normal");
    doc.setFontSize(bodyFontSize);
    const lines = doc.splitTextToSize(cuerpo, textWidth);

    const hasSignature = Boolean(consent.signature_data);
    const imgWidth = 175;
    const imgHeight = 46;
    const signatureReserve = hasSignature ? 14 + imgHeight + 8 : 8;
    const maxBodyTop = bottomLimit - signatureReserve;

    for (let i = 0; i < lines.length; i++) {
      if (top + lineHeight > maxBodyTop) break;
      doc.text(lines[i], left, top);
      top += lineHeight;
    }

    top += 8;

    // ---------- Firma (del tutor legal si es menor de edad, o del paciente si es mayor) ----------
    if (hasSignature && top + 12 + imgHeight <= bottomLimit) {
      const signerLabel = isMinorSigner
        ? "Firma del tutor legal:"
        : "Firma del paciente:";

      doc.setFont("Helvetica", "bold");
      doc.setFontSize(9.5);
      doc.text(signerLabel, left, top);

      if (guardianName) {
        doc.setFont("Helvetica", "normal");
        doc.setFontSize(8.5);
        const relText = guardianRelationship
          ? ` (${guardianRelationship})`
          : "";
        doc.text(`${guardianName}${relText}`, left + 115, top);
      }

      top += 6;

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
    }

    // ---------- Pie de página (1 sola hoja) ----------
    doc.setDrawColor(210);
    doc.setLineWidth(0.5);
    doc.line(left, footerTop - 8, right, footerTop - 8);

    doc.setFont("Helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(70);
    doc.text(clinicName, left, footerTop);

    doc.setFont("Helvetica", "normal");
    doc.setTextColor(100);
    const footerDetails = [];
    if (clinicAddress) footerDetails.push(clinicAddress);
    if (clinicPhone) footerDetails.push(`Tel: ${clinicPhone}`);
    if (clinicEmail) footerDetails.push(clinicEmail);
    if (clinicWebsite) footerDetails.push(clinicWebsite);
    if (footerDetails.length) {
      const footerLine = doc.splitTextToSize(
        footerDetails.join(" · "),
        right - left
      )[0];
      doc.text(footerLine, left, footerTop + 11);
    }

    const safeName = (patient.name || "Paciente")
      .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, "_")
      .replace(/_+/g, "_");
    const safeDate = fechaTextoCorta.replace(/\//g, "-");
    const fileName = `${filePrefix}_${safeName}_${safeDate}.pdf`;

    if (Capacitor.isNativePlatform()) {
      const dataUri = doc.output("datauristring");
      const base64Data = dataUri.split(",")[1];

      const savedFile = await Filesystem.writeFile({
        path: fileName,
        data: base64Data,
        directory: Directory.Cache,
      });

      await Share.share({
        title: docTitle,
        text: `${docTitle} - ${patient.name || ""}`,
        url: savedFile.uri,
        dialogTitle: `Abrir o compartir ${docTitle.toLowerCase()} PDF`,
      });
      return;
    }

    const blobUrl = doc.output("bloburl");
    window.open(blobUrl);
    doc.save(fileName);
  } catch (err) {
    console.error("Error al generar PDF de consentimiento:", err);
    alert("No se pudo generar el PDF del documento.");
  }
}