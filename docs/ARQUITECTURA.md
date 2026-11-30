# Arquitectura de Mis Finanzas

Documento técnico de cómo está construida la app: qué piezas hay, cómo se comunican, dónde se guardan los datos y cómo se publica. Está escrito a partir del código del repositorio; si algo cambia en el código, este documento debe actualizarse.

---

## 1. Visión general

Mis Finanzas es una app personal de ingresos y gastos. Tiene una particularidad: **no tiene servidor propio ni base de datos centralizada**. Cada usuario guarda sus datos en **su propia hoja de Google Sheets**, y la comunicación con esa hoja la hace un pequeño script de Google Apps Script que el propio usuario instala.

```mermaid
flowchart LR
    subgraph Dispositivo["Celular o navegador del usuario"]
        APP["App React<br/>(web o APK Capacitor)"]
        WID["Widget de Android<br/>(4x1)"]
        LS[("localStorage<br/>caché y conexión")]
        APP -- "SharedPreferences<br/>(vía WidgetPlugin)" --> WID
        APP <--> LS
    end

    subgraph Google["Cuenta de Google del usuario"]
        AS["Apps Script<br/>(Aplicación web /exec)"]
        SH[("Google Sheets<br/>Movimientos · Categorias · Config")]
        AS <--> SH
    end

    APP -- "HTTPS GET / POST (JSON)" --> AS
```

Piezas principales:

| Pieza | Dónde está | Qué hace |
|---|---|---|
| App web | `src/` | Interfaz React. Se sirve desde GitHub Pages y también es el contenido del APK. |
| Envoltorio nativo | `android/`, `capacitor.config.ts` | Capacitor 8 empaqueta la web en un APK y aporta acceso a plugins nativos. |
| Widget | `android/…/FinanzasWidget.java`, `res/layout/widget_finanzas.xml` | Muestra el balance del mes en la pantalla de inicio. |
| Backend | `apps-script/Code.gs` | Lo pega cada usuario en su hoja. Expone una API JSON sobre la hoja. |
| Datos | Google Sheets del usuario | Fuente de verdad. |
| Caché | `localStorage` del dispositivo | Copia local para abrir al instante y para el modo demo. |

**Decisiones de diseño que explican casi todo lo demás:**

1. **Privacidad por diseño.** Los datos viven en la cuenta de Google de cada persona. El desarrollador no ve ningún dato.
2. **Sin costo de infraestructura.** Todo corre en servicios gratuitos: GitHub Pages, Apps Script y Google Sheets.
3. **Sin autenticación propia.** La URL `/exec` del script funciona como contraseña. Quien la tenga puede leer y escribir la hoja.
4. **La interpretación de frases es local y sin IA.** Convertir la voz en texto lo hace el reconocedor de voz del sistema (que puede usar servicios de Google). Entender la frase (monto, fecha, categoría) lo hacen reglas programadas en el propio código, sin ningún modelo de lenguaje.

---

## 2. Estructura del repositorio

```
App-finanzas-prueba/
├── CLAUDE.md                  Guía de trabajo y contexto del proyecto
├── README.md                  Guía de uso y desarrollo
├── docs/ARQUITECTURA.md       Este documento
├── apps-script/Code.gs        Backend que se pega en la hoja del usuario
├── src/                       App web (React + TypeScript)
│   ├── main.tsx               Punto de entrada; monta el proveedor de estado
│   ├── App.tsx                Shell: navegación, tema, widget, formulario
│   ├── index.css              Tokens de diseño y utilidades Tailwind
│   ├── api/
│   │   ├── types.ts           Modelo de datos e interfaz Almacen
│   │   ├── sheets.ts          Implementación contra Apps Script
│   │   └── demo.ts            Implementación en localStorage (modo demo)
│   ├── lib/
│   │   ├── store.tsx          Estado global y escrituras optimistas
│   │   ├── stats.ts           Totales, tendencia y agrupación por categoría
│   │   ├── interpretar.ts     Parser de frases dictadas
│   │   ├── voz.ts             Dictado: nativo (APK) o Web Speech (navegador)
│   │   ├── nativo.ts          Widget, deep links y botón atrás de Android
│   │   └── format.ts          Fechas, meses, moneda y utilidades
│   ├── pages/                 Resumen, Movimientos, Ajustes, Conectar
│   └── components/            Formulario, filas, gráfico, selector de mes, hoja
├── android/                   Proyecto nativo generado por Capacitor
│   └── app/src/main/java/pe/misfinanzas/app/
│       ├── MainActivity.java  Arranca Capacitor y registra WidgetPlugin
│       ├── WidgetPlugin.java  Puente JS → Android para actualizar el widget
│       └── FinanzasWidget.java Proveedor del AppWidget
└── .github/workflows/
    ├── pages.yml              Despliega la web en GitHub Pages (en cada push)
    └── apk.yml                Compila el APK firmado (manual)
```

