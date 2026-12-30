# Ideas de integración de nuevas funcionalidades

> Brainstorming de features nuevas para `front-synappta`, alineadas con el
> lenguaje visual **Cinematic AI Luminescence** (`docs/design/stitch-kroma-redesign.md`)
> y con las convenciones del repo (señales, standalone, lazy routes, service/repository).
> Cada idea indica el módulo destino y una nota de factibilidad.

## 1. Agency / Asistente (`modules/agency`)

### 1.1 Planificador de rodaje conversacional
- El asistente ya encadena herramientas vía SSE (`tool` events). Agregar un
  **modo planificador**: antes de ejecutar, el chat propone un plan (tomas,
  ingredientes necesarios, coste estimado) y el usuario lo aprueba en un
  chip editable.
- UI: chips de actividad existentes + un panel `computed()` derivado de los
  eventos SSE; aprobaciones con `p-dialog` `[resizable]="true"`.
- Factibilidad: alta — solo orquesta eventos que ya llegan del back.

### 1.2 Historial de generaciones con diff visual
- En `/my-generations`: comparar dos generaciones del mismo evento (side-by-side
  con zoom) usando el visor global `image-lightbox`.
- Persistencia: el `UserSessionStore` ya guarda contexto; agregar un índice
  ligero por evento/programa en el store o en `projects`.

### 1.3 Notificaciones push de tareas en cola
- Los `tool` events con `task_id` enganchan al `GenerationEventsStore`.
  Idea: toast global (componente shared) cuando una tarea encola termina,
  con badge de conteo en el navbar.
- Factibilidad: media — requiere que el back emita un evento de finalización
  (o sondear vía MCP/`GET` de estado).

## 2. Studio (`modules/studio`)

### 2.1 Storyboard por programa
- Vista tipo pizarra: piezas del programa como tarjetas arrastrables
  (orden de tomas) con preview del prompt editable (`TextareaExpander`).
- Reorganizar el layout actual de 3 columnas con gutters ya existentes.
- Estado: señal `signal<PieceOrder[]>` con `update()`; nada de `.mutate()`.

### 2.2 presets de cámara/look por programa
- Guardar combinaciones look+cámara recurrentes como presets del tenant
  (tabla ligera en `library` o en el store de sesión).
- El botón «Recrear» ya aplica look/cámara por toma: un dropdown de presets
  en la toolbar del Studio consume esos guardados.

### 2.4 Exportar prompt bundle
- Botón que genera un archivo `.md`/`.json` con todos los prompts del
  programa (con `@tags`, `TIMECODE`, headers `PROMPT n de N`) para pasar al
  back de video. Reutiliza la traducción EN↔ES ya existente.

## 3. Biblioteca / Recursos (`modules/library`)

### 3.1 Versionado de ingredientes
- Cada ingrediente (Personaje/Ubicación/Props) con historial de cambios:
  quién editó, cuándo y qué variación del prompt asociada.
- UI: tab lateral en la tarjeta del recurso; el matching por tipo ya está
  resuelto con `assetMatchesSection()`.

### 3.2 Búsqueda semántica por texto
- Campo compacto en la fila de filtros (regla de no-scroll): el usuario
  escribe «robot oxidado noir» y la biblioteca filtra por descripción/categoría.
- Factibilidad: alta si es filtro client-side; media si usa embeddings del back.

### 3.3 Colecciones compartidas entre proyectos
- Etiquetas (tags) sobre ingredientes para cruzar proyectos del mismo evento.
- Badge `md-label` ya confirmado en `styles.css`.

## 4. Editor / Video (`modules/video`, `modules/editor`)

### 4.1 Timeline de corte
- Editor no lineal simple: clips del reel como bloques con trim por
  timecode, exportación vía el back.
- UI: usar `.ui-resizable` para la ventana del timeline; listas largas son el
  único caso donde el scroll vertical está permitido.

### 4.2 Subtítulos automáticos
- Generar SRT a partir de los diálogos del guion (vía servicio de transcripción
  del back) y mostrarlo sobre el preview.
- Servicio: capa de negocio en `modules/video/services`, repository solo en
  `repositories/`.

