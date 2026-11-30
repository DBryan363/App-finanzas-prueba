import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Check, Download, FileSpreadsheet, Loader2, RotateCw, WifiOff } from 'lucide-react';
import { Tipo } from '../api/types';
import { leerArchivo } from '../lib/excel';
import { dinero, fechaLegible } from '../lib/format';
import {
  categoriaPendiente, construirMovimientos, Emparejamiento, emparejar, FilaLeida, leerTabla, Lectura, nuevoLote, PENDIENTE, prefijoLote, repetidos,
} from '../lib/importar';
import { aprender, leerAprendidas, normalizar } from '../lib/interpretar';
import { esNativo } from '../lib/nativo';
import { eligiendoArchivo } from '../lib/seguridad';
import { useFinanzas } from '../lib/store';
import { Hoja } from './Hoja';

/** En el APK, la plantilla se abre en el navegador desde la web publicada. */
const PLANTILLA = esNativo ? 'https://dbryan363.github.io/App-finanzas-prueba/plantilla.xlsx' : './plantilla.xlsx';

type Paso = 'inicio' | 'categorias' | 'revision';

export function Importar({ abierta, onCerrar, verCategoria }: { abierta: boolean; onCerrar(): void; verCategoria(id: string): void }) {
  const { datos, importacion, cerrarImportacion } = useFinanzas();
  const [paso, setPaso] = useState<Paso>('inicio');
  const [tipo, setTipo] = useState<Tipo | null>(null);
  const [archivo, setArchivo] = useState('');
  const [lectura, setLectura] = useState<Lectura | null>(null);
  const [empar, setEmpar] = useState<Emparejamiento[]>([]);
  const [mapa, setMapa] = useState<Record<string, string>>({});
  const [omitirRepetidos, setOmitirRepetidos] = useState(true);

  // Al abrir empieza de cero (salvo que haya una importación a medias, que se muestra primero)
  useEffect(() => {
    if (!abierta) return;
    setPaso('inicio'); setTipo(null); setArchivo(''); setLectura(null);
  }, [abierta]);

  const cerrar = () => { cerrarImportacion(); onCerrar(); };
  if (!datos) return null;

  const titulo = importacion ? 'Importar movimientos' : paso === 'inicio' ? 'Importar movimientos' : paso === 'categorias' ? 'Revisar categorías' : 'Revisar e importar';

  return (
    <Hoja abierta={abierta} titulo={titulo} onCerrar={cerrar}>
      {importacion ? (
        <Progreso onListo={cerrar} verCategoria={(id) => { cerrar(); verCategoria(id); }} />
      ) : paso === 'inicio' ? (
        <Inicio tipo={tipo} setTipo={setTipo} onLeido={(nombre, l) => {
          const e = emparejar(l.filas, datos.categorias, tipo!, leerAprendidas(datos.config.palabras));
          setArchivo(nombre); setLectura(l); setEmpar(e);
          setMapa(Object.fromEntries(e.map((x) => [x.clave, x.catId])));
          setPaso('categorias');
        }} />
      ) : paso === 'categorias' && lectura ? (
        <Categorias archivo={archivo} tipo={tipo!} lectura={lectura} empar={empar} mapa={mapa} setMapa={setMapa} onAtras={() => setPaso('inicio')} onSeguir={() => setPaso('revision')} />
      ) : lectura ? (
        <Revision archivo={archivo} tipo={tipo!} lectura={lectura} empar={empar} mapa={mapa}
          omitirRepetidos={omitirRepetidos} setOmitirRepetidos={setOmitirRepetidos} onAtras={() => setPaso('categorias')} />
      ) : null}
    </Hoja>
  );
}

/* ───────── Paso 1: tipo y archivo ───────── */

