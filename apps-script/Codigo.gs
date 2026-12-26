/**
 * Receptor de la Pokedex de la boda.
 *
 * Vive en Google Apps Script, enlazado a la hoja "Pokedex boda". Recibe las
 * fotos desde la web (GitHub Pages es estatico y no puede guardarlas), las
 * deja en Drive en una carpeta por invitado y anota una fila por captura.
 *
 * Identidad: la web manda el id_token de Google Sign-In y aqui se verifica
 * contra Google. El despliegue es publico ("cualquier usuario"), asi que sin
 * esa comprobacion cualquiera podria decir que es otro invitado.
 *
 * Las fotos quedan PRIVADAS en Drive: nunca se comparten por enlace. Cuando
 * un invitado entra desde otro movil, es este script quien se las devuelve,
 * ya identificado.
 *
 * La hoja solo se escribe con appendRow, nunca se modifican filas: si mucha
 * gente sube fotos a la vez no se pisan entre ellas. El recuento del ganador
 * sale de las formulas de la pestana "Resumen".
 */

const FOLDER_ID = '1D1Ueo7FnYXRoPRc0A8TqnJh0QBgdUCDO';

/**
 * ID de cliente OAuth (Google Cloud > Credenciales).
 *
 * Es publico por diseno: va tambien en el codigo de la web. Lo que impide
 * suplantar a nadie no es esconderlo, sino comprobar que el token que llega
 * fue emitido para este mismo cliente.
 */
const CLIENT_ID = '464845944511-jfk0lo638e0s794q7upoe13k2pjgijhk.apps.googleusercontent.com';

const HOJA = 'Capturas';
const HOJA_GIMNASIOS = 'Gimnasios';
const HOJA_BUSCADOS = 'Buscados';
const HOJA_MEDALLAS = 'Medallas';
const HOJA_PUNTOS = 'Puntos';

/**
 * Retos que no dan una medalla de 1 punto, sino los puntos que pongan los
 * novios a mano, de 0 al maximo. Tiene que coincidir con `puntosMaximos` en
 * `src/data/pokedex.ts`.
 */
const PUNTOS_MAXIMOS = { alakazam: 5 };
const MAX_BYTES = 700 * 1024; // por foto; llegan recortadas a 480 px

/**
 * Estado inicial de los retos, solo para `prepararGimnasios()`.
 *
 * Los identificadores tienen que coincidir con los de `src/data/pokedex.ts`
 * en la web: es lo que empareja cada fila de la hoja con su tarjeta.
 *
 * Los dos ultimos nacen bloqueados porque son los que se abren avanzada la
 * fiesta. Su texto, como el de los otros seis, esta en la web.
 */
const GIMNASIOS_INICIALES = [
  ['smeargle', false],
  ['recuerdo', false],
  ['karaoke', false],
  ['delibird', false],
  ['alakazam', false],
  ['sudowoodo', false],
  ['snorlax', true],
  ['porygon', true],
];

/**
 * Los ocho Pokemon escondidos del reto 6, solo para `prepararBuscados()`.
 *
 * Los identificadores tienen que coincidir con los de `BUSCADOS` en
 * `src/data/pokedex.ts`. Nacen todos sueltos: el dia de la boda no hay
 * ninguno atrapado hasta que alguien lo encuentra.
 */
const BUSCADOS_INICIALES = [
  'vaporeon',
  'jolteon',
  'flareon',
  'espeon',
  'umbreon',
  'leafeon',
  'glaceon',
  'sylveon',
];

/** Segundos que se reutiliza la respuesta de `retos` para los invitados. */
const CACHE_RETOS = 30;

/**
 * Dia y zona horaria de la boda, para la columna `abre` de la pestana
 * Gimnasios. Si en esa columna se escribe solo una hora (`22:00`), se entiende
 * que es de este dia y en hora de Espana, sea cual sea la zona de la hoja.
 */
const DIA_BODA = '2026-12-26';
const ZONA_BODA = 'Europe/Madrid';

/**
 * Abrir la URL /exec en el navegador es un GET, y sin esto Apps Script
 * contesta "Funcion de script no encontrada: doGet", que parece que algo se ha
 * roto cuando no lo esta.
 *
 * Devuelve el diagnostico, que es lo unico que tiene sentido mirar desde un
 * navegador y ya era publico. Sirve para comprobar desde el movil, sin
 * herramientas, que el despliegue esta al dia y bien configurado.
 */
function doGet() {
  return json(diagnostico());
}