---

## 3. Capa de datos

### 3.1 Modelo de dominio (`src/api/types.ts`)

```ts
type Tipo = 'ingreso' | 'gasto';

interface Movimiento {
  id: string;         // uid() en el cliente: base36 de la fecha + azar
  fecha: string;      // "AAAA-MM-DD"
  tipo: Tipo;
  categoria: string;  // id de Categoria
  monto: number;
  nota: string;
  creado: string;     // ISO 8601, marca de creación
}

interface Categoria {
  id: string;
  nombre: string;
  tipo: Tipo;
  icono: string;      // emoji
  color: string;      // hex
  presupuesto: number | '';  // tope mensual opcional
}

interface Config {
  nombre: string;
  moneda: string;     // p. ej. "PEN"
  metaAhorro: number;
  tema: 'sistema' | 'claro' | 'oscuro';
  [clave: string]: string | number;  // claves adicionales (ver 3.4)
}

interface Datos { movimientos; categorias; config; urlHoja?; nombreHoja? }
```

### 3.2 Hojas de Google Sheets

El script crea tres pestañas con cabecera en la primera fila (`preparar()` en `Code.gs`):

| Hoja | Columnas | Notas |
|---|---|---|
| `Movimientos` | `id`, `fecha`, `tipo`, `categoria`, `monto`, `nota`, `creado` | La columna `fecha` tiene formato de texto para evitar que Sheets la convierta en fecha y cambie la zona horaria. |
| `Categorias` | `id`, `nombre`, `tipo`, `icono`, `color`, `presupuesto` | Se crea con 10 categorías de ejemplo (3 de ingreso, 7 de gasto). |
| `Config` | `clave`, `valor` | Pares clave-valor. Se crea con `nombre`, `moneda`, `metaAhorro` y `tema`, más `version`. |

Las hojas `Categorias` y `Config` se **reescriben completas** en cada guardado. `Movimientos` se modifica fila a fila.

### 3.3 Almacenes: la interfaz `Almacen`

Todo el acceso a datos pasa por una interfaz única (`src/api/types.ts`), que tiene dos implementaciones intercambiables:

```mermaid
classDiagram
    class Almacen {
        <<interface>>
        +modo: sheets | demo
        +cargar() Datos
        +agregar(m)
        +editar(m)
        +borrar(id)
        +agregarVarios(ms, alAvanzar)
        +borrarVarios(ids)
        +guardarCategorias(c)
        +guardarConfig(c)
    }
    class AlmacenSheets {
        -url: string
        +scriptAntiguo: boolean
        +conectar()
        -get(accion)
        -post(body)
    }
    class AlmacenDemo {
        +reiniciar()$
    }
    Almacen <|.. AlmacenSheets
    Almacen <|.. AlmacenDemo
```

- **`AlmacenSheets`** (`sheets.ts`) hace `fetch` a la URL `/exec`. Las lecturas son `GET ?accion=datos`. Las escrituras son `POST` con un JSON en el cuerpo. El cuerpo se envía como `text/plain` a propósito: así el navegador no hace una petición "preflight" de CORS, que Apps Script no soporta.
- **Acciones en bloque:** `agregarVarios` y `borrarVarios` usan las acciones del script v2. Si el script pegado es anterior (responde «Acción no válida»), `AlmacenSheets` marca `scriptAntiguo` y envía de uno en uno, así la importación funciona igual, solo más lenta.
- **`AlmacenDemo`** (`demo.ts`) guarda todo en `localStorage` bajo la clave `finanzas.demo`. La primera vez genera 6 meses de datos de ejemplo.

