# Auditoría de UI/UX — Synappta front

**Fecha:** 2026-12-11 · **Rama:** `ledzer/fontyback` (versión 1.27.0) · **Método:** `angular-ui-audit`

## Alcance y método

| Medido en vivo (navegador, 1440×900, sesión real) | Leído del código |
|---|---|
| `/studio`, `/tools/location`, `/agentes`, `/projects`, `/resources`, `/my-generations`, `/admin/models`, `/auth/login` | `src/styles.css`, i18n `es.json`, templates y CSS de componente |
| Contraste por nodo, targets táctiles, labels, alt, headings, overflow, alturas de documento, truncados | Tokens de color (claro y oscuro), patrones prohibidos, `!important`, `any` |

Móvil medido a 390×844 en `/studio` y `/tools/location`. Tema oscuro (default) y tema claro forzado en `/studio`.

**Límite del probe:** el barrido de contraste reporta el label activo del navbar y los botones del
segmentado "Video/Imagen" como fallos (1.02–1.12). Es un falso positivo: la píldora deslizante
pinta detrás como hermano absoluto y el probe busca el fondo en los ancestros. Verificado a ojo:
texto `rgb(15,15,15)` sobre `#e7fe64` = 17:1. **No son defectos.**

---

## Salud

| Dimensión | Nota | Motivo |
|---|---|---|
| Accesibilidad | 2.5 / 4 | Tokens AA/AAA en ambos temas (0 pares fallidos de 36), labels y alt 100 %. Pero: sin `<h1>` en Studio y Locación, 2 botones sin nombre (spinners de `p-inputnumber`), targets de 21–30 px |
| Performance / render | 3 / 4 | Sin overflow horizontal en 1440 ni 390; Studio y Locación caben en 900 px de alto. Pero "Mis generaciones" mide **5 476 px** (6 pantallas) |
| Theming | 2 / 4 | Oscuro sólido. El claro tiene superficies a 67 % gris (`#acacac`) y el acento lima queda a **1.65:1** sobre ellas |
| Responsive | 3 / 4 | Sin desbordes a 390; el Studio móvil mide 2 432 px (3 pantallas) |
| Integridad de implementación | 3.5 / 4 | 0 directivas legacy, 100 % `@for` con `track`, 100 % `<p-dialog>` resizable+maximizable, 0 `img` sin `alt`. 10 `any`, 108 `!important` en 6 313 líneas de CSS |
| **Total** | **14 / 20** | Base sólida; el problema es densidad, no corrección |

---

## Hallazgos

### P0 — roto o inutilizable

**1. Locación: los selectores de la fila Formato + LOOKS quedan truncados e inservibles.**
`/tools/location`, sidebar de 380 px.
- Los dos selects de Formato miden **79 px** → "16:9" y "2K" se renderizan como **"1…" y "2…"** (`scrollWidth > clientWidth` = `true` en ambos).
- El control de LOOKS mide **166 px** dentro de un panel de 351 px: desaparece la etiqueta "Auto" y el chevron se monta encima del título "LOOKS".
- Mecanismo: `.param-row-2--form` dio 50/50 a dos paneles que necesitan anchos distintos; el de LOOKS trae trigger + 3 intensidades + caret (~230 px mínimo) y Formato dos selects con icono.
- Arreglo: ratio `minmax(0, 0.75fr) minmax(0, 1.25fr)` + `min-width: 200px` en LOOKS, o volver a fila completa con LOOKS a lo ancho. Los selects de Formato necesitan ≥ 96 px o perder el icono interno.

**2. Locación: la barra lateral queda cortada y obliga a scrollear dentro de cada panel.**
- La columna mide 811 px de alto y su contenido no entra: los paneles se recortan a media altura ("Descripción de la locación" cortada, el textarea de Instrucciones cortado en "Escoge el siguiente…").
- En vez de un scroll, hay **varios**: 12 elementos con `resize ≠ none` en pantalla (los paneles `.panel` con `resize: vertical`, `styles.css:3162/6206/6221`) y cada uno scrollea por su cuenta.
- Viola la regla permanente de "sin scroll": el usuario no ve el nombre ni la descripción de la locación sin agarrar el borde de un panel.
- Arreglo: los paneles chicos no van con `resize: vertical`; el sidebar scrollea una sola vez, o los campos de Locación pasan a pestañas/acordeón.

**3. Tema claro: el acento lima no se distingue de la superficie y hay texto ilegible.**
- Tokens claros (`styles.css:385-396`): `background #dfdfdf`, `surface #acacac`, `surface-2 #a1a1a1`, `accent #e7fe64`. Acento sobre superficie = **1.65:1** → los botones primarios ("Entrar", "Generar") fallan WCAG 1.4.11 (3:1 para componentes).
- Medido en `/studio` claro: `p-tag` "Error" **2.08:1** (blanco `#f5f5f5` sobre `#acacac`), y el texto de ayuda del vacío del canvas **1.52:1** (`#333` sobre el negro `#0f0f0f` del canvas fijo).
- Arreglo: superficie clara ≥ 92 % de luminosidad, o borde de 1 px oscuro en los botones de acento; los `p-tag` usan tinte propio (ya definido para claro) y el texto sobre canvas fijo usa tokens `*-on-scrim`.

### P1 — molesto todos los días

**4. El banner de cookies tapa contenido en las 6 pantallas privadas.**
`cookie-banner.component.css:4` (`position: fixed`) sin reservar espacio. En 1440×900 ocupa `y 755–880`: se come la fila de pasos del Studio, el textarea "Contexto del proyecto" de Agentes y 2 tarjetas de Recursos. Arreglo: publicar `--consent-h` y reservar `padding-bottom` del shell.