function doPost(e) {
  try {
    const peticion = JSON.parse(e.postData.contents);

    // Diagnostico, sin identificarse a proposito: sirve para comprobar desde
    // fuera QUE version esta desplegada y como esta configurada, sin tener
    // que adivinar. No expone nada privado: el ID de cliente es publico y de
    // la carpeta y la hoja solo se dice si se alcanzan, no su contenido.
    if (peticion.accion === 'diagnostico') return json(diagnostico());

    // Los retos se consultan SIN identificarse: los gimnasios estan abiertos
    // a todo el mundo y el invitado no tiene cuenta. Si viene token se mira
    // igualmente, porque el panel necesita saber si quien pregunta manda.
    if (peticion.accion === 'retos') {
      return json(retos(peticion.idToken || peticion.sesion ? identificar(peticion) : null));
    }

    const usuario = identificar(peticion);
    if (!usuario) return json({ ok: false, error: 'auth' });

    switch (peticion.accion) {
      case 'sesion':
        // Solo con un token de Google recien emitido: es el que demuestra
        // quien es. Un pase no sirve para sacar otro pase.
        if (!usuario.porGoogle) return json({ ok: false, error: 'auth' });
        return json({ ok: true, sesion: firmarSesion(usuario) });
      case 'medallas':
        return json(guardarMedallasDe(usuario, peticion));
      case 'clasificacion':
        return json(clasificacion(usuario));
      case 'puntuar':
        return json(puntuar(usuario, peticion));
      case 'guardar':
        return json(guardar(usuario, peticion));
      case 'quitar':
        return json(quitar(usuario, peticion));
      case 'cargar':
        return json({ ok: true, capturas: capturasDe(usuario.sub) });
      case 'foto':
        return json(foto(usuario.sub, peticion.ficheroId));
      case 'bloquear':
        return json(bloquear(usuario, peticion));
      case 'atrapar':
        return json(atrapar(usuario, peticion));
      default:
        return json({ ok: false, error: 'accion' });
    }
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

/**
 * Estado de la configuracion, para poder depurar sin ir a ciegas.
 *
 * Lo mas util es `clientIdPuesto`: si sale false, el script sigue con el
 * PENDIENTE y rechazara TODAS las fotos aunque el invitado se identifique
 * bien, porque el token nunca coincidira.
 */
function diagnostico() {
  const resultado = {
    ok: true,
    clientId: CLIENT_ID,
    clientIdPuesto: CLIENT_ID.indexOf('PENDIENTE') === -1,
    carpeta: 'sin comprobar',
    hoja: 'sin comprobar',
  };

  try {
    resultado.carpeta = DriveApp.getFolderById(FOLDER_ID).getName();
  } catch (err) {
    resultado.carpeta = 'ERROR: ' + String(err);
  }

  try {
    const h = hoja();
    resultado.hoja = h ? h.getName() + ' (' + h.getLastRow() + ' filas)' : 'ERROR: no existe ' + HOJA;
  } catch (err) {
    resultado.hoja = 'ERROR: ' + String(err);
  }

  // Sin la pestana Gimnasios no hay bloqueos y los ocho retos saldrian
  // abiertos, los dos ultimos incluidos. Conviene verlo de un vistazo.
  try {
    const filas = filasGimnasios();
    resultado.gimnasios = filas.length
      ? filas.length + ' retos (' + filas.filter(function (f) { return f.bloqueado; }).length + ' bloqueados)'
      : 'ERROR: no existe ' + HOJA_GIMNASIOS + ' o esta vacia; ejecuta prepararGimnasios()';
  } catch (err) {
    resultado.gimnasios = 'ERROR: ' + String(err);
  }

  // Sin la pestana Buscados los ocho Pokemon salen sueltos y el panel no
  // puede marcarlos. La web aguanta sin ella, asi que conviene verlo aqui.
  try {
    const sueltos = filasBuscados();
    resultado.buscados = sueltos.length
      ? sueltos.length + ' Pokemon (' + sueltos.filter(function (b) { return b.atrapado; }).length + ' atrapados)'
      : 'ERROR: no existe ' + HOJA_BUSCADOS + ' o esta vacia; ejecuta prepararBuscados()';
  } catch (err) {
    resultado.buscados = 'ERROR: ' + String(err);
  }

  // Cuantos y cuando, para comprobar que las horas de la hoja se han entendido
  // bien. La hora de cada reto ya es publica: la lleva `retos` para pintar su
  // cuenta atras.
  try {
    const pendientes = filasGimnasios()
      .filter(function (f) { return f.bloqueado && f.abre && f.abre > new Date(); })
      .map(function (f) { return Utilities.formatDate(f.abre, ZONA_BODA, 'dd/MM HH:mm'); })
      .sort();
    resultado.programados = pendientes.length
      ? pendientes.length + ' por abrir (' + pendientes.join(', ') + ', hora de Espana)'
      : 'ninguno por abrir';
  } catch (err) {
    resultado.programados = 'ERROR: ' + String(err);
  }

  // El correo no se dice, solo si esta puesto: el diagnostico es publico. Sin
  // el, el panel no deja entrar a nadie y los retos no se pueden abrir.
  resultado.adminPuesto = adminEmails().length > 0;

  return resultado;
}

/**
 * Comprueba el id_token contra Google y devuelve { sub, nombre }.
 *
 * `sub` es el identificador estable de la cuenta: es lo que usamos para
 * reconocer al invitado entre dispositivos. No guardamos el correo.
 */
function verificarToken(idToken) {
  if (!idToken) return null;

  const respuesta = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
    { muteHttpExceptions: true },
  );
  if (respuesta.getResponseCode() !== 200) return null;

  const datos = JSON.parse(respuesta.getContentText());

  // El token tiene que estar emitido para NUESTRA aplicacion: sin esta
  // comprobacion valdria un token de cualquier otra web.
  if (datos.aud !== CLIENT_ID) return null;
  if (!datos.sub) return null;

  // El correo se lee solo para reconocer la cuenta maestra y se queda en
  // memoria durante la peticion: no se escribe en ninguna hoja ni se
  // devuelve a la web, que sigue sin saber el correo de nadie.
  return {
    sub: datos.sub,
    nombre: String(datos.name || 'Invitado').slice(0, 80),
    correo: datos.email_verified === 'true' || datos.email_verified === true ? datos.email : '',
  };
}

/**
 * Quien hace la peticion: por el pase de sesion si lo trae, o por el token de
 * Google.
 *
 * El token de Google caduca a la hora, y una boda dura bastante mas: sin el
 * pase, quien entrara a las seis no podria subir fotos a las ocho sin volver
 * a identificarse. Por eso, al entrar, la web cambia el token por un pase
 * propio (accion `sesion`) que firma este script y que vale todo el dia.
 */
function identificar(peticion) {
  if (peticion.sesion) return verificarSesion(peticion.sesion);
  const usuario = verificarToken(peticion.idToken);
  if (usuario) usuario.porGoogle = true;
  return usuario;
}

/**
 * Clave con la que se firman los pases. Vive en las propiedades del
 * proyecto, como ADMIN_EMAIL, y se crea sola la primera vez. Borrarla o
 * cambiarla invalida todos los pases: cada invitado tendria que volver a
 * entrar con Google una vez.
 */
function secretoSesion() {
  const propiedades = PropertiesService.getScriptProperties();
  let secreto = propiedades.getProperty('SESION_SECRETO');
  if (secreto) return secreto;

  // Con candado: si dos invitados entran a la vez la primera vez, que no se
  // inventen dos claves distintas y una deje sin valor los pases de la otra.
  const candado = LockService.getScriptLock();
  candado.waitLock(10000);
  try {
    secreto = propiedades.getProperty('SESION_SECRETO');
    if (!secreto) {
      secreto = Utilities.getUuid() + Utilities.getUuid();
      propiedades.setProperty('SESION_SECRETO', secreto);
    }
  } finally {
    candado.releaseLock();
  }
  return secreto;
}

/** Huella del correo, para reconocer a la cuenta maestra sin llevar el correo. */
function huellaCorreo(correo) {
  if (!correo) return '';
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(correo).toLowerCase());
  return Utilities.base64EncodeWebSafe(bytes);
}