### 4.3 Render farm status
- Conectar el módulo `gpu` con la cola de video: panel compacto con la fila
  de máquinas emparejadas y su carga (ya existe el emparejamiento por QR en
  `modules/pair`).

## 5. Admin Console (`modules/admin`)

### 5.1 Observabilidad de costos por tenant
- Dashboard con gasto mensual de OpenRouter/Higgsfield (el navbar ya muestra
  badges; el back de Higgsfield es `usage_only`).
- Grilla compacta: sparklines por proveedor, sin scroll (regla de layout).

### 5.2 Auditoría de acciones de agentes
- Log de tools ejecutadas por el asistente (chips SSE) con filtros por evento
  y usuario; exportable a CSV.

### 5.3 Gestión de roles por módulo
- UI para asignar `role_level` por usuario/módulo; refleja los guards
  (`superadminGuard`, guards del tenant) ya existentes.

## 6. GPU (`modules/gpu`)

### 6.1 Scheduler de generaciones locales
- Encolar jobs de imagen/video en las máquinas emparejadas cuando hay GPU libre.
- Integración natural con `GenerationEventsStore` y los `task_id` del chat.

### 6.2 Monitoreo de temperatura/vram
- Widgets compactos (min-height ~2.75rem) por máquina, refresco vía SSE del
  socket (`../socket`).

## 7. WebSocket / tiempo real (`../socket`)

### 7.1 Modo colaborativo
- Presencia en un evento: avatares de teammates conectados al mismo programa;
  cursor compartido opcional en el Studio.
- Señales del store para presencia; OnPush en los componentes de preview.

### 7.2 Live preview de generaciones
- Suscripción a eventos de progreso de tareas (cola → render → listo) y
  actualización optimista del reel sin polling.

## 8. i18n / UX transversal

### 8.1 Onboarding guiado por evento
- Wizard de 3 pasos (crear evento → elegir ingredientes → primera generación)
  montado como ruta lazy en `modules/events` o como overlay del private layout.
- Diálogos con `[resizable]="true"` `[maximizable]="true"`.

### 8.2 Command palette global
- `Ctrl+K` para saltar entre módulos, buscar ingredientes y lanzar acciones
  del asistente. Componente shared; usa `ButtonHintService` como patrón de
  tooltip global.

### 8.3 Modo claro opcional
- El design system es oscuro permanente; explorar un tema claro solo para
  pantallas públicas (`home`, `legal`, `auth`) sin tocar el suite privada.

## 9. Integraciones externas

### 9.1 MCP como fuente de ideas para el front
- Las tools del servidor MCP (`POST /api/v1/mcp`) están pensadas para agentes
  externos, no para duplicar en el front. Idea permitida: mostrar en Admin
  qué tools se llamaron y desde qué cliente (telemetría de uso).

### 9.2 Webhooks de finalización
- Suscribir el front a callbacks del back cuando termina una generación de
  video (Higgsfield) para refrescar `my-generations` sin recargar.

---

## Prioridades sugeridas

| Prioridad | Idea | Motivo |
| --- | --- | --- |
| Alta | 1.1 Planificador conversacional | Reutiliza SSE existente, alto valor UX |
| Alta | 2.1 Storyboard | Núcleo del flujo eventos → programas → piezas |
| Media | 3.1 Versionado de ingredientes | Sin infra nueva |
| Media | 7.2 Live preview | Ya existe `GenerationEventsStore` |
| Baja | 8.2 Command palette | Costoso, valor diferido |

## Recordatorios de convenciones

- Cada idea nueva sigue la estructura `modules/{feature}/` con barrels y
  lazy loading; nada de importar componentes de feature en `app.routes.ts`.
- Estado con señales; prohibido `.mutate()`.
- Formularios reactivos + `ValidatorErrors` con `submitTick`.
- Antes de agregar bloques nuevos: compactar/redistribuir, no hacer scroll.
- Toda caja de texto editable lleva expander; toda imagen privada abre el
  visor global; todo `<p-dialog>` es resizable/maximizable.
- Verificar iconos en `styles.css` (`grep "md-<nombre>"`) antes de usarlos.
