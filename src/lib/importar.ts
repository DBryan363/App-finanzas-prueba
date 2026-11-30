/**
 * Importar movimientos históricos desde un Excel: columnas Fecha, Categoría, Monto y Descripción (opcional).
 * Todo el archivo es de un solo tipo (gastos o ingresos), que el usuario elige antes.
 */
import type { Categoria, Movimiento, Tipo } from '../api/types';
import type { Celda, Tabla } from './excel';
import { normalizar, palabrasDe } from './interpretar';

/** Id provisional de «Pendiente» mientras no exista la categoría en la hoja. */
export const PENDIENTE = '__pendiente__';
export const MAX_FILAS = 5000;

export interface FilaLeida {
  /** Número de fila en el Excel (empieza en 1), para los mensajes de error. */
  n: number;
  fecha: string;
  categoria: string; // texto tal como viene
  monto: number;
  nota: string;
}

export interface ErrorFila { n: number; motivo: string }

export interface Lectura {
  filas: FilaLeida[];
  errores: ErrorFila[];
}

export type Como = 'igual' | 'aprendida' | 'parecida' | 'pendiente';

export interface Emparejamiento {
  clave: string; // texto normalizado
  texto: string; // como aparece en el archivo
  filas: number;
  catId: string; // id de categoría o PENDIENTE
  como: Como;
  /** 0–100, solo para «parecida». */
  parecido?: number;
}

/* ───────── Columnas ───────── */

const SINONIMOS = {
  fecha: ['fecha', 'date', 'dia', 'day'],
  categoria: ['categoria', 'category', 'rubro', 'tipo de gasto', 'tipo de ingreso', 'clase'],
  monto: ['monto', 'importe', 'amount', 'valor', 'total', 'precio', 'soles', 'dolares', 'cantidad'],
  nota: ['descripcion', 'detalle', 'nota', 'notas', 'glosa', 'comentario', 'description', 'concepto', 'observacion'],
} as const;
type Campo = keyof typeof SINONIMOS;

function campoDe(cabecera: Celda): Campo | null {
  if (typeof cabecera !== 'string') return null;
  const t = normalizar(cabecera);
  if (!t || t.length > 30) return null;
  for (const campo of Object.keys(SINONIMOS) as Campo[]) {
    if (SINONIMOS[campo].some((s) => t === s || t.startsWith(s + ' ') || t.endsWith(' ' + s))) return campo;
  }
  return null;
}

/** Busca la fila de títulos en las primeras filas. Sin títulos, usa el orden de la plantilla: A Fecha, B Categoría, C Monto, D Descripción. */
function columnas(filas: Celda[][]): { cols: Record<Campo, number>; desde: number } {
  for (let i = 0; i < Math.min(filas.length, 10); i++) {
    const cols: Partial<Record<Campo, number>> = {};
    filas[i].forEach((c, j) => {
      const campo = campoDe(c);
      if (campo && cols[campo] == null) cols[campo] = j;
    });
    const n = ['fecha', 'categoria', 'monto'].filter((k) => cols[k as Campo] != null).length;
    if (n >= 2) {
      const falta = (['fecha', 'categoria', 'monto'] as Campo[]).find((k) => cols[k] == null);
      if (falta) throw new Error(`No encontré la columna «${{ fecha: 'Fecha', categoria: 'Categoría', monto: 'Monto' }[falta as 'fecha']}». Revisa que la primera fila tenga los títulos Fecha, Categoría y Monto.`);
      return { cols: { nota: -1, ...cols } as Record<Campo, number>, desde: i + 1 };
    }
  }
  return { cols: { fecha: 0, categoria: 1, monto: 2, nota: 3 }, desde: 0 };
}

/* ───────── Fechas ───────── */

const MESES: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8,
  sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};

const iso = (a: number, m: number, d: number) => {
  if (a < 100) a += 2000;
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d || a < 1990 || a > 2100) return null;
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

/** Número de serie de Excel (días desde 1899-12-30) → AAAA-MM-DD. */
function desdeSerie(n: number, fecha1904 = false) {
  const f = new Date(Date.UTC(1899, 11, 30) + (Math.floor(n) + (fecha1904 ? 1462 : 0)) * 86400000);
  return iso(f.getUTCFullYear(), f.getUTCMonth() + 1, f.getUTCDate());
}

/** ¿Las fechas con barras vienen como mes/día? Solo si alguna lo delata (13/…, …/25); si no, día/mes (Perú). */
function ordenMesDia(valores: Celda[]) {
  let dm = false, md = false;
  for (const v of valores) {
    const m = typeof v === 'string' && v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/);
    if (!m) continue;
    if (Number(m[1]) > 12) dm = true;
    if (Number(m[2]) > 12) md = true;
  }
  return md && !dm;
}

