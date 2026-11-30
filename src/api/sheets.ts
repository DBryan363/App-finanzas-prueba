import { Almacen, Categoria, Config, Datos, Movimiento, normalizar } from './types';

/** Conecta con el Apps Script del usuario (su propia hoja de Google Sheets). */
export class AlmacenSheets implements Almacen {
  modo = 'sheets' as const;
  constructor(private url: string) {}

  private async get(accion: string) {
    const r = await fetch(`${this.url}?accion=${accion}`, { redirect: 'follow' });
    return this.leer(r);
  }

  private async post(body: object) {
    // text/plain evita la "preflight" CORS, que Apps Script no soporta
    const r = await fetch(this.url, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    });
    return this.leer(r);
  }

  private async leer(r: Response) {
    const texto = await r.text();
    let json: any;
    try {
      json = JSON.parse(texto);
    } catch {
      throw new Error('La URL no respondió como el script de Mis Finanzas. Revisa que termine en /exec y que el acceso sea "Cualquier usuario".');
    }
    if (json.ok === false) throw new Error(json.error || 'Error en el script');
    return json;
  }

  /** Comprueba la URL y, si la hoja aún no tiene formato, se lo da. */
  async conectar(): Promise<Datos> {
    const d = await this.get('datos');
    return normalizar(d.listo ? d : await this.post({ accion: 'setup' }));
  }

  async cargar() {
    const d = await this.get('datos');
    if (!d.listo) return normalizar(await this.post({ accion: 'setup' }));
    return normalizar(d);
  }
  async agregar(mov: Movimiento) { await this.post({ accion: 'agregar', mov }); }
  async editar(mov: Movimiento) { await this.post({ accion: 'editar', mov }); }
  async borrar(id: string) { await this.post({ accion: 'borrar', id }); }

  /** true si el script pegado es anterior a la versión 2 (sin acciones en bloque): se envía de uno en uno. */
  scriptAntiguo = false;
  private async enBloque(body: object, unoPorUno: () => Promise<void>) {
    if (!this.scriptAntiguo) {
      try { await this.post(body); return; }
      catch (e: any) { if (!/no válida/i.test(e?.message ?? '')) throw e; this.scriptAntiguo = true; }
    }
    await unoPorUno();
  }
  async agregarVarios(movs: Movimiento[], alAvanzar?: (n: number) => void) {
    await this.enBloque({ accion: 'agregarVarios', movs }, async () => {
      for (let i = 0; i < movs.length; i++) { await this.agregar(movs[i]); alAvanzar?.(i + 1); }
    });
    alAvanzar?.(movs.length);
  }
  async borrarVarios(ids: string[]) {
    await this.enBloque({ accion: 'borrarVarios', ids }, async () => { for (const id of ids) await this.borrar(id); });
  }
  async guardarCategorias(categorias: Categoria[]) { await this.post({ accion: 'guardarCategorias', categorias }); }
  async guardarConfig(config: Config) { await this.post({ accion: 'guardarConfig', config }); }
}
