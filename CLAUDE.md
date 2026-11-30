# Mis Finanzas — guía para Claude

App personal de finanzas (ingresos/gastos en Google Sheets, moneda base PEN). Cada usuario pega la URL `/exec` de su propio Apps Script; no hay backend propio ni Google Cloud.

## Reglas de trabajo
- Responder al usuario en español.
- Rama de desarrollo: `ccr-3b236b79-2lityj`. No hacer PR salvo que se pida.
- **Nunca** commitear keystores, secretos ni credenciales (repo público). Firma vía Secrets `FINANZAS_KEYSTORE_BASE64` / `FINANZAS_KEYSTORE_PASSWORD` (alias `finanzas`); sin ellos el workflow genera clave temporal (hay que desinstalar antes de actualizar).
- El APK se construye solo bajo pedido (workflow manual `apk.yml`). Pages se despliega solo en cada push.
- No verificable aquí: github.io (proxy) ni dispositivo real/emulador. Probar con Playwright en web.

## Stack
React 18 + Vite 6 + TypeScript 5 + Tailwind v4 + Recharts + lucide-react + fflate (descomprimir .xlsx). Vite `base: './'`. Capacitor 8 (`pe.misfinanzas.app`) con plugins `@capacitor/app`, `@capacitor-community/speech-recognition`, `@aparajita/capacitor-biometric-auth` (huella, con PIN de respaldo) y `@capacitor/privacy-screen`.
Versiones fijadas (plugin-react@4, vite@6, typescript@5) por conflicto de peer deps.

## Mapa del código
- `apps-script/Code.gs` — backend que el usuario pega en su hoja (hojas Movimientos, Categorias, Config; acciones setup/agregar/editar/borrar/guardarCategorias/guardarConfig; v2 añade agregarVarios/borrarVarios para importar en bloque, con salto de id repetidos). Cambiarlo obliga a cada usuario a re-desplegar: preferir guardar cosas nuevas en Config.
- `src/api/` — `types.ts` (interfaz `Almacen`), `sheets.ts` (POST `text/plain` para evitar preflight CORS), `demo.ts` (localStorage).
- `src/lib/` — `store.tsx` (estado, actualizaciones optimistas con setState funcional), `interpretar.ts` (parser NLP local de frases de voz; palabras aprendidas en Config clave `palabras`), `voz.ts` (nativo vs Web Speech), `nativo.ts` (widget, deep links, botón atrás, pausa/vuelta), `seguridad.ts` (bloqueo con huella; prefs por celular en localStorage `finanzas.seguridad`; `VITE_PROBAR_SEGURIDAD=1` lo simula en web), `excel.ts` (lee .xlsx con fflate+DOMParser y .csv), `importar.ts` (columnas, fechas, montos, emparejado de categorías → «Pendiente»), `format.ts`, `stats.ts`.
- `src/components/` — `FormMovimiento` (varios movimientos a la vez), `Bloqueo` y `AjustesSeguridad` (huella), `Importar` (asistente de importación desde Excel: tipo y archivo → categorías → revisión → avance/corte/final), `Hoja` (panel deslizable; pila de paneles abiertos para el botón atrás).
- `src/pages/` (Resumen, Movimientos —admite `soloCategoria` para ver una categoría de todos los meses—, Ajustes, Conectar), `src/App.tsx`, `src/index.css`.
- `public/plantilla.xlsx` — plantilla de importación (columnas Fecha, Categoría, Monto, Descripción opcional).
- `android/…/pe/misfinanzas/app/` — `MainActivity`, `WidgetPlugin` (`FinanzasWidget`), `FinanzasWidget` (AppWidget 4x1). Layout en `res/layout/widget_finanzas.xml`.
- `docs/` — `ARQUITECTURA.md` (detalle técnico) y `DISENO.md` (decisiones UX/UI; mockups en `docs/diseno/`). `pruebas/` — scripts Playwright de verificación (ver su README).
- `.github/workflows/` — `pages.yml`, `apk.yml` (release prerelease `apk-v0.1.N`).

## Diseño
- Rediseño UX (nov 2026): Resumen = tarjeta principal con meta de ahorro + consejo («Te quedan S/ X» o gasto diario) + barra apilada de categorías (top 3, «Ver las N»); la tendencia de 6 meses vive plegada en Movimientos. Nuevo movimiento = monto grande del color del tipo, 4 categorías recientes (por uso), atajos Hoy/Ayer, pista de presupuesto y botón «Guardar gasto · S/ X». Ajustes = menú agrupado (Privacidad · Tu dinero · Conexión) con paneles `Hoja` y guardado automático (sin botón Guardar). Movimientos: deslizar una fila a la izquierda borra. `aviso`/`avisar(texto, deshacer?)` del store muestra el snackbar «… · Deshacer». Conectar = asistente de 3 pasos.
- `dark:` de Tailwind sigue `data-theme` (`@custom-variant` en index.css), no el modo del sistema.
- Paleta corporativa: navy `#0B1F3A`/`#17345e`, dorado `#C9A55A`. Ingreso azul `#1F6FB2` (oscuro `#4A90D9`), gasto cobre `#C8742B` (oscuro `#C97F3A`). Verde/rojo descartados (daltonismo).
- Modo oscuro por `data-theme` en `<html>` con variables CSS.
- Clases `.card`, `.input`, `.btn*` van dentro de `@layer components` (si no, pisan utilidades de Tailwind).

## Importar desde Excel
- Se elige Gastos o Ingresos y se adjunta .xlsx/.csv. Categoría: igual → palabra conocida → parecida (≥60 %) → «Pendiente» (única categoría que se crea: `pend-gasto`/`pend-ingreso`).
- Ids `imp-<lote>-<fila>`: reintentar no duplica y «Deshacer» borra por prefijo. La importación en curso se guarda en `localStorage` (`finanzas.importacion`) y el historial en `finanzas.importaciones`.
- Detalle en `docs/ARQUITECTURA.md` §6.5.

## Deep links del widget
`misfinanzas://inicio`, `misfinanzas://voz`, `misfinanzas://nuevo/gasto`, `misfinanzas://nuevo/ingreso`.

## Preferencias del usuario
- Pide ver maquetas/ejemplos antes de desarrollar y aprueba por bloques; el APK solo cuando lo pide.
- Prefiere pocas categorías (no crear nuevas al importar) y flujos reintentables sin duplicar.
- Quiere ahorrar uso del plan (suscripción mensual): evitar trabajo innecesario.

## Comandos
- `npm ci && npm run dev` / `npm run build`
- Android: `npm run build && npx cap sync android && cd android && ./gradlew assembleRelease` (Java 21)

## Pendientes / ideas
- Fijar clave de firma en Secrets para poder actualizar sin desinstalar.
- Alternativa futura: Google Sign-In (requiere Cloud Console).
- Plantilla de hoja con el script ya incluido.
- Rediseño UX en el APK v0.1.9 (release `apk-v0.1.9`): falta feedback del celular (Resumen, Nuevo movimiento, Ajustes, deslizar para borrar; validar «Te quedan S/ X» y categorías recientes con datos reales). Ver `docs/DISENO.md`.
- Feedback pendiente sobre el APK v0.1.8 (sigue vigente): selector de archivos del celular, huella al volver del selector, importación real; y lo anterior (dictado nativo, micro del widget, bloqueo con huella).
- Importar desde Excel: el usuario debe actualizar su Apps Script a la v2 para el guardado en bloque (sin ella funciona, de uno en uno).
