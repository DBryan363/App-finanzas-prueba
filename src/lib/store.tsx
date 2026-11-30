import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlmacenDemo } from '../api/demo';
import { AlmacenSheets } from '../api/sheets';
import { Almacen, Categoria, Config, Datos, Movimiento, Tipo } from '../api/types';
import { prefijoLote } from './importar';

type Conexion = { modo: 'sheets'; url: string } | { modo: 'demo' } | null;

const K_CONEXION = 'finanzas.conexion';
const K_CACHE = 'finanzas.cache';
const K_IMPORTACION = 'finanzas.importacion';
const K_HISTORIAL = 'finanzas.importaciones';
/** Filas por envío: cada bloque se guarda de una vez y la barra avanza entre bloques. */
const BLOQUE = 200;

/** Una importación lista para enviar. Se guarda en el celular hasta terminar, para poder reintentarla. */
export interface Importacion {
  lote: string;
  archivo: string;
  tipo: Tipo;
  movimientos: Movimiento[];
  /** Categoría «Pendiente» que hay que crear antes, si hace falta. */
  pendiente?: Categoria;
  fecha: string;
}
export interface ImportacionHecha { lote: string; archivo: string; tipo: Tipo; cantidad: number; fecha: string }
export interface EstadoImportacion {
  lote: string;
  archivo: string;
  tipo: Tipo;
  total: number;
  fase: 'enviando' | 'error' | 'listo';
  error?: string;
  /** El script pegado es la versión antigua: se guarda de uno en uno (más lento). */
  lento?: boolean;
  segundos?: number;
}

function leerLS<T>(k: string): T | null {
  try { const s = localStorage.getItem(k); return s ? (JSON.parse(s) as T) : null; } catch { return null; }
}
function escribirLS(k: string, v: unknown) {
  try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {}
}

function crearAlmacen(c: Conexion): Almacen | null {
  if (!c) return null;
  return c.modo === 'demo' ? new AlmacenDemo() : new AlmacenSheets(c.url);
}

export interface Aviso { id: number; texto: string; deshacer?: () => void }

interface Ctx {
  conexion: Conexion;
  datos: Datos | null;
  cargando: boolean;
  sincronizando: boolean;
  error: string | null;
  limpiarError(): void;
  /** Mensaje breve abajo («Guardado · Deshacer»); desaparece solo. */
  aviso: Aviso | null;
  avisar(texto: string, deshacer?: () => void): void;
  conectarSheets(url: string): Promise<void>;
  usarDemo(): void;
  desconectar(): void;
  recargar(): Promise<void>;
  guardarMovimiento(m: Movimiento, nuevo: boolean): Promise<void>;
  /** Varios movimientos nuevos: aparecen todos al instante y se envían a la hoja de uno en uno. */
  agregarMovimientos(ms: Movimiento[]): Promise<void>;
  borrarMovimiento(id: string): Promise<void>;
  guardarCategorias(c: Categoria[]): Promise<void>;
  guardarConfig(c: Config): Promise<void>;
  /** Importación en curso, cortada o recién terminada. */
  importacion: EstadoImportacion | null;
  historialImportaciones: ImportacionHecha[];
  importar(imp: Importacion): Promise<void>;
  reintentarImportacion(): Promise<void>;
  /** Borra los movimientos de una importación (terminada o cortada). */
  deshacerImportacion(lote: string): Promise<void>;
  cerrarImportacion(): void;
}

const Contexto = createContext<Ctx>(null as any);
export const useFinanzas = () => useContext(Contexto);

