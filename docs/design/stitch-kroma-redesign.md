# Design System: test opencode (Kroma AI)
**Project ID:** 1237484064521631583
**Screen:** pantalla (`screens/b3c1b47bd64a4fc9a6878b3823c65c08`, 2560×16536, DESKTOP)
**Fuente:** https://stitch.withgoogle.com/projects/1237484064521631583
**Idioma de la pieza:** español · **Modo:** oscuro permanente (`<html class="dark">`)

> Source of truth para generar nuevas pantallas alineadas con este lenguaje.
> Sintetizado desde el screen de Stitch (HTML + screenshot) el 2026-10-15.

## 1. Visual Theme & Atmosphere

"Cinematic AI Luminescence": una suite de postproducción futurista. Lienzo de
carbón abisal que elimina la fatiga visual y deja todo el protagonismo a los
renders; superficies de cristal oscuro translúcido con rebordes luminiscentes
ultrafinos; acentos neón violeta y cian que sugieren energía de silicio y
aberración cromática de lentes anamórficas. Denso pero respirable: secciones
separadas por grandes vacíos (`6rem`) y separadores de luz que se desvanecen
en los extremos. Nada es plano del todo: la profundidad se construye con
cristal, resplandor y refracción, nunca con sombras opacas. Tono: técnico y
premium, dirigido a directores creativos y agencias, sin frialdad corporativa.

## 2. Color Palette & Roles

Base carbón (`#111319` family) + violeta eléctrico como identidad + cian neón
como luz focal + magenta solo para gradientes bipolares.

- Carbón Absoluto (`#0B0D13`) — lienzo base que absorbe todo; fondo de video displays.
- Superficie Contenedora (`#111319`, `surface`) — tarjetas y paneles principales.
- Superficie Elevada Cristal (`rgba(19, 23, 34, 0.65)`, sobre `#131722`) — tarjetas
  glassmórficas con `backdrop-filter: blur(16px)`.
- Superficie Flotante (`rgba(26, 31, 46, 0.8)`) — modales y elementos superpuestos,
  con `backdrop-filter: blur(24px)`.
- Contenedor Primario Violeta (`#7C3AED`) — identidad central: CTAs, progresos,
  gradientes maestros. Texto sobre él: lavanda pálido (`#EDE0FF`).
- Lavanda Luminosa (`#D2BBFF`, `primary`) — texto destacado, tintes de superficie,
  titulares con gradiente hacia blanco puro.
- Violeta Profundo (`#732EE4`, `inverse-primary`) — variantes de contraste del primario.
- Cian Neón (`#4CD7F6` / `#06B6D4`) — luz focal cinematográfica: estados activos,
  pings de generación, scrubbers, hovers de borde. Texto sobre fondos cian: `#003640`.
- Contenedor Cian (`#03B5D3`) — badges de estado "generando" sobre `rgba(6,182,212,0.1)`.
- Magenta Neón (`#EC4899`, terciario `#FFB0CD`, contenedor `#BF2076`) — SOLO en
  gradientes bipolares violeta→magenta o violeta→cian; nunca como color plano
  de acción.
- Texto Principal (`#E2E2EB`, `on-surface`) — casi blanco con calidez fría.
- Texto Secundario (`#CCC3D8`, `on-surface-variant`) — descripciones y metadatos.
- Borde Pasivo (`rgba(255,255,255,0.08)`) — delimitación por defecto, casi invisible.
- Borde Destacado (gradiente `135deg, rgba(124,58,237,0.5) → rgba(6,182,212,0.1)`)
  — tarjetas en foco e inputs activos.
- Error Suave (`#FFB4AB` sobre `#93000A`) — tonos cálidos apagados, nunca rojo puro.
- Aura Glow (sombra de energía): `0 0 30px -5px rgba(124,58,237,0.35),
  0 0 15px -2px rgba(6,182,212,0.2)` — CTAs primarios y previews seleccionadas.

## 3. Typography Rules

