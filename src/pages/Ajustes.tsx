import { ReactNode, useEffect, useRef, useState } from 'react';
import { Check, ChevronRight, ExternalLink, FileUp, History, LogOut, Palette, Plus, RefreshCw, ShieldAlert, Tag, Trash2, Upload, Eye, Lock } from 'lucide-react';
import { AlmacenDemo } from '../api/demo';
import { Categoria, Config, Tipo } from '../api/types';
import { AjustesSeguridad, SiPierdesElCelular } from '../components/AjustesSeguridad';
import { Hoja } from '../components/Hoja';
import { Importar } from '../components/Importar';
import codigoScript from '../../apps-script/Code.gs?raw';
import { MONEDAS, dinero, uid } from '../lib/format';
import { leerAprendidas, normalizar, PALABRAS_BASE } from '../lib/interpretar';
import { seguridadDisponible, useSeguridad } from '../lib/seguridad';
import { useFinanzas } from '../lib/store';

const COLORES = ['#1F6FB2', '#0F7B8A', '#C8742B', '#6A4CE2', '#D4A017', '#B23A48', '#1E7F4F', '#5B6B8C'];
const ICONOS = ['💼', '💻', '✨', '📈', '🎁', '🍽️', '🛒', '🚌', '🚗', '🏠', '💡', '📱', '🩺', '🎓', '🎬', '👕', '✈️', '🐾', '💳', '📦'];

type Panel = 'perfil' | 'categorias' | 'tema' | 'seguridad' | 'perdida' | 'importaciones' | 'script' | null;

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-ink-2">{titulo}</h2>
      <div className="card divide-y divide-line overflow-hidden">{children}</div>
    </section>
  );
}

/** Una fila del menú: icono, título, detalle y (según el caso) flecha, interruptor o nada. */
function Fila({ icono, titulo, detalle, onClick, href, peligro, derecha }: {
  icono: ReactNode; titulo: string; detalle?: ReactNode; onClick?(): void; href?: string; peligro?: boolean; derecha?: ReactNode;
}) {
  const interior = (
    <>
      <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${peligro ? 'bg-danger/10 text-danger' : 'bg-surface-2'}`}>{icono}</span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[15px] font-medium ${peligro ? 'text-danger' : ''}`}>{titulo}</span>
        {detalle && <span className="block truncate text-xs text-ink-2">{detalle}</span>}
      </span>
      {derecha ?? (onClick || href ? <ChevronRight size={18} className="shrink-0 text-ink-2" /> : null)}
    </>
  );
  const cls = 'flex w-full items-center gap-3 px-3.5 py-3 text-left';
  if (href) return <a className={cls} href={href} target="_blank" rel="noreferrer">{interior}</a>;
  return onClick ? <button className={cls} onClick={onClick}>{interior}</button> : <div className={cls}>{interior}</div>;
}

