// src/constants/consentTemplates.js

export function parseBirthdateLocal(dateValue) {
  if (!dateValue) return null;
  if (dateValue instanceof Date) {
    return Number.isNaN(dateValue.getTime()) ? null : dateValue;
  }
  if (typeof dateValue === "string") {
    const clean = dateValue.slice(0, 10);
    const parts = clean.split("-").map(Number);
    if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
      return new Date(parts[0], parts[1] - 1, parts[2]);
    }
  }
  const d = new Date(dateValue);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isMinorFromBirthdate(dateValue) {
  const birth = parseBirthdateLocal(dateValue);
  if (!birth) return false;

  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age < 18;
}

export const CONSENT_TEMPLATES = {
  aviso_privacidad: {
    label: "Aviso de privacidad",
    procedimiento: "tratamiento de datos personales y datos personales sensibles (expediente clínico)",
    body: `
AVISO DE PRIVACIDAD INTEGRAL

El responsable del tratamiento de sus datos personales y datos personales sensibles es {{CLINICA_NOMBRE}}, con domicilio en {{CLINICA_DOMICILIO}} (Teléfono: {{CLINICA_TELEFONO}} · Correo: {{CLINICA_EMAIL}}).

1. Datos personales y datos sensibles recabados:
Para brindar atención odontológica, integrar su expediente clínico conforme a la normativa aplicable y dar seguimiento administrativo, recabaremos datos de identificación y contacto (nombre completo, teléfono, fecha de nacimiento, sexo y número de expediente), así como datos personales sensibles relacionados con su salud (motivo de consulta, padecimiento actual, antecedentes médicos, alergias, enfermedades crónicas, medicación actual, cirugías u hospitalizaciones, exploración clínica, odontograma, consentimientos informados y registros de citas y pagos).

2. Finalidades primarias (necesarias para la atención):
- Integrar, actualizar y resguardar su expediente clínico y odontológico.
- Agendar, confirmar y dar seguimiento a sus citas, diagnósticos y tratamientos.
- Registrar pagos, presupuestos y comprobantes derivados de los servicios prestados.
- Cumplir con obligaciones legales, fiscales y sanitarias aplicables.

3. Finalidades secundarias:
- Enviar recordatorios preventivos, avisos de seguimiento o encuestas de calidad en el servicio.
Si usted no desea que sus datos personales se utilicen para estas finalidades secundarias, puede manifestarlo de inmediato al personal de la clínica. La negativa para el uso de sus datos con estas finalidades no podrá ser motivo para negarle los servicios de atención médica/odontológica.

4. Transferencia de datos:
Sus datos personales y sensibles no serán transferidos a terceros sin su consentimiento, salvo en los casos previstos por la ley o cuando resulte indispensable para la atención médica, interconsulta, estudios o cumplimiento de obligaciones legales y sanitarias.

5. Derechos ARCO y revocación del consentimiento:
Usted tiene derecho a Acceder, Rectificar, Cancelar u Oponerse al tratamiento de sus datos personales (derechos ARCO), así como a revocar el consentimiento otorgado, mediante solicitud presentada ante {{CLINICA_NOMBRE}} a través del correo {{CLINICA_EMAIL}} o teléfono {{CLINICA_TELEFONO}}, señalando su nombre, medio de contacto, la solicitud específica y los elementos necesarios para atenderla.

{{DECLARACION_FIRMA}}

Fecha: {{FECHA}}
Paciente: {{NOMBRE_PACIENTE}}
{{BLOQUE_TUTOR}}
    `.trim(),
  },

  extraccion: {
    label: "Extracción dental",
    procedimiento: "extracción de una o varias piezas dentales",
    body: `
{{DECLARACION_FIRMA}} sobre la naturaleza del procedimiento de {{PROCEDIMIENTO}} que se realizará al paciente {{NOMBRE_PACIENTE}}, así como de los riesgos, posibles complicaciones y alternativas de tratamiento.

Se explicó:
- El objetivo del procedimiento.
- Los posibles riesgos: dolor, inflamación, sangrado, infección, lesión de piezas vecinas u otras estructuras.
- La posibilidad de requerir tratamientos adicionales.

Hubo oportunidad de hacer preguntas y todas fueron respondidas satisfactoriamente.

Fecha: {{FECHA}}
Paciente: {{NOMBRE_PACIENTE}}
{{BLOQUE_TUTOR}}
    `.trim(),
  },

  restauracion: {
    label: "Restauración / resina",
    procedimiento: "restauración dental (resina, incrustación u otro material restaurador)",
    body: `
{{DECLARACION_FIRMA}} sobre la necesidad de realizar una {{PROCEDIMIENTO}} para devolver forma y función a una o varias piezas dentales del paciente {{NOMBRE_PACIENTE}}.

Se comprende que:
- El material puede pigmentarse o desgastarse con el tiempo.
- Puede requerirse ajuste o reemplazo futuro.
- Pueden presentarse molestias postoperatorias, sensibilidad o necesidad de tratamientos adicionales (por ejemplo, endodoncia).

Se recibieron explicaciones claras y se acepta voluntariamente la realización del procedimiento.

Fecha: {{FECHA}}
Paciente: {{NOMBRE_PACIENTE}}
{{BLOQUE_TUTOR}}
    `.trim(),
  },

  endodoncia: {
    label: "Tratamiento de endodoncia",
    procedimiento: "tratamiento de endodoncia (tratamiento de conductos)",
    body: `
{{DECLARACION_FIRMA}} sobre la naturaleza del {{PROCEDIMIENTO}} para el paciente {{NOMBRE_PACIENTE}}, su objetivo de conservar la pieza dental y los posibles riesgos y complicaciones.

Se comprende que:
- Pueden ser necesarias varias citas.
- Existe la posibilidad de dolor o molestias posteriores al tratamiento.
- En algunos casos, puede fracasar el tratamiento y requerirse retratamiento, cirugía o extracción.
- Posteriormente será necesaria una restauración definitiva (resina, incrustación o corona).

Se pudieron hacer preguntas y todas fueron respondidas satisfactoriamente.

Fecha: {{FECHA}}
Paciente: {{NOMBRE_PACIENTE}}
{{BLOQUE_TUTOR}}
    `.trim(),
  },

  protesis: {
    label: "Prótesis y rehabilitación",
    procedimiento: "tratamiento de prótesis y rehabilitación oral",
    body: `
{{DECLARACION_FIRMA}} sobre el {{PROCEDIMIENTO}} indicado para restaurar función y estética (coronas, puentes, prótesis removibles o fijas, etc.) del paciente {{NOMBRE_PACIENTE}}.

Se comprende que:
- El resultado estético depende también de las condiciones dentales y óseas.
- Puede requerirse ajuste, rebase o sustitución de las prótesis con el tiempo.
- Se debe acudir a revisiones periódicas y mantener una adecuada higiene.

Se acepta voluntariamente la realización del tratamiento propuesto y se ha dado respuesta a todas las dudas.

Fecha: {{FECHA}}
Paciente: {{NOMBRE_PACIENTE}}
{{BLOQUE_TUTOR}}
    `.trim(),
  },

  apicectomia: {
    label: "Apicectomía",
    procedimiento: "cirugía apical (apicectomía) de una o varias piezas dentales",
    body: `
{{DECLARACION_FIRMA}} sobre la naturaleza del procedimiento de {{PROCEDIMIENTO}} para el paciente {{NOMBRE_PACIENTE}}, así como de sus beneficios, alternativas y posibles riesgos.

Se explicó que la apicectomía consiste en:
- Eliminar la porción final de la raíz y el tejido inflamado o infectado que la rodea.
- Limpiar y sellar adecuadamente la zona tratada.

También se informó sobre los posibles riesgos y complicaciones:
- Dolor, inflamación y sangrado posteriores al procedimiento.
- Infección, retraso en la cicatrización o fracaso del tratamiento.
- Posible necesidad de nuevos procedimientos, retratamiento o extracción de la pieza dental.

Hubo oportunidad de hacer preguntas y todas fueron respondidas satisfactoriamente. Se confirma comprensión de la información recibida y se acepta de manera libre y voluntaria la realización del procedimiento.

Fecha: {{FECHA}}
Paciente: {{NOMBRE_PACIENTE}}
{{BLOQUE_TUTOR}}
    `.trim(),
  },

  implante: {
    label: "Implante dental",
    procedimiento: "colocación de uno o varios implantes dentales",
    body: `
{{DECLARACION_FIRMA}} sobre la naturaleza del procedimiento de {{PROCEDIMIENTO}} para el paciente {{NOMBRE_PACIENTE}}, así como de sus objetivos, beneficios, alternativas y posibles riesgos.

Se explicó que la colocación de implantes dentales implica:
- Insertar un tornillo o aditamento en el hueso para sustituir la raíz de un diente.
- Posteriormente colocar una corona, puente u otra rehabilitación sobre el implante.

También se informó sobre los posibles riesgos y complicaciones:
- Dolor, inflamación y sangrado posteriores.
- Infección, rechazo o pérdida del implante.
- Lesión de piezas vecinas, nervios u otras estructuras anatómicas.
- Necesidad de injertos óseos u otros procedimientos complementarios.
- Posible fracaso del tratamiento y necesidad de retiro o reemplazo del implante.

Hubo oportunidad de hacer preguntas y todas fueron respondidas de forma clara. Se confirma comprensión de la información y se otorga el consentimiento para la realización del procedimiento.

Fecha: {{FECHA}}
Paciente: {{NOMBRE_PACIENTE}}
{{BLOQUE_TUTOR}}
    `.trim(),
  },

  ortodoncia: {
    label: "Tratamiento de ortodoncia",
    procedimiento: "tratamiento de ortodoncia con brackets y/o alineadores",
    body: `
{{DECLARACION_FIRMA}} sobre la naturaleza del {{PROCEDIMIENTO}} para el paciente {{NOMBRE_PACIENTE}}, duración estimada, necesidad de controles periódicos y la importancia de seguir las indicaciones del especialista.

Se comprende que:
- El tiempo de tratamiento puede variar.
- Es necesario mantener una adecuada higiene oral.
- Pueden existir molestias, úlceras, movilidad dental temporal u otros efectos secundarios.

Se recibieron respuestas claras a las dudas y se acepta voluntariamente iniciar o continuar con el tratamiento.

Fecha: {{FECHA}}
Paciente: {{NOMBRE_PACIENTE}}
{{BLOQUE_TUTOR}}
    `.trim(),
  },

  cirugia: {
    label: "Cirugía bucal",
    procedimiento: "procedimiento de cirugía bucal",
    body: `
{{DECLARACION_FIRMA}} sobre la naturaleza del {{PROCEDIMIENTO}} para el paciente {{NOMBRE_PACIENTE}}, sus riesgos, beneficios y posibles complicaciones.

Se explicó la necesidad del procedimiento, así como los cuidados posteriores, medicamentos, signos de alarma y seguimiento.

Se confirma comprensión de la información proporcionada y se otorga el consentimiento para la realización del procedimiento.

Fecha: {{FECHA}}
Paciente: {{NOMBRE_PACIENTE}}
{{BLOQUE_TUTOR}}
    `.trim(),
  },
};

