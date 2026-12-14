# AGENTS.md

Instrucciones para agentes de IA que trabajan en este repositorio. Léelas antes de tocar código.

## Proyecto

- **Stack:** Angular 21 + TypeScript en modo estricto, componentes standalone, SSR (App Engine).
- **Despliegue:** Netlify vía `@netlify/angular-runtime` (el `src/server.ts` es el handler).
- **Estilos:** Tailwind CSS v4 (utilities en templates, estilos globales en `src/styles.css`).
- **Testing:** Vitest con `@angular/build:unit-test` (entorno `jsdom`).
- **Formato:** Prettier. Package manager: `npm` (npm@11).

## Comandos

| Comando                  | Descripción                                 |
| ------------------------ | ------------------------------------------- |
| `npm start`              | Servidor de desarrollo con SSR (`ng serve`) |
| `npm run build`          | Build de producción (SSR)                   |
| `npm run build:dev`      | Build con configuración `dev` (SSR)         |
| `npm test`               | Tests unitarios (Vitest)                    |
| `npx prettier --write .` | Formatear todo el proyecto                  |

> Antes de dar una tarea por terminada, corre `npm run build` y `npm test`. Si no pasan, no está terminada.

## Commits

- Usa **Conventional Commits** (`feat`, `fix`, `docs`, `chore`, `refactor`, …), en inglés e imperativo, < 72 caracteres.
- Un cambio lógico por commit; no mezcles refactors o arreglos no relacionados.
- **Al commitear y hacer push, actualizá la versión antes de push**. Si el repo tiene versionamiento (`package.json`, `Cargo.toml`, `pyproject.toml`, `__version__`, etc.), subí la versión en un commit `chore` dedicado, separado del commit de código.
- En `front-synappta` la versión de `package.json` alimenta `APP_VERSION` en `src/environments/*` cada vez que corre `npm run env` (prebuild/prewatch); el build la pisa, así que **no** la copies a mano.
- **Prohibido comitear cambios en `src/environments/`**: son artefactos generados por `scripts/generate-env.ts`. Si el build los modifica, descartarlos antes de commitear (`git checkout -- src/environments`). Solo se comitean cuando cambia la estructura del archivo (nueva variable o target en `scripts/generate-env.ts`).

## TypeScript

- `strict` está activado en `tsconfig.json` (`strictTemplates`, `strictInjectionParameters`, etc.). El código nuevo debe cumplirlo.
- Preferir inferencia de tipos cuando sea obvia.
- Prohibido el tipo `any`; usar `unknown` cuando el tipo es incierto.
- Preferir `readonly` en properties y arrays que no mutan.

## Angular

- Componentes **standalone**. No se escribe `standalone: true` en el decorator: es el default en Angular 20+.
- No usar NgModules nuevos; la app es standalone.
- Estado con **señales**: `signal`, `computed()`, `input()`, `output()`. No usar decoradores `@Input`/`@Output`.
- `changeDetection: ChangeDetectionStrategy.OnPush` en todo `@Component`.
- No usar `@HostBinding`/`@HostListener`: declarar las host bindings en el objeto `host` del decorator.
- `NgOptimizedImage` para imágenes estáticas (no funciona con imágenes base64 inline).
- Formularios **reactivos** de preferencia.
- No usar `ngClass`/`ngStyle`: usar bindings `[class]` y `[style]`.
- Rutas con **lazy loading** (`loadChildren`/`loadComponent`) por módulo. No importar componentes de feature directamente en `app.routes.ts`.
- En templates usar control de flujo nativo (`@if`, `@for`, `@switch`) con `track` en `@for`; nunca `*ngIf`/`*ngFor`/`*ngSwitch`.
- No asumir globals en templates (ej. `new Date()`, `Math`): exponerlos desde el componente.

## Accesibilidad

- Pasar AXE sin errores y cumplir WCAG AA (foco, contraste, roles y ARIA).
- Un `<label>` asociado por campo de formulario, con `aria-invalid`/`aria-describedby` cuando haya errores de validación.

## Estado

- Señales para estado local de componente; `computed()` para estado derivado; transformaciones puras y predecibles.
- Para mutar señales usar `set()`/`update()`. **Prohibido** `.mutate()`.

## ValidatorErrors

Componente en `src/app/shared/components/validation-errors/` para mostrar errores de validación de formularios reactivos. Se usa con `<validator-errors [control]="...">` junto al input del campo.

### Uso básico