export function Ajustes({ verCategoria }: { verCategoria(id: string): void }) {
  const { datos, conexion, guardarConfig, guardarCategorias, desconectar, recargar, cargando, importacion, historialImportaciones, deshacerImportacion, avisar } = useFinanzas();
  const seg = useSeguridad();
  const [panel, setPanel] = useState<Panel>(null);
  const [importando, setImportando] = useState(false);
  const [editCat, setEditCat] = useState<Categoria | null>(null);
  const [tipoCat, setTipoCat] = useState<Tipo>('gasto');
  if (!datos) return null;

  const cfg = datos.config;
  /** Cada cambio se guarda solo. */
  const cambiar = (c: Record<string, string | number>) => guardarConfig({ ...cfg, ...c });
  const cats = datos.categorias.filter((c) => c.tipo === tipoCat);
  const conTope = datos.categorias.filter((c) => c.presupuesto !== '' && Number(c.presupuesto) > 0).length;
  const sinTerminar = importacion && importacion.fase !== 'listo';
  const demo = conexion?.modo === 'demo';

  const aprendidas = leerAprendidas(cfg.palabras);
  const guardarCat = (c: Categoria, palabras: string) => {
    const existe = datos.categorias.some((x) => x.id === c.id);
    guardarCategorias(existe ? datos.categorias.map((x) => (x.id === c.id ? c : x)) : [...datos.categorias, c]);
    const limpias = palabras.split(',').map((x) => normalizar(x)).filter(Boolean).join(', ');
    if (limpias !== (aprendidas[c.id] ?? '')) {
      guardarConfig({ ...cfg, palabras: JSON.stringify({ ...aprendidas, [c.id]: limpias }) });
    }
    setEditCat(null);
  };
  const borrarCat = (id: string) => {
    guardarCategorias(datos.categorias.filter((x) => x.id !== id));
    setEditCat(null);
  };

  const temaTxt = { sistema: 'Sistema', claro: 'Claro', oscuro: 'Oscuro' }[cfg.tema as 'sistema'] ?? 'Sistema';

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold">Ajustes</h1>

      <button onClick={() => setPanel('perfil')} className="card flex w-full items-center gap-3 p-3.5 text-left">
        <span className="grid size-12 place-items-center rounded-full bg-hero text-lg font-extrabold text-gold">{(cfg.nombre || 'Yo').trim().charAt(0).toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <b className="block">{cfg.nombre || 'Tu nombre'}</b>
          <span className="block truncate text-xs text-ink-2">{MONEDAS.find((m) => m.code === cfg.moneda)?.label ?? cfg.moneda}{Number(cfg.metaAhorro) > 0 ? ` · Meta ${dinero(Number(cfg.metaAhorro), cfg.moneda)}/mes` : ''}</span>
        </span>
        <span className="text-sm font-semibold text-income">Editar</span>
      </button>

      <Grupo titulo="Privacidad">
        <Fila icono={<Eye size={18} />} titulo="Ocultar balance" detalle="Muestra «***» en balance, ingresos y gastos (también en el widget)."
          derecha={<Interruptor activo={cfg.ocultarBalance === 'si'} etiqueta="Ocultar balance" onCambio={() => cambiar({ ocultarBalance: cfg.ocultarBalance === 'si' ? 'no' : 'si' })} />} />
        {seguridadDisponible && <Fila icono={<Lock size={18} />} titulo="Bloqueo con huella" detalle={seg.bloqueo ? 'Activado · solo en este celular' : 'Desactivado'} onClick={() => setPanel('seguridad')} />}
        {conexion?.modo === 'sheets' && <Fila icono={<ShieldAlert size={18} />} titulo="Si pierdes el celular" detalle="Qué hacer para proteger tus datos" onClick={() => setPanel('perdida')} />}
      </Grupo>

      <Grupo titulo="Tu dinero">
        <Fila icono={<Tag size={18} />} titulo="Categorías" detalle={`${datos.categorias.length} categorías · ${conTope} con presupuesto`} onClick={() => setPanel('categorias')} />
        <Fila icono={<Upload size={18} />} titulo="Importar desde Excel" detalle={sinTerminar ? (importacion!.fase === 'enviando' ? <b className="text-expense">Importando… toca para ver el avance</b> : <b className="text-expense">Importación sin terminar · toca para continuar</b>) : 'Carga datos históricos en bloque'} onClick={() => setImportando(true)} />
        {historialImportaciones.length > 0 && <Fila icono={<History size={18} />} titulo="Importaciones anteriores" detalle={`${historialImportaciones.length} · puedes deshacerlas`} onClick={() => setPanel('importaciones')} />}
        <Fila icono={<Palette size={18} />} titulo="Tema" detalle={temaTxt} onClick={() => setPanel('tema')} />
      </Grupo>

      <Grupo titulo="Conexión">
        <Fila icono={<span className={`size-2.5 rounded-full ${demo ? 'bg-gold' : 'bg-ok'}`} />}
          titulo={demo ? 'Modo demo' : 'Conectado a Google Sheets'}
          detalle={demo ? 'Datos de ejemplo, solo en este dispositivo' : datos.nombreHoja ? `«${datos.nombreHoja}»` : 'Tu hoja está al día'}
          onClick={recargar} derecha={<RefreshCw size={18} className={`shrink-0 text-ink-2 ${cargando ? 'animate-spin' : ''}`} />} />
        {datos.urlHoja && <Fila icono={<ExternalLink size={18} />} titulo="Abrir mi hoja" href={datos.urlHoja} />}
        {!demo && <Fila icono={<FileUp size={18} />} titulo="Actualizar el script de la hoja" detalle="Versión 2: guarda las importaciones en bloque" onClick={() => setPanel('script')} />}
        {demo && <Fila icono={<RefreshCw size={18} />} titulo="Reiniciar demo" onClick={() => { AlmacenDemo.reiniciar(); recargar(); avisar('Demo reiniciado'); }} />}
        <Fila peligro icono={<LogOut size={18} />} titulo={demo ? 'Salir del demo' : 'Desconectar'} onClick={() => { if (confirm(demo ? '¿Salir del modo demo?' : '¿Desconectar esta hoja de la app? Tus datos siguen en tu Google Sheets.')) desconectar(); }} />
      </Grupo>

      <Importar abierta={importando} onCerrar={() => setImportando(false)} verCategoria={verCategoria} />

      <Hoja abierta={panel === 'perfil'} titulo="Tu perfil" onCerrar={() => setPanel(null)}>
        <Perfil cfg={cfg} onGuardar={(c) => guardarConfig({ ...datos.config, ...c })} />
      </Hoja>

      <Hoja abierta={panel === 'tema'} titulo="Tema" onCerrar={() => setPanel(null)}>
        <div className="card divide-y divide-line overflow-hidden">
          {([['sistema', 'Igual que el celular'], ['claro', 'Claro'], ['oscuro', 'Oscuro']] as const).map(([t, txt]) => (
            <button key={t} onClick={() => cambiar({ tema: t })} className="flex w-full items-center justify-between px-4 py-3.5 text-left font-medium">
              {txt}{cfg.tema === t && <Check size={18} className="text-income" />}
            </button>
          ))}
        </div>
      </Hoja>

      <Hoja abierta={panel === 'seguridad'} titulo="Bloqueo con huella" onCerrar={() => setPanel(null)}><AjustesSeguridad plano /></Hoja>
      <Hoja abierta={panel === 'perdida'} titulo="Si pierdes el celular" onCerrar={() => setPanel(null)}><SiPierdesElCelular /></Hoja>
      <Hoja abierta={panel === 'script'} titulo="Actualizar el script" onCerrar={() => setPanel(null)}><ActualizarScript /></Hoja>

      <Hoja abierta={panel === 'importaciones'} titulo="Importaciones" onCerrar={() => setPanel(null)}>
        <ul className="card divide-y divide-line overflow-hidden">
          {historialImportaciones.map((h) => (
            <li key={h.lote} className="flex items-center gap-2 px-3.5 py-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{h.archivo}</span>
                <span className="block text-xs text-ink-2">{new Date(h.fecha).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })} · {h.cantidad} {h.tipo === 'gasto' ? 'gastos' : 'ingresos'}</span>
              </span>
              <button
                className="rounded-lg bg-danger/10 px-2.5 py-1.5 text-xs font-semibold text-danger"
                onClick={() => { if (confirm(`¿Borrar los ${h.cantidad} movimientos importados de «${h.archivo}»?`)) deshacerImportacion(h.lote); }}
              >Deshacer</button>
            </li>
          ))}
          {!historialImportaciones.length && <li className="p-4 text-sm text-ink-2">No hay importaciones.</li>}
        </ul>
        <p className="mt-2 text-xs text-ink-2">Deshacer borra solo los movimientos de esa importación.</p>
      </Hoja>

      <Hoja abierta={panel === 'categorias'} titulo="Categorías" onCerrar={() => setPanel(null)}>
        <div className="mb-3 flex items-center gap-2">
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 text-sm">
            {(['gasto', 'ingreso'] as Tipo[]).map((t) => (
              <button key={t} onClick={() => setTipoCat(t)} className={`rounded-lg py-2 font-medium ${tipoCat === t ? 'bg-surface shadow-sm' : 'text-ink-2'}`}>{t === 'gasto' ? 'Gastos' : 'Ingresos'}</button>
            ))}
          </div>
          <button
            className="chip shrink-0 bg-hero text-white dark:bg-gold dark:text-[#0a1220]"
            onClick={() => setEditCat({ id: uid(), nombre: '', tipo: tipoCat, icono: tipoCat === 'gasto' ? '📦' : '✨', color: COLORES[0], presupuesto: '' })}
          ><Plus size={15} /> Nueva</button>
        </div>
        <ul className="card divide-y divide-line overflow-hidden">
          {cats.map((c) => (
            <li key={c.id}>
              <button onClick={() => setEditCat(c)} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left">
                <span className="grid size-9 place-items-center rounded-lg" style={{ background: `color-mix(in srgb, ${c.color} 16%, transparent)` }}>{c.icono}</span>
                <span className="flex-1 font-medium">{c.nombre}</span>
                {c.presupuesto !== '' && <span className="tabular text-xs text-ink-2">Tope {c.presupuesto}</span>}
                <ChevronRight size={16} className="text-ink-2" />
              </button>
            </li>
          ))}
        </ul>
      </Hoja>

      <EditorCategoria cat={editCat} palabras={editCat ? aprendidas[editCat.id] ?? '' : ''} onCerrar={() => setEditCat(null)} onGuardar={guardarCat} onBorrar={borrarCat}
        existe={!!editCat && datos.categorias.some((x) => x.id === editCat.id)}
        enUso={!!editCat && datos.movimientos.some((m) => m.categoria === editCat.id)} />
    </div>
  );
}

