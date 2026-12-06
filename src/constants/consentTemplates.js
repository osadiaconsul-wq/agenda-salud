// src/constants/consentTemplates.js

export const CONSENT_TEMPLATES = {
  extraccion: {
    label: "Extracción dental",
    procedimiento: "extracción de una o varias piezas dentales",
    body: `
Yo, {{NOMBRE_PACIENTE}}, declaro que he sido informado(a) de la naturaleza del procedimiento de {{PROCEDIMIENTO}} que se me realizará, así como de los riesgos, posibles complicaciones y alternativas de tratamiento.

Se me explicó:
- El objetivo del procedimiento.
- Los posibles riesgos: dolor, inflamación, sangrado, infección, lesión de piezas vecinas u otras estructuras.
- La posibilidad de requerir tratamientos adicionales.

He tenido oportunidad de hacer preguntas y todas han sido respondidas satisfactoriamente.

Fecha: {{FECHA}}
Nombre del paciente: {{NOMBRE_PACIENTE}}
    `.trim(),
  },

  restauracion: {
    label: "Restauración / resina",
    procedimiento: "restauración dental (resina, incrustación u otro material restaurador)",
    body: `
Yo, {{NOMBRE_PACIENTE}}, declaro que he sido informado(a) sobre la necesidad de realizar una {{PROCEDIMIENTO}} para devolver forma y función a una o varias piezas dentales.

Entiendo que:
- El material puede pigmentarse o desgastarse con el tiempo.
- Puede requerirse ajuste o reemplazo futuro.
- Pueden presentarse molestias postoperatorias, sensibilidad o necesidad de tratamientos adicionales (por ejemplo, endodoncia).

He recibido explicaciones claras y acepto voluntariamente la realización del procedimiento.

Fecha: {{FECHA}}
Nombre del paciente: {{NOMBRE_PACIENTE}}
    `.trim(),
  },

  endodoncia: {
    label: "Tratamiento de endodoncia",
    procedimiento: "tratamiento de endodoncia (tratamiento de conductos)",
    body: `
Yo, {{NOMBRE_PACIENTE}}, declaro que he sido informado(a) sobre la naturaleza del {{PROCEDIMIENTO}}, su objetivo de conservar la pieza dental y los posibles riesgos y complicaciones.

Entiendo que:
- Pueden ser necesarias varias citas.
- Existe la posibilidad de dolor o molestias posteriores al tratamiento.
- En algunos casos, puede fracasar el tratamiento y requerirse retratamiento, cirugía o extracción.
- Posteriormente será necesaria una restauración definitiva (resina, incrustación o corona).

He podido hacer preguntas y todas han sido respondidas satisfactoriamente.

Fecha: {{FECHA}}
Nombre del paciente: {{NOMBRE_PACIENTE}}
    `.trim(),
  },

  protesis: {
    label: "Prótesis y rehabilitación",
    procedimiento: "tratamiento de prótesis y rehabilitación oral",
    body: `
Yo, {{NOMBRE_PACIENTE}}, declaro que he sido informado(a) sobre el {{PROCEDIMIENTO}} indicado para restaurar función y estética (coronas, puentes, prótesis removibles o fijas, etc.).

Entiendo que:
- El resultado estético depende también de mis condiciones dentales y óseas.
- Puede requerirse ajuste, rebase o sustitución de las prótesis con el tiempo.
- Debo acudir a revisiones periódicas y mantener una adecuada higiene.

Acepto voluntariamente la realización del tratamiento propuesto y he recibido respuesta a todas mis dudas.

Fecha: {{FECHA}}
Nombre del paciente: {{NOMBRE_PACIENTE}}
    `.trim(),
  },

    apicectomia: {
    label: "Apicectomía",
    procedimiento: "cirugía apical (apicectomía) de una o varias piezas dentales",
    body: `
Yo, {{NOMBRE_PACIENTE}}, declaro que he sido informado(a) de la naturaleza del procedimiento de {{PROCEDIMIENTO}}, así como de sus beneficios, alternativas y posibles riesgos.

Se me explicó que la apicectomía consiste en:
- Eliminar la porción final de la raíz y el tejido inflamado o infectado que la rodea.
- Limpiar y sellar adecuadamente la zona tratada.

También se me informó sobre los posibles riesgos y complicaciones:
- Dolor, inflamación y sangrado posteriores al procedimiento.
- Infección, retraso en la cicatrización o fracaso del tratamiento.
- Posible necesidad de nuevos procedimientos, retratamiento o extracción de la pieza dental.

He tenido la oportunidad de hacer preguntas y todas han sido respondidas satisfactoriamente. Confirmo que comprendo la información recibida y acepto de manera libre y voluntaria la realización del procedimiento.

Fecha: {{FECHA}}
Nombre del paciente: {{NOMBRE_PACIENTE}}
    `.trim(),
  },

  implante: {
    label: "Implante dental",
    procedimiento: "colocación de uno o varios implantes dentales",
    body: `
Yo, {{NOMBRE_PACIENTE}}, declaro que he sido informado(a) de la naturaleza del procedimiento de {{PROCEDIMIENTO}}, así como de sus objetivos, beneficios, alternativas y posibles riesgos.

Se me explicó que la colocación de implantes dentales implica:
- Insertar un tornillo o aditamento en el hueso para sustituir la raíz de un diente.
- Posteriormente colocar una corona, puente u otra rehabilitación sobre el implante.

También se me informó sobre los posibles riesgos y complicaciones:
- Dolor, inflamación y sangrado posteriores.
- Infección, rechazo o pérdida del implante.
- Lesión de piezas vecinas, nervios u otras estructuras anatómicas.
- Necesidad de injertos óseos u otros procedimientos complementarios.
- Posible fracaso del tratamiento y necesidad de retiro o reemplazo del implante.

He tenido la oportunidad de hacer preguntas y todas han sido respondidas de forma clara. Confirmo que he comprendido la información y otorgo mi consentimiento para la realización del procedimiento.

Fecha: {{FECHA}}
Nombre del paciente: {{NOMBRE_PACIENTE}}
    `.trim(),
  },

  ortodoncia: {
    label: "Tratamiento de ortodoncia",
    procedimiento: "tratamiento de ortodoncia con brackets y/o alineadores",
    body: `
Yo, {{NOMBRE_PACIENTE}}, declaro que he sido informado(a) sobre la naturaleza del {{PROCEDIMIENTO}}, duración estimada, necesidad de controles periódicos y la importancia de seguir las indicaciones del especialista.

Entiendo que:
- El tiempo de tratamiento puede variar.
- Es necesario mantener una adecuada higiene oral.
- Pueden existir molestias, úlceras, movilidad dental temporal u otros efectos secundarios.

He recibido respuestas claras a mis dudas y acepto voluntariamente iniciar o continuar con el tratamiento.

Fecha: {{FECHA}}
Nombre del paciente: {{NOMBRE_PACIENTE}}
    `.trim(),
  },

  cirugia: {
    label: "Cirugía bucal",
    procedimiento: "procedimiento de cirugía bucal",
    body: `
Yo, {{NOMBRE_PACIENTE}}, he sido informado(a) de la naturaleza del {{PROCEDIMIENTO}}, sus riesgos, beneficios y posibles complicaciones.

Se me explicó la necesidad del procedimiento, así como los cuidados posteriores, medicamentos, signos de alarma y seguimiento.

Confirmo que he comprendido la información proporcionada y otorgo mi consentimiento para la realización del procedimiento.

Fecha: {{FECHA}}
Nombre del paciente: {{NOMBRE_PACIENTE}}
    `.trim(),
  },
};

export function fillTemplate({ templateKey, patientName, date }) {
  const tpl = CONSENT_TEMPLATES[templateKey];
  if (!tpl) return "";

  return tpl.body
    .replace(/{{NOMBRE_PACIENTE}}/g, patientName)
    .replace(/{{PROCEDIMIENTO}}/g, tpl.procedimiento)
    .replace(/{{FECHA}}/g, date);
}
