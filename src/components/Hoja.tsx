import { ReactNode, useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/** Paneles abiertos, el último encima. El botón «atrás» de Android cierra el de arriba. */
const abiertas: { current: () => void }[] = [];
export function cerrarHojaAbierta() {
  const h = abiertas[abiertas.length - 1];
  if (!h) return false;
  h.current();
  return true;
}

/** Panel que sube desde abajo (estilo app móvil). */
export function Hoja({ abierta, titulo, onCerrar, children }: { abierta: boolean; titulo: string; onCerrar(): void; children: ReactNode }) {
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  useEffect(() => {
    if (!abierta) return;
    abiertas.push(cerrar);
    return () => { abiertas.splice(abiertas.indexOf(cerrar), 1); };
  }, [abierta]);
  useEffect(() => {
    if (!abierta) return;
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', f);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', f); document.body.style.overflow = ''; };
  }, [abierta, onCerrar]);
  if (!abierta) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="absolute inset-0 bg-black/45" onClick={onCerrar} />
      <div className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-surface p-5 pb-safe shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <button onClick={onCerrar} className="rounded-full p-2 text-ink-2 hover:bg-surface-2" aria-label="Cerrar"><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
