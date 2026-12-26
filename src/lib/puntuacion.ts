/**
 * Como se cuentan los puntos de las dos clasificaciones, que son
 * independientes y no se suman:
 *
 * - Pokedex: cada foto, 1 punto (`j.capturas`).
 * - Retos: cada medalla, 1 punto, menos las de los retos con `puntosMaximos`
 *   (el de Alakazam). Esas no dan nada por marcarlas: solo cuenta lo que
 *   pongan los novios a mano, de 0 al maximo y de medio en medio punto.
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

/** La clasificacion de retos: medallas normales mas puntos a mano. */
export function puntosDeRetos(j: Jugador): number {
  return medallasNormales(j) + puntosAMano(j);
}

/** Las notas a mano van de medio en medio: 0, 0.5, 1 ... hasta el maximo. */
export function notasPosibles(maximo: number): number[] {
  return Array.from({ length: maximo * 2 + 1 }, (_, i) => i / 2);
}

const numero = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });

/** "2,5" y no "2.5". */
export function cifra(n: number): string {
  return numero.format(n);
}

/** El maximo que se puede sacar en los retos. */
export const MAXIMO_RETOS =
  GIMNASIOS.length - PUNTUABLES.length + PUNTUABLES.reduce((s, g) => s + (g.puntosMaximos ?? 0), 0);
