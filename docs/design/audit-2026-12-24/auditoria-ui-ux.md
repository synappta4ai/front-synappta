# Auditoría UI/UX — Synappta front

- **Fecha:** 2026-12-24
- **Rama medida:** `ledzer/fontyback` · versión `1.30.0`
- **Entorno:** front en `:4200` (`ng serve`), back local `:8099` contra la DB de dev. Sesión real (`superadmin`), no maquetas.
- **Viewports:** 1512×900 · 768×1024 · 390×844
- **Método:** parser estático de tokens (`token_contrast.py`) + sonda DOM inyectada (contraste, targets, truncado, headings, overflow, scrollers) + capturas con visión + `PerformanceNavigationTiming` + build de producción real.

Este informe separa **lo medido en el navegador** de **lo leído en el código**. Donde dice «medido», hubo render; donde dice «código», es lectura de fuente.

---

## 1. Scorecard

| Dimensión | Nota | Evidencia |
|---|---|---|
| Accesibilidad | 2.5 / 4 | 0 fallos de contraste de tokens, pero `/studio` sin `<h1>` y hasta 35 controles < 32 px por pantalla |
| Rendimiento | 2 / 4 | bundle inicial 1.46 MB (budget 1.2 MB); `/mis-modelos` 37 144 px de alto |
| Theming | 3.5 / 4 | 115 tokens, 0 pares fallan AA en claro y oscuro; un color fuera de paleta (`#ffb100`) |
| Responsive | 2 / 4 | `/studio` móvil = 2362 px (2.8 pantallas) y sin CTA en el primer viewport |
| Integridad | 2.5 / 4 | convenciones del repo impecables; claves i18n crudas en pantalla y 2 rutas huérfanas |

---

## 2. Mediciones por ruta

Sonda DOM sobre cada superficie. `cfail` = textos por debajo de AA (medido), `small` = interactivos < 32 px de alto, `trunc` = texto cortado por su contenedor, `tiny` = texto < 12 px, `scrollH` = alto real del documento.

| Ruta | Tema | cfail | escaneados | small | trunc | tiny | scrollH | scrollers internos |
|---|---|---|---|---|---|---|---|---|
| `/agentes` | dark | 0 | 48 | 5 | 3 | 3 | 1205 | 0 |
| `/studio` | dark | 1 (falso positivo, ver §7) | 87 | 35 | 3 | 33 | 900 | 1 |
| `/projects` | dark | 0 | 27 | 8 | 5 | 1 | 900 | 0 |
| `/resources` | dark | 0 | 195 | 7 | 3 | **78** | 927 | 0 |
| `/my-generations` | dark | 0 | 168 | 14 | 6 | **77** | 962 | 0 |
| `/tools` y `/tools/pose-sheet` | dark | 0 | 35 | 10 | 0 | 7 | 900 | 3 |
| `/admin` | dark | 0 | 9 | 2 | 0 | 1 | 900 | 0 |
| `/admin/models` | dark | 0 | 9 | 2 | 0 | 1 | 900 | 0 |
| `/mis-modelos` | dark | 0 | 388 | 29 | 0 | 0 | **37 144** | 0 |
| `/gpu` | dark | 0 | 51 | 5 | 0 | 0 | 1409 | 0 |
| `/` (pública) | light | 0 | 75 | 6 | 0 | 7 | 5665 | 0 |
| `/auth/login` | light | 0 | 17 | 0 | 0 | 0 | 900 | 0 |

Capturas: `shot_<ruta>.png` en esta misma carpeta (más `shot_studio_tablet.png`, `shot_studio_mobile.png`, `shot_menu.png`).

---

## 3. P0 — rompen confianza

### 3.1 Claves i18n crudas en pantalla
**Medido.** En `/studio` a 390 px se lee literalmente `STUDIO.ERR_LOAD_PROJECTS` en rojo, dentro del bloque de error del prompt.

**Causa (código).** `src/app/modules/studio/ui/studio/studio.component.ts:1418` usa `this.translate.instant('STUDIO.ERR_LOAD_PROJECTS')`. `instant()` devuelve la clave cuando el JSON de i18n todavía no está cargado (el `http-loader` es asíncrono). La clave existe en `src/assets/i18n/es.json` (`STUDIO.ERR_LOAD_PROJECTS` = «No se pudieron cargar los proyectos»).

