# Apps Script de la Pokédex

`Codigo.gs` es el receptor de las fotos. Esta copia es la de referencia; la que
se ejecuta vive en Google, enlazada a la hoja `Pokédex boda`. **Si cambias una,
cambia la otra**, o dejarán de coincidir sin que nadie se entere.

## Por qué existe

GitHub Pages es estático: no hay servidor donde recibir archivos. Google Forms
tampoco vale, porque su pregunta de "subir archivo" exige que el invitado entre
en Google desde el propio formulario y no admite envíos externos.

## Cómo se despliega

1. Abre la hoja `Pokédex boda` → **Extensiones → Apps Script**.
2. Pega el contenido de `Codigo.gs` y guarda.
3. **Implementar → Nueva implementación → Aplicación web.**
   - Ejecutar como: **Yo**.
   - Quién tiene acceso: **Cualquier usuario**.
4. Autoriza los permisos (Drive y Hojas de cálculo).
5. Copia la URL `https://script.google.com/macros/s/.../exec`.

Cada vez que toques el código: **Implementar → Administrar implementaciones →
editar (lápiz) → Versión: Nueva versión → Implementar**. Si te saltas ese paso
la URL sigue sirviendo la versión antigua y parece que tu cambio no ha hecho
nada. Es el error clásico de Apps Script.

Para saber qué versión hay puesta, **abre la URL `/exec` en el navegador**: el
`doGet` devuelve el diagnóstico (qué hoja ve, cuántos retos, si la cuenta
maestra está configurada). Se puede mirar desde el móvil y no expone nada
privado.

## Lo que hay que rellenar antes

- `CLIENT_ID`: el ID de cliente OAuth, cuando esté creado. Mientras ponga
  `PENDIENTE`, **ningún envío se aceptará**: es a propósito, para no aceptar
  fotos sin identidad verificada.
- `FOLDER_ID`: ya puesto.
- `ADMIN_EMAIL`: **no va en el código.** Este fichero está versionado en un
  repositorio público, así que el correo de la cuenta maestra se guarda en las
  propiedades del proyecto: **Configuración del proyecto → Propiedades de la
  secuencia de comandos → Añadir propiedad**, clave `ADMIN_EMAIL` y valor el
  correo. Admite **varias cuentas separadas por comas**
  (`uno@gmail.com, dos@gmail.com`), y todas tienen los mismos permisos. Sin ella el panel no deja entrar a nadie y los retos se quedan como
  estén, que es el fallo más prudente de los dos posibles.

## Los retos de los gimnasios

Qué gimnasios están abiertos **no se decide en la web**: es un estado
compartido, porque cuando los novios abren un reto tiene que abrirse para los
ciento y pico invitados a la vez. Vive en la pestaña `Gimnasios` de la hoja.

### Puesta en marcha, una sola vez

En el editor de Apps Script, selecciona `prepararGimnasios` en el desplegable
de funciones y pulsa **Ejecutar**. Crea la pestaña con los ocho retos, los seis
primeros abiertos y los dos últimos bloqueados. Si la pestaña ya existe no la
toca, para no borrar los textos ya escritos.

| Columna | Para qué |
|---|---|
| `id` | Empareja la fila con la tarjeta de la web. Tiene que coincidir con `src/data/pokedex.ts` |
| `bloqueado` | Casilla. Marcada = el invitado solo ve el candado y el cartel |
| `reto` | Título. **Se puede dejar vacía**: si lo está, manda el texto de la web |
| `descripcion` | El texto del líder del gimnasio, igual |
| `actualizado` | Lo escribe el panel; es informativo |
| `abre` | Opcional. Hora a la que el reto se abre solo (ver abajo) |

### Apertura a una hora fija

En la columna `abre` (la F) se puede escribir cuándo se abre solo un reto:
basta con la hora (`22:00`), que se entiende del 26 de diciembre de 2026 en
hora de España, o una fecha y hora completas. Vacía, el reto solo se abre a
mano.

Cuando llega la hora, la primera petición que recibe el Apps Script desmarca la
casilla `bloqueado` y escribe `actualizado`. No hay activadores de tiempo que
autorizar. La copia en caché caduca justo a esa hora, así que no se retrasa los
30 segundos habituales.

El panel sigue mandando:

- Si se abre a mano antes de la hora, a esa hora no pasa nada.
- Si se cierra a mano **después** de que se haya abierto solo, se queda cerrado:
  solo se abre solo una vez, cuando nadie lo ha tocado desde esa hora.
