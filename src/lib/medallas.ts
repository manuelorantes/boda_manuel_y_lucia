/**
 * Las medallas de los gimnasios.
 *
 * Viven en el movil del invitado y se marcan sin login. Si ademas ha entrado
 * con Google en la Pokedex, se manda una copia al Apps Script para la
 * pagina /clasificacion; si no, se quedan solo en el movil, como siempre.
 * Esta aqui y no dentro de Gimnasios.astro porque la portada tambien las lee,
 * para pintar el avance en el bloque LOS GIMNASIOS.
 */
import { llamar } from './appsScript';
import { credenciales, usuarioGuardado } from './pokedex';

export const CLAVE_MEDALLAS = 'lm-gimnasios';

/** Lo ultimo que se mando, para no repetir envios que no cambian nada. */
const CLAVE_ENVIADAS = 'lm-gimnasios-enviadas';

export type Medallas = Record<string, boolean>;

export function leerMedallas(): Medallas {
  try {
    const crudo = localStorage.getItem(CLAVE_MEDALLAS);
    const datos: unknown = crudo ? JSON.parse(crudo) : {};
    // Lo guardado puede ser de una version anterior de la web, o basura que
    // haya dejado otra pestana: si no es un objeto se empieza de cero.
    return datos && typeof datos === 'object' && !Array.isArray(datos) ? (datos as Medallas) : {};
  } catch {
    return {};
  }
}

export function guardarMedallas(medallas: Medallas) {
  try {
    localStorage.setItem(CLAVE_MEDALLAS, JSON.stringify(medallas));
  } catch {
    // Incognito o almacenamiento lleno: se sigue jugando sin recordar.
  }
}

/**
 * Manda las medallas al Apps Script si el invitado ha entrado con Google.
 *
 * Sin cuenta no hace nada: las medallas siguen funcionando igual en el
 * movil, solo que no cuentan en la clasificacion. Los fallos se callan a
 * proposito: el invitado no puede hacer nada con ellos y se reintenta en el
 * siguiente cambio o al volver a abrir la web.
 */
export async function enviarMedallas(medallas: Medallas) {
  const usuario = usuarioGuardado();
  if (!usuario) return;

  const ids = Object.keys(medallas)
    .filter((id) => medallas[id])
    .sort();
  const huella = `${usuario.sub}:${ids.join(',')}`;

  try {
    if (localStorage.getItem(CLAVE_ENVIADAS) === huella) return;
  } catch {
    // Sin almacenamiento se manda siempre; es una peticion pequena.
  }

  try {
    await llamar({ accion: 'medallas', ...credenciales(usuario), medallas: ids });
    localStorage.setItem(CLAVE_ENVIADAS, huella);
  } catch {
    // Ver arriba.
  }
}