**Alcance.** `translate.instant(` aparece **471 veces** en 40+ archivos (`grep -rn "translate.instant(" --include='*.ts' src | wc -l`). Cada uso congela el string al momento de la llamada: ni reacciona al cambio de idioma ni espera a la carga.

**Fix.** Template con `| translate`; en TS, `translate.get(...)`/`select(...)` + `takeUntilDestroyed`, o inyectar el `TranslateService` y esperar `onLangChange`/primera emisión antes de pintar mensajes.

### 3.2 El contrato de los cuatro estados no existe
**Código.** `ui-state` se usa en **2 de 61** templates; `p-skeleton` en **0 de 61**.

**Medido.** `/admin/models` sin tenant seleccionado: el área de trabajo es un rectángulo negro de ~800 px sin empty state (solo el subtítulo «Selecciona un tenant…» arriba a la derecha). `/projects` muestra «0 programas» en las 5 filas sin acción primaria.

**Contrato violado.** `DESIGN.md` §3.5 exige `loading` (skeleton con la forma final), `empty` (qué es + acción), `error` (frase humana + Reintentar + detalle plegable), `success`.

### 3.3 Pantallas huérfanas y rutas typo
**Código.** `src/app/app.routes.ts` declara `/gpu` y `/mis-modelos`. `grep -rn "'/gpu'" --include='*.html' --include='*.ts' src` → **0 resultados** fuera de las rutas; `mis-modelos` aparece solo en su propio `guideScope`. Ambas tienen guard, layout y guía propios, pero **ningún enlace en la app**: se llega solo escribiendo la URL.

`src/app/modules/admin/admin.routes.ts` tiene además rutas duplicadas por typo: `'imagens'` (junto a `'imagenes'`) y `'notications'` (junto a `'notifications'`).

**Fix.** Entradas en el grupo Admin del `nav-bar` (junto a `/admin/gpu`) y borrar las dos rutas typo.

---

## 4. P1 — donde el usuario sufre

### 4.1 Escala tipográfica fuera de contrato
`DESIGN.md` fija el piso en 12 px. Medido: 33 textos < 12 px en `/studio`, **78** en `/resources`, **77** en `/my-generations`.

Casos concretos (medidos con `getComputedStyle().fontSize`):

| Clase | px | Dónde |
|---|---|---|
| `nav-location__group` | 10 | `nav-bar.component.html` |
| `lighting-pill-label` | 9.6 | selector de *looks* |
| `look-intensity-step` | 9.92 | intensidad Sutil/Media/Fuerte |
| `camera-trigger-desc` | 11.2 | trigger de cámara |
| `first-steps__n` | 10 | guía de primeros pasos |
| metadata de tarjeta (CATEGORÍA/TAMAÑO/COSTO/FECHA) | 9–11 | `resources`, `my-generations` — **encima de la imagen** |

La metadata de 9 px sobre foto no es un problema de gusto: es ilegible y falla contraste por composición variable.

### 4.2 Targets táctiles
35 interactivos < 32 px de alto en `/studio`, 29 en `/mis-modelos`, 14 en `/my-generations`. Ejemplos medidos:

- chips de fecha `Hoy 3` / `Ayer 1` / `jue, 10 dic 1` → **28 px**
- botones de proveedor en el navbar (OpenRouter, Higgsfield) → **28×28**
- `Referencias` (toggle) → alto **18 px**
- `Sutil` / `Media` / `Fuerte` → **21 px**
- `720p` y `9:16` → **30 px**

`DESIGN.md` §5 pide ≥ 44×44 en táctil.

### 4.3 El botón «Guía rápida» rompe el sistema
**Código.** `src/app/shared/components/guide/guide-pill.component.ts`:

```css
background: var(--guide-warm, #ffb100);        /* color fuera de la paleta */
box-shadow:
  0 0 0 1px rgb(255 177 0 / 55%),
  0 14px 34px -10px rgb(255 177 0 / 85%);      /* halo decorativo */
font-size: 16.5px; font-weight: 800; height: 52px;
```