export function ProveedorFinanzas({ children }: { children: ReactNode }) {
  const [conexion, setConexion] = useState<Conexion>(() => leerLS<Conexion>(K_CONEXION));
  const [datos, setDatos] = useState<Datos | null>(() => leerLS<Datos>(K_CACHE));
  const [cargando, setCargando] = useState(false);
  const [pendientes, setPendientes] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const avisar = useCallback((texto: string, deshacer?: () => void) => {
    const id = Date.now();
    setAviso({ id, texto, deshacer });
    setTimeout(() => setAviso((a) => (a?.id === id ? null : a)), deshacer ? 5000 : 2500);
  }, []);
  const almacen = useMemo(() => crearAlmacen(conexion), [conexion]);
  const datosRef = useRef(datos);
  datosRef.current = datos;
  const [historial, setHistorial] = useState<ImportacionHecha[]>(() => leerLS<ImportacionHecha[]>(K_HISTORIAL) ?? []);
  // Una importación que se cortó (sin conexión, app cerrada…) se ofrece para continuar
  const [importacion, setImportacion] = useState<EstadoImportacion | null>(() => {
    const imp = leerLS<Importacion>(K_IMPORTACION);
    return imp ? { lote: imp.lote, archivo: imp.archivo, tipo: imp.tipo, total: imp.movimientos.length, fase: 'error', error: 'La importación quedó sin terminar.' } : null;
  });
  const enviando = useRef(false);

  // Mantiene una copia local para abrir la app al instante
  useEffect(() => { if (conexion?.modo === 'sheets') escribirLS(K_CACHE, datos); }, [datos, conexion]);

  const recargar = useCallback(async () => {
    if (!almacen) return;
    setCargando(true);
    try { setDatos(await almacen.cargar()); setError(null); }
    catch (e: any) { setError(e.message || 'No se pudo cargar'); }
    finally { setCargando(false); }
  }, [almacen]);

  useEffect(() => { recargar(); }, [recargar]);

  /** Cambio optimista: se ve al instante y se sincroniza por detrás. */
  const optimista = useCallback(
    async (cambio: (d: Datos) => Datos, accion: (a: Almacen) => Promise<void>) => {
      if (!almacen) return;
      setDatos((d) => (d ? cambio(d) : d));
      setPendientes((n) => n + 1);
      try { await accion(almacen); }
      catch (e: any) { setError('No se pudo guardar: ' + (e.message || e)); recargar(); }
      finally { setPendientes((n) => n - 1); }
    },
    [almacen, recargar],
  );

  const guardarHistorial = (h: ImportacionHecha[]) => { setHistorial(h); escribirLS(K_HISTORIAL, h); };

  /** Envía lo que falta de la importación guardada. Saltar lo que ya está en la hoja evita duplicar al reintentar. */
  const enviarImportacion = useCallback(async (imp: Importacion, refrescar: boolean) => {
    if (!almacen || enviando.current) return;
    enviando.current = true;
    const inicio = Date.now();
    const base = { lote: imp.lote, archivo: imp.archivo, tipo: imp.tipo, total: imp.movimientos.length };
    setImportacion({ ...base, fase: 'enviando' });
    try {
      // Tras un corte no se sabe si el último envío llegó: se mira la hoja antes de seguir
      let d = datosRef.current;
      if (refrescar) { d = await almacen.cargar(); setDatos(d); datosRef.current = d; }
      if (!d) throw new Error('Sin datos');

      if (imp.pendiente && !d.categorias.some((c) => c.id === imp.pendiente!.id)) {
        const cats = [...d.categorias, imp.pendiente];
        await almacen.guardarCategorias(cats);
        setDatos((x) => (x ? { ...x, categorias: cats } : x));
      }

      const ya = new Set(d.movimientos.map((m) => m.id));
      const faltan = imp.movimientos.filter((m) => !ya.has(m.id));
      const lento = () => (almacen as { scriptAntiguo?: boolean }).scriptAntiguo === true;
      for (let i = 0; i < faltan.length; i += BLOQUE) {
        const bloque = faltan.slice(i, i + BLOQUE);
        let puestos = 0;
        // Con el script antiguo se guarda de uno en uno: la lista avanza fila a fila
        await almacen.agregarVarios(bloque, (n) => {
          const nuevos = bloque.slice(puestos, n);
          puestos = n;
          if (nuevos.length) setDatos((x) => (x ? { ...x, movimientos: [...x.movimientos, ...nuevos] } : x));
          if (lento()) setImportacion((e) => (e && !e.lento ? { ...e, lento: true } : e));
        });
      }

      escribirLS(K_IMPORTACION, null);
      const hecha: ImportacionHecha = { lote: imp.lote, archivo: imp.archivo, tipo: imp.tipo, cantidad: imp.movimientos.length, fecha: new Date().toISOString() };
      guardarHistorial([hecha, ...(leerLS<ImportacionHecha[]>(K_HISTORIAL) ?? []).filter((h) => h.lote !== imp.lote)].slice(0, 10));
      setImportacion({ ...base, fase: 'listo', lento: lento(), segundos: Math.max(1, Math.round((Date.now() - inicio) / 1000)) });
    } catch (e: any) {
      const red = e instanceof TypeError || /fetch|network/i.test(e?.message ?? '');
      setImportacion({ ...base, fase: 'error', error: red ? 'Sin conexión o la hoja no respondió.' : e?.message || 'Se cortó la conexión.' });
    } finally {
      enviando.current = false;
    }
  }, [almacen]);

  const valor: Ctx = {
    conexion, datos, cargando, error,
    sincronizando: pendientes > 0,
    limpiarError: () => setError(null),
    aviso, avisar,
    async conectarSheets(url) {
      const limpia = url.trim();
      const a = new AlmacenSheets(limpia);
      const d = await a.conectar();
      const c: Conexion = { modo: 'sheets', url: limpia };
      escribirLS(K_CONEXION, c);
      setDatos(d);
      setConexion(c);
    },
    usarDemo() {
      const c: Conexion = { modo: 'demo' };
      escribirLS(K_CONEXION, c);
      setDatos(null);
      setConexion(c);
    },
    desconectar() {
      escribirLS(K_CONEXION, null);
      escribirLS(K_CACHE, null);
      setDatos(null);
      setConexion(null);
    },
    recargar,
    guardarMovimiento: (m, nuevo) =>
      optimista(
        (d) => ({ ...d, movimientos: nuevo ? [...d.movimientos, m] : d.movimientos.map((x) => (x.id === m.id ? m : x)) }),
        (a) => (nuevo ? a.agregar(m) : a.editar(m)),
      ),
    agregarMovimientos: (ms) =>
      optimista(
        (d) => ({ ...d, movimientos: [...d.movimientos, ...ms] }),
        async (a) => { for (const m of ms) await a.agregar(m); },
      ),
    borrarMovimiento: (id) =>
      optimista((d) => ({ ...d, movimientos: d.movimientos.filter((x) => x.id !== id) }), (a) => a.borrar(id)),
    guardarCategorias: (c) => optimista((d) => ({ ...d, categorias: c }), (a) => a.guardarCategorias(c)),
    guardarConfig: (c) => optimista((d) => ({ ...d, config: c }), (a) => a.guardarConfig(c)),

    importacion,
    historialImportaciones: historial,
    async importar(imp) {
      escribirLS(K_IMPORTACION, imp);
      await enviarImportacion(imp, false);
    },
    async reintentarImportacion() {
      const imp = leerLS<Importacion>(K_IMPORTACION);
      if (imp) await enviarImportacion(imp, true);
      else setImportacion(null);
    },
    async deshacerImportacion(lote) {
      if (!almacen || enviando.current) return;
      const prefijo = prefijoLote(lote);
      const ids = (datosRef.current?.movimientos ?? []).filter((m) => m.id.startsWith(prefijo)).map((m) => m.id);
      const pendiente = leerLS<Importacion>(K_IMPORTACION);
      if (pendiente?.lote === lote) escribirLS(K_IMPORTACION, null);
      guardarHistorial(historial.filter((h) => h.lote !== lote));
      setImportacion((e) => (e?.lote === lote ? null : e));
      await optimista(
        (d) => ({ ...d, movimientos: d.movimientos.filter((m) => !m.id.startsWith(prefijo)) }),
        async (a) => { for (let i = 0; i < ids.length; i += BLOQUE) await a.borrarVarios(ids.slice(i, i + BLOQUE)); },
      );
    },
    cerrarImportacion() {
      setImportacion((e) => (e?.fase === 'listo' ? null : e));
    },
  };

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