function firma(datos) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(datos, secretoSesion()));
}

/**
 * El pase: quien es (sub y nombre) y la huella de su correo, firmados. Lleva
 * la huella y no el correo para que la web siga sin conocer el correo de
 * nadie, y aun asi el panel reconozca a las cuentas maestras todo el dia.
 */
function firmarSesion(usuario) {
  const datos = Utilities.base64EncodeWebSafe(
    JSON.stringify({ s: usuario.sub, n: usuario.nombre, c: huellaCorreo(usuario.correo) }),
    Utilities.Charset.UTF_8,
  );
  return datos + '.' + firma(datos);
}

function verificarSesion(sesion) {
  const partes = String(sesion).split('.');
  if (partes.length !== 2 || firma(partes[0]) !== partes[1]) return null;
  try {
    const datos = JSON.parse(
      Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString('UTF-8'),
    );
    if (!datos.s) return null;
    return { sub: String(datos.s), nombre: String(datos.n || 'Invitado').slice(0, 80), correo: '', huella: String(datos.c || '') };
  } catch (err) {
    return null;
  }
}

/**
 * Correos de las cuentas maestras, las unicas que pueden tocar los bloqueos.
 *
 * NO va escrito en este fichero: esta copia del script esta versionada en un
 * repositorio publico, y ahi el correo seria a la vez una direccion regalada
 * a los rastreadores y un cartel diciendo que cuenta manda.
 *
 * Vive en las propiedades del proyecto, que solo se ven desde el editor de
 * Apps Script: Configuracion del proyecto > Propiedades de la secuencia de
 * comandos > ADMIN_EMAIL. Si falta, no manda nadie y los retos se quedan como
 * esten; es el fallo mas prudente de los dos posibles.
 *
 * Admite varias cuentas separadas por comas (`uno@gmail.com, dos@gmail.com`),
 * para que el dia de la boda no dependa todo de un solo movil. Con un unico
 * correo se comporta como siempre.
 */
function adminEmails() {
  const crudo = PropertiesService.getScriptProperties().getProperty('ADMIN_EMAIL') || '';
  return crudo
    .split(',')
    .map(function (correo) { return correo.trim().toLowerCase(); })
    .filter(function (correo) { return correo.indexOf('@') !== -1; });
}

/**
 * Si esta cuenta es una de las maestras.
 *
 * Se compara el correo del token, no el `sub`, para que cambiar de cuenta
 * maestra sea escribir una direccion y no ir a buscar un identificador.
 */
