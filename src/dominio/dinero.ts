// Montos en pesos chilenos enteros. Porcentajes en puntos básicos (18% = 1800).

/** Comisión redondeada al peso, mitad hacia arriba. Ej.: 89.400 × 18% = 16.092. */
export function comisionDe(monto: number, bps: number): number {
  const exacto = monto * bps;
  const signo = exacto < 0 ? -1 : 1;
  return signo * Math.floor((Math.abs(exacto) + 5000) / 10000);
}

const miles = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });

/** "$45.000 CLP" (con "CLP" para que no se lea como dólares ni como pesos argentinos). */
export function formatearCLP(monto: number): string {
  const texto = `$${miles.format(Math.abs(monto))} CLP`;
  return monto < 0 ? `−${texto}` : texto;
}

/** 1800 → "18%"; 1250 → "12,5%". */
export function formatearPct(bps: number): string {
  const valor = bps / 100;
  return `${Number.isInteger(valor) ? valor : valor.toFixed(1).replace(".", ",")}%`;
}

/** Fracción 0..1 → "25%" con un decimal si hace falta. */
export function formatearFraccion(fraccion: number): string {
  return formatearPct(Math.round(fraccion * 10000));
}

export function esEnteroPositivo(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n > 0;
}
