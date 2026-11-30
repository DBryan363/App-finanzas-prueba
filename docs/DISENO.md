# Diseño UX/UI — decisiones

Revisión de nov 2026 (APK v0.1.9). Comparativa visual: `docs/diseno/propuesta-rediseno.png` («Hoy» = capturas reales previas; «Propuesta» = maqueta, que se implementó). Fuente de la maqueta: `docs/diseno/maqueta.html`.

## Problemas detectados y qué se hizo
| Pantalla | Problema | Decisión |
|---|---|---|
| Resumen | ~5 pantallas de scroll; gráfico de 6 meses con escala a S/ 6 K → barras diminutas; meta de ahorro ocupaba una tarjeta para una barra | Meta dentro de la tarjeta principal; consejo de una línea; barra apilada de categorías (top 3 + «Ver las N»); tendencia pasa a Movimientos (plegable) |
| Nuevo movimiento | «0.00» casi invisible (parecía desactivado); fecha nativa = varios toques; 7 categorías iguales; botón gris sin explicar | Monto grande con color del tipo; 4 categorías por uso reciente; atajos Hoy/Ayer; pista de presupuesto; botón «Guardar gasto · S/ X» o «Ingresa el monto» |
| Ajustes | Una página de formularios de ~3,5 pantallas; botón «Guardar preferencias» | Menú agrupado (Privacidad · Tu dinero · Conexión) con paneles `Hoja`; guardado automático (Perfil con retardo de 700 ms) |
| Movimientos | Dos tarjetas de totales; sin atajos | Totales en una línea; mes fijo (sticky); deslizar a la izquierda borra + Deshacer; estados vacíos |
| Conectar | Una sola pantalla larga de texto | Asistente de 3 pasos con barra de progreso |
| General | Contraste del texto secundario justo; toques pequeños | `--ink-2` más oscuro (#4b556a); selector de mes con áreas de ~40 px; vibración corta al guardar |

## Reglas que se mantienen
- Paleta: navy + dorado; ingreso azul / gasto cobre (no verde/rojo, por daltonismo). Los estados (85 %, «Excedido») llevan texto además de color.
- `dark:` de Tailwind responde a `data-theme` (`@custom-variant` en `index.css`), no al modo del sistema.
- Con «Ocultar balance» activo, la pista «Te quedan S/ X» también se oculta (se podría deducir el gasto).
- Cualquier cambio de guardado pasa por `avisar(texto, deshacer?)` del store (snackbar «… · Deshacer», 5 s).

## Lógica nueva a validar con datos reales
- «Usadas recientemente»: las 4 categorías más repetidas en los últimos 120 movimientos del tipo (si hay ≤5 categorías se muestran todas).
- Consejo del Resumen: suma de (tope − gastado) de las categorías con presupuesto del mes; alerta si alguna va ≥80 %; sin topes muestra el gasto diario promedio.

## Ideas no hechas
- Estados vacíos con ilustración; asistente de primer uso más guiado; Google Sign-In (requiere Cloud Console).