function esAdmin(usuario) {
  // Un invitado sin token es el caso comun, y asi ni se toca Properties.
  if (!usuario) return false;
  if (usuario.correo) return adminEmails().indexOf(usuario.correo.toLowerCase()) !== -1;
  // Con pase se compara la huella. Si se quita un correo de ADMIN_EMAIL, su
  // pase deja de mandar en ese mismo momento.
  if (usuario.huella) return adminEmails().map(huellaCorreo).indexOf(usuario.huella) !== -1;
  return false;
}

/**
 * Las medallas de un invitado. En el movil siguen siendo suyas: esto es una
 * copia para la clasificacion (/clasificacion), y por eso solo se anade una fila
 * cada vez (manda la ultima de cada invitado), igual que las capturas.
 */
function guardarMedallasDe(usuario, peticion) {
  const validas = GIMNASIOS_INICIALES.map(function (g) { return g[0]; });
  const ids = (Array.isArray(peticion.medallas) ? peticion.medallas : [])
    .map(String)
    .filter(function (id, i, todas) { return validas.indexOf(id) !== -1 && todas.indexOf(id) === i; });

  hojaMedallas().appendRow([new Date(), usuario.sub, usuario.nombre, ids.join(',')]);
  return { ok: true };
}

/** La pestana Medallas, creandola la primera vez que alguien manda una. */
function hojaMedallas() {
  return hojaQueSeCreaSola(HOJA_MEDALLAS, ['Fecha', 'Sub', 'Nombre', 'Medallas']);
}

/** La pestana Puntos, creandola la primera vez que se puntua a alguien. */
function hojaPuntos() {
  return hojaQueSeCreaSola(HOJA_PUNTOS, ['Fecha', 'Sub', 'Nombre', 'Reto', 'Puntos']);
}

function hojaQueSeCreaSola(nombre, cabecera) {
  const libro = SpreadsheetApp.getActive();
  let hoja = libro.getSheetByName(nombre);
  if (hoja) return hoja;

  const candado = LockService.getScriptLock();
  candado.waitLock(10000);
  try {
    hoja = libro.getSheetByName(nombre);
    if (!hoja) {
      hoja = libro.insertSheet(nombre);
      hoja.appendRow(cabecera);
      hoja.setFrozenRows(1);
    }
  } finally {
    candado.releaseLock();
  }
  return hoja;
}

/**
 * Los novios ponen a mano los puntos de un reto de PUNTOS_MAXIMOS a un
 * invitado, de 0 al maximo y de medio en medio punto. Una fila por cada vez, como las medallas: manda la ultima de cada
 * invitado y reto. Sin puntos (`null`) es quitar la nota que tuviera.
 */
function puntuar(usuario, peticion) {
  if (!esAdmin(usuario)) return { ok: false, error: 'permiso' };

  const reto = String(peticion.reto || '');
  const maximo = PUNTOS_MAXIMOS[reto];
  if (maximo === undefined) return { ok: false, error: 'cambios' };

  const sub = String(peticion.jugador || '');
  if (!sub) return { ok: false, error: 'cambios' };

  let puntos = '';
  if (peticion.puntos !== null && peticion.puntos !== undefined) {
    puntos = Number(peticion.puntos);
    // De medio en medio punto: 0, 0.5, 1 ... hasta el maximo.
    if (!(puntos >= 0 && puntos <= maximo && Math.floor(puntos * 2) === puntos * 2)) {
      return { ok: false, error: 'cambios' };
    }
  }

  hojaPuntos().appendRow([new Date(), sub, String(peticion.nombre || '').slice(0, 80), reto, puntos]);
  return { ok: true };
}

/**
 * Clasificacion para el panel: capturas y medallas de cada invitado.
 *
 * Solo la cuenta maestra: lleva los nombres de todos. Se cuenta con las
 * mismas reglas que la web: de cada hueco manda la ultima fila, y si no
 * tiene FicheroID es que el invitado la quito.
 */