function Inicio({ tipo, setTipo, onLeido }: { tipo: Tipo | null; setTipo(t: Tipo): void; onLeido(nombre: string, l: Lectura): void }) {
  const [error, setError] = useState('');
  const [leyendo, setLeyendo] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = input.current;
    const cancelar = () => eligiendoArchivo(false);
    el?.addEventListener('cancel', cancelar);
    return () => el?.removeEventListener('cancel', cancelar);
  }, []);

  async function elegido(f: File | undefined) {
    eligiendoArchivo(false);
    if (!f) return;
    setError(''); setLeyendo(true);
    try {
      const l = leerTabla(await leerArchivo(f));
      if (!l.filas.length) {
        throw new Error(l.errores.length
          ? `Ninguna fila se pudo leer (${l.errores.length} con errores, p. ej. fila ${l.errores[0].n}: ${l.errores[0].motivo}).`
          : 'El archivo no tiene movimientos.');
      }
      onLeido(f.name, l);
    } catch (e: any) {
      setError(e?.message || 'No se pudo leer el archivo.');
    } finally {
      setLeyendo(false);
      if (input.current) input.current.value = '';
    }
  }

  const opcion = (t: Tipo) => {
    const on = tipo === t;
    const color = t === 'gasto' ? 'border-expense bg-expense/10 text-expense' : 'border-income bg-income/10 text-income';
    return (
      <button onClick={() => setTipo(t)} aria-pressed={on} className={`rounded-2xl border-[1.5px] px-2 py-4 text-center font-semibold ${on ? color : 'border-line'}`}>
        <span className="flex items-center justify-center gap-1">{t === 'gasto' ? <ArrowDownRight size={17} /> : <ArrowUpRight size={17} />} {t === 'gasto' ? 'Gastos' : 'Ingresos'}</span>
        <span className="mt-0.5 block text-xs font-normal text-ink-2">todo el archivo</span>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-gold-ink">Paso 1 · ¿Qué vas a cargar?</p>
        <div className="grid grid-cols-2 gap-2.5">{opcion('gasto')}{opcion('ingreso')}</div>
      </div>
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wider text-gold-ink">Paso 2 · Adjunta tu Excel</p>
        <button
          disabled={!tipo || leyendo}
          onClick={() => { eligiendoArchivo(true); input.current?.click(); }}
          className="w-full rounded-2xl border-[1.5px] border-dashed border-ink-2/60 px-3 py-5 text-center disabled:opacity-50"
        >
          {leyendo ? <Loader2 className="mx-auto animate-spin" size={26} /> : <FileSpreadsheet className="mx-auto text-ink-2" size={26} />}
          <span className="mt-1.5 block font-semibold">{leyendo ? 'Leyendo…' : 'Elegir archivo .xlsx o .csv'}</span>
          <span className="block text-xs text-ink-2">{tipo ? 'Desde Descargas o Drive' : 'Primero elige gastos o ingresos'}</span>
        </button>
        <input
          ref={input} type="file" className="hidden" data-testid="archivo"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/comma-separated-values"
          onChange={(e) => elegido(e.target.files?.[0])}
        />
        {error && <p className="mt-2 text-sm font-medium text-expense">{error}</p>}
      </div>
      <div className="overflow-hidden rounded-xl border border-line text-xs">
        <table className="w-full">
          <thead className="bg-surface-2 text-left"><tr>
            <th className="p-2 font-semibold">Fecha</th><th className="p-2 font-semibold">Categoría</th><th className="p-2 font-semibold">Monto</th>
            <th className="p-2 font-semibold">Descripción <i className="font-normal text-ink-2">opcional</i></th>
          </tr></thead>
          <tbody><tr className="border-t border-line"><td className="p-2">15/03/2024</td><td className="p-2">Comida</td><td className="p-2">25.50</td><td className="p-2">Almuerzo</td></tr></tbody>
        </table>
      </div>
      <p className="text-xs text-ink-2">
        Las categorías iguales o parecidas a las tuyas se asignan solas. Las que no se parezcan a ninguna van a <b>Pendiente</b>, para que las reasignes luego.
        No se crean categorías nuevas.
      </p>
      <a href={PLANTILLA} download="plantilla-mis-finanzas.xlsx" target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 text-sm font-semibold text-income">
        <Download size={16} /> Descargar plantilla
      </a>
    </div>
  );
}

/* ───────── Paso 2: categorías ───────── */

