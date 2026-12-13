/**
 * Carga a mano la hoja de respuestas del formulario de preinscripción (un CSV
 * descargado de Google Sheets) en la temporada abierta.
 *
 * Es el respaldo de la lectura automática de cada 4 horas: hace exactamente lo
 * mismo, porque la regla vive en la base (`preinscripcion_procesar`). Este
 * script solo lee el archivo y se lo entrega.
 *
 * Uso:
 *   npm run preinscripciones:cargar -- "ruta/respuestas.csv"            (simulacro)
 *   npm run preinscripciones:cargar -- "ruta/respuestas.csv" --apply    (escribe)
 *
 * Requiere en .env: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF.
 */
import fs from "node:fs";

const REF = process.env.SUPABASE_PROJECT_REF;
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
const archivo = process.argv.slice(2).find((a) => !a.startsWith("--"));
const aplicar = process.argv.includes("--apply");
if (!REF || !TOKEN) {
  console.error("❌ Faltan SUPABASE_PROJECT_REF / SUPABASE_ACCESS_TOKEN en .env");
  process.exit(1);
}
if (!archivo) {
  console.error('❌ Falta el archivo: npm run preinscripciones:cargar -- "ruta/respuestas.csv"');
  process.exit(1);
}

/** CSV con comillas ("SI, DESEO CONTINUAR" trae una coma adentro). */
function leerCsv(texto) {
  const filas = [];
  let fila = [];
  let celda = "";
  let enComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (enComillas) {
      if (ch === '"' && texto[i + 1] === '"') {
        celda += '"';
        i++;
      } else if (ch === '"') enComillas = false;
      else celda += ch;
    } else if (ch === '"') enComillas = true;
    else if (ch === ",") {
      fila.push(celda);
      celda = "";
    } else if (ch === "\n") {
      fila.push(celda);
      filas.push(fila);
      fila = [];
      celda = "";
    } else if (ch !== "\r") celda += ch;
  }
  if (celda || fila.length) {
    fila.push(celda);
    filas.push(fila);
  }
  return filas;
}

async function q(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const t = await r.text();
  return { ok: r.ok, texto: t };
}

const valores = leerCsv(fs.readFileSync(archivo, "utf8").replace(/^﻿/, ""));
console.log(`Hoja: ${valores.length - 1} respuestas (filas del formulario).`);

// `$hoja$` como delimitador: los nombres traen comillas y apóstrofos.
const { ok, texto } = await q(
  `select public.preinscripcion_procesar($hoja$${JSON.stringify(valores)}$hoja$::jsonb, ${!aplicar}) as r;`,
);

let resumen = null;
if (ok) resumen = JSON.parse(texto)[0].r;
else {
  // En simulacro la función revierte con la excepción SIMULACRO y el resumen viaja en el mensaje.
  const m = texto.replace(/\\"/g, '"').match(/SIMULACRO (\{.*?\})/);
  if (m) resumen = JSON.parse(m[1]);
}
if (!resumen) {
  console.error("❌ No se pudo cargar:", texto);
  process.exit(1);
}

console.log(aplicar ? "✅ Cargado." : "🧪 Simulacro (no se escribió nada; agrega --apply para escribir).");
console.log(`   Deportistas en la hoja : ${resumen.respuestas}`);
console.log(`   Nuevos en esta carga   : ${resumen.nuevas}`);
console.log(`   Cruzaron con un niño   : ${resumen.aplicadas}`);
console.log(`   Por revisar            : ${resumen.por_revisar}`);
console.log(`   Descartados            : ${resumen.descartadas}`);
