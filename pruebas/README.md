# Pruebas manuales (Playwright)

Scripts de verificación que se usaron en el desarrollo. No son parte del build ni de CI; sirven para repetir las comprobaciones en web.

**Uso:** `npm run dev -- --port 5199` en una terminal y, en otra, `NODE_PATH=$(npm root -g) node pruebas/<script>.cjs <carpeta-de-capturas>` (Playwright viene preinstalado en el entorno de Claude Code; en local: `npm i -D playwright`).

| Script | Qué comprueba |
|---|---|
| `importar-e2e.cjs` | Importar desde Excel con una hoja falsa: corte en el bloque 2 y reintento sin duplicados, categoría «Pendiente», deshacer, script antiguo (uno a uno) y reanudar al reabrir. Usa `gastos-ejemplo.xlsx`. Apunta a `localhost:5199`. |
| `script-bloque-sim.cjs` | Simula `agregarVarios` / `borrarVarios` de `apps-script/Code.gs` sobre una hoja falsa (saltos de id, borrado por tramos). Solo Node. |
| `rediseno-e2e.cjs` | Recorre Conectar (3 pasos), Resumen, Movimientos, Nuevo movimiento (guardar + Deshacer) y Ajustes (autoguardado del perfil). |
| `multi-y-deslizar-e2e.cjs` | Varios movimientos a la vez, color del botón por tipo y deslizar para borrar (táctil) con Deshacer. |

No se puede probar aquí: dispositivo real (selector de archivos, huella, widget) ni github.io.