**5. El Studio y Locación no tienen `<h1>`.** `headings: []` en ambas. Projects tiene `<h1>Proyectos</h1>` y además `<h2>Proyectos</h2>` (título del card) → duplicado literal. Arreglo: un `h1` por pantalla (el título visible del card pasa a `p`/`h2` con texto distinto).

**6. "Mis generaciones": 5 476 px de alto para 48 ítems.**
Tarjetas de ~350 px, 4 columnas → 4 ítems por pantalla. Cada tarjeta repite 5 campos ("USUARIO · Super Admin" en las 48) y las fallidas ocupan una tarjeta entera con "Sin vista previa" + "!".
Arreglo: fila compacta (miniatura 96 px + 1 línea de metadatos), fallidas como fila de 48 px, "Usuario" solo si hay más de un usuario. 6 pantallas → ~2.

**7. Agentes: el stepper de 3 pasos se come la primera pantalla.**
Ocupa ~110 px antes de cualquier campo; con el banner encima, el primer campo editable queda en `y ≈ 440` y el textarea principal (paso 1) nace bajo el fold. Arreglo: stepper en una línea compacta (32 px) o tabs a la izquierda del card.

**8. Registro de la copy mezclado: 124 claves con voseo contra 75 con tuteo/impersonal.**
En la misma pantalla conviven "Podés elegir una o varias vistas" (voseo) con "Escoge el siguiente…" y "Define la estructura que el agente usa". Arreglo: fijar voseo (es la voz dominante) y corregir las 75; la clave `es.json` es la úni­ca fuente.

**9. Targets táctiles por debajo de 32 px (varios < 24).**
Balances del navbar 28×28, botón del expansor 26×26, intensidades de LOOKS 28×21, "Me gusta" / "Elegida final" 30×18, checkbox de Proyectos 20×20, spinners del número 40×23. En móvil, WCAG 2.5.8 pide 24 px y Apple/Google recomiendan 44.

**10. Dos botones sin nombre accesible.** Los increment/decrement de `p-inputnumber` ("Escenas del spot", Agentes) no tienen `aria-label` → `button-name` en AXE.

### P2 — pulido

**11. Proyectos: filas de 100 px con dos datos útiles.** Nombre + "0 programas · medellín" ocupando 1 070 px de ancho; el chevron `>` duplica la acción del título; sin fecha ni cantidad de piezas.
**12. Recursos: 2 469 px (2.7 pantallas) con 189 recursos.** El grid está bien; falta un selector de densidad (24/48/96 px de tarjeta) y un filtro de orden.
**13. Login: sin recuperación de contraseña, sin tagline y con footer desordenado** (es/en, términos, políticas, Vimeo/YouTube y copyright en tres bloques con baselines distintos).
**14. 12 grips de resize visibles** en la barra de Locación: la afordancia de redimensionar no debería estar en todos los cards por igual.
**15. Sin estado de foco visible propio en los botones de icono** (depende del anillo de PrimeNG).

---

## Lo que NO se toca (funciona y se nota)

- **Tokens semánticos:** 36/36 pares pasan AA (oscuro) y AA/AAA (claro) para tinta, estados y acento.
- **Modelo de controles:** 0 `*ngIf`/`*ngFor`/`ngClass`/`ngStyle`, 100 % `@for` con `track`, 100 % de diálogos resizable+maximizable, 0 imágenes sin `alt`, 0 inputs sin label, 0 overflow horizontal a 390 y 1440.
- **Navbar:** píldora, grupos y contraste del acento — los tres arreglos de esta semana están verificados en vivo.
- **Menú Estudio:** un solo clic ya no arrastra al Studio.
- **Caja de texto expandible** y **paneles colapsables**: el patrón funciona y las medidas se sostienen.

---

## Lista de arreglos, por valor

| # | Arreglo | Impacto | Esfuerzo |
|---|---|---|---|
| 1 | Locación: LOOKS a ancho completo (o 1.25fr) y selects de Formato ≥ 96 px | Alto | 1 h |
| 2 | Reservar `--consent-h` del banner en el shell | Alto | 30 min |
| 3 | Temas: superficie clara ≥ 92 % + borde de acento; corregir `p-tag` y textos sobre canvas | Alto | 2 h |
| 4 | Locación: un solo scroll en el sidebar (quitar `resize` de paneles chicos) o pestañas para Instrucciones/Nombre/Descripción | Medio-alto | 2 h |
| 5 | "Mis generaciones": fila compacta + fallidas colapsadas | Medio | 2 h |

Siguientes: stepper de Agentes en una línea, unificar voseo en `es.json`, targets a 32/44 px, `h1` en Studio y Locación.

---

## Evidencia

Capturas en `docs/design/audit-2026-12-11/`:

| Archivo | Qué muestra |
|---|---|
| `shot_location.png` | Fila Formato + LOOKS rota, selects truncados, paneles cortados |
| `shot_studio_light.png` | Tema claro: superficies grises, tags y texto de ayuda ilegibles |
| `shot_agentes.png` | Stepper de 3 pasos, banner sobre el textarea principal |
| `shot_generations.png` | Tarjetas de 350 px, 4 por pantalla |
| `shot_projects.png` | Filas vacías, H1/H2 duplicados |
| `shot_resources.png` | Grid 6 columnas, 2.7 pantallas |
| `shot_login2.png` | Login 1440×900 en claro |
| `shot_m_studio.png`, `shot_m_location.png` | 390×844, sin desborde horizontal |
| `shot_admin.png` | Consola de administración |