function Interruptor({ activo, etiqueta, onCambio }: { activo: boolean; etiqueta: string; onCambio(): void }) {
  return (
    <button role="switch" aria-checked={activo} aria-label={etiqueta} onClick={(e) => { e.stopPropagation(); onCambio(); }}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${activo ? 'bg-hero dark:bg-gold' : 'bg-surface-2 ring-1 ring-line'}`}>
      <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-all ${activo ? 'left-6' : 'left-1'}`} />
    </button>
  );
}

/** Nombre, moneda y meta: se guarda solo un momento después de escribir. */
function Perfil({ cfg, onGuardar }: { cfg: Config; onGuardar(c: Record<string, string | number>): void }) {
  const [nombre, setNombre] = useState(cfg.nombre);
  const [moneda, setMoneda] = useState(cfg.moneda);
  const [meta, setMeta] = useState(String(cfg.metaAhorro ?? ''));
  const [guardado, setGuardado] = useState(false);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    setGuardado(false);
    const t = setTimeout(() => { onGuardar({ nombre: nombre.trim(), moneda, metaAhorro: Number(meta) || 0 }); setGuardado(true); }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nombre, moneda, meta]);
  return (
    <div className="space-y-4">
      <label className="block text-sm">
        <span className="mb-1 block text-ink-2">Tu nombre</span>
        <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="¿Cómo te llamamos?" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-ink-2">Moneda</span>
        <select className="input" value={moneda} onChange={(e) => setMoneda(e.target.value)}>
          {MONEDAS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}
        </select>
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-ink-2">Meta de ahorro mensual</span>
        <input className="input tabular" inputMode="decimal" value={meta} onChange={(e) => setMeta(e.target.value.replace(/[^\d.]/g, ''))} />
      </label>
      <p className="h-4 text-xs text-ink-2">{guardado ? '✓ Guardado' : 'Los cambios se guardan solos.'}</p>
    </div>
  );
}

