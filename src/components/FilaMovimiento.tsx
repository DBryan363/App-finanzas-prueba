import { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Categoria, Movimiento } from '../api/types';
import { dinero } from '../lib/format';

interface Props { m: Movimiento; cat?: Categoria; moneda: string; onClick?(): void; /** Si se da, la fila se puede deslizar a la izquierda para borrarla. */ onBorrar?(): void }

const UMBRAL = 90;

export function FilaMovimiento({ m, cat, moneda, onClick, onBorrar }: Props) {
  const ingreso = m.tipo === 'ingreso';
  const [dx, setDx] = useState(0);
  const toque = useRef<{ x: number; y: number; activo: boolean } | null>(null);

  const alTocar = (e: React.TouchEvent) => { toque.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, activo: false }; };
  const alMover = (e: React.TouchEvent) => {
    const t = toque.current;
    if (!t || !onBorrar) return;
    const mx = e.touches[0].clientX - t.x;
    const my = e.touches[0].clientY - t.y;
    if (!t.activo && Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.5) t.activo = true;
    if (t.activo) setDx(Math.max(-140, Math.min(0, mx)));
  };
  const alSoltar = () => {
    const t = toque.current;
    toque.current = null;
    if (t?.activo && dx <= -UMBRAL) onBorrar?.();
    setDx(0);
  };

  const contenido = (
    <button
      onClick={() => { if (!dx) onClick?.(); }}
      className="relative flex w-full items-center gap-3 bg-surface px-4 py-3 text-left transition-transform hover:bg-surface-2"
      style={{ transform: `translateX(${dx}px)`, transitionDuration: toque.current?.activo ? '0ms' : '180ms' }}
      onTouchStart={alTocar} onTouchMove={alMover} onTouchEnd={alSoltar} onTouchCancel={alSoltar}
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-xl text-lg" style={{ background: `color-mix(in srgb, ${cat?.color ?? '#5B6B8C'} 16%, transparent)` }}>
        {cat?.icono ?? '•'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{m.nota || cat?.nombre || 'Movimiento'}</span>
        <span className="block truncate text-xs text-ink-2">{cat?.nombre ?? 'Sin categoría'}</span>
      </span>
      <span className={`tabular shrink-0 font-semibold ${ingreso ? 'text-income' : 'text-ink'}`}>
        {ingreso ? '+' : '−'} {dinero(m.monto, moneda)}
      </span>
    </button>
  );
  if (!onBorrar) return contenido;
  return (
    <div className="relative overflow-hidden bg-danger">
      <span className="absolute inset-y-0 right-0 flex w-24 items-center justify-center text-white" aria-hidden><Trash2 size={20} /></span>
      {contenido}
    </div>
  );
}