### 3.4 Claves de `Config`

| Clave | Quién la escribe | Uso |
|---|---|---|
| `nombre`, `moneda`, `metaAhorro`, `tema` | Ajustes | Preferencias generales |
| `ocultarBalance` | Ajustes (`'si'` / `'no'`) | Oculta el balance con `***` en el resumen; en el widget oculta también ingresos y gastos |
| `palabras` | Editor de categoría, dictado e importación (JSON) | Palabras aprendidas, por id de categoría. Las usan la voz y la importación desde Excel. |
| `version` | `preparar()` | Versión del esquema del script |

Como `Config` es una lista clave-valor, agregar una clave nueva **no requiere volver a desplegar el script**. Por eso el código guarda preferencias nuevas aquí y no en nuevas hojas.

### 3.5 Contrato de la API (`Code.gs`)

| Método | Acción | Efecto |
|---|---|---|
| GET | `ping` | Devuelve `{ok, version}`. Sirve para comprobar que la URL responde. |
| GET | `datos` | Devuelve `listo`, `nombreHoja`, `urlHoja`, `movimientos`, `categorias`, `config`. Si las hojas no existen, devuelve `listo: false`. |
| POST | `setup` | Crea las hojas, les da formato y devuelve los datos. |
| POST | `agregar` | Añade una fila a `Movimientos`. |
| POST | `editar` | Busca la fila por `id` y la sobrescribe. |
| POST | `borrar` | Busca la fila por `id` y la elimina con `deleteRow`. |
| POST | `agregarVarios` | (v2) Escribe varias filas con un solo `setValues`. Salta los `id` que ya existen, así que reintentar no duplica. Devuelve `agregados` y `saltados`. |
| POST | `borrarVarios` | (v2) Borra por `id`, de abajo hacia arriba y por tramos de filas seguidas. Sirve para deshacer una importación. |
| POST | `guardarCategorias` | Reescribe `Categorias`. |
| POST | `guardarConfig` | Reescribe `Config`. |

Todas las respuestas son JSON con `ok: true` o `ok: false, error`. Las escrituras toman un `LockService` de script durante hasta 20 segundos, así que dos escrituras simultáneas (por ejemplo, desde el celular y desde la web) se ejecutan una después de otra.

---

## 4. Estado y flujo de datos en la app web

### 4.1 Proveedor de estado (`src/lib/store.tsx`)

`ProveedorFinanzas` envuelve toda la app y expone un contexto con los datos y las acciones (`useFinanzas()`). Maneja:

- **Conexión** (`finanzas.conexion` en localStorage): `{modo: 'sheets', url}`, `{modo: 'demo'}` o nada (muestra la pantalla Conectar).
- **Caché** (`finanzas.cache`): copia de los últimos datos de Sheets. Permite mostrar la app al instante mientras se recargan los datos reales.
- **Importación**: ver la sección 6.5.
- **Varios a la vez**: `agregarMovimientos(ms)` muestra todos los movimientos al instante y los envía a la hoja de uno en uno, en orden, para no saturar el bloqueo de Apps Script.
- **Escrituras optimistas**: `optimista(cambio, accion)` aplica el cambio al estado de inmediato, lanza la petición en segundo plano y cuenta las pendientes (`sincronizando`). Si falla, muestra un error y vuelve a cargar los datos reales del servidor para corregir el estado.

### 4.2 Ciclo de vida de una sesión

```mermaid
sequenceDiagram
    participant U as Usuario
    participant App as App React
    participant LS as localStorage
    participant AS as Apps Script
    participant SH as Google Sheets

    U->>App: Abre la app
    App->>LS: Lee conexión y caché
    App-->>U: Muestra datos de caché (si existen)
    App->>AS: GET ?accion=datos
    AS->>SH: Lee las 3 hojas
    SH-->>AS: Filas
    AS-->>App: JSON
    App->>LS: Guarda caché
    App-->>U: Muestra datos actuales

    U->>App: Guarda un gasto
    App-->>U: Aparece al instante (optimista)
    App->>AS: POST {accion: agregar, mov}
    AS->>SH: appendRow
    alt Error
        AS-->>App: {ok: false, error}
        App-->>U: Mensaje de error y recarga desde el servidor
    end
```

