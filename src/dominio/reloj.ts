// Calendario. Todo cálculo de días, semanas y meses se hace en la zona configurada
// (America/Santiago), nunca en la hora de la computadora. Las pruebas pasan un
// instante fijo; la interfaz usa la hora real.
import type { FechaISO, Instante, Periodo } from "./tipos";

export type Reloj = () => Instante;

export const relojSistema: Reloj = () => new Date().toISOString();

const formateadores = new Map<string, Intl.DateTimeFormat>();

/** Fecha de calendario "AAAA-MM-DD" de un instante, en la zona dada. */
export function fechaLocal(instante: Instante, zona: string): FechaISO {
  let f = formateadores.get(zona);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" });
    formateadores.set(zona, f);
  }
  return f.format(new Date(instante));
}

export function periodoDe(instante: Instante, zona: string): Periodo {
  return fechaLocal(instante, zona).slice(0, 7);
}

export function esFechaValida(fecha: unknown): fecha is FechaISO {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = new Date(`${fecha}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

export function esPeriodoValido(periodo: unknown): periodo is Periodo {
  return typeof periodo === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(periodo);
}

export function sumarDias(fecha: FechaISO, dias: number): FechaISO {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Lunes de la semana de la fecha (las semanas van de lunes a domingo). */
export function lunesDe(fecha: FechaISO): FechaISO {
  const dia = new Date(`${fecha}T00:00:00Z`).getUTCDay(); // 0 = domingo
  return sumarDias(fecha, -((dia + 6) % 7));
}

export function sumarMeses(periodo: Periodo, meses: number): Periodo {
  const [a, m] = periodo.split("-").map(Number);
  const total = a * 12 + (m - 1) + meses;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function horasEntre(desde: Instante, hasta: Instante): number {
  return (new Date(hasta).getTime() - new Date(desde).getTime()) / 3_600_000;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "2026-11" → "noviembre 2026". */
export function nombrePeriodo(periodo: Periodo): string {
  const [a, m] = periodo.split("-").map(Number);
  return `${MESES[m - 1]} ${a}`;
}

/** "2026-12-07" → "07/12/2026". */
export function formatearFecha(fecha: FechaISO): string {
  const [a, m, d] = fecha.split("-");
  return `${d}/${m}/${a}`;
}

/** Instante → "29/11/2026 21:05" en la zona dada. */
export function formatearInstante(instante: Instante, zona: string): string {
  const partes = new Intl.DateTimeFormat("es-CL", {
    timeZone: zona,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(instante));
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  return `${v("day")}/${v("month")}/${v("year")} ${v("hour")}:${v("minute")}`;
}
