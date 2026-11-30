import { useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { Movimiento } from '../api/types';
import { FilaMovimiento } from '../components/FilaMovimiento';
import { GraficoTendencia } from '../components/GraficoTendencia';
import { SelectorMes } from '../components/SelectorMes';
import { dinero, fechaLegible } from '../lib/format';
import { delMes, tendencia, totales } from '../lib/stats';
import { useFinanzas } from '../lib/store';

type Filtro = 'todos' | 'ingreso' | 'gasto';

interface Props {
  mes: string;
  setMes(m: string): void;
  onEditar(m: Movimiento): void;
  /** Mostrar solo esta categoría, de todos los meses. */
  soloCategoria?: string | null;
  onQuitarCategoria?(): void;
}

export function Movimientos({ mes, setMes, onEditar, soloCategoria, onQuitarCategoria }: Props) {
  const { datos, borrarMovimiento, guardarMovimiento, avisar } = useFinanzas();
  const [verTendencia, setVerTendencia] = useState(false);
  const [sabeDeslizar, setSabeDeslizar] = useState(() => { try { return !!localStorage.getItem('finanzas.deslizar'); } catch { return false; } });
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [busca, setBusca] = useState('');
  if (!datos) return null;
  const { categorias, config } = datos;
  const catDe = (id: string) => categorias.find((c) => c.id === id);
  const q = busca.trim().toLowerCase();
  const cat = soloCategoria ? catDe(soloCategoria) : undefined;

  const lista = (cat ? datos.movimientos.filter((m) => m.categoria === cat.id) : delMes(datos.movimientos, mes))
    .filter((m) => filtro === 'todos' || m.tipo === filtro)
    .filter((m) => !q || m.nota.toLowerCase().includes(q) || (catDe(m.categoria)?.nombre ?? '').toLowerCase().includes(q))
    .sort((a, b) => (b.fecha + b.creado).localeCompare(a.fecha + a.creado));

  const grupos = new Map<string, Movimiento[]>();
  lista.forEach((m) => grupos.set(m.fecha, [...(grupos.get(m.fecha) ?? []), m]));
  const t = totales(lista);

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-20 -mx-4 flex items-center justify-between bg-bg/95 px-4 py-2 backdrop-blur">
        <h1 className="text-xl font-bold">Movimientos</h1>
        {!cat && <SelectorMes mes={mes} onCambio={setMes} />}
      </div>

      {cat && (
        <div className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm">
          <span>{cat.icono}</span>
          <span className="flex-1"><b>{cat.nombre}</b> <span className="text-ink-2">· todos los meses · {lista.length}</span></span>
          <button onClick={onQuitarCategoria} className="rounded-full p-1 text-ink-2" aria-label="Quitar filtro de categoría"><X size={16} /></button>
        </div>
      )}

      <div className="relative">
        <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2" />
        <input className="input pl-10" placeholder="Buscar por nota o categoría" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      <div className="flex gap-2">
        {(['todos', 'ingreso', 'gasto'] as Filtro[]).map((f) => (
          <button
            key={f}
            onClick={() => setFiltro(f)}
            className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${filtro === f ? 'border-hero bg-hero text-white' : 'border-line text-ink-2'}`}
          >
            {f === 'todos' ? 'Todos' : f === 'ingreso' ? 'Ingresos' : 'Gastos'}
          </button>
        ))}
      </div>

      <div className="tabular card flex items-center justify-around px-4 py-2.5 text-sm" aria-label="Totales">
        <span className="font-semibold text-income">+ {dinero(t.ingresos, config.moneda)}</span>
        <span className="h-4 w-px bg-line" />
        <span className="font-semibold">− {dinero(t.gastos, config.moneda)}</span>
      </div>

      {!cat && (
        <section className="card overflow-hidden">
          <button onClick={() => setVerTendencia(!verTendencia)} className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold" aria-expanded={verTendencia}>
            Tendencia de los últimos 6 meses
            <ChevronDown size={18} className={`text-ink-2 transition ${verTendencia ? 'rotate-180' : ''}`} />
          </button>
          {verTendencia && <div className="px-4 pb-4"><GraficoTendencia datos={tendencia(datos.movimientos, mes)} moneda={config.moneda} /></div>}
        </section>
      )}

      {!lista.length && (
        <div className="card p-8 text-center">
          <p className="text-3xl">🧾</p>
          <p className="mt-2 font-semibold">{q || filtro !== 'todos' ? 'Nada coincide con tu búsqueda' : 'Aún no hay movimientos'}</p>
          <p className="mt-1 text-sm text-ink-2">{q || filtro !== 'todos' ? 'Prueba con otro filtro o palabra.' : 'Toca + para registrar el primero.'}</p>
        </div>
      )}

      {lista.length > 0 && !sabeDeslizar && <p className="-mb-2 text-center text-[11px] text-ink-2">Desliza un movimiento a la izquierda para borrarlo</p>}

      {[...grupos.entries()].map(([fecha, movs]) => {
        const dia = totales(movs);
        return (
          <section key={fecha} className="card overflow-hidden">
            <div className="flex justify-between border-b border-line bg-surface-2/60 px-4 py-2 text-xs font-medium text-ink-2">
              <span>{fechaLegible(fecha)}</span>
              <span className="tabular">{dinero(dia.balance, config.moneda)}</span>
            </div>
            <div className="divide-y divide-line">
              {movs.map((m) => <FilaMovimiento key={m.id} m={m} cat={catDe(m.categoria)} moneda={config.moneda} onClick={() => onEditar(m)}
                onBorrar={() => { try { localStorage.setItem('finanzas.deslizar', '1'); } catch {} setSabeDeslizar(true); borrarMovimiento(m.id); avisar('Movimiento borrado', () => guardarMovimiento(m, true)); }} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}