### 4.3 Cálculos (`src/lib/stats.ts`)

Todas las cifras del resumen se calculan **en el cliente** a partir de la lista de movimientos:

- `totales(movs)`: suma ingresos y gastos; el balance es ingresos menos gastos.
- `delMes(movs, mes)`: filtra por el prefijo `AAAA-MM` de la fecha.
- `tendencia(movs, mes, 6)`: totales de los últimos 6 meses para el gráfico.
- `porCategoria(movs, cats, tipo)`: agrupa montos por categoría, con porcentaje y tope.

Esto significa que, con unos pocos miles de movimientos, el cálculo es instantáneo y no hace falta una consulta al servidor.

---

## 5. Interfaz y navegación

### 5.1 Shell (`src/App.tsx`)

- Cuatro zonas de navegación inferior: **Resumen**, **Movimientos**, un botón central **+** para agregar y **Ajustes**. El estado de pestaña es local (`useState`), no hay router.
- Si no hay conexión, se renderiza `Conectar` (URL de Apps Script o modo demo).
- El tema se aplica con el atributo `data-theme` en `<html>`. Si la preferencia es `sistema`, se lee `prefers-color-scheme`.

> Tras el rediseño de nov 2026 (ver `docs/DISENO.md`): Ajustes es un menú con paneles `Hoja`, Resumen ya no incluye el gráfico (está en Movimientos) y el store expone `aviso`/`avisar` para el snackbar «Deshacer».

### 5.2 Páginas y componentes

| Archivo | Responsabilidad |
|---|---|
| `pages/Resumen.tsx` | Tarjeta de balance (con modo oculto), meta de ahorro, gráfico de 6 meses, gastos por categoría, últimos movimientos |
| `pages/Movimientos.tsx` | Lista del mes agrupada por día, con búsqueda y filtros. Con `soloCategoria` muestra una categoría de todos los meses (p. ej. «Pendiente» tras importar) |
| `pages/Ajustes.tsx` | Preferencias (nombre, moneda, meta, tema, ocultar balance), categorías con su editor, conexión |
| `pages/Conectar.tsx` | Pantalla inicial: pegar la URL de Apps Script, o entrar en modo demo |
| `components/FormMovimiento.tsx` | Alta de uno o varios movimientos (lista con «Añadir otro movimiento») y edición de uno; también es el destino del dictado por voz |
| `components/Hoja.tsx` | Panel deslizable reutilizable. Lleva una pila de paneles abiertos para que el botón atrás cierre el de arriba |
| `components/Importar.tsx` | Asistente de importación desde Excel (tipo y archivo, categorías, revisión, avance o corte, final) |
| `components/GraficoTendencia.tsx` | Gráfico de barras con Recharts |
| `components/SelectorMes.tsx` | Navegación entre meses |

---

## 6. Dictado por voz y lenguaje natural

El dictado convierte una frase como *"gasté 25 soles en almuerzo ayer"* en un movimiento listo para revisar. Tiene dos capas:

```mermaid
flowchart TD
    A["Botón de micrófono"] --> B{¿Es APK?}
    B -- Sí --> C["Plugin nativo<br/>@capacitor-community/speech-recognition<br/>(ventana de Google, es-PE)"]
    B -- No --> D["Web Speech API<br/>(Chrome, es-PE, con resultados parciales)"]
    C --> E["Texto final"]
    D --> E
    E --> F["interpretar(frase, categorias, aprendidas)"]
    F --> G["Tipo · monto · categoría · fecha · nota"]
    G --> H["Formulario prellenado<br/>para confirmar"]
    H --> I{¿El usuario cambió la categoría?}
    I -- Sí --> J["aprender(): guarda la palabra<br/>en Config.palabras"]
```