function clasificacion(usuario) {
  if (!esAdmin(usuario)) return { ok: false, error: 'permiso' };

  const jugadores = {};
  const jugador = function (sub, nombre, fecha) {
    if (!jugadores[sub]) jugadores[sub] = { nombre: nombre, huecos: {}, medallas: [], puntos: {}, ultima: 0 };
    const j = jugadores[sub];
    if (nombre) j.nombre = nombre;
    const t = fecha instanceof Date ? fecha.getTime() : 0;
    if (t > j.ultima) j.ultima = t;
    return j;
  };

  hoja()
    .getDataRange()
    .getValues()
    .slice(1)
    .forEach(function (fila) {
      if (!fila[1]) return;
      jugador(String(fila[1]), String(fila[2] || ''), fila[0]).huecos[String(fila[3])] = !!fila[5];
    });

  const medallas = SpreadsheetApp.getActive().getSheetByName(HOJA_MEDALLAS);
  if (medallas) {
    medallas
      .getDataRange()
      .getValues()
      .slice(1)
      .forEach(function (fila) {
        if (!fila[1]) return;
        // Van en orden: la ultima fila de cada invitado pisa a las anteriores.
        const ids = String(fila[3] || '').split(',').filter(String);
        jugador(String(fila[1]), String(fila[2] || ''), fila[0]).medallas = ids;
      });
  }

  // Los puntos los ponen los novios, no el invitado: no cuentan como su
  // ultima actividad, y solo se apuntan a quien ya esta en la lista.
  const puntos = SpreadsheetApp.getActive().getSheetByName(HOJA_PUNTOS);
  if (puntos) {
    puntos
      .getDataRange()
      .getValues()
      .slice(1)
      .forEach(function (fila) {
        const j = jugadores[String(fila[1])];
        if (!j || PUNTOS_MAXIMOS[String(fila[3])] === undefined) return;
        if (fila[4] === '' || fila[4] === null) delete j.puntos[String(fila[3])];
        else j.puntos[String(fila[3])] = Number(fila[4]);
      });
  }

  const lista = Object.keys(jugadores).map(function (sub) {
    const j = jugadores[sub];
    const capturas = Object.keys(j.huecos).filter(function (h) { return j.huecos[h]; }).length;
    return {
      // El `sub` solo sale hacia las cuentas maestras: lo necesita la
      // pagina de puntos para saber a quien se le ponen.
      id: sub,
      nombre: j.nombre || 'Invitado',
      capturas: capturas,
      medallas: j.medallas,
      puntos: j.puntos,
      ultima: j.ultima ? new Date(j.ultima).toISOString() : '',
    };
  });

  return { ok: true, jugadores: lista };
}

/** Carpeta del invitado, creandola la primera vez. */
function carpetaDe(usuario) {
  const existentes = filasDe(usuario.sub);
  if (existentes.length) {
    const id = existentes[existentes.length - 1][6]; // columna G, CarpetaID
    try {
      return DriveApp.getFolderById(id);
    } catch (err) {
      // La carpeta se borro a mano: se crea otra en vez de fallar.
    }
  }
  return DriveApp.getFolderById(FOLDER_ID).createFolder(usuario.nombre + ' - ' + usuario.sub.slice(-6));
}

function guardar(usuario, peticion) {
  const hueco = Number(peticion.hueco);
  const persona = String(peticion.persona || '').slice(0, 80);
  const dataUrl = String(peticion.foto || '');

  if (!hueco || hueco < 1) return { ok: false, error: 'hueco' };

  const partes = dataUrl.match(/^data:(image\/(jpeg|png|webp));base64,(.+)$/);
  if (!partes) return { ok: false, error: 'formato' };

  const bytes = Utilities.base64Decode(partes[3]);
  if (bytes.length > MAX_BYTES) return { ok: false, error: 'tamano' };

  const carpeta = carpetaDe(usuario);

  // El nombre lleva la hora: repetir un hueco NO sustituye a la foto
  // anterior, se quedan las dos en Drive. Se decidio asi a proposito, para
  // no perder nunca una foto de la boda aunque el invitado la reemplace.
  // Cual es la buena lo dice la hoja: manda la ultima fila de cada hueco.
  const sello = Utilities.formatDate(new Date(), 'Europe/Madrid', 'yyyyMMdd-HHmmss');
  const nombreFichero = String(hueco).padStart(2, '0') + ' - ' + persona + ' - ' + sello + '.jpg';

  const fichero = carpeta.createFile(Utilities.newBlob(bytes, partes[1], nombreFichero));

  hoja().appendRow([
    new Date(),
    usuario.sub,
    usuario.nombre,
    hueco,
    persona,
    fichero.getId(),
    carpeta.getId(),
  ]);

  return { ok: true, ficheroId: fichero.getId() };
}

/**
 * Vacia un hueco.
 *
 * NO borra nada de Drive: solo anota que el invitado lo quito, con una fila
 * sin FicheroID. Como manda la ultima fila de cada hueco, eso lo deja vacio
 * para la web, y la foto sigue en la carpeta por si hiciera falta.
 */
function quitar(usuario, peticion) {
  const hueco = Number(peticion.hueco);
  if (!hueco || hueco < 1) return { ok: false, error: 'hueco' };

  hoja().appendRow([
    new Date(),
    usuario.sub,
    usuario.nombre,
    hueco,
    String(peticion.persona || '').slice(0, 80),
    '', // sin FicheroID: es lo que marca que el hueco quedo vacio
    carpetaDe(usuario).getId(),
  ]);

  return { ok: true };
}

/**
 * Que huecos tiene ya este invitado, para restaurar su progreso.
 *
 * Manda la ultima fila de cada hueco: asi un reemplazo devuelve la foto
 * nueva y un "quitar" deja el hueco fuera de la lista.
 */
function capturasDe(sub) {
  const porHueco = {};
  filasDe(sub).forEach((fila) => {
    porHueco[fila[3]] = { hueco: fila[3], persona: fila[4], ficheroId: fila[5] };
  });

  return Object.keys(porHueco)
    .map((k) => porHueco[k])
    .filter((c) => c.ficheroId);
}

