/**
 * Como se cuentan los puntos de la clasificacion.
 *
 * - Cada foto de la Pokedex, 1 punto.
 * - Cada medalla, 1 punto, menos las de los retos con `puntosMaximos`
 *   (el de Alakazam): esas dan lo que pongan los novios a mano, de 0 al
 *   maximo, y la medalla que marque el invitado no cuenta.
 *
 * Vive aparte porque lo usan la clasificacion y la pagina de puntos.
 */
import { GIMNASIOS } from '../data/pokedex';
import type { Jugador } from './retos';

/** Los retos que se puntuan a mano, con su maximo. */
export const PUNTUABLES = GIMNASIOS.filter((g) => g.puntosMaximos !== undefined);

const puntuables = new Set(PUNTUABLES.map((g) => g.id));
const validas = new Set(GIMNASIOS.map((g) => g.id));

/** Medallas que valen 1 punto: las marcadas que no son de un reto puntuable. */
export function medallasNormales(j: Jugador): number {
  return j.medallas.filter((id) => validas.has(id) && !puntuables.has(id)).length;
}

/** Los puntos puestos a mano, sumados. */
export function puntosAMano(j: Jugador): number {
  return PUNTUABLES.reduce((suma, g) => suma + (j.puntos[g.id] ?? 0), 0);
}

/** Lo que suman los gimnasios: medallas normales mas puntos a mano. */
export function puntosDeGimnasios(j: Jugador): number {
  return medallasNormales(j) + puntosAMano(j);
}

export function puntosTotales(j: Jugador): number {
  return j.capturas + puntosDeGimnasios(j);
}

/** El maximo que se puede sacar en los gimnasios. */
export const MAXIMO_GIMNASIOS =
  GIMNASIOS.length - PUNTUABLES.length + PUNTUABLES.reduce((s, g) => s + (g.puntosMaximos ?? 0), 0);
