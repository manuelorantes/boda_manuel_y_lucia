# Boda Lucía y Manuel

Web de la boda del **26 de diciembre de 2026** en Señorío de Nevada (Granada).
Los invitados llegan escaneando el QR impreso en su entrada.

Hecha con [Astro](https://astro.build), estática, mobile-first, publicada en GitHub Pages.

## Las páginas

| Ruta | Entrada | Diferencias |
|---|---|---|
| `/` | General | — |
| `/vip` | VIP | El título dice "Entrada VIP" y el formulario añade la pregunta de alojamiento |
| `/panel` | — | Panel de los novios para abrir y cerrar retos. **No lo enlaza nada** |
| `/clasificacion` | — | Dos clasificaciones independientes, Pokédex y retos, solo para las cuentas maestras. Solo la enlaza `/panel` |
| `/puntos` | — | Puntos a mano (0 a 5, con medios) del gimnasio 5, solo para las cuentas maestras. Solo la enlaza `/panel` |

La página general **no contiene ninguna referencia al alojamiento**: el paso ni siquiera
se renderiza en su HTML.

> **Ojo:** GitHub Pages es un hosting público. `/vip` es una URL accesible para
> cualquiera que la escriba, y el JS del formulario es compartido entre ambas
> páginas. Si el contenido VIP debe ser realmente reservado, esta pila no lo
> protege; haría falta otra solución.

`/panel` es distinto: ahí lo que protege no es la URL sino el Apps Script, que
solo obedece a la cuenta maestra. Ninguna página de invitado lo enlaza ni lo
menciona, y en su HTML y su JavaScript no aparecen ni el panel ni la palabra
"admin". El correo de esa cuenta tampoco está en este repositorio: vive en las
propiedades del proyecto de Apps Script. Ver `apps-script/README.md`.

## Desarrollo

Requiere **Node 22.12 o superior** (lo exige Astro 7; ver `.nvmrc`).

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # comprueba tipos y genera dist/
npm run preview  # sirve dist/ en local
```

### Variables de entorno

Los teléfonos de contacto **no están en el repositorio**, porque es público.
Hay que crear un `.env` en la raíz (ya está en `.gitignore`):

```bash
TEL_LUCIA=+34XXXXXXXXX
TEL_MANUEL=+34XXXXXXXXX
```

Los teléfonos en formato internacional y sin espacios. Si falta alguno **el
build falla a propósito**: el bloque CONTACTO es contenido esencial, así que
preferimos que un despliegue mal configurado se caiga y deje en pie la versión
anterior, antes que publicar la invitación sin forma de contactar.

En CI los mismos valores llegan desde los secretos del entorno `github-pages`
(Settings > Environments > github-pages, con esos dos nombres); el workflow
escribe el `.env` dentro del runner justo antes de construir.

Además, ni `Informacion.astro` ni `Faq.astro` emiten los valores en claro en el
HTML: `src/lib/contacto.ts` los codifica en build y los recompone en el
navegador. Es una barrera contra rastreadores automáticos, **no** un secreto: la
web es pública y quien mire el `data-tel` con calma puede deshacer la
codificación.

## Estructura

```
src/pages/index.astro        entrada general
src/pages/vip.astro          entrada VIP
src/layouts/Layout.astro     head, fuentes, tokens de color, marco del "móvil"
src/components/
  Entrada.astro              monta las vistas y las turna con el hash
  Portada.astro              título, nombres, fecha y cuenta atrás
  Informacion.astro          cuándo, dónde, dress code, contacto y avance de los juegos
  Confirmacion.astro         formulario paso a paso (markup + lógica cliente)
  Historia.astro             cómic, vídeo de la pedida y la estrofa
  Participantes.astro        el juego de adivinar quién es quién
  Pokedex.astro              capturas de la boda (única pantalla con login)
  Gimnasios.astro            los ocho retos y sus medallas
  Album.astro                álbum compartido de Google Fotos
  Faq.astro                  preguntas frecuentes
  Pie.astro                  ilustración y firma
src/pages/panel.astro        panel de los novios (abrir y cerrar retos)
src/pages/clasificacion.astro clasificaciones de Pokedex y de retos (solo cuentas maestras)
src/pages/puntos.astro       puntos a mano del gimnasio 5 (solo cuentas maestras)
src/lib/puntuacion.ts        como se cuentan los puntos de la clasificacion
src/data/pokedex.ts          huecos de la Pokédex, gimnasios, buscados y preguntas frecuentes
src/lib/googleForm.ts        mapeo y envío al Google Form
src/lib/appsScript.ts        transporte hacia el Apps Script (fotos y retos)
src/lib/pokedex.ts           identidad y envío de las capturas
src/lib/retos.ts             qué retos están abiertos y quién está atrapado (lo manda el servidor)
src/lib/medallas.ts          medallas de los gimnasios en localStorage
src/lib/contacto.ts          codificación de los teléfonos
src/assets/                  PNG originales (Astro los optimiza a WebP)
```

## Los gimnasios

Las **medallas** son de cada móvil (`localStorage`). Si el invitado ha entrado
con Google en la Pokédex, además se manda una copia al Apps Script para la
clasificación de `/clasificacion`; sin cuenta se quedan solo en el móvil. El
**bloqueo** de cada reto, en cambio, es compartido: lo manda el Apps Script
leyendo la pestaña `Gimnasios` de la hoja, y solo la cuenta maestra lo cambia,
desde `/panel`.

Los ocho Pokémon escondidos del reto 6 funcionan como el bloqueo, no como las
medallas: quién está **atrapado** lo manda el servidor desde la pestaña
`Buscados` y solo la cuenta maestra lo marca. Si fuera de cada móvil, cada
invitado vería una caza distinta. Viaja en la misma respuesta que los retos
para no doblar las llamadas.

El texto de los ocho retos está en `src/data/pokedex.ts`, también el de los dos
que nacen bloqueados. Así la pantalla se lee entera aunque no haya cobertura o
el Apps Script no conteste; el precio es que quien mire este repositorio puede
leer los dos últimos antes de que se abran. Las columnas `reto` y `descripcion`
de la hoja mandan sobre esos textos cuando vienen escritas, para poder corregir
una errata el mismo día sin desplegar. Lo cuenta entero `apps-script/README.md`.

Todas las pantallas viven en la misma página y se turnan sin recargar: la
navegación está en `Entrada.astro`, y cada vista se enlaza por su hash
(`/#gimnasios`, `/#faq`...).

Las fuentes (`Cormorant Garamond`, `Pinyon Script`) van **autoalojadas** vía
`@fontsource`, para no depender de fonts.gstatic.com en móvil.

Las imágenes se importan desde `src/assets/` para que Astro las redimensione y
convierta a WebP: los 4,6 MB de PNG originales quedan en ~110 kB servidos.

Como el sitio se sirve bajo el subdirectorio `/boda_manuel_y_lucia/`, cualquier
ruta a ficheros de `public/` debe construirse con `import.meta.env.BASE_URL`
(ver `Layout.astro`). Las imágenes de `src/assets/` ya lo hacen solas.

## Confirmación de asistencia

El formulario paso a paso vive en `Confirmacion.astro` y envía por `POST` a un
Google Form (`src/lib/googleForm.ts`).

### El Google Form

Formulario de **una sola página, sin secciones y con todas las preguntas
opcionales y de texto libre**. Es deliberado: como enviamos por `POST` directo
en vez de rellenar el formulario real, cualquier validación de Google (campos
obligatorios, o opciones cerradas que deben coincidir letra a letra) solo puede
rechazar la respuesta, y al ser opaca no nos enteraríamos. Quien valida es la
web, en `Confirmacion.astro`.

Las 11 preguntas se mapean una a una en `CAMPOS` (`src/lib/googleForm.ts`),
incluidas la variante de entrada y el alojamiento. Si se edita el formulario y
cambian los `entry.NNN`, se recuperan del HTML de `/viewform`, dentro de
`FB_PUBLIC_LOAD_DATA_`.

### Limitación del envío

Google no permite CORS en `formResponse`, así que el envío va con `mode:'no-cors'`
y la respuesta es **opaca**: la web no puede saber si Google aceptó la respuesta.
Solo se detecta un fallo de red. Conviene revisar las respuestas recibidas en el
Google Form durante los primeros días.

## Despliegue

Hay dos entornos, y los dos viven en el mismo GitHub Pages:

| Entorno | Rama | URL |
|---|---|---|
| Producción | `main` | https://manuelorantes.github.io/boda_manuel_y_lucia/ |
| Staging | `staging` | https://manuelorantes.github.io/boda_manuel_y_lucia/staging/ |

**El trabajo del día a día se hace en `staging`.** `main` solo se toca al
publicar una release.

```bash
git switch staging
# ...cambios...
git push                      # se publica en /staging/ en un par de minutos

# cuando la versión de staging está aprobada, la release:
git switch main
git merge --ff-only staging
git push
```

Que el merge sea `--ff-only` es lo que hace que producción sea exactamente lo
que se probó en staging: si no avanza en línea recta es que `main` tiene algo
que staging no tiene, y conviene mirarlo antes de publicar.

### Por qué un solo workflow

GitHub Pages publica **un solo sitio por repositorio** y cada despliegue
reemplaza el anterior entero, así que dos workflows independientes se borrarían
el uno al otro. En vez de eso, `.github/workflows/deploy.yml` se dispara con
cualquier push a `main` o a `staging`, compila **las dos ramas** (cada una con
su `BASE_PATH`, ver `astro.config.mjs`) y sube un único artefacto con
producción en la raíz y staging en `staging/`.

Efectos que conviene tener presentes:

- Un push a `staging` también reconstruye producción desde `main`. Como el
  código de `main` no ha cambiado, el resultado es el mismo: producción no se
  mueve.
- Si el build de staging falla, **no se despliega nada** y producción se queda
  en la versión anterior.
- Staging es una URL pública como cualquier otra. No lo protege nada más que
  no estar enlazada (igual que `/vip`; ver el aviso de arriba). Todo el sitio
  va con `noindex, nofollow` desde `Layout.astro`, así que no aparece en
  buscadores.

Configuración necesaria una sola vez:

- Settings → Pages → Source: **GitHub Actions**.
- Settings → Environments → `github-pages` → Deployment branches: tienen que
  estar **`main` y `staging`**. Si falta `staging`, sus despliegues se rechazan
  y el job muere pidiendo aprobación.

### Dominio propio

1. En `astro.config.mjs`: cambiar `site` al dominio y **borrar** la línea `base`.
2. Crear `public/CNAME` con el dominio dentro.
3. En GitHub: Settings → Pages → Custom domain.

## Material de diseño

`design_handoff_boda_lucia_manuel/` contiene el prototipo original y las
imágenes en alta. Está fuera del control de versiones (ver `.gitignore`): es
referencia de diseño, no código de producción.
