import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Eye, EyeOff, Lightbulb, Target } from 'lucide-react';
import { Movimiento } from '../api/types';
import { FilaMovimiento } from '../components/FilaMovimiento';
import { SelectorMes } from '../components/SelectorMes';
import { dinero, dineroOculto, mesActual, moverMes } from '../lib/format';
import { delMes, porCategoria, totales } from '../lib/stats';
import { useFinanzas } from '../lib/store';

interface Props { mes: string; setMes(m: string): void; onEditar(m: Movimiento): void; verTodos(): void }

export function Resumen({ mes, setMes, onEditar, verTodos }: Props) {
  const { datos } = useFinanzas();
  const [revelar, setRevelar] = useState(false);
  const [todas, setTodas] = useState(false);
  if (!datos) return null;
  const { config, categorias, movimientos } = datos;
  const moneda = config.moneda;
  const movsMes = delMes(movimientos, mes);
  const t = totales(movsMes);
  const tPrev = totales(delMes(movimientos, moverMes(mes, -1)));
  const cambioGasto = tPrev.gastos ? (t.gastos - tPrev.gastos) / tPrev.gastos : null;
  const gastosCat = porCategoria(movsMes, categorias, 'gasto');
  const meta = Number(config.metaAhorro) || 0;
  const avance = meta ? Math.max(0, Math.min(1, t.balance / meta)) : 0;
  const ultimos = [...movsMes].sort((a, b) => (b.fecha + b.creado).localeCompare(a.fecha + a.creado)).slice(0, 4);
  const catDe = (id: string) => categorias.find((c) => c.id === id);
  // Modo privado: balance, ingresos y gastos se ven como «S/ ***» hasta tocar el ojo
  const oculto = config.ocultarBalance === 'si' && !revelar;
  const ver = (n: number) => (oculto ? dineroOculto(moneda) : dinero(n, moneda));

  const tope = (c: { presupuesto: number | '' }) => (typeof c.presupuesto === 'number' && c.presupuesto > 0 ? c.presupuesto : null);
  const conTope = gastosCat.filter((c) => tope(c) !== null);
  const quedan = conTope.reduce((a, c) => a + Math.max(0, tope(c)! - c.monto), 0);
  const peor = [...conTope].sort((a, b) => b.monto / tope(b)! - a.monto / tope(a)!)[0];
  const usoPeor = peor ? peor.monto / tope(peor)! : 0;
  const diasTranscurridos = mes === mesActual() ? new Date().getDate() : new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate();
  const porDia = t.gastos / Math.max(1, diasTranscurridos);
  const visibles = todas ? gastosCat : gastosCat.slice(0, 3);

  return (
    <div className="space-y-4">
      {/* Tarjeta principal: balance, ingresos, gastos y meta de ahorro */}
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-hero to-hero-2 p-5 text-white shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm text-white/70">{config.nombre ? `Hola, ${config.nombre}` : 'Tu resumen'}</p>
          <SelectorMes mes={mes} onCambio={setMes} claro />
        </div>
        <p className="text-xs font-medium uppercase tracking-wider text-gold">Balance del mes</p>
        {config.ocultarBalance === 'si' ? (
          <button onClick={() => setRevelar(!revelar)} className="mt-1 flex items-center gap-3 text-left" aria-label={revelar ? 'Ocultar montos' : 'Mostrar montos'}>
            <span className="tabular text-4xl font-bold tracking-tight">{ver(t.balance)}</span>
            {revelar ? <EyeOff size={20} className="text-white/60" /> : <Eye size={20} className="text-white/60" />}
          </button>
        ) : (
          <p className="tabular mt-1 text-4xl font-bold tracking-tight">{dinero(t.balance, moneda)}</p>
        )}
        <div className="tabular mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <span className="flex items-center gap-1 text-white/85"><ArrowUpRight size={15} /> Ingresos <b className="text-white">{ver(t.ingresos)}</b></span>
          <span className="flex items-center gap-1 text-white/85"><ArrowDownRight size={15} /> Gastos <b className="text-white">{ver(t.gastos)}</b>
            {cambioGasto !== null && <span className="text-xs text-white/60">{cambioGasto > 0 ? '▲' : '▼'}{Math.abs(cambioGasto * 100).toFixed(0)}%</span>}
          </span>
        </div>
        {meta > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-xs text-white/80">
              <span className="flex items-center gap-1.5"><Target size={14} className="text-gold" /> Meta de ahorro</span>
              <span className="tabular"><b className="text-white">{Math.round(avance * 100)}%</b>{t.balance >= meta ? ' · ¡cumplida!' : ` · ${ver(Math.max(t.balance, 0))} de ${dinero(meta, moneda)}`}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${avance * 100}%` }} />
            </div>
          </div>
        )}
      </section>

      {/* Una línea para saber cómo vas */}
      {t.gastos > 0 && (
        <section className="card flex items-start gap-3 p-3.5 text-sm">
          <Lightbulb size={20} className="mt-0.5 shrink-0 text-gold-ink" />
          <p className="leading-snug">
            {conTope.length > 0 ? (
              <>
                <b>Te quedan {ver(quedan)}</b> en las categorías con presupuesto.
                {usoPeor >= 0.8 && <span className="block text-ink-2">{peor.nombre} {usoPeor > 1 ? 'se pasó del tope' : `va al ${Math.round(usoPeor * 100)}%`}: cuida este mes.</span>}
              </>
            ) : (
              <>
                <b>Gastas {ver(porDia)} al día</b> en promedio este mes.
                <span className="block text-ink-2">Ponle tope a una categoría en Ajustes para ver cuánto te queda.</span>
              </>
            )}
          </p>
        </section>
      )}

      {/* Gastos por categoría */}
      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h3 className="text-[15px] font-bold">Gastos por categoría</h3>
          {t.gastos > 0 && <span className="tabular text-xs text-ink-2">Total {ver(t.gastos)}</span>}
        </div>
        <div className="card p-4">
          {!gastosCat.length && <p className="text-sm text-ink-2">Aún no hay gastos este mes. Toca + para registrar el primero.</p>}
          {gastosCat.length > 0 && (
            <div className="mb-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden>
              {gastosCat.map((c) => <i key={c.id} style={{ width: `${c.pct * 100}%`, background: c.color }} />)}
            </div>
          )}
          <ul className="space-y-3">
            {visibles.map((c) => {
              const tp = tope(c);
              const uso = tp ? c.monto / tp : 0;
              const estado = tp ? (uso > 1 ? ['Excedido', 'bg-danger/15 text-danger'] : uso >= 0.8 ? [`${Math.round(uso * 100)}%`, 'bg-danger/10 text-danger'] : [`${Math.round(uso * 100)}%`, 'bg-ok/15 text-ok']) : ['sin tope', 'bg-surface-2 text-ink-2'];
              return (
                <li key={c.id} className="flex items-center gap-2.5 text-sm">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg" style={{ background: `color-mix(in srgb, ${c.color} 16%, transparent)` }}>{c.icono}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{c.nombre}</span>
                  <span className="tabular font-semibold">{dinero(c.monto, moneda)}</span>
                  <span className={`chip w-16 justify-center !px-2 !py-0.5 !text-[11px] ${estado[1]}`}>{estado[0]}</span>
                </li>
              );
            })}
          </ul>
          {gastosCat.length > 3 && (
            <button onClick={() => setTodas(!todas)} className="mt-3 w-full text-center text-sm font-semibold text-income">
              {todas ? 'Ver menos ‹' : `Ver las ${gastosCat.length} categorías ›`}
            </button>
          )}
        </div>
      </section>

      {/* Últimos movimientos */}
      <section>
        <div className="mb-2 flex items-center justify-between px-1">
          <h3 className="text-[15px] font-bold">Últimos movimientos</h3>
          <button onClick={verTodos} className="text-sm font-semibold text-income">Ver todos</button>
        </div>
        <div className="card overflow-hidden">
          {!ultimos.length && <p className="p-4 text-sm text-ink-2">Sin movimientos este mes. Toca + para agregar.</p>}
          <div className="divide-y divide-line">
            {ultimos.map((m) => <FilaMovimiento key={m.id} m={m} cat={catDe(m.categoria)} moneda={moneda} onClick={() => onEditar(m)} />)}
          </div>
        </div>
      </section>
    </div>
  );
}