```html
<label for="username">Usuario</label>
<input
  pInputText
  id="username"
  formControlName="username"
  [invalid]="form.get('username') | formControlErrorClass"
/>
<validator-errors
  [control]="form.get('username')"
  [label]="'AUTH.USERNAME_LABEL' | translate"
  [submitTick]="submitted()"
/>
```

### Reglas obligatorias

- El padre debe exponer una señal numérica de submit y actualizarla en `onSubmit()` **después** de `markAllAsTouched()`:
  ```typescript
  protected readonly submitted = signal(0);

  protected onSubmit(): void {
    this.form.markAllAsTouched();
    this.submitted.update((v) => v + 1);
    ...
  }
  ```
  Sin `[submitTick]`, en modo zoneless la plantilla no se re-evalúa al hacer submit y los errores no aparecen.
- Pasar siempre `[label]` con la etiqueta del campo **traducida** (usa `| translate`).
- El template así declarado **no re-evalúa los errores** si el componente usa getters que leen propiedades no-señal de `AbstractControl`. Si se modifica `ValidatorErrors`, mantener el patrón de `computed()` + `effect` sobre `control.events`; ver `validator-errors.component.ts`.
- Opcionalmente acompañar el input con `[invalid]="form.get('campo') | formControlErrorClass"` para marcarlo como inválido (pipe `formControlErrorClass` en `@core/pipes`).

### Inputs disponibles

| Input                                                                     | Tipo                      | Descripción                                                         |
| ------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------- |
| `control`                                                                 | `AbstractControl \| null` | Control a validar (`form.get('campo')`)                             |
| `label`                                                                   | `string`                  | Etiqueta del campo traducida (se inyecta en el mensaje)             |
| `submitTick`                                                              | `number`                  | Señal de submit del padre (ver reglas arriba)                       |
| `required`/`minlength`/`maxlength`/`pattern`/`email`/`min`/`max`/`unique` | `string`                  | Key i18n o texto custom para sobrescribir el mensaje por validación |
| `omitErrors`                                                              | `string[]`                | Errores que no se renderizan (`[omitErrors]="['required']"`)        |
| `customErrors`                                                            | `{ type, message }[]`     | Errores custom por tipo                                             |
| `customErrorType`/`customErrorMessage`                                    | `string`                  | Key y mensaje de un error custom único                              |

### Errores por defecto (i18n)

Sin inputs de personalización usa las claves `ALERTS.*` de `src/assets/i18n/{es,en}.json` (`REQUIRED`, `MAJOR`, `MINOR`, `PATTERN`, `INVALID_EMAIL`, `MIN_VALUE`, `MAX_VALUE`, `UNIQUE`).

## Servicios

- Una sola responsabilidad por servicio, `providedIn: 'root'`.
- Usar `inject()` (función), nunca inyección por constructor.
- Separación de capas:
  - **Service**: capa de negocio. Orquesta repos, transforma datos y expone a los componentes.
  - **API Repository**: única capa que toca `HttpClient` y conoce la URL del backend.
- Los componentes **nunca** inyectan un repository directamente; siempre a través del service.

## Environments

- Cuatro ambientes definidos por `fileReplacements` en `angular.json`:
  - **local** — configuración `development` (`ng serve`) → `src/environments/environment.ts`
  - **localhost** — configuración `local` (`npm run start:local`) → `src/environments/environment.local.ts` (API `http://localhost:8099/api/v1`)
  - **dev** — configuración `dev` (`npm run build:dev`) → `src/environments/environment.dev.ts`
  - **prod** — configuración `production` (`npm run build`) → `src/environments/environment.prod.ts`
- `scripts/generate-env.ts` (`npm run env`) corre **solo** en `prebuild`/`prebuild:dev`/`prewatch`; **no** en `ng serve` ni en `ng test`. Los `src/environments/*.ts` commiteados son la base; si necesitás regenerarlos a mano, usá `npm run env`.
- **No se comitean los cambios** que el build genera en `src/environments/` (ver Commits). Tampoco se reescribe `.env.example`: es un archivo maintainido a mano.
- Importarlos siempre con el alias `@env/environment` (nunca con rutas relativas).
- La API base se lee de `environment.apiUrl` en los API repositories.

## SSR / Netlify