### 6.1 Captura (`src/lib/voz.ts`)

- En el APK se usa el reconocimiento nativo de Android. Antes pide permiso de micrófono y comprueba que el dispositivo tenga un servicio de voz.
- En el navegador se usa `SpeechRecognition` o `webkitSpeechRecognition`. Envía resultados parciales y un resultado final.

### 6.2 Interpretación (`src/lib/interpretar.ts`)

Esta parte no usa servicios externos ni modelos de IA; son reglas de texto que se ejecutan en este orden:

1. **Normalización**: pasa a minúsculas, quita tildes y signos.
2. **Números en palabras**: convierte "mil doscientos cincuenta" en `1250`.
3. **Monto, fecha y tipo**: reconoce el monto (por ejemplo "25" o "25 con 50"), las fechas "hoy", "ayer" o "anteayer", y el tipo de movimiento. Las palabras de moneda como "soles", "lucas" o "dólares" se tratan como relleno y no cambian el monto.
4. **Categoría**: busca palabras clave en cada categoría. Las fuentes son el nombre de la categoría, una lista base en `PALABRAS_BASE` (comida, transporte, vivienda, etc.) y las palabras aprendidas del usuario.
5. **Nota**: el resto de la frase, sin lo que ya se usó como monto, fecha o categoría.

### 6.3 Varios movimientos en una frase

`interpretarVarios()` parte la frase cuando encuentra más de un monto: *"ayer gasté 20 en almuerzo, 15 en taxi y me pagaron 500"* da tres movimientos. Cada trozo lleva un solo monto y se corta en el último separador (coma, "y", "también", "luego"…) entre dos montos. Si no hay separador, se corta justo antes del siguiente monto. La fecha y el tipo se heredan del trozo anterior cuando un trozo no los dice. Cada trozo se interpreta luego con `interpretar()`.

### 6.4 Aprendizaje

Cuando el usuario corrige la categoría que propuso la app, `aprender()` añade el concepto a la lista de esa categoría. La lista se guarda como JSON en la clave `palabras` de `Config`, así que se sincroniza entre dispositivos.

---

### 6.5 Importar desde Excel

Ajustes › Conexión › **Importar desde Excel** (`components/Importar.tsx`) carga movimientos históricos en bloque. Todo se procesa en el dispositivo: el archivo no se sube a ningún servidor.

```mermaid
flowchart LR
    T[Elegir Gastos o Ingresos] --> A[Adjuntar .xlsx / .csv]
    A --> L[excel.ts<br/>tabla de celdas]
    L --> R[importar.ts<br/>leerTabla]
    R --> E[emparejar<br/>categorías]
    E --> V[Revisión<br/>errores, Pendiente, repetidos]
    V --> S[store.importar<br/>bloques de 200]
    S -->|corte| X[Reintentar o deshacer]
    X --> S
    S --> F[Final + historial]
```

- **Lectura (`src/lib/excel.ts`):** un `.xlsx` es un zip con XML. Se descomprime con `fflate` y se lee la primera hoja con `DOMParser` (cadenas compartidas, celdas en línea, calendario 1904). El `.csv` detecta el separador (`,` `;` o tabulador) y la codificación (UTF-8 o Windows-1252, la habitual de Excel en español). `.xls` antiguo no se admite.
- **Columnas (`src/lib/importar.ts`):** busca la fila de títulos en las 10 primeras filas, con sinónimos («Día», «Rubro», «Importe»…). Sin títulos, usa el orden de la plantilla: A Fecha, B Categoría, C Monto, D Descripción (opcional). El tipo no es una columna: el usuario elige antes si el archivo es de gastos o de ingresos.
- **Fechas:** `dd/mm/aaaa` por defecto, `aaaa-mm-dd`, número de serie de Excel, «5-mar-24» o «15 de marzo de 2024». Solo se toma mes/día si alguna fila lo delata (p. ej. `03/25/2024`). Las fechas imposibles (31/02) son error de fila.
- **Montos:** `S/ 1,234.50`, `1.234,50`, `25,5`, `(50)`; se guarda el valor absoluto. Fila sin fecha o sin monto válido = error y se omite; se listan en la revisión.
- **Categorías:** se agrupan por texto distinto (se revisa cada nombre una vez, no cada fila) y solo se comparan con las del tipo elegido:
  1. **Igual**, sin mayúsculas, tildes ni plural («restaurantes» = «Restaurante»).
  2. **Palabra conocida**: las de la voz y las aprendidas (`palabrasDe`), p. ej. «Taxis» → Transporte.
  3. **Parecida**: contiene el nombre como palabra entera o tiene un parecido de letras ≥ 60 % (coeficiente de Dice).
  4. **Pendiente**: si no se parece a ninguna. No se crean categorías nuevas: solo una «Pendiente» por tipo (`pend-gasto` / `pend-ingreso`), la primera vez que hace falta. La nota del movimiento guarda la categoría original («Mascota») para reasignarla luego.
  Lo asignado a una categoría real (sin ser idéntico) se aprende en `palabras`.
