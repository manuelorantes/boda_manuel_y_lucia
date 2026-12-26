/**
 * Identidad y envio de la Pokedex.
 *
 * Todo esto corre en el navegador del invitado. La web es estatica, asi que
 * el receptor de las fotos es un Apps Script (ver apps-script/Codigo.gs).
 */
import { GOOGLE_CLIENT_ID, LADO_FOTO } from '../config';
import { llamar } from './appsScript';

export interface Usuario {
  /** Identificador estable de la cuenta de Google. No es el correo. */
  sub: string;
  nombre: string;
  /**
   * Token de Google. Caduca al cabo de una hora, asi que solo sirve para
   * entrar: enseguida se cambia por `sesion`.
   */
  idToken: string;
  /**
   * Pase firmado por el Apps Script que vale todo el dia. Puede faltar si
   * se entro sin cobertura o con una version anterior de la web: entonces
   * se usa el token, mientras no caduque.
   */
  sesion?: string;
}

/**
 * Lo que identifica al invitado ante el Apps Script: el pase si lo tiene, o
 * el token de Google si no.
 */
export function credenciales(usuario: Usuario): { sesion: string } | { idToken: string } {
  return usuario.sesion ? { sesion: usuario.sesion } : { idToken: usuario.idToken };
}

/** Avisa a las demas pantallas de que alguien acaba de entrar con Google. */
export const EVENTO_SESION = 'lm:sesion';

export interface Captura {
  hueco: number;
  persona: string;
  ficheroId: string;
}

const CLAVE_USUARIO = 'lm-pokedex-usuario';

/**
 * Donde viven las capturas en el movil. Se exporta porque la portada tambien
 * las cuenta, para pintar el avance en el bloque TU POKEDEX.
 */
export const CLAVE_FOTOS = 'lm-pokedex';

// --------------------------------------------------------------- identidad

declare global {
  interface Window {
    google?: any;
  }
}

let cargandoGis: Promise<void> | null = null;

/** Carga el script de Google Identity Services una sola vez. */
function cargarGis(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (cargandoGis) return cargandoGis;

  cargandoGis = new Promise<void>((resolver, rechazar) => {
    const etiqueta = document.createElement('script');
    etiqueta.src = 'https://accounts.google.com/gsi/client';
    etiqueta.async = true;
    etiqueta.onload = () => resolver();
    etiqueta.onerror = () => rechazar(new Error('No se ha podido cargar Google Sign-In'));
    document.head.appendChild(etiqueta);
  });

  return cargandoGis;
}

/**
 * Descodifica el JWT para leer sub y nombre. La firma NO se comprueba aqui:
 * de eso se encarga el Apps Script contra Google. Esto es solo para pintar el
 * nombre en pantalla.
 */
function leerToken(idToken: string): { sub: string; nombre: string } {
  const cuerpo = idToken.split('.')[1];
  const base64 = cuerpo.replace(/-/g, '+').replace(/_/g, '/');
  // TextDecoder y no el viejo truco de escape(): los nombres llevan tildes.
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const datos = JSON.parse(new TextDecoder().decode(bytes));
  return { sub: datos.sub, nombre: datos.name || 'Invitado' };
}

/**
 * Dibuja el boton oficial de Google dentro de `contenedor` y resuelve cuando
 * el invitado se identifica.
 *
 * Se usa el boton que pinta Google, no One Tap: One Tap no aparece en
 * incognito ni si el usuario lo descarto antes, y ahi el juego se quedaria
 * colgado sin explicacion. El boton siempre esta.
 */
export async function identificarse(contenedor: HTMLElement): Promise<Usuario> {
  await cargarGis();

  return new Promise<Usuario>((resolver) => {
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: async (respuesta: { credential?: string }) => {
        if (!respuesta.credential) return;
        const { sub, nombre } = leerToken(respuesta.credential);
        const usuario: Usuario = { sub, nombre, idToken: respuesta.credential };

        // El token de Google caduca a la hora: se cambia ya por un pase que
        // dure todo el dia. Si no hay cobertura se sigue con el token, que
        // vale mientras tanto, y se reintentara la proxima vez que entre.
        try {
          const { sesion } = await llamar<{ ok: true; sesion: string }>({
            accion: 'sesion',
            idToken: respuesta.credential,
          });
          usuario.sesion = sesion;
        } catch {
          // Sin pase: ver arriba.
        }

        guardarUsuario(usuario);
        window.dispatchEvent(new CustomEvent(EVENTO_SESION));
        resolver(usuario);
      },
    });

    contenedor.innerHTML = '';
    window.google.accounts.id.renderButton(contenedor, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      locale: 'es',
      width: 260,
    });
  });
}

export function usuarioGuardado(): Usuario | null {
  try {
    const crudo = localStorage.getItem(CLAVE_USUARIO);
    return crudo ? (JSON.parse(crudo) as Usuario) : null;
  } catch {
    return null;
  }
}

function guardarUsuario(usuario: Usuario) {
  try {
    localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario));
  } catch {
    // Modo incognito con el almacenamiento lleno: se sigue sin recordar.
  }
}

export function cerrarSesion() {
  try {
    localStorage.removeItem(CLAVE_USUARIO);
  } catch {
    // Nada que hacer.
  }
}

// ------------------------------------------------------------------ fotos

/**
 * Recorta la foto a un cuadrado de LADO_FOTO y la devuelve como JPEG.
 *
 * Se hace en el movil antes de subir: sin esto, 3.000 fotos a resolucion
 * original no caben en Drive.
 */
export function prepararFoto(fichero: File): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const imagen = new Image();
    const url = URL.createObjectURL(fichero);

    imagen.onload = () => {
      URL.revokeObjectURL(url);

      const lado = Math.min(imagen.width, imagen.height);
      const lienzo = document.createElement('canvas');
      lienzo.width = LADO_FOTO;
      lienzo.height = LADO_FOTO;

      const ctx = lienzo.getContext('2d');
      if (!ctx) {
        rechazar(new Error('No se ha podido preparar la foto'));
        return;
      }

      // Recorte centrado, igual que hace object-fit: cover.
      ctx.drawImage(
        imagen,
        (imagen.width - lado) / 2,
        (imagen.height - lado) / 2,
        lado,
        lado,
        0,
        0,
        LADO_FOTO,
        LADO_FOTO,
      );

      resolver(lienzo.toDataURL('image/jpeg', 0.8));
    };

    imagen.onerror = () => {
      URL.revokeObjectURL(url);
      rechazar(new Error('No se ha podido leer la foto'));
    };

    imagen.src = url;
  });
}

// ------------------------------------------------------- peticiones al script

export function subirFoto(usuario: Usuario, hueco: number, persona: string, foto: string) {
  return llamar<{ ok: true; ficheroId: string }>({
    accion: 'guardar',
    ...credenciales(usuario),
    hueco,
    persona,
    foto,
  });
}

/**
 * Vacia un hueco. No borra nada de Drive: la foto se queda alli y solo se
 * anota que el invitado la quito.
 */
export function quitarFoto(usuario: Usuario, hueco: number, persona: string) {
  return llamar<{ ok: true }>({
    accion: 'quitar',
    ...credenciales(usuario),
    hueco,
    persona,
  });
}

export function cargarCapturas(usuario: Usuario) {
  return llamar<{ ok: true; capturas: Captura[] }>({
    accion: 'cargar',
    ...credenciales(usuario),
  });
}

export function descargarFoto(usuario: Usuario, ficheroId: string) {
  return llamar<{ ok: true; dataUrl: string }>({
    accion: 'foto',
    ...credenciales(usuario),
    ficheroId,
  });
}