- No usar `window`, `document` ni `navigator` en código server-side. Usar el token `DOCUMENT` de `@angular/platform-server`.
- El SSR se despliega en Netlify con `@netlify/angular-runtime`; `src/server.ts` expone el handler de App Engine. No cambiarlo a otro runtime sin actualizar el deploy.
- Con SSR, las páginas renderizadas no pasan por los redirects de `netlify.toml`. Usar Angular Router (`redirectTo`) para los redirects de la app.

## Arquitectura de módulos

Cada feature vive en `src/app/modules/{moduleName}/` con esta estructura:

```
src/app/modules/{moduleName}/
├── {moduleName}.routes.ts
├── interfaces/
│   ├── {moduleName}.interface.ts
│   └── index.ts
├── repositories/
│   ├── {moduleName}-api.repository.ts
│   └── index.ts
├── services/
│   ├── {moduleName}.service.ts
│   └── index.ts
└── ui/
    └── {feature}/
        ├── {feature}.component.ts
        └── {feature}.component.html
```

Reglas de barrels (`index.ts`):

- `interfaces/index.ts` — exporta todos los interfaces de la feature con `export * from ...`.
- `services/index.ts` — exporta solo el business service, **nunca** el API repository.
- `repositories/index.ts` — exporta el API repository (opcional, solo si se necesita acceso directo).
- `ui/` organiza las sub-secciones visuales de las features.

Ejemplo:

```typescript
// app.routes.ts
export const routes: Routes = [
  {
    path: 'agency',
    loadChildren: () => import('@modules/agency/agency.routes').then((m) => m.agencyRoutes),
  },
];

// modules/agency/interfaces/index.ts
export * from './agency.interface';

// modules/agency/services/index.ts
export * from './agency.service';

// modules/agency/repositories/index.ts
export * from './agency-api.repository';
```

## Core y Shared

Código transversal que NO pertenece a una feature concreta:

**Core structure:**

```
src/app/core/
├── constants/       # App constants (@constants/*)
├── enums/           # Enumerations (@enums/*)
├── guards/          # Route guards (@guards/*)
├── interceptors/    # HTTP interceptors (@interceptors/*)
├── interfaces/      # TypeScript interfaces (@interfaces/*)
├── pipes/           # Custom pipes (@pipes/*)
├── repositories/    # Repository implementations (@repositories/*)
└── services/        # Global services (@services/*)
```

**Shared structure:**

```
src/app/shared/
├── components/      # Shared UI components (@shared/components/*)
├── services/        # Shared services (@shared/services/*)
└── utils/           # Shared utilities (@shared/utils/*, @utils/*)
```

Reglas:

- `core/` y `shared/` no importan nunca desde `modules/`. Solo los `modules/` importan de `core/` y `shared/`.
- Imports cross-cutting con aliases de `tsconfig.json` (`@modules/*`, `@constants/*`, `@enums/*`, `@guards/*`, `@interceptors/*`, `@interfaces/*`, `@pipes/*`, `@repositories/*`, `@services/*`, `@shared/components/*`, `@shared/services/*`, `@shared/utils/*`, `@env/*`). Nunca rutas relativas hacia `core/`, `shared/` o `environments/`.
- En `core/` y `shared/` también aplican los barrels (`index.ts`) para publicar lo que se consume desde fuera.

## Testing

- Tests con Vitest, colocated como `*.spec.ts` junto al archivo que prueban.
- Para tests de repos usar `provideHttpClientTesting()` y `HttpTestingController`.
- Para tests de components que consumen `HttpClient`, usar `provideHttpClient()` (o el mock del service).

## Estilos

- Tailwind CSS v4: utilities en los templates. No inventar colores arbitrarios fuera de la paleta sin justificación.
- No usar `ngStyle` para estilos dinámicos simples; usar bindings `[style]` o clases condicionales con `[class]`.

## Sin scroll: reorganizar antes de desplazar (regla permanente)

El objetivo del layout es que **el contenido de una pantalla entre sin scroll
vertical**. Antes de agregar un panel, una fila o un bloque nuevo, preguntarse
qué se puede compactar o redistribuir.

- **Filtros, selectores y controles de parámetros van compactos y en fila**
  (`min-height` ~2.75rem), no como tarjetas grandes apiladas: cada 20px que
  ocupa un control es un 20px que pierde el campo de trabajo.
- **El campo principal absorbe el espacio libre**: el prompt del Studio crece
  con `field-sizing: content` hasta `46vh` (no se queda en 76px).
- Si algo no entra, primero probar: compactar controles, mover opciones a un
  menú/popover, usar dos columnas, o subir el dato a una fila existente. El
  scroll queda como último recurso, y sólo para listas largas que el usuario
  espera recorrer (reel, logs, galería).
- Una caja chica nunca es excusa para dejar contenido inaccesible: para eso
  está el botón de expansión (siguiente sección).

## Cajas de texto expandibles (regla permanente)

Toda caja de texto editable (`<textarea>`) de la app tiene un botón flotante en
su esquina superior derecha que la abre en un editor centrado al **60% de la
altura de la pantalla**.

- Lo provee `TextareaExpanderComponent` (`shared/components/textarea-expander`),
  montado **una sola vez** en el layout privado. No se cablea por campo: decora
  el textarea que recibe foco (listener delegado en `document`, mismo patrón que
  `image-lightbox`).
- El valor viaja por el DOM (`value` + evento `input`), así que funciona igual
  con `FormControl`, `ngModel` o `[value]`; el componente no conoce formularios.
- Para excluir una caja concreta: `data-no-expand`.

## UI rescalable (regla permanente)

Todo módulo, panel, caja de texto y ventana debe poder expandirse o contraerse,
como una ventana de Windows, salvo que rescalarlo rompa la app. Aplica a toda
herramienta nueva y a las existentes.

- **Layouts de dos columnas** (`studio-shell` de Herramientas): usar la
  directiva `SplitResizableDirective` (`[appSplitResizable]`). Crea un gutter
  arrastrable entre los dos primeros hijos, soporta teclado (flechas, Home) y
  doble clic para resetear, y persiste el ancho por ruta en `localStorage`.
  Oculto en ≤1100px. Importarla en el componente y agregar el atributo al shell.
- **Paneles** `.panel`: resize vertical nativo con `overflow: auto`
  (implementado globalmente en `styles.css`). Mantener la clase `.panel` en
  contenedores de workspace para heredarlo.
- **Cajas de texto**: `.p-textarea`, `.pose-textarea` y `.ed-input` tienen
  `resize: vertical` global. Los textareas con `appAutogrow` conservan
  `resize: none` porque su alto lo calcula la directiva.
- **Diálogos**: todo `<p-dialog>` lleva `[resizable]="true"` y
  `[maximizable]="true"`. No dejar diálogos fijos sin justificación.
- **Ventana flotante del asistente**: `.assistant-panel` es `resize: both`.
- **Componentes nuevos**: si un contenedor no encaja en los casos anteriores,
  usar la clase global `.ui-resizable` (resize en ambos ejes) siempre que el
  layout lo soporte.
- El layout de 3 columnas del Studio ya tiene sus propios gutters
  (`--col-left`/`--col-right`) con persistencia; no duplicar ahí.
- Si un elemento concreto no puede rescalarse (p. ej. una grilla de tarjetas),
  documentar el motivo en el commit/PR. La regla por defecto es que sí.

## Prompts editables y bilingües (regla permanente)

- Toda caja de texto que muestre un prompt debe ser **editable in-place**
  (textarea con overlay coloreado y scroll espejado), no solo de lectura. El
  usuario ajusta una sección chica sin recrear todo el prompt.
- Los prompts finales se editan y copian sin pasar por «Recrear»; «Recrear» se
  usa para aplicar look/cámara por toma o una instrucción del chat.
- Cada prompt ofrece traducción **EN↔ES** preservando `@tags`, `TIMECODE`,
  headers `PROMPT n de N` y saltos de línea.
- Cerebro por defecto: **Deepseek v4.1 Flash 1017**
  (`openrouter/deepseek/deepseek-v4.1-flash-1017`). Los generadores de imagen y
  video no cambian.

## Saldos de proveedores (navbar)

- El navbar muestra badges con el logo de OpenRouter y Higgsfield; el saldo se
  revela al hacer clic, nunca en texto permanente.
- OpenRouter devuelve saldo real (`GET /credentials/balances`); Higgsfield solo
  expone gasto mensual (`usage_only`). No inventar un saldo de Higgsfield.

## Buenas prácticas generales

- Componentes pequeños y con una sola responsabilidad.
- Nombres: kebab-case para archivos, PascalCase para clases/interfaces, camelCase para variables y funciones.
- Imports relativos dentro de cada módulo; `app.routes.ts` y los archivos cross-layer usan los aliases de tsconfig (`@modules/*`, `@shared/*`, etc.), no rutas relativas hacia `core/`, `shared/` o `environments/`.
- No agregar comentarios innecesarios; el código debe ser autoexplicativo.