- **Repetidos:** una fila con la misma fecha, monto y categoría final que un movimiento existente se marca como repetida; por defecto se omite (casilla «Omitirlos»).
- **Envío (`store.tsx`):** los movimientos llevan id `imp-<lote>-<fila>`. La importación se guarda en `localStorage` (`finanzas.importacion`) antes de enviar y se manda en bloques de 200 con `agregarVarios`. Si algo falla:
  - **Reintentar** recarga la hoja (no se sabe si el último bloque llegó), envía solo los id que faltan y el script además salta los repetidos. Nunca duplica.
  - Si la app se cerró a mitad, Ajustes ofrece «Importación sin terminar» al volver.
  - **Deshacer** borra los movimientos cuyo id empieza por `imp-<lote>-` con `borrarVarios`. El historial de las últimas 10 importaciones (`finanzas.importaciones`, por dispositivo) permite deshacer después.
- **Plantilla:** `public/plantilla.xlsx`. En el APK se abre desde la web publicada en el navegador del sistema.
- **Selector de archivos y bloqueo:** el selector pausa la app; `eligiendoArchivo()` evita que esa pausa vuelva a bloquear con huella.

---

## 7. Integración con Android

### 7.1 Puente JavaScript → Android

```mermaid
sequenceDiagram
    participant App as App React (nativo.ts)
    participant Plug as WidgetPlugin.java
    participant Prefs as SharedPreferences<br/>"finanzas_widget"
    participant W as FinanzasWidget.java

    App->>App: useEffect en cada cambio de datos
    App->>Plug: actualizar({mes, balance, ingresos, gastos})
    Plug->>Prefs: guarda los 4 textos ya formateados
    Plug->>W: actualizarTodos(context)
    W->>Prefs: lee los textos
    W-->>W: RemoteViews con textos y accesos directos
```

Detalles importantes:

- **El widget no calcula nada.** La app le envía el texto ya formateado (por ejemplo `S/ 2,946.00`). Así el formato de moneda se define en un solo lugar.
- **El widget se actualiza solo cuando la app corre.** Si cambian los datos desde otro dispositivo, el widget queda con la última cifra hasta que se abra la app.
- **Modo oculto:** cuando `ocultarBalance` está activo, la app envía `S/ ***` al widget en el balance, los ingresos y los gastos (con ingresos y gastos se podría calcular el balance). Las cifras reales nunca salen de la app hacia el widget.

### 7.2 Accesos directos y deep links

El widget tiene cuatro zonas clicables. Cada una abre `MainActivity` con una URL:

| URL | Efecto en la app |
|---|---|
| `misfinanzas://inicio` | Abre la app en Resumen |
| `misfinanzas://voz` | Abre el formulario con el dictado activado |
| `misfinanzas://nuevo/gasto` | Abre el formulario con tipo gasto |
| `misfinanzas://nuevo/ingreso` | Abre el formulario con tipo ingreso |

`nativo.ts` las recibe por `App.getLaunchUrl()` (si la app se abrió con el enlace) y por `appUrlOpen` (si ya estaba abierta). La misma lógica acepta `?nuevo=gasto` en la web instalada como atajo.