/** Pasos para pegar la versión nueva del script sin cambiar la URL. */
function ActualizarScript() {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try { await navigator.clipboard.writeText(codigoScript); setCopiado(true); setTimeout(() => setCopiado(false), 2500); } catch {}
  };
  return (
    <details className="rounded-xl bg-surface-2 px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium">Actualizar el script de tu hoja</summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-ink-2">
        <li><button className="font-semibold text-income underline" onClick={copiar}>{copiado ? 'Código copiado ✓' : 'Copia el código nuevo'}</button>.</li>
        <li>En tu hoja: <b className="text-ink">Extensiones › Apps Script</b>. Borra todo, pega el código y guarda.</li>
        <li><b className="text-ink">Implementar › Administrar implementaciones › ✏️ Editar</b>, en Versión elige <b className="text-ink">Nueva versión</b> e Implementar.</li>
      </ol>
      <p className="mt-2 text-xs text-ink-2">La URL no cambia, así que no hay que tocar nada en la app. La versión 2 guarda las importaciones en bloque.</p>
    </details>
  );
}

function EditorCategoria({ cat, palabras, existe, enUso, onCerrar, onGuardar, onBorrar }: {
  cat: Categoria | null; palabras: string; existe: boolean; enUso: boolean; onCerrar(): void; onGuardar(c: Categoria, palabras: string): void; onBorrar(id: string): void;
}) {
  const [c, setC] = useState<Categoria | null>(cat);
  const [pal, setPal] = useState(palabras);
  useEffect(() => { setC(cat); setPal(palabras); }, [cat, palabras]);
  if (!c) return null;
  const base = Object.entries(PALABRAS_BASE).find(([k]) => normalizar(c.nombre).includes(k))?.[1] ?? [];
  return (
    <Hoja abierta={!!cat} titulo={existe ? 'Editar categoría' : 'Nueva categoría'} onCerrar={onCerrar}>
      <div className="space-y-4">
        <label className="block text-sm">
          <span className="mb-1 block text-ink-2">Nombre</span>
          <input className="input" autoFocus value={c.nombre} onChange={(e) => setC({ ...c, nombre: e.target.value })} maxLength={24} />
        </label>
        <div className="text-sm">
          <span className="mb-1 block text-ink-2">Icono</span>
          <div className="grid grid-cols-10 gap-1">
            {ICONOS.map((i) => (
              <button key={i} onClick={() => setC({ ...c, icono: i })} className={`aspect-square rounded-lg text-lg ${c.icono === i ? 'bg-surface-2 ring-2 ring-ink' : ''}`}>{i}</button>
            ))}
          </div>
        </div>
        <div className="text-sm">
          <span className="mb-1 block text-ink-2">Color</span>
          <div className="flex gap-2">
            {COLORES.map((col) => (
              <button key={col} onClick={() => setC({ ...c, color: col })} aria-label={col}
                className={`size-8 rounded-full ${c.color === col ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : ''}`} style={{ background: col }} />
            ))}
          </div>
        </div>
        {c.tipo === 'gasto' && (
          <label className="block text-sm">
            <span className="mb-1 block text-ink-2">Presupuesto mensual (opcional)</span>
            <input className="input tabular" inputMode="decimal" placeholder="Sin tope" value={c.presupuesto}
              onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ''); setC({ ...c, presupuesto: v === '' ? '' : Number(v) }); }} />
          </label>
        )}
        <label className="block text-sm">
          <span className="mb-1 block text-ink-2">Palabras para el dictado por voz</span>
          <textarea className="input min-h-20" placeholder="Ej.: pasaje, combi, taxi" value={pal} onChange={(e) => setPal(e.target.value)} />
          <span className="mt-1 block text-xs text-ink-2">
            Sepáralas con comas. La app también aprende sola cuando corriges una categoría.
            {base.length > 0 && <> Ya reconoce: {base.slice(0, 8).join(', ')}…</>}
          </span>
        </label>
        <div className="flex gap-2">
          {existe && (
            <button className="btn btn-ghost text-danger" disabled={enUso} title={enUso ? 'Tiene movimientos asociados' : 'Borrar'} onClick={() => onBorrar(c.id)}><Trash2 size={18} /></button>
          )}
          <button className="btn btn-primary flex-1" disabled={!c.nombre.trim()} onClick={() => onGuardar({ ...c, nombre: c.nombre.trim() }, pal)}>Guardar</button>
        </div>
        {existe && enUso && <p className="text-xs text-ink-2">No se puede borrar porque tiene movimientos registrados.</p>}
      </div>
    </Hoja>
  );
}