/**
 * Devuelve una foto concreta en base64, comprobando antes que pertenece a
 * quien la pide. Asi las fotos siguen privadas en Drive.
 */
function foto(sub, ficheroId) {
  const suya = filasDe(sub).some((fila) => fila[5] === ficheroId);
  if (!suya) return { ok: false, error: 'ajena' };

  const blob = DriveApp.getFileById(ficheroId).getBlob();
  return {
    ok: true,
    dataUrl: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()),
  };
}

// ---------------------------------------------------------------- gimnasios

/**
 * Estado de los retos: cuales estan abiertos y cuales bloqueados.
 *
 * El texto de los ocho vive en la web (`src/data/pokedex.ts`), asi que aqui no
 * hay nada que esconder y la respuesta es igual para todos. Las columnas
 * `reto` y `descripcion` de la hoja son un apano: si vienen escritas mandan
 * sobre el texto de la web, y eso permite corregir una errata el mismo dia sin
 * volver a desplegar la pagina.
 */
function retos(usuario) {
  // La lista es identica para todo el mundo, y el dia de la boda la piden
  // ciento y pico moviles seguidos. Guardarla medio minuto evita repetir la
  // lectura de la hoja y deja sitio en las 30 ejecuciones simultaneas que da
  // Apps Script.
  const cache = CacheService.getScriptCache();
  let lista = cache.get('retos');

  if (!lista) {
    const filas = abrirProgramados(filasGimnasios());
    const momento = new Date();
    lista = JSON.stringify(
      filas.map(function (fila) {
        return {
          id: fila.id,
          bloqueado: fila.bloqueado,
          reto: fila.reto,
          descripcion: fila.descripcion,
          // Solo si sigue cerrado y la hora no ha pasado: es para pintar la
          // cuenta atras. Un reto bloqueado con la hora ya pasada es que lo
          // han vuelto a cerrar a mano, y no hay nada que contar.
          abre: fila.bloqueado && fila.abre && fila.abre > momento ? fila.abre.toISOString() : '',
        };
      }),
    );
    cache.put('retos', lista, segundosDeCache(filas));
  }

  // Los atrapados viajan en la misma respuesta: los pinta la misma pantalla
  // que los retos, asi que pedirlos aparte seria doblar las llamadas. Van en
  // su propia clave de cache porque los invalida otro boton del panel.
  let atrapados = cache.get('buscados');

  if (!atrapados && hojaBuscados()) {
    atrapados = JSON.stringify(
      filasBuscados().map(function (fila) {
        return { id: fila.id, atrapado: fila.atrapado };
      }),
    );
    cache.put('buscados', atrapados, CACHE_RETOS);
  }

  // `admin` va fuera de la cache: depende de quien pregunte, la lista no.
  // `ahora` tambien, y es la hora del servidor: la web la usa para corregir
  // el reloj del movil, que no siempre esta en hora, al contar hasta `abre`.
  const respuesta = {
    ok: true,
    admin: esAdmin(usuario),
    ahora: new Date().toISOString(),
    retos: JSON.parse(lista),
  };

  // Sin la pestana `Buscados` se contesta sin la clave, y la web se comporta
  // como si no hubiera ninguno atrapado. Asi una hoja a la que todavia no se
  // le ha pasado `prepararBuscados()` sigue sirviendo los retos.
  if (atrapados) respuesta.buscados = JSON.parse(atrapados);

  return respuesta;
}

/**
 * Si un reto tiene hora en la columna `abre`, se considera pendiente de
 * abrirse cuando:
 *
 * - sigue bloqueado,
 * - esa hora ya ha llegado,
 * - y nadie lo ha tocado desde el panel despues de esa hora.
 *
 * La tercera condicion es la que deja mandar a los novios: si a las 22:05
 * vuelven a cerrar un reto que se abrio solo a las 22:00, `actualizado` queda
 * por delante de la hora y ya no se vuelve a abrir. Y si lo abren a mano antes
 * de tiempo, a su hora no pasa nada porque ya esta abierto.
 */
function pendienteDeAbrir(fila, ahora) {
  if (!fila.bloqueado || !fila.abre || fila.abre > ahora) return false;
  return !fila.actualizado || fila.actualizado < fila.abre;
}

/**
 * Abre los retos cuya hora ha llegado, escribiendolo en la hoja.
 *
 * No hay disparador de tiempo: lo hace la primera peticion que llega despues
 * de la hora, que el dia de la boda es cuestion de segundos. Asi no hay que
 * autorizar ni mantener activadores. Mientras nadie pregunte no se escribe,
 * pero tampoco hay nadie mirando el candado.
 *
 * Se escribe en la hoja y no solo en la respuesta para que el panel, la
 * casilla de la hoja y los invitados digan lo mismo, y para que cerrarlo
 * despues a mano funcione igual que con cualquier otro reto.
 */