- `#ffb100` no existe en `styles.css` (el acento es `#e7fe64`): color inventado, prohibido por `DESIGN.md` §2 y AGENTS.md («no inventar colores arbitrarios fuera de la paleta»).
- Es el elemento de mayor peso visual de cada pantalla (16.5 px/800 + halo), por encima del CTA real.
- **Medido:** en `/resources` y `/my-generations` se posiciona sobre la paginación; en `/tools/pose-sheet` flota en medio del área de resultado, sobre el estado vacío.
- Usa `transition: … 0.15s ease` y `#ffffff` literales en vez de `--dur-*` / `--ease-app`.

### 4.4 El coverflow como vista por defecto
`/resources` tiene 200 recursos y `/my-generations` 48. En ambos, el coverflow deja **una tarjeta legible** a la vez y ~3 asomos laterales. Para un producto en modo *Operate* (`DESIGN.md` §1) es decoración a costa de eficiencia: encontrar un recurso concreto obliga a hojear.

**Fix.** Grid por defecto (el toggle ya existe, arriba a la derecha), coverflow como opción secundaria, y persistir la preferencia.

### 4.5 Nombres técnicos como títulos
Medido en `/studio`, `/resources`, `/my-generations`:

- `Wan2.2-TI2V-5B-GGUF` (y repetido: modelo + nombre en la misma tarjeta)
- `hf_20261126_051731_8fe75d0b-1a48-4b43-a6d8-db1c7d9e7fef.png`
- `openrouter/google/gemini-3-pro-image-p...`

Un usuario no lee nombres de archivo. Falta nombre humano + técnico en tooltip.

### 4.6 Lista sin paginar
**Medido.** `/mis-modelos` → `scrollHeight` **37 144 px** a 1512×900: 41 pantallas de scroll, 29 targets pequeños, sin virtualización ni paginación. Es el peor caso de la app y el más fácil de arreglar (misma tabla ya pagina en `/admin/models`).

---

## 5. P2 — pulido con impacto

| # | Hallazgo | Evidencia |
|---|---|---|
| 5.1 | Bundle inicial fuera de presupuesto | build real: **1.46 MB** vs budget 1.2 MB (+264.93 kB). `main` 143 KB gz, 66 chunks, `dist` 143 MB (`assets/camera` 15 MB, `worker` 14 MB, `lighting` 7.4 MB) |
| 5.2 | CSS de componente fuera de budget | `resources.component.css` 12.32 kB, `editor.component.css` 12.50 kB (límite 12 kB) |
| 5.3 | Dependencia CommonJS | `qrcode` en `admin-notifications` → bailout de optimización |
| 5.4 | `/studio` móvil sin jerarquía | 2362 px de alto; el formulario va antes que el resultado y `Generar Video` queda deshabilitado y fuera del primer viewport (contradice §3.1) |
| 5.5 | Jerarquía semántica | `/studio` **0 headings**; `/mis-modelos` H1→H4→H3; `/projects` duplica «Proyectos» (h1 + título de card) y anida card dentro de card (§3.2) |
| 5.6 | Empty states duplicados | «Sin take seleccionado» dos veces en el mismo viewport de `/studio`; dos chips «Hoy» idénticos en el filtro de fechas |
| 5.7 | i18n de contenido | 25 cadenas en español hardcodeadas; 20 en `home.component.html`, 2 en `hero-carousel`, `Logo Synapta` en `auth`, `Task ID` en `my-generations` |
| 5.8 | Idioma del prompt por defecto | `/tools/pose-sheet` arranca con instrucciones en inglés dentro de una UI en español |
| 5.9 | Errores sin mensaje humano | las tarjetas del reel muestran «Error» en rojo sin causa ni acción; fechas con formatos mezclados («mar, nov 24» vs «mar, 24 nov») |
| 5.10 | Placeholder como ayuda | `/agentes`: el textarea «Contexto del proyecto» lleva 4 líneas de ayuda dentro del campo; desaparecen al escribir |
| 5.11 | Deuda declarada viva | `!important` ×109 en `styles.css`, `100vw` ×5, `: any` en 5 archivos |
| 5.12 | Warnings de plantilla | `editor.component.html:368` (`?? 0` redundante, NG8102), `editor.component.ts:110` (`RouterLink` sin uso, NG8113), `tenant-models.component.html:71` (`??` redundante) |

