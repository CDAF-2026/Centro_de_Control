/**
 * Preinscripciones · lectura de la hoja del formulario cada 4 horas.
 *
 * Este archivo NO corre en el Centro de Control: se pega en script.google.com,
 * con la cuenta de Google que tiene acceso de lectura a la hoja de respuestas.
 * Cada 4 horas lee la hoja completa y la envía al Centro de Control, que es el
 * que cruza los nombres (`/api/preinscripciones/hoja`).
 *
 * Así la hoja no se publica ni se comparte con nadie más: la lee la misma
 * persona que ya la puede ver.
 *
 * Instalación (una sola vez por temporada):
 *   1. script.google.com → Nuevo proyecto → pegar este archivo completo.
 *   2. Cambiar HOJA_ID por el de la hoja de respuestas (lo que va entre /d/ y /edit).
 *   3. Configuración del proyecto (el engranaje) → Propiedades de la secuencia de
 *      comandos → agregar la propiedad SECRETO con el valor que entrega Vena Digital.
 *   4. Escoger la función `instalar` y oprimir Ejecutar. Google pide permiso una vez.
 *      Desde ahí corre sola cada 4 horas.
 *
 * Para detenerla: ejecutar `desinstalar`.
 */

const HOJA_ID = "1PSeYAOYtVcu_adCQ4JqBoG_BIZDXhOpucM01SYJyY6Q";
const DESTINO = "https://alejandrofallacd.com/api/preinscripciones/hoja";

function enviarRespuestas() {
  const secreto = PropertiesService.getScriptProperties().getProperty("SECRETO");
  if (!secreto) throw new Error("Falta la propiedad SECRETO.");

  // La pestaña de respuestas es la que tiene la columna del deportista; no se
  // busca por posición, por si el club agrega otra pestaña.
  const pestana = SpreadsheetApp.openById(HOJA_ID)
    .getSheets()
    .find((h) => {
      const ancho = h.getLastColumn();
      if (!ancho) return false;
      const titulos = h.getRange(1, 1, 1, ancho).getDisplayValues()[0];
      return titulos.some((t) => String(t).toUpperCase().indexOf("DEPORTISTA") !== -1);
    });
  if (!pestana) throw new Error("No encontré la pestaña de respuestas (ninguna tiene la columna del deportista).");

  // Lo que se VE en cada celda, como texto: igual a descargar la hoja en CSV.
  const valores = pestana.getDataRange().getDisplayValues();

  const respuesta = UrlFetchApp.fetch(DESTINO, {
    method: "post",
    contentType: "application/json",
    headers: { "x-sync-secret": secreto },
    payload: JSON.stringify({ hojaId: HOJA_ID, valores: valores }),
    muteHttpExceptions: true,
  });
  const codigo = respuesta.getResponseCode();
  if (codigo !== 200) {
    // Un error aquí le llega por correo al dueño del script (aviso de Google).
    throw new Error("El Centro de Control respondió " + codigo + ": " + respuesta.getContentText().slice(0, 300));
  }
  Logger.log(respuesta.getContentText());
}

function instalar() {
  desinstalar();
  ScriptApp.newTrigger("enviarRespuestas").timeBased().everyHours(4).create();
  enviarRespuestas();
}

function desinstalar() {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === "enviarRespuestas")
    .forEach((t) => ScriptApp.deleteTrigger(t));
}