export function fillTemplate({
  templateKey,
  patientName,
  date,
  clinic = null,
  isMinor = false,
  guardianName = "",
  guardianRelationship = "Tutor legal",
}) {
  const tpl = CONSENT_TEMPLATES[templateKey];
  if (!tpl) return "";

  const clinicName = clinic?.name || clinic?.nombre || "la clínica";
  const clinicAddress =
    clinic?.address || clinic?.direccion || "domicilio registrado de la clínica";
  const clinicPhone = clinic?.phone || clinic?.telefono || clinic?.tel || "no especificado";
  const clinicEmail = clinic?.email || "no especificado";

  const cleanGuardian = (guardianName || "").trim();
  const cleanRel = (guardianRelationship || "Tutor legal").trim();

  let declaracionFirma = "";
  let bloqueTutor = "";

  if (templateKey === "aviso_privacidad") {
    if (isMinor) {
      declaracionFirma = `Declaro que yo, ${cleanGuardian || "[Nombre del tutor legal]"} (${cleanRel}), en mi carácter de representante/tutor legal del menor ${patientName}, he leído y recibido el presente Aviso de Privacidad y otorgo mi consentimiento expreso para el tratamiento de los datos personales y sensibles del menor conforme a lo aquí establecido.`;
      bloqueTutor = `Tutor / representante legal (${cleanRel}): ${cleanGuardian || "[Por especificar]"} (Firma el tutor legal; el paciente es menor de edad)`;
    } else {
      declaracionFirma = `Declaro que yo, ${patientName}, he leído, comprendido y recibido el presente Aviso de Privacidad Integral y otorgo mi consentimiento para el tratamiento de mis datos personales y sensibles conforme a lo aquí establecido.`;
      bloqueTutor = `Nombre del paciente: ${patientName}`;
    }
  } else {
    if (isMinor) {
      declaracionFirma = `Yo, ${cleanGuardian || "[Nombre del tutor legal]"} (${cleanRel}), declaro que el paciente ${patientName} es menor de edad y que he sido informado(a) en su representación`;
      bloqueTutor = `Tutor / representante legal (${cleanRel}): ${cleanGuardian || "[Por especificar]"} (Firma el tutor legal; el paciente es menor de edad)`;
    } else {
      declaracionFirma = `Yo, ${patientName}, declaro que he sido informado(a)`;
      bloqueTutor = `Nombre del paciente: ${patientName}`;
    }
  }

  return tpl.body
    .replace(/{{DECLARACION_FIRMA}}/g, declaracionFirma)
    .replace(/{{BLOQUE_TUTOR}}/g, bloqueTutor)
    .replace(/{{NOMBRE_PACIENTE}}/g, patientName)
    .replace(/{{PROCEDIMIENTO}}/g, tpl.procedimiento)
    .replace(/{{FECHA}}/g, date)
    .replace(/{{CLINICA_NOMBRE}}/g, clinicName)
    .replace(/{{CLINICA_DOMICILIO}}/g, clinicAddress)
    .replace(/{{CLINICA_TELEFONO}}/g, clinicPhone)
    .replace(/{{CLINICA_EMAIL}}/g, clinicEmail);
}