# Cuadro comparativo — cómo está hoy vs cómo debe quedar

Todo lo de la columna «hoy» se midió abriendo la app de verdad, no leyendo código.
Las medidas son de pantalla de 1512×900 con sesión real de administrador.

---

## 1. Lo que ya está arreglado (hecho en esta sesión)

| Área | Antes | Ahora |
|---|---|---|
| Botón «Guía rápida» | Naranja inventado, con halo brillante, tapaba la paginación | Verde lima del sistema, sin halo, movido a la esquina inferior izquierda |
| Mensaje de error del teclado de arranque | Aparecía un aviso rojo en consola en cada carga | Eliminado de raíz |
| Dos pantallas invisibles | `/mis-modelos` y `/gpu` existían pero no había ningún botón que llevara a ellas | Agregadas al menú Admin («Mis modelos» y «Tu GPU») |
| Letra diminuta en Recursos | 78 textos por debajo de 12 píxeles | 1 |
| Letra diminuta en Generaciones | 77 textos por debajo de 12 píxeles | 1 |
| Letra diminuta en Studio | 33 textos por debajo de 12 píxeles | 9 |
| Botones pequeños en Generaciones | 14 botones más chicos que la yema del dedo | 5 |
| Botones pequeños en Studio | 35 botones más chicos que la yema del dedo | 16 |

---

## 2. Lo que falta, en orden de conveniencia

| # | Área | Cómo está hoy | Cómo debe quedar | Qué hay que hacer | Cuánto cuesta |
|---|---|---|---|---|---|
| 1 | Mensajes de la app | En Studio, en celular, se lee literalmente `STUDIO.ERR_LOAD_PROJECTS` en rojo. Es un mensaje sin traducir que se le muestra al cliente | El usuario lee «No se pudieron cargar los proyectos» | Reemplazar 471 llamadas de texto en 40 archivos por la forma que sí espera la traducción | 1 jornada |
| 2 | Mientras carga / si falla | La app no avisa si está cargando, y cuando algo falla no hay botón de reintentar. En Admin sin cliente elegido hay 800 píxeles de negro vacío | Esqueleto de la pantalla mientras carga, mensaje con botón «Reintentar» si falla, y una frase útil si no hay datos | Escribir los tres estados en las 5 pantallas principales (Studio, Proyectos, Recursos, Generaciones, Admin) | 2 jornadas |
| 3 | Lista de modelos | Mide 41 pantallas de alto. Para llegar al último hay que bajar mucho y no hay buscador ni páginas | Páginas de 20 en 20, como ya funciona en Admin → Modelos | Reusar la paginación que ya existe en otra pantalla | 2 horas |
| 4 | Recursos y Generaciones | Abren en modo «carrusel»: se ve una sola tarjeta legible a la vez. Con 200 recursos, encontrar uno es hojear | Abren en cuadrícula (se ven 12 de un vistazo). El carrusel queda como opción | Cambiar la vista por defecto y recordar la preferencia | 1 día |
| 5 | Nombres de las tarjetas | Los títulos son `hf_20261126_051731_8fe75d0b...png` o `Wan2.2-TI2V-5B-GGUF` | Un nombre que una persona entienda, con el nombre técnico al pasar el mouse | Agregar nombre legible + dato técnico en el tooltip | 1 día |
| 6 | Botones que faltan agrandar | Quedan 16 botones chicos en Studio (valoraciones de estrellas, esquinas de la tarjeta, selector de resolución) | Todos con al menos el tamaño del pulgar | Agrandar el área del clic sin cambiar el dibujo | 3 horas |
| 7 | Letra que quedó chica | 9 textos de 11 píxeles en Studio y en las tarjetas del carrusel | 12 píxeles | Subir el tamaño. Ojo: en las tarjetas del carrusel no se puede, porque la tarjeta crece y se desborda sobre la paginación — ahí hay que rediseñar la tarjeta primero | 4 horas |
| 8 | Mensajes de error del reel | Las tarjetas muestran «Error» en rojo, sin decir qué pasó ni qué hacer | «No se pudo generar el video. Reintentar» | Reemplazar el texto por un mensaje con acción | 3 horas |
| 9 | Fechas | Conviven dos formatos en la misma pantalla: «mar, nov 24» y «mar, 24 nov» | Un solo formato en toda la app | Unificar el formateo | 2 horas |
| 10 | Idioma mezclado | 25 textos están escritos en español directamente en el código, no traducibles. El asistente de pose arranca con instrucciones en inglés dentro de una app en español | Todo traducible, todo en el idioma elegido | Mover esos textos al archivo de traducciones | 1 día |
| 11 | Peso de la app | Al abrir descarga 1,46 MB antes de mostrar nada (el límite propio del proyecto es 1,2 MB). Además el instalador pesa 143 MB, con 15 MB de videos de cámara y 14 MB de un componente que casi nadie usa | Abrir con menos de 1,2 MB y cargar los videos solo cuando se piden | Cargar videos y visor bajo demanda; revisar una librería vieja (el generador de códigos QR) | 2 jornadas |
| 12 | Limpieza interna | 109 «parches forzados» de estilo, 5 lugares donde el ancho se calcula mal en celular, 5 archivos sin tipos definidos | Sin parches forzados, sin cálculos frágiles | Limpieza gradual, sin apuro | 2 jornadas |

---

## 3. Qué NO hay que tocar

Todo esto funciona y es lo que hace que la app se reconozca como Synappta:

- La paleta gris + verde lima y el modo oscuro por defecto.
- La tipografía Lato y su escala.
- El menú de tres grupos: Estudio / Biblioteca / Admin.
- Los contrastes de color: los 115 colores del sistema pasan la norma de accesibilidad en claro y en oscuro. Cero fallos.
- La estructura del código: es de las más ordenadas que se pueden encontrar (72 de 73 pantallas siguen el patrón, no hay listas sin identificador, no hay ventanas sin poder redimensionar).

---

## 4. Orden recomendado

1. **Mensajes sin traducir (#1)** — es lo único que el cliente ve como un error evidente.
2. **Estados de carga y error (#2)** — cambia la sensación de solidez de toda la app.
3. **Lista de modelos y vista en cuadrícula (#3 y #4)** — donde el usuario pierde más tiempo hoy.
4. **El resto (#5 a #12)** — pulido, se puede hacer de a poco sin frenar el producto.