## Gotchas verificados en este proyecto (no improvisar)

- **Iconos**: subset local Material Icons con mapping manual `.md-*` en
  `styles.css`. Antes de usar un icono nuevo, verificar que exista:
  `grep "md-<nombre>" src/styles.css`. Confirmados: `md-close`, `md-check`,
  `md-remove`, `md-delete`, `md-refresh`, `md-visibility`, `md-movie`,
  `md-place`, `md-inventory_2`, `md-person`, `md-expand_more`, `md-image`,
  `md-grid_view`, `md-label`, `md-add`, `md-search`, `md-chevron_right`,
  `md-cancel`, `md-block`, `md-work`, `md-photo_library`, `md-play_arrow`.
- **PrimeNG 21.1.10**:
  - `p-tabs`: `styleClass` NO aplica en el tablist; usar `class` directo.
  - `p-selectbutton`: renderiza cada opción como `p-togglebutton` (los
    selectores CSS van contra `p-togglebutton.section-toggle`, no contra
    un contenedor); para contenido custom usar el slot `<ng-template #item
let-option>`.
  - `p-datepicker`: rompe SSR (NG0502) — evitar.
  - `p-dialog` controlado con signal + `(visibleChange)`.
  - En templates NO existe `Boolean` (TS2339) ni globals (`Math`, `Date`).
- **Build + serve**: para compilar mientras `ng serve` corre, usar
  `NG_BUILD_CACHE=0 npx ng build --configuration development` (el build
  normal envenena `.angular/cache`). Si `ng serve` sirve template viejo
  aunque el archivo esté bien: matar el listener (:4200) y relanzar.
- **Tooltips**: PrimeNG `Tooltip` importado como `Tooltip` desde
  `primeng/tooltip`; el fade-in usa rAF (en el panel preview puede quedarse
  en opacity 0 — artefacto del entorno, no un bug). Además existe un tooltip
  global de botones (`ButtonHintService`, montado en `App`): al hover/focus
  muestra `data-hint` del botón (o de un ancestro) y, si no hay, cae a
  `aria-label`/`title`/texto visible. No lo inicialices por componente: se
  instancia una sola vez en el root. Para una explicación propia usá
  `[attr.data-hint]="'MODULO.CLAVE' | translate"`; se omite solo si el
  elemento ya muestra un `pTooltip` de PrimeNG. `data-no-hint` desactiva el
  tooltip en un subárbol.
- **Login E2E**: `POST /api/v1/auth/login-tenant` `{username, password,
tenant_id: 1}` con credenciales de `.env.e2e`. El password contiene un
  en-dash U+2013: curl desde terminal lo rompe — usar Node/fetch (en
  preview_evaluate escribirlo como `\u20135`).
- **Tipos de recursos**: las secciones de referencia viven en
  `library.interface.ts` (`ASSET_SECTIONS`, claves `character`/`location`/
  `props`) y el matching por tipo se hace con `assetMatchesSection()`
  (categoría **o** ingrediente tipado; `IngredientType` usa `prop` singular).
- **Chat del asistente (/agency)**: el back emite eventos SSE `tool`
  (status `running|ok|error`, con `task_id` cuando encola generaciones);
  `applyToolEvent()` en `agency.component.ts` los muestra como chips de
  actividad y engancha el `task_id` al `GenerationEventsStore` (reel y
  campana siguen la generación). El turno del asistente puede encadenar
  varias herramientas: el timeout del fetch es 120s, no 45s.
- **Servidor MCP remoto**: `POST /api/v1/mcp` (Streamable HTTP stateless)
  expone el dominio a agentes externos con el mismo JWT del login. No
  duplicar esas tools en el front: son para clientes MCP (Claude/Codex).
- **Miniaturas (regla permanente)**: toda imagen de contenido en las rutas
  privadas (Agency, Studio, Proyectos, Recursos, Herramientas y futuras)
  debe abrir el visor global al tocarla. El visor vive en
  `shared/components/image-lightbox` (montado en el layout privado) y escucha
  clicks a nivel documento; no hace falta cablear cada `<img>`. Las imágenes
  que ya son controles (`button`, `label`, `a`, `[role="button"]`, etc.)
  conservan su acción; para excluir una imagen concreta usar
  `data-no-lightbox`, y para que el visor use la versión full-res en vez de
  la miniatura, agregar `data-full-src`.