- Para que no se abra, se borra la hora de la columna.

El diagnóstico (abrir la URL `/exec`) dice en `programados` cuántos quedan por
abrir y a qué horas, sin decir cuáles. Sirve para comprobar que la hora escrita
se ha entendido bien.

La respuesta de `retos` lleva esa hora en cada reto bloqueado que la tenga
(`abre`, solo si todavía no ha pasado) y la hora del servidor (`ahora`). Con eso
la pantalla de gimnasios pinta una pestaña con la cuenta atrás debajo de cada
uno, corrigiendo el reloj del móvil si va mal. Al llegar a cero vuelve a
preguntar al Apps Script (con un retraso al azar de hasta 4 s, para no llegar
todos a la vez), así que el reto se abre en pantalla sin recargar. Las aperturas
a mano, en cambio, se ven al recargar.

### Dónde vive el texto de los retos

En la web, en `src/data/pokedex.ts`, los ocho. Esta pestaña decide **si un reto
está abierto**, no qué dice.

## Los Pokémon atrapados del gimnasio 6

El reto 6 esconde ocho Pokémon por la fiesta, y quién está ya cazado es
**estado compartido** por el mismo motivo que los bloqueos: cuando alguien
encuentra uno, el sello de "¡Atrapado!" tiene que caer en el móvil de todos.
Vive en la pestaña `Buscados`.

Sólo la cuenta maestra los marca, desde el panel. El invitado los ve: en su
pantalla los cuadrados no tienen interruptor, abren el cartel de "se busca".

### Puesta en marcha, una sola vez

Igual que los retos: selecciona `prepararBuscados` en el desplegable de
funciones y pulsa **Ejecutar**. Crea la pestaña con los ocho, todos sueltos. Si
ya existe, no la toca.

| Columna | Para qué |
|---|---|
| `id` | Empareja la fila con el cuadrado de la web. Tiene que coincidir con `BUSCADOS` en `src/data/pokedex.ts` |
| `atrapado` | Casilla. Marcada = sello de "¡Atrapado!" y foto en gris |
| `actualizado` | Lo escribe el panel; es informativo |

Mientras esta pestaña no exista, la web sigue funcionando: los retos se sirven
igual y los ocho salen sueltos. `?accion=diagnostico` lo dice en la clave
`buscados`.

Que el texto esté en el repositorio (que es público) significa que un invitado
con ganas puede leer los dos retos bloqueados mirando el código fuente antes de
que se abran. Es una decisión tomada a conciencia: a cambio, la pantalla de
gimnasios se lee entera aunque el móvil se quede sin cobertura en el Valle de
Lecrín o el Apps Script no conteste, que el día de la boda pesa más.

Las columnas `reto` y `descripcion` son un apaño para el mismo día: si vienen
escritas, mandan sobre el texto de la web. Sirve para corregir una errata sin
volver a desplegar la página.

### Quién puede cambiarlos

Solo las cuentas guardadas en la propiedad `ADMIN_EMAIL` (una o varias,
separadas por comas). La comprobación es aquí,
contra el correo del token que Google ha verificado: la web se limita a
preguntar y a pintar lo que se le responda.

Ese correo no está ni en el repositorio ni en el HTML publicado: solo en las
propiedades del proyecto de Apps Script, que no se comparten. Desde fuera no hay
forma de saber cuál es, ni de deducir que existe una cuenta maestra.

Los novios abren y cierran retos desde `/panel/`, una página a la que **no
enlaza nada**. También se puede hacer marcando la casilla `bloqueado` a mano en
la hoja, que es el plan B si el móvil no coopera el día de la boda.

Los invitados leen el estado sin identificarse: los gimnasios están abiertos a
todo el mundo. La respuesta se guarda medio minuto en la caché del script,
porque ese día la piden todos los móviles a la vez y las ejecuciones
simultáneas son el recurso escaso.

## La sesión de los invitados

El token de Google **caduca a la hora**, y la boda dura bastante más. Por eso,
nada más entrar con Google, la web lo cambia por un **pase** propio (acción
`sesion`) que firma este script y que vale todo el día. Desde ahí, la Pokédex,
las medallas y el panel se identifican con el pase.

- El pase lleva el `sub`, el nombre y una **huella** (SHA-256) del correo, no el
  correo: la web sigue sin conocer el correo de nadie. Con esa huella el panel
  reconoce a las cuentas maestras; quitar un correo de `ADMIN_EMAIL` le retira
  el mando en el acto.