function abrirProgramados(filas) {
  const ahora = new Date();
  if (!filas.some(function (f) { return pendienteDeAbrir(f, ahora); })) return filas;

  // Para el invitado se abre ya, aunque no se consiga escribir: el proximo
  // que pregunte lo volvera a intentar.
  filas.forEach(function (f) {
    if (pendienteDeAbrir(f, ahora)) f.bloqueado = false;
  });

  // tryLock y no waitLock: a la hora en punto pueden llegar decenas de
  // peticiones a la vez y basta con que escriba una. Dentro del candado se
  // vuelve a leer la hoja, por si el panel la ha cambiado entretanto.
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(3000)) return filas;
  try {
    const hoja = hojaGimnasios();
    filasGimnasios().forEach(function (fila) {
      if (!pendienteDeAbrir(fila, ahora)) return;
      hoja.getRange(fila.numero, 2).setValue(false);
      hoja.getRange(fila.numero, 5).setValue(ahora);
    });
  } finally {
    candado.releaseLock();
  }

  return filas;
}

/**
 * Cuanto guardar la lista. Lo normal es medio minuto, pero si un reto se abre
 * antes, la copia caduca justo a esa hora: si no, a las 22:00 en punto los
 * invitados seguirian viendo el candado hasta 30 segundos mas.
 */
function segundosDeCache(filas) {
  const ahora = new Date();
  let segundos = CACHE_RETOS;
  filas.forEach(function (f) {
    if (!f.bloqueado || !f.abre || f.abre <= ahora) return;
    segundos = Math.min(segundos, Math.ceil((f.abre - ahora) / 1000));
  });
  return Math.max(1, segundos);
}

/**
 * Bloquea o desbloquea retos. Acepta varios de golpe para que "activar
 * todos" sea una peticion y no ocho.
 */
function bloquear(usuario, peticion) {
  if (!esAdmin(usuario)) return { ok: false, error: 'permiso' };

  const cambios = peticion.cambios;
  if (!cambios || !cambios.length) return { ok: false, error: 'cambios' };

  const hoja = hojaGimnasios();
  if (!hoja) return { ok: false, error: 'hoja' };

  // Es la unica parte del script que MODIFICA filas en vez de anadirlas. Solo
  // escribe la cuenta maestra, asi que no compite con los envios de fotos,
  // pero el candado evita que dos pulsaciones seguidas desde el panel se
  // pisen la una a la otra.
  const candado = LockService.getScriptLock();
  candado.waitLock(10000);
  try {
    const valores = hoja.getDataRange().getValues();
    const ahora = new Date();

    cambios.forEach(function (cambio) {
      for (let i = 1; i < valores.length; i++) {
        if (String(valores[i][0]).trim() !== String(cambio.id).trim()) continue;
        hoja.getRange(i + 1, 2).setValue(cambio.bloqueado ? true : false);
        hoja.getRange(i + 1, 5).setValue(ahora);
        break;
      }
    });
  } finally {
    candado.releaseLock();
  }

  // Si no se tira la copia, los invitados seguirian viendo el estado viejo
  // hasta medio minuto despues de desbloquear. En una boda eso es una cola de
  // gente mirando el movil sin entender por que no cambia.
  CacheService.getScriptCache().remove('retos');

  return retos(usuario);
}

/**
 * Marca o suelta Pokemon del reto 6. Como `bloquear`, acepta varios de golpe
 * y solo obedece a la cuenta maestra: el invitado los ve, no los toca.
 */
function atrapar(usuario, peticion) {
  if (!esAdmin(usuario)) return { ok: false, error: 'permiso' };

  const cambios = peticion.cambios;
  if (!cambios || !cambios.length) return { ok: false, error: 'cambios' };

  const hoja = hojaBuscados();
  if (!hoja) return { ok: false, error: 'hoja' };

  // Mismo candado que en `bloquear`: son pulsaciones seguidas del mismo dedo
  // sobre ocho filas, y sin el se pisarian entre ellas.
  const candado = LockService.getScriptLock();
  candado.waitLock(10000);
  try {
    const valores = hoja.getDataRange().getValues();
    const ahora = new Date();

    cambios.forEach(function (cambio) {
      for (let i = 1; i < valores.length; i++) {
        if (String(valores[i][0]).trim() !== String(cambio.id).trim()) continue;
        hoja.getRange(i + 1, 2).setValue(cambio.atrapado ? true : false);
        hoja.getRange(i + 1, 3).setValue(ahora);
        break;
      }
    });
  } finally {
    candado.releaseLock();
  }

  CacheService.getScriptCache().remove('buscados');

  return retos(usuario);
}

/** Las filas de la pestana Buscados, ya interpretadas. */
function filasBuscados() {
  const hoja = hojaBuscados();
  if (!hoja) return [];

  return hoja
    .getDataRange()
    .getValues()
    .slice(1)
    .filter(function (fila) {
      return String(fila[0]).trim();
    })
    .map(function (fila) {
      return {
        id: String(fila[0]).trim(),
        // Igual que en Gimnasios: vale la casilla marcada o el texto escrito a
        // mano desde el movil.
        atrapado: fila[1] === true || /^(true|si|sí|1|x)$/i.test(String(fila[1]).trim()),
      };
    });
}

function hojaBuscados() {
  return SpreadsheetApp.getActive().getSheetByName(HOJA_BUSCADOS);
}