Tríada con roles estrictos. Titulares siempre geométricos y tensos (tracking
negativo); cuerpo siempre humanista y cristalino sobre oscuro; datos siempre
monoespaciados en mayúsculas.

- Titulares (`Space Grotesk`, 600–700) — hero `64px/72px, -0.03em` (mobile `38px`);
  `headline-lg 44px`, `headline-md 32px/600`, `headline-sm 22px/600`. Los
  principales llevan gradiente de texto (`background-clip: text`) de blanco
  puro hacia cian o violeta a 90°.
- Cuerpo (`Plus Jakarta Sans`, 400) — `body-lg 18px/28px`, `body-md 15px/24px`,
  `body-sm 13px/20px`. Semibold (600–700) solo en CTAs y etiquetas de precio.
- Métricas y metadatos (`JetBrains Mono`, 500–600) — timecodes (`00:02:14:12`),
  badges (`4K HDR`, `60 FPS`), estados de GPU. `label-caps`: `11px/600/+0.08em`
  en mayúsculas para eyebrows de sección y estados de render.

## 4. Component Stylings

* **Buttons:** CTA primario en gradiente angular violeta
  (`135deg, #7C3AED → #6366F1`), texto blanco, radio generoso, halo continuo
  `0 0 24px rgba(124,58,237,0.45)`; al hover sube la luz ~15% y flota
  `translateY(-2px)`. Secundario en cristal: fondo transparente con blur,
  relleno `rgba(255,255,255,0.03)`, borde `1px rgba(255,255,255,0.15)` que
  transmuta a cian (`rgba(6,182,212,0.6)`) al hover.
* **Cards/Containers:** cristal oscuro (`rgba(19,23,34,0.65)`, blur 16px), borde
  de luz blanca al 8%, esquinas `1rem` (módulos hero `1.5rem`), sombra ambiental
  profunda `0 20px 40px -15px rgba(0,0,0,0.7)`. Las tarjetas de features tienen
  highlight especular reactivo: el borde cercano al cursor gana opacidad cian.
* **Inputs/Forms:** barra de comando expansiva, fondo `rgba(15,18,26,0.85)`,
  borde `1px rgba(255,255,255,0.1)`; al foco el perímetro proyecta gradiente
  violeta→cian. Botón "Generar" integrado a la derecha con atajos en mono.
* **Render Badges:** píldoras compactas en `JetBrains Mono` mayúsculas —
  *Generando* (cian sobre `rgba(6,182,212,0.1)` + punto pulsante), *Finalizado*
  (lavanda `#A78BFA` sobre `rgba(124,58,237,0.12)`), *En Cola* (blanco 60%
  sobre blanco 5%).
* **Video Showcase:** marco 16:9 (o 9:16 vertical) en tarjeta cristal con radio
  `1rem`; scrubber de 3px con progreso en gradiente cian→violeta y cabezal de
  aguja luminosa; overlays de Play/Prompt en discos de cristal (blur 20px) con
  iconos de trazo fino (1.5px).
* **Tablas comparativas y pricing:** filas sobre cristal con la columna ganadora
  bañada en aura violeta; precios en Space Grotesk con la cifra en gradiente.

## 5. Layout Principles

Rejilla fluida de 12 columnas (8 en tablet, 1 en mobile) con contenedor centrado
de `1440px` máximo; márgenes generosos (`4rem` desktop, `2rem` tablet,
`1.25rem` mobile) y gutters de `1.5rem`. Ritmo vertical amplio: `6rem` entre
secciones. Secuencia narrativa de la landing: hero con claim + CTA dual →
showcase de video a sangre → control/dirección (features) → comparativa
tradicional-vs-IA → testimonios → planes → CTA final + footer sobrio. Los
videos y previews siempre mandan: el whitespace existe para que respiren, nunca
se rellena con decoración. Iconografía en Material Symbols outlined, trazo fino,
tamaño funcional (nunca decorativa).