### 7.3 Botón atrás

El botón atrás de Android cierra primero el formulario o el panel abierto de más arriba (`cerrarHojaAbierta` en `Hoja.tsx`), luego vuelve a Resumen, y solo sale de la app si ya está en Resumen sin paneles abiertos. Con la app bloqueada, sale directamente.

### 7.4 Bloqueo con huella y registro rápido

Solo en el APK (`src/lib/seguridad.ts`, `components/Bloqueo.tsx`, `components/AjustesSeguridad.tsx`). Las preferencias se guardan en `localStorage` (`finanzas.seguridad`) de cada celular, no en la hoja, porque la versión web no tiene huella.

- **Plugins:** `@aparajita/capacitor-biometric-auth` para la huella, con `allowDeviceCredential` para que el PIN o patrón del celular sirva de respaldo, y `@capacitor/privacy-screen` para la vista previa en blanco en «apps recientes». Este último usa `FLAG_SECURE`, que también impide capturas.
- **Al abrir:** si el bloqueo está activo, `App.tsx` muestra `Bloqueo` en lugar de las pestañas y pide la huella tras 600 ms. La espera deja tiempo a que llegue un acceso del widget: si se abrió para registrar, no se pide.
- **Al volver:** `escucharPausa` (eventos `pause` y `resume`) vuelve a bloquear si pasó el tiempo elegido (al salir, 1 o 5 minutos). El diálogo de huella o PIN también pausa la app, así que esas pausas se ignoran mientras dura y 1,5 segundos después (`autenticandoAhora`).
- **Registro rápido:** con la app bloqueada, los botones del widget y de la pantalla de bloqueo abren solo `FormMovimiento` con `rapido`. Si se desactiva esa opción, el acceso del widget espera al desbloqueo.
- **Activación:** antes de activar el bloqueo se comprueba que el celular tenga huella o PIN y se pide una vez, para no dejar a nadie fuera.
- **Pruebas en navegador:** `VITE_PROBAR_SEGURIDAD=1 npm run build` activa el simulador del plugin, que usa diálogos `confirm()`.

---

## 8. Publicación y compilación

```mermaid
flowchart LR
    subgraph Push["Push a la rama de desarrollo"]
        P1["pages.yml"] --> P2["npm ci · npm run build"] --> P3["GitHub Pages"]
    end
    subgraph Manual["Ejecución manual (Actions)"]
        M1["apk.yml"] --> M2["npm run build<br/>npx cap sync android"]
        M2 --> M3["Firma con Secrets<br/>o clave temporal"]
        M3 --> M4["assembleRelease"]
        M4 --> M5["Release apk-v0.1.N<br/>(prerelease)"]
    end
```

| Workflow | Disparador | Resultado |
|---|---|---|
| `pages.yml` | Push a `main` o a la rama de desarrollo | Web publicada en GitHub Pages |
| `apk.yml` | Manual (`workflow_dispatch`) | APK firmado publicado como prerelease `apk-v0.1.N` |

**Firma del APK.** Si existen los Secrets `FINANZAS_KEYSTORE_BASE64` y `FINANZAS_KEYSTORE_PASSWORD`, el APK se firma con esa clave fija y se puede instalar encima de la versión anterior. Si no existen, se genera una clave temporal en cada compilación; en ese caso hay que desinstalar la versión previa. La clave nunca se guarda en el repositorio.

**Versiones fijadas.** Vite 6, `@vitejs/plugin-react` 4 y TypeScript 5 están fijados por conflictos de peer dependencies. Capacitor está en la versión 8.

**Comandos locales:**

```bash
npm ci && npm run dev         # desarrollo en http://localhost:5173
npm run build                 # compila la web en dist/
npx cap sync android          # copia dist/ al proyecto Android
cd android && ./gradlew assembleRelease   # APK (requiere Java 21)
```

---

## 9. Seguridad y privacidad