/**
 * Crea la pestana Buscados con los ocho Pokemon del reto 6. Igual que
 * `prepararGimnasios()`: se ejecuta UNA vez a mano desde el editor y, si la
 * pestana ya existe, no se toca.
 */
function prepararBuscados() {
  if (hojaBuscados()) return 'La pestana ' + HOJA_BUSCADOS + ' ya existe: no se toca.';

  const hoja = SpreadsheetApp.getActive().insertSheet(HOJA_BUSCADOS);
  hoja.appendRow(['id', 'atrapado', 'actualizado']);
  BUSCADOS_INICIALES.forEach(function (id) {
    hoja.appendRow([id, false, new Date()]);
  });
  hoja.setFrozenRows(1);
  hoja.getRange(2, 2, BUSCADOS_INICIALES.length, 1).insertCheckboxes();

  return 'Pestana ' + HOJA_BUSCADOS + ' creada con ' + BUSCADOS_INICIALES.length + ' Pokemon.';
}

/** Las filas de la pestana Gimnasios, ya interpretadas. */
function filasGimnasios() {
  const hoja = hojaGimnasios();
  if (!hoja) return [];

  const zonaHoja = SpreadsheetApp.getActive().getSpreadsheetTimeZone();

  return hoja
    .getDataRange()
    .getValues()
    .map(function (fila, i) {
      // Numero de fila en la hoja (la cabecera es la 1), para poder escribir.
      return { fila: fila, numero: i + 1 };
    })
    .slice(1)
    .filter(function (f) {
      return String(f.fila[0]).trim();
    })
    .map(function (f) {
      const fila = f.fila;
      return {
        numero: f.numero,
        id: String(fila[0]).trim(),
        // La casilla admite TRUE de la hoja o el texto "si": se edita a mano
        // desde el movil y ahi es facil escribir una cosa por la otra.
        bloqueado: fila[1] === true || /^(true|si|sí|1|x)$/i.test(String(fila[1]).trim()),
        reto: String(fila[2] || ''),
        descripcion: String(fila[3] || ''),
        actualizado: fila[4] instanceof Date ? fila[4] : null,
        abre: horaDeApertura(fila[5], zonaHoja),
      };
    });
}

/**
 * Interpreta la columna `abre`. Vale una fecha y hora completa o solo la hora
 * (`22:00`), que se entiende del dia de la boda en hora de Espana. Cualquier
 * otra cosa, o la casilla vacia, es que el reto no se abre solo.
 *
 * Al escribir `22:00` en una celda, Sheets la convierte en una hora suelta,
 * que llega aqui como una fecha del 30/12/1899. Por eso se mira el ano: si es
 * de antes de 1900, solo cuenta la hora, leida en la zona de la hoja que es en
 * la que se escribio.
 */
function horaDeApertura(valor, zonaHoja) {
  let hora = '';

  if (valor instanceof Date) {
    if (valor.getFullYear() >= 1900) return valor;
    hora = Utilities.formatDate(valor, zonaHoja, 'HH:mm');
  } else {
    const texto = String(valor || '').trim().match(/^(\d{1,2})[:.h](\d{2})/);
    if (!texto) return null;
    hora = ('0' + texto[1]).slice(-2) + ':' + texto[2];
  }

  return Utilities.parseDate(DIA_BODA + ' ' + hora, ZONA_BODA, 'yyyy-MM-dd HH:mm');
}

function hojaGimnasios() {
  return SpreadsheetApp.getActive().getSheetByName(HOJA_GIMNASIOS);
}

/**
 * Crea la pestana Gimnasios con los ocho retos. Se ejecuta UNA vez a mano
 * desde el editor de Apps Script; si la pestana ya existe no toca nada, para
 * no borrar los textos secretos ya escritos.
 */
function prepararGimnasios() {
  if (hojaGimnasios()) return 'La pestana ' + HOJA_GIMNASIOS + ' ya existe: no se toca.';

  const hoja = SpreadsheetApp.getActive().insertSheet(HOJA_GIMNASIOS);
  hoja.appendRow(['id', 'bloqueado', 'reto', 'descripcion', 'actualizado', 'abre']);
  GIMNASIOS_INICIALES.forEach(function (g) {
    hoja.appendRow([g[0], g[1], '', '', new Date(), '']);
  });
  hoja.setFrozenRows(1);
  hoja.getRange(2, 2, GIMNASIOS_INICIALES.length, 1).insertCheckboxes();
  hoja.setColumnWidth(3, 260);
  hoja.setColumnWidth(4, 520);

  return 'Pestana ' + HOJA_GIMNASIOS + ' creada con ' + GIMNASIOS_INICIALES.length + ' retos.';
}

function filasDe(sub) {
  const valores = hoja().getDataRange().getValues();
  return valores.slice(1).filter((fila) => fila[1] === sub);
}

function hoja() {
  return SpreadsheetApp.getActive().getSheetByName(HOJA);
}

function json(objeto) {
  return ContentService.createTextOutput(JSON.stringify(objeto)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