- Se firma con la propiedad `SESION_SECRETO`, que **se crea sola** la primera
  vez. Borrarla o cambiarla invalida todos los pases: cada invitado tendría que
  volver a entrar con Google una vez.
- Si el servidor no reconoce la identidad (un pase falso, o el token caducado de
  quien entró con una versión anterior), la Pokédex y el panel abren el botón de
  Google en vez de dar un error.

## Medallas y clasificación

Cuando un invitado que ha entrado con Google marca o desmarca una medalla, la
web manda la lista entera (acción `medallas`). Se guarda en la pestaña
`Medallas`, que **se crea sola** con el primer envío, añadiendo una fila cada
vez: manda la última de cada invitado, igual que con las capturas.

| Columna | Para qué |
|---|---|
| `Fecha` | Cuándo llegó |
| `Sub` | Quién, por su identificador de Google |
| `Nombre` | Su nombre de Google |
| `Medallas` | Los `id` de los retos conseguidos, separados por comas |

La acción `clasificacion`, solo para las cuentas maestras, junta por invitado
las capturas de `Capturas` (de cada hueco manda la última fila; sin
`FicheroID` es que la quitó) y las medallas de `Medallas`. La pinta la página
`/clasificacion`, a la que se llega con el botón «Ver clasificación» del panel,
y se refresca cada minuto.

Las medallas se marcan a mano y nadie las comprueba: la clasificación cuenta lo
que cada uno dice haber hecho.

### Puntos a mano del gimnasio 5

Hay dos clasificaciones independientes, que no se suman: la de la **Pokédex**
(1 punto por foto) y la de los **retos** (1 punto por medalla). La excepción
son los retos de `PUNTOS_MAXIMOS` (hoy solo `alakazam`, el gimnasio 5): su
medalla no da nada, y solo cuentan los puntos que ponen los novios desde
`/puntos`, de 0 a 5 y de medio en medio (2,5 vale). La
acción `puntuar`, solo para las cuentas maestras, añade una fila a la pestaña
`Puntos`, que se crea sola:

| Columna | Para qué |
|---|---|
| `Fecha` | Cuándo se puso |
| `Sub` | A quién |
| `Nombre` | Su nombre, para leer la hoja a simple vista |
| `Reto` | El `id` del reto (`alakazam`) |
| `Puntos` | De 0 a 5, de medio en medio. Vacía = se le quitó la nota |

Manda la última fila de cada invitado y reto. El máximo vive en dos sitios que
tienen que coincidir: `PUNTOS_MAXIMOS` aquí y `puntosMaximos` en
`src/data/pokedex.ts`. La cuenta de puntos está en `src/lib/puntuacion.ts`.

## Decisiones que conviene no deshacer

**Las fotos son privadas.** Nunca se comparten por enlace. Cuando alguien entra
desde otro móvil, es el script quien se las devuelve tras comprobar que son
suyas. Si algún día se marcan como "cualquiera con el enlace" para ir más
rápido, esas fotos quedan accesibles para quien tenga la URL.

**La pestaña `Capturas` solo se escribe añadiendo filas.** Nunca se modifica
ninguna. Es lo que permite que cincuenta personas suban fotos a la vez sin
pisarse. El recuento del ganador sale de las fórmulas de la pestaña `Resumen`,
no del script.

La pestaña `Gimnasios` sí modifica filas, pero ahí solo escribe la cuenta
maestra y con un `LockService` de por medio: son ocho filas y un único dedo, no
cincuenta móviles.

**No se guarda el correo de nadie**, solo el identificador interno de Google
(`sub`) y el nombre de la cuenta. El correo se lee de un token para reconocer a
la cuenta maestra y se queda en memoria mientras dura la petición: no se
escribe en ninguna hoja ni se le devuelve a la web.

## Límites que importan

| | |
|---|---|
| Ejecuciones simultáneas | **30** — el cuello de botella real |
| Tamaño por petición | ~50 MB (las fotos van a ~80 KB) |
| Espacio en Drive | 15 GB compartidos con Gmail |

Lo de las 30 ejecuciones importa el día de la boda: si se anuncia una hora
límite para enviar, los envíos se amontonan en ese minuto y parte fallarán. La
web reintenta con espera aleatoria, pero conviene no anunciar una hora exacta.