| Tema | Situación actual | Comentario |
|---|---|---|
| Autenticación | La URL `/exec` es el único control de acceso | Quien la tenga puede leer y escribir la hoja. Es el punto más sensible. |
| Datos en tránsito | HTTPS entre la app y Apps Script | Google gestiona los certificados. |
| Datos en el dispositivo | Caché y conexión en `localStorage` | Sin cifrado adicional. Se borran al desconectar. |
| Secretos en el repo | Ninguno; la firma va en Secrets de GitHub | El repositorio es público. |
| Reconocimiento de voz | Lo hace el sistema operativo o el navegador | En el APK, el servicio de voz de Google del celular; en el navegador, Chrome (que en general envía el audio a servidores de Google). La interpretación de la frase sí es local. |
| Widget | Los textos del widget quedan en SharedPreferences | Si el balance está oculto, solo se guarda `***` para balance, ingresos y gastos. |
| Celular desbloqueado en manos ajenas | Bloqueo opcional con huella o PIN (APK) | Protege lo que se ve en la app. No protege la hoja si la cuenta de Google está abierta en el celular: para eso, archivar la implementación de Apps Script (ver Ajustes › Si pierdes el celular). |

**Mejora posible:** Google Sign-In (ya listado como pendiente en `CLAUDE.md`) permitiría autenticar sin depender de una URL secreta, pero requiere configurar un proyecto en Google Cloud.

---

## 10. Limitaciones conocidas

- **Concurrencia limitada.** Dos dispositivos que editan a la vez no se fusionan: gana la última escritura. Las categorías y la configuración se reescriben completas, así que un guardado simultáneo puede pisar al otro.
- **Latencia de Apps Script.** Cada escritura tarda uno o dos segundos. Por eso se usan escrituras optimistas.
- **Widget sin datos en vivo.** Se actualiza solo al abrir la app.
- **Importación sin script v2.** Con el script antiguo la importación funciona, pero de uno en uno (unos 1–2 s por fila).
- **Búsqueda lineal.** `editar` y `borrar` recorren la columna `id` para encontrar la fila. Con decenas de miles de filas se notaría.
- **Sin pruebas automáticas.** El repositorio no tiene tests unitarios ni de integración. Las pruebas se hacen manualmente y con Playwright en la web. El dispositivo real o el emulador no se pueden verificar desde el entorno de desarrollo.
- **Cambios en `Code.gs` requieren redespliegue.** Cada usuario debe pegar el script nuevo y crear una nueva implementación. Por eso conviene guardar datos nuevos en `Config`.

---

## 11. Cómo extender la app

**Agregar una preferencia nueva:**
1. Añadir el campo en `Config` (`src/api/types.ts`) con un valor por defecto en `CONFIG_BASE`.
2. Crear el control en `pages/Ajustes.tsx`.
3. Usarla donde haga falta, leyendo `datos.config.<clave>`.
4. No hace falta tocar `Code.gs`.

**Agregar un campo a los movimientos:** es un cambio que sí requiere redespliegue. Hay que añadir la columna en `HOJAS` y `filaMovimiento()` de `Code.gs`, actualizar `Movimiento` en los tipos y los formularios.

**Agregar una acción nueva al backend:** añadir un `case` en `doPost` de `Code.gs`, una función que haga el trabajo y un método en `Almacen`, `AlmacenSheets` y `AlmacenDemo`.

**Agregar un dato al widget:** añadir el campo a la llamada de `actualizarWidget` en `App.tsx`, al `interface` de `nativo.ts` y a `WidgetPlugin.java`, y mostrarlo en `widget_finanzas.xml` y `FinanzasWidget.java`.

---

## 12. Glosario

- **Apps Script:** plataforma de Google para ejecutar JavaScript sobre Google Workspace. Aquí convierte la hoja en una API JSON.
- **`/exec`:** la URL de una implementación de aplicación web de Apps Script.
- **Capacitor:** herramienta que empaqueta una web como app nativa Android o iOS.
- **Optimista:** la interfaz se actualiza antes de confirmar con el servidor. Si la confirmación falla, se revierte.
- **AppWidget:** componente de la pantalla de inicio de Android que muestra información sin abrir la app.
- **Deep link:** URL con un esquema propio (`misfinanzas://`) que abre la app en una pantalla concreta.