---

## 6. Lo que está bien (no tocar)

- **Contraste de tokens:** 115 tokens, **0 pares fallan AA** en claro y oscuro, verificado con parser sobre `styles.css` (bloques `@theme` + `.dark`). `accent-ink` 4.87 y `ink-muted` 4.68 sobre `surface-2`, el fondo más exigente.
- **Convenciones Angular:** 0 `*ngIf`/`*ngFor`, 0 `ngClass`/`ngStyle`, **0 `@for` sin `track`**, **0 `p-dialog` sin `[resizable]`/`[maximizable]`**, 72/73 componentes `OnPush`, 0 `transition: all`.
- **Accesibilidad de nombres:** 197 botones revisados, **0 icon-only sin nombre accesible**; 0 `img` sin `alt`; 0 inputs sin label en las rutas medidas.
- **Navegación:** 3 destinos top-level (Estudio / Biblioteca / Admin), el techo correcto para una app de este tamaño; el padre no arrastra al hijo.
- **Identidad:** rampa gris + lima, dark-first, Lato y su escala. Funciona y es lo que hace reconocible al producto.

---

## 7. Falsos positivos y qué NO se midió

**Falsos positivos declarados** (para que nadie los «arregle» por error):

- `/studio` → `Video` con ratio 1.02 sobre `rgb(18,18,18)`. El fondo real es la **pastilla deslizante** (`position:absolute`), invisible para la sonda porque no es ancestro del texto. Visualmente es near-black sobre lima (17:1). Cero offenders reales.
- `/projects` → `PROJECTS.SELECT_ACTIVE` con `clientWidth: 1`: elemento colapsado, no texto visible.
- `/agentes` → textos con `clientWidth: 1` en pasos de tarjeta ocultos.

**No medido en vivo:** modo claro renderizado en las rutas privadas (solo tokens por parser), subrutas admin (`logs`, `users`, `tenants`, `bucket`, `papelera`, `notifications`, `maestro`, `videos`, `imagenes`), `/tools/location|storyboard|image-lab|prohancer|editor`, `/legal/*`, `/studio/events` y la interfaz en inglés.

---

## 8. Plan de fixes, por valor

| # | Acción | Impacto | Esfuerzo |
|---|---|---|---|
| 1 | Eliminar `translate.instant()` (471 usos): template con pipe, TS con `select()`/`get()` | Mata las claves crudas en pantalla | M |
| 2 | Estados reales (skeleton/empty/error+retry) en Studio, Proyectos, Recursos, Generaciones, Admin | Percepción de calidad y recuperación de errores | M |
| 3 | Enlazar `/gpu` y `/mis-modelos` en Admin + borrar rutas typo | Dos pantallas completas vuelven a existir para el usuario | S |
| 4 | Piso 12 px y targets 44 px (chips de fecha, pills, navbar) | Legibilidad y uso táctil | S |
| 5 | «Guía rápida»: acento lima, sin halo, sin tapar CTAs ni paginación | Devuelve la jerarquía a los CTA reales | S |
| 6 | Paginar/virtualizar `/mis-modelos` (37 144 px) | El peor caso de la app | S |
| 7 | Grid por defecto en `/resources` y `/my-generations`; coverflow opcional | Búsqueda real de recursos | M |
| 8 | Nombres humanos en tarjetas (técnico en tooltip) | Comprensión | S |
| 9 | Bundle: revisar `qrcode` (ESM), budgets de CSS, `assets/camera` y `worker` bajo demanda | Time to interactive | M |
| 10 | i18n del contenido (25 cadenas) + prompt por defecto en español | Consistencia | S |

**No tocar** en ninguno de estos pasos: rampa gris + lima, `#121212` del oscuro, dark-first, Lato y la escala, las convenciones del repo y la estructura de 3 grupos del menú.

---

_Documento de trabajo. No commitear sin pedido explícito._