export function leerFecha(v: Celda, mesDia = false, fecha1904 = false): string | null {
  if (v == null) return null;
  if (typeof v === 'number') return v > 20000 && v < 80000 ? desdeSerie(v, fecha1904) : null;
  const s = v.trim().toLowerCase();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/);
  if (m) return mesDia ? iso(+m[3], +m[1], +m[2]) : iso(+m[3], +m[2], +m[1]);
  m = normalizar(s).match(/^(\d{1,2})[\s/.-]*(?:de\s+)?([a-z]{3})[a-z]*\.?[\s/.-]*(?:de(?:l)?\s+)?(\d{2}|\d{4})$/);
  if (m && MESES[m[2]]) return iso(+m[3], MESES[m[2]], +m[1]);
  if (/^\d{5}(\.\d+)?$/.test(s)) return leerFecha(Number(s), mesDia, fecha1904);
  return null;
}

/* ───────── Montos ───────── */

/** "S/ 1,234.50", "1.234,50", "(50)", "-25" → número positivo (el tipo ya lo eligió el usuario). */
export function leerMonto(v: Celda): number | null {
  if (v == null) return null;
  if (typeof v === 'number') return v ? Math.round(Math.abs(v) * 100) / 100 : null;
  let s = v.replace(/[^\d.,]/g, '');
  if (!s) return null;
  const coma = s.lastIndexOf(','), punto = s.lastIndexOf('.');
  if (coma >= 0 && punto >= 0) {
    // El último separador es el decimal
    s = coma > punto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (coma >= 0) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(/,/g, '.');
  } else if (/^\d{1,3}(\.\d{3}){2,}$/.test(s)) {
    s = s.replace(/\./g, ''); // 1.234.567
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/* ───────── Lectura de filas ───────── */

export function leerTabla(tabla: Tabla): Lectura {
  const { cols, desde } = columnas(tabla.filas);
  const mesDia = ordenMesDia(tabla.filas.slice(desde).map((f) => f[cols.fecha]));
  const filas: FilaLeida[] = [];
  const errores: ErrorFila[] = [];
  for (let i = desde; i < tabla.filas.length; i++) {
    const f = tabla.filas[i];
    const celda = (k: Campo) => (cols[k] >= 0 ? f[cols[k]] ?? null : null);
    const fechaC = celda('fecha'), montoC = celda('monto'), catC = celda('categoria');
    if (fechaC == null && montoC == null && catC == null) continue; // fila vacía
    const n = i + 1;
    const fecha = leerFecha(fechaC, mesDia, tabla.fecha1904);
    const monto = leerMonto(montoC);
    if (!fecha || !monto) {
      // Sin títulos, la primera fila puede ser una cabecera con otros nombres: se ignora
      if (i === desde && desde === 0 && !fecha && !monto) continue;
      errores.push({ n, motivo: !fecha ? (fechaC == null ? 'sin fecha' : `fecha «${String(fechaC)}» no válida`) : (montoC == null ? 'sin monto' : `monto «${String(montoC)}» no válido`) });
      continue;
    }
    const nota = celda('nota');
    filas.push({ n, fecha, monto, categoria: catC == null ? '' : String(catC).trim(), nota: nota == null ? '' : String(nota).trim() });
  }
  if (filas.length > MAX_FILAS) throw new Error(`El archivo tiene ${filas.length} filas. Divídelo en partes de hasta ${MAX_FILAS}.`);
  return { filas, errores };
}

/* ───────── Categorías ───────── */

/** Raíz sencilla para comparar singular y plural: "taxis" ~ "taxi", "restaurantes" ~ "restaurante", "pasajes" ~ "pasaje". */
const raiz = (t: string) => t.split(' ').map((w) => (w.length > 3 ? w.replace(/(es|s|e)$/, '') : w)).join(' ');

/** Parecido entre dos textos (0–1): coeficiente de Dice sobre pares de letras. */
function dice(a: string, b: string) {
  const pares = (s: string) => {
    const r = new Map<string, number>();
    const t = s.replace(/\s+/g, ' ');
    for (let i = 0; i < t.length - 1; i++) r.set(t.slice(i, i + 2), (r.get(t.slice(i, i + 2)) ?? 0) + 1);
    return r;
  };
  const pa = pares(a), pb = pares(b);
  let comun = 0, total = 0;
  pa.forEach((n, k) => { comun += Math.min(n, pb.get(k) ?? 0); total += n; });
  pb.forEach((n) => { total += n; });
  return total ? (2 * comun) / total : 0;
}

/** Parecido 0–1 entre el texto del archivo y el nombre de una categoría. */
function parecido(texto: string, nombre: string) {
  const a = raiz(texto), b = raiz(nombre);
  const pa = a.split(' '), pb = b.split(' ');
  // Una contiene a la otra como palabra entera: "comida fuera" ~ "comida"
  if (pb.every((w) => pa.includes(w)) || pa.every((w) => pb.includes(w))) return 0.85;
  return dice(a, b);
}

export const UMBRAL_PARECIDO = 0.6;

export function emparejar(filas: FilaLeida[], categorias: Categoria[], tipo: Tipo, aprendidas: Record<string, string>): Emparejamiento[] {
  const cats = categorias.filter((c) => c.tipo === tipo);
  const grupos = new Map<string, { texto: string; filas: number }>();
  for (const f of filas) {
    const clave = normalizar(f.categoria);
    const g = grupos.get(clave);
    if (g) g.filas++;
    else grupos.set(clave, { texto: f.categoria, filas: 1 });
  }

  return [...grupos.entries()].map(([clave, g]) => {
    const base = { clave, texto: g.texto || '(vacía)', filas: g.filas };
    if (!clave) return { ...base, catId: PENDIENTE, como: 'pendiente' as Como };
    const r = raiz(clave);

    const igual = cats.find((c) => { const n = normalizar(c.nombre); return n === clave || raiz(n) === r; });
    if (igual) return { ...base, catId: igual.id, como: 'igual' as Como };

    // Palabras que la app ya conoce (las de la voz y las aprendidas). Gana la más larga.
    let mejor: { id: string; largo: number } | null = null;
    const raices = new Set(r.split(' '));
    for (const c of cats) {
      if (normalizar(c.nombre) === 'pendiente') continue;
      for (const p of palabrasDe(c, aprendidas)) {
        const coincide = raiz(p) === r || (p.includes(' ') ? ` ${clave} `.includes(` ${p} `) : raices.has(raiz(p)));
        if (coincide && (!mejor || p.length > mejor.largo)) mejor = { id: c.id, largo: p.length };
      }
    }
    if (mejor) return { ...base, catId: mejor.id, como: 'aprendida' as Como };

    let top: { id: string; p: number } | null = null;
    for (const c of cats) {
      if (normalizar(c.nombre) === 'pendiente') continue;
      const p = parecido(clave, normalizar(c.nombre));
      if (!top || p > top.p) top = { id: c.id, p };
    }
    if (top && top.p >= UMBRAL_PARECIDO) return { ...base, catId: top.id, como: 'parecida' as Como, parecido: Math.round(top.p * 100) };

    return { ...base, catId: PENDIENTE, como: 'pendiente' as Como };
  }).sort((a, b) => b.filas - a.filas);
}

/** Categoría «Pendiente» del tipo: la existente, o una nueva para crear. */
export function categoriaPendiente(categorias: Categoria[], tipo: Tipo): { cat: Categoria; nueva: boolean } {
  const ya = categorias.find((c) => c.tipo === tipo && normalizar(c.nombre) === 'pendiente');
  if (ya) return { cat: ya, nueva: false };
  return { cat: { id: `pend-${tipo}`, nombre: 'Pendiente', tipo, icono: '⏳', color: '#8A94A6', presupuesto: '' }, nueva: true };
}

/* ───────── Repetidos y movimientos finales ───────── */

const huella = (fecha: string, monto: number, cat: string) => `${fecha}|${monto.toFixed(2)}|${cat}`;

/** Filas que ya parecen estar en la app (misma fecha, monto y categoría final). */
export function repetidos(filas: FilaLeida[], catDe: (f: FilaLeida) => string, existentes: Movimiento[]): Set<number> {
  const ya = new Map<string, number>();
  for (const m of existentes) { const h = huella(m.fecha, m.monto, m.categoria); ya.set(h, (ya.get(h) ?? 0) + 1); }
  const r = new Set<number>();
  for (const f of filas) {
    const h = huella(f.fecha, f.monto, catDe(f));
    const n = ya.get(h) ?? 0;
    if (n > 0) { r.add(f.n); ya.set(h, n - 1); } // cada existente «cubre» una sola fila del archivo
  }
  return r;
}

export const nuevoLote = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
export const prefijoLote = (lote: string) => `imp-${lote}-`;

export function construirMovimientos(filas: FilaLeida[], tipo: Tipo, lote: string, catDe: (f: FilaLeida) => string, pendienteId: string): Movimiento[] {
  const creado = new Date().toISOString();
  return filas.map((f) => {
    const cat = catDe(f);
    // En Pendiente se conserva la categoría original en la nota, para saber cómo reasignarla
    const nota = cat === pendienteId && f.categoria ? [`«${f.categoria}»`, f.nota].filter(Boolean).join(' ') : f.nota;
    return { id: prefijoLote(lote) + f.n, fecha: f.fecha, tipo, categoria: cat, monto: f.monto, nota, creado };
  });
}
