/**
 * Lee la primera hoja de un .xlsx o un .csv en el propio dispositivo (no se sube a ningún sitio).
 * Devuelve una tabla de celdas: texto, número o vacío.
 */
import { unzipSync } from 'fflate';

export type Celda = string | number | null;

export interface Tabla {
  filas: Celda[][];
  /** El libro usa el calendario de 1904 (algunos Excel de Mac): cambia cómo se leen las fechas numéricas. */
  fecha1904?: boolean;
}

export async function leerArchivo(archivo: File): Promise<Tabla> {
  const buf = new Uint8Array(await archivo.arrayBuffer());
  const esZip = buf[0] === 0x50 && buf[1] === 0x4b; // "PK"
  if (esZip) return leerXlsx(buf);
  if (/\.(xls|ods|numbers)$/i.test(archivo.name)) {
    throw new Error('Ese formato no se puede leer. En Excel o Sheets, guárdalo como .xlsx o .csv.');
  }
  return { filas: leerCsv(decodificar(buf)) };
}

/* ───────── .xlsx (un zip con XML dentro) ───────── */

function leerXlsx(buf: Uint8Array): Tabla {
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(buf, { filter: (f) => f.name.startsWith('xl/') && (f.name.endsWith('.xml') || f.name.endsWith('.rels')) });
  } catch {
    throw new Error('No se pudo abrir el archivo. ¿Es un Excel (.xlsx) válido?');
  }
  const txt = (n: string) => (zip[n] ? new TextDecoder().decode(zip[n]) : null);
  const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
  const todos = (n: Document | Element, tag: string) => Array.from(n.getElementsByTagNameNS('*', tag));

  const libro = txt('xl/workbook.xml');
  if (!libro) throw new Error('El archivo no parece un Excel (.xlsx).');
  const wb = xml(libro);
  const fecha1904 = todos(wb, 'workbookPr').some((e) => ['1', 'true'].includes(e.getAttribute('date1904') ?? ''));

  // Ruta de la primera hoja según las relaciones del libro
  let ruta = 'xl/worksheets/sheet1.xml';
  const primera = todos(wb, 'sheet')[0];
  const rid = primera?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? primera?.getAttribute('r:id');
  const rels = txt('xl/_rels/workbook.xml.rels');
  if (rid && rels) {
    const destino = todos(xml(rels), 'Relationship').find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target');
    if (destino) ruta = destino.startsWith('/') ? destino.slice(1) : 'xl/' + destino.replace(/^\.\//, '');
  }
  const hoja = txt(ruta);
  if (!hoja) throw new Error('No se encontró ninguna hoja con datos en el archivo.');

  const comp = txt('xl/sharedStrings.xml');
  const compartidos = comp ? todos(xml(comp), 'si').map((si) => textos(si)) : [];

  const filas: Celda[][] = [];
  for (const row of todos(xml(hoja), 'row')) {
    const nFila = Number(row.getAttribute('r')) - 1;
    const fila: Celda[] = [];
    let col = 0;
    for (const c of todos(row, 'c')) {
      const ref = c.getAttribute('r');
      if (ref) col = columna(ref);
      const t = c.getAttribute('t');
      const v = todos(c, 'v')[0]?.textContent ?? null;
      let valor: Celda = null;
      if (t === 's') valor = v == null ? null : compartidos[Number(v)] ?? null;
      else if (t === 'inlineStr') valor = textos(c);
      else if (t === 'str' || t === 'd' || t === 'e') valor = v;
      else if (t === 'b') valor = v === '1' ? 'VERDADERO' : 'FALSO';
      else if (v != null && v !== '') valor = Number(v);
      fila[col] = typeof valor === 'string' ? valor.trim() || null : valor;
      col++;
    }
    filas[Number.isFinite(nFila) && nFila >= 0 ? nFila : filas.length] = Array.from(fila, (x) => x ?? null);
  }
  return { filas: Array.from(filas, (f) => f ?? []), fecha1904 };
}

/** Texto de una celda o de una cadena compartida (puede venir partido en varios <t> con formato). */
function textos(n: Element) {
  return Array.from(n.getElementsByTagNameNS('*', 't'))
    .filter((t) => (t.parentNode as Element | null)?.localName !== 'rPh') // guías fonéticas (japonés)
    .map((t) => t.textContent ?? '')
    .join('');
}

/** "C12" → 2 */
function columna(ref: string) {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, '').toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/* ───────── .csv ───────── */

/** Excel en español suele guardar el CSV en Windows-1252, no en UTF-8. */
function decodificar(buf: Uint8Array) {
  const utf8 = new TextDecoder('utf-8').decode(buf).replace(/^﻿/, '');
  return utf8.includes('�') ? new TextDecoder('windows-1252').decode(buf) : utf8;
}

export function leerCsv(texto: string): Celda[][] {
  const primera = texto.split(/\r?\n/, 1)[0] ?? '';
  const sep = [';', '\t', ','].map((s) => [s, primera.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const filas: Celda[][] = [];
  let fila: Celda[] = [];
  let campo = '';
  let comillas = false;
  const cerrarCampo = () => { fila.push(campo.trim() || null); campo = ''; };
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"' && !campo.trim()) comillas = true;
    else if (ch === sep) cerrarCampo();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      cerrarCampo(); filas.push(fila); fila = [];
    } else campo += ch;
  }
  if (campo || fila.length) { cerrarCampo(); filas.push(fila); }
  return filas;
}