function Categorias({ archivo, tipo, lectura, empar, mapa, setMapa, onAtras, onSeguir }: {
  archivo: string; tipo: Tipo; lectura: Lectura; empar: Emparejamiento[]; mapa: Record<string, string>;
  setMapa(m: Record<string, string>): void; onAtras(): void; onSeguir(): void;
}) {
  const { datos } = useFinanzas();
  const cats = datos!.categorias.filter((c) => c.tipo === tipo && normalizar(c.nombre) !== 'pendiente');
  const iguales = empar.filter((e) => e.como === 'igual');
  const parecidas = empar.filter((e) => e.como === 'aprendida' || e.como === 'parecida');
  const sinParecido = empar.filter((e) => e.como === 'pendiente');

  const fila = (e: Emparejamiento) => {
    const valor = cats.some((c) => c.id === mapa[e.clave]) ? mapa[e.clave] : PENDIENTE;
    const pend = valor === PENDIENTE;
    return (
      <div key={e.clave} className={`flex items-center gap-2 rounded-xl border p-2.5 text-sm ${pend ? 'border-expense/60 bg-expense/5' : 'border-gold/60 bg-gold/5'}`}>
        <span className="min-w-0 flex-1">
          <span className="block truncate">«{e.texto}»</span>
          <span className="block text-[11px] text-ink-2">
            {e.filas} {e.filas === 1 ? 'fila' : 'filas'}{e.como === 'parecida' ? ` · ${e.parecido}% parecida` : e.como === 'aprendida' ? ' · palabra conocida' : ''}
          </span>
        </span>
        <span className="text-ink-2">→</span>
        <select
          aria-label={`Categoría para ${e.texto}`}
          value={valor}
          onChange={(ev) => setMapa({ ...mapa, [e.clave]: ev.target.value })}
          className={`max-w-[46%] rounded-lg border-0 py-1.5 pl-2 pr-1 text-sm font-semibold ${pend ? 'bg-expense/15 text-expense' : 'bg-surface-2'}`}
        >
          {cats.map((c) => <option key={c.id} value={c.id}>{c.icono} {c.nombre}</option>)}
          <option value={PENDIENTE}>⏳ Pendiente</option>
        </select>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <Archivo nombre={archivo} filas={lectura.filas.length + lectura.errores.length} tipo={tipo} onAtras={onAtras} />
      {iguales.length > 0 && (
        <Grupo titulo="✅ Iguales a las tuyas" n={iguales.length}>
          <p className="rounded-xl border border-line p-2.5 text-sm text-ink-2">
            {iguales.map((e) => datos!.categorias.find((c) => c.id === e.catId)?.nombre ?? e.texto).join(', ')}
          </p>
        </Grupo>
      )}
      {parecidas.length > 0 && <Grupo titulo="🟡 Parecidas · se asignan a" n={parecidas.length}>{parecidas.map(fila)}</Grupo>}
      {sinParecido.length > 0 && <Grupo titulo="🟠 Sin parecido · van a Pendiente" n={sinParecido.length}>{sinParecido.map(fila)}</Grupo>}
      <p className="text-xs text-ink-2">Toca una categoría para cambiarla. No se crean categorías nuevas: solo «Pendiente», una vez.</p>
      <button className="btn btn-primary w-full" onClick={onSeguir}>Continuar</button>
    </div>
  );
}

/* ───────── Paso 3: revisión ───────── */

function Revision({ archivo, tipo, lectura, empar, mapa, omitirRepetidos, setOmitirRepetidos, onAtras }: {
  archivo: string; tipo: Tipo; lectura: Lectura; empar: Emparejamiento[]; mapa: Record<string, string>;
  omitirRepetidos: boolean; setOmitirRepetidos(v: boolean): void; onAtras(): void;
}) {
  const { datos, importar, guardarConfig } = useFinanzas();
  const [verErrores, setVerErrores] = useState(false);
  const d = datos!;
  const pend = categoriaPendiente(d.categorias, tipo);
  const valida = new Set(d.categorias.filter((c) => c.tipo === tipo).map((c) => c.id));
  const catDe = (f: FilaLeida) => {
    const id = mapa[normalizar(f.categoria)];
    return id && id !== PENDIENTE && valida.has(id) ? id : pend.cat.id;
  };

  const rep = useMemo(() => repetidos(lectura.filas, catDe, d.movimientos), [lectura, mapa, d.movimientos]); // eslint-disable-line react-hooks/exhaustive-deps
  const filas = omitirRepetidos ? lectura.filas.filter((f) => !rep.has(f.n)) : lectura.filas;
  const enPendiente = filas.filter((f) => catDe(f) === pend.cat.id).length;
  const total = filas.reduce((s, f) => s + f.monto, 0);
  const fechas = filas.map((f) => f.fecha).sort();
  const nombre = tipo === 'gasto' ? 'gastos' : 'ingresos';

  function empezar() {
    const lote = nuevoLote();
    const movimientos = construirMovimientos(filas, tipo, lote, catDe, pend.cat.id);
    // Lo que se asignó a una categoría real (sin ser idéntico) se aprende para la próxima vez y para la voz
    let palabras = leerAprendidas(d.config.palabras), cambio = false;
    for (const e of empar) {
      const id = mapa[e.clave];
      if (e.como === 'igual' || !id || id === PENDIENTE || !valida.has(id)) continue;
      const nuevo = aprender(palabras, id, e.clave);
      if (nuevo) { palabras = nuevo; cambio = true; }
    }
    if (cambio) guardarConfig({ ...d.config, palabras: JSON.stringify(palabras) });
    importar({
      lote, archivo, tipo, movimientos, fecha: new Date().toISOString(),
      pendiente: pend.nueva && movimientos.some((m) => m.categoria === pend.cat.id) ? pend.cat : undefined,
    });
  }

  const cat = (id: string) => (id === pend.cat.id ? pend.cat : d.categorias.find((c) => c.id === id));

  return (
    <div className="space-y-3">
      <Archivo nombre={archivo} filas={lectura.filas.length + lectura.errores.length} tipo={tipo} onAtras={onAtras} />
      <div className="tabular grid grid-cols-2 gap-2">
        <Dato t="Movimientos" v={String(filas.length)} />
        <Dato t={`Total ${nombre}`} v={dinero(total, d.config.moneda)} />
        <Dato t="Desde" v={fechas[0] ? fechaCorta(fechas[0]) : '—'} />
        <Dato t="Hasta" v={fechas.length ? fechaCorta(fechas[fechas.length - 1]) : '—'} />
      </div>

      {lectura.errores.length > 0 && (
        <Aviso tono="error">
          <b>{lectura.errores.length} {lectura.errores.length === 1 ? 'fila con error se omitirá' : 'filas con error se omitirán'}</b>{' '}
          <button className="underline" onClick={() => setVerErrores(!verErrores)}>{verErrores ? 'Ocultar' : 'Ver'}</button>
          {verErrores && (
            <ul className="mt-1 max-h-32 overflow-y-auto text-xs">
              {lectura.errores.slice(0, 50).map((e) => <li key={e.n}>Fila {e.n}: {e.motivo}</li>)}
              {lectura.errores.length > 50 && <li>…y {lectura.errores.length - 50} más</li>}
            </ul>
          )}
        </Aviso>
      )}
      {enPendiente > 0 && (
        <Aviso tono="pendiente"><b>{enPendiente} irán a Pendiente.</b> Luego las reasignas desde Movimientos; la nota guarda la categoría original.</Aviso>
      )}
      {rep.size > 0 && (
        <Aviso tono="info">
          <span className="flex items-start gap-2">
            <span className="flex-1"><b>{rep.size} {rep.size === 1 ? 'parece repetido' : 'parecen repetidos'}</b> (misma fecha, monto y categoría que algo que ya tienes).</span>
            <label className="flex shrink-0 items-center gap-1.5 font-semibold">
              <input type="checkbox" checked={omitirRepetidos} onChange={(e) => setOmitirRepetidos(e.target.checked)} className="size-4 accent-[var(--color-income)]" /> Omitirlos
            </label>
          </span>
        </Aviso>
      )}

      {filas.length > 0 && <p className="pt-1 text-sm font-medium text-ink-2">Vista previa</p>}
      <div className="space-y-1.5">
        {filas.slice(0, 3).map((f) => {
          const c = cat(catDe(f));
          return (
            <div key={f.n} className="flex items-center gap-2.5 rounded-xl border border-line p-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg" style={{ background: `color-mix(in srgb, ${c?.color ?? '#8A94A6'} 16%, transparent)` }}>{c?.icono}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{c?.nombre}</span>
                <span className="block truncate text-xs text-ink-2">{fechaLegible(f.fecha)}{f.nota ? ` · ${f.nota}` : ''}</span>
              </span>
              <span className="tabular text-sm font-bold">{dinero(f.monto, d.config.moneda)}</span>
            </div>
          );
        })}
      </div>

      <button className="btn btn-primary w-full" disabled={!filas.length} onClick={empezar}>
        Importar {filas.length} {filas.length === 1 ? nombre.slice(0, -1) : nombre}
      </button>
    </div>
  );
}

/* ───────── Envío: progreso, corte y final ───────── */

function Progreso({ onListo, verCategoria }: { onListo(): void; verCategoria(id: string): void }) {
  const { datos, importacion: imp, reintentarImportacion, deshacerImportacion } = useFinanzas();
  if (!imp || !datos) return null;
  const prefijo = prefijoLote(imp.lote);
  const delLote = datos.movimientos.filter((m) => m.id.startsWith(prefijo));
  const hechos = Math.min(delLote.length, imp.total);
  const pct = imp.total ? Math.round((hechos / imp.total) * 100) : 0;
  const nombre = imp.tipo === 'gasto' ? 'gastos' : 'ingresos';
  const pend = categoriaPendiente(datos.categorias, imp.tipo).cat;
  const enPendiente = delLote.filter((m) => m.categoria === pend.id).length;

  const barra = (
    <>
      <div className="h-2.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={hechos} aria-valuemax={imp.total}>
        <div className="h-full rounded-full bg-hero transition-all" style={{ width: `${pct}%` }} />
      </div>
      <p className="tabular mt-1.5 text-center text-sm text-ink-2">{hechos} / {imp.total}</p>
    </>
  );
  const lento = imp.lento && (
    <Aviso tono="pendiente">Tu script es la versión antigua y guarda de uno en uno. Actualiza el script de tu hoja (Ajustes › Conexión) para que tarde segundos.</Aviso>
  );

  if (imp.fase === 'enviando') {
    return (
      <div className="space-y-3 py-2">
        <Estado icono={<Loader2 size={30} className="animate-spin" />} fondo="bg-surface-2" titulo={`Importando ${nombre}…`} detalle={imp.archivo} />
        {barra}
        {lento}
        <p className="text-center text-xs text-ink-2">Puedes cerrar esta ventana: la carga sigue. Si se corta, podrás reintentarla.</p>
      </div>
    );
  }

  if (imp.fase === 'error') {
    return (
      <div className="space-y-3 py-2">
        <Estado icono={<WifiOff size={28} />} fondo="bg-expense/15 text-expense" titulo="Se cortó la carga" detalle={`Se guardaron ${hechos} de ${imp.total} ${nombre}. ${imp.error ?? ''}`} />
        {barra}
        <Aviso tono="info">Al reintentar sigue donde se quedó. <b>No se duplica nada</b>: cada fila lleva su código y la hoja salta las que ya tiene.</Aviso>
        <button className="btn btn-primary w-full" onClick={reintentarImportacion}><RotateCw size={17} /> Reintentar</button>
        <button className="btn btn-ghost w-full" onClick={() => deshacerImportacion(imp.lote)}>
          {hechos ? `Deshacer lo guardado (${hechos})` : 'Descartar esta importación'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 py-2">
      <Estado icono={<Check size={30} />} fondo="bg-income/15 text-income" titulo={`${imp.total} ${imp.total === 1 ? nombre.slice(0, -1) : nombre} importados`}
        detalle={`En ${imp.segundos ?? 1} s${enPendiente ? ` · ${enPendiente} en Pendiente` : ''}`} />
      {lento}
      {enPendiente > 0 && <button className="btn btn-primary w-full" onClick={() => verCategoria(pend.id)}>Ver los {enPendiente} pendientes</button>}
      <button className={`btn w-full ${enPendiente ? 'btn-ghost' : 'btn-primary'}`} onClick={onListo}>Listo</button>
      <p className="text-center text-xs text-ink-2">Si algo salió mal, puedes deshacerla en Ajustes › Conexión › Importaciones.</p>
    </div>
  );
}

/* ───────── Piezas ───────── */

const fechaCorta = (f: string) => f.split('-').reverse().join('/');

function Archivo({ nombre, filas, tipo, onAtras }: { nombre: string; filas: number; tipo: Tipo; onAtras(): void }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-surface-2 px-2 py-2 text-sm">
      <button onClick={onAtras} className="rounded-full p-1 text-ink-2" aria-label="Atrás"><ArrowLeft size={17} /></button>
      <FileSpreadsheet size={16} className="shrink-0 text-ink-2" />
      <b className="min-w-0 flex-1 truncate">{nombre}</b>
      <span className="shrink-0 text-xs text-ink-2">{filas} filas · {tipo === 'gasto' ? 'Gastos' : 'Ingresos'}</span>
    </div>
  );
}

function Grupo({ titulo, n, children }: { titulo: string; n: number; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="flex justify-between text-xs font-semibold text-ink-2"><span>{titulo}</span><span>{n}</span></p>
      {children}
    </div>
  );
}

function Dato({ t, v }: { t: string; v: string }) {
  return <div className="rounded-xl bg-surface-2 p-2.5"><p className="text-[11px] text-ink-2">{t}</p><p className="font-bold">{v}</p></div>;
}

function Aviso({ tono, children }: { tono: 'error' | 'pendiente' | 'info'; children: React.ReactNode }) {
  const c = { error: 'bg-expense/10', pendiente: 'bg-gold/15 text-gold-ink', info: 'bg-income/10' }[tono];
  return <div className={`rounded-xl px-3 py-2.5 text-[13px] ${c}`}>{children}</div>;
}

function Estado({ icono, fondo, titulo, detalle }: { icono: React.ReactNode; fondo: string; titulo: string; detalle: string }) {
  return (
    <div className="pb-1 pt-2 text-center">
      <div className={`mx-auto mb-3 grid size-16 place-items-center rounded-full ${fondo}`}>{icono}</div>
      <h3 className="text-lg font-semibold">{titulo}</h3>
      <p className="text-sm text-ink-2">{detalle}</p>
    </div>
  );
}
