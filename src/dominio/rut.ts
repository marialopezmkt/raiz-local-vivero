// RUT chileno: formato «12.345.678-5» y dígito verificador por módulo 11.

/** Dígito verificador de un número de RUT sin puntos: "0" a "9" o "K". */
export function digitoVerificador(numero: string): string {
  // De derecha a izquierda, cada cifra se multiplica por 2, 3, 4, 5, 6, 7 y se vuelve a empezar.
  const suma = [...numero].reverse().reduce((s, cifra, i) => s + Number(cifra) * (2 + (i % 6)), 0);
  const resto = 11 - (suma % 11);
  return resto === 11 ? "0" : resto === 10 ? "K" : String(resto);
}

/**
 * Por qué no sirve un RUT, o null si es válido. No se acepta un cero adelante: sería otra
 * forma de escribir el mismo RUT y dejaría pasar un repetido.
 */
export function problemaRut(rut: unknown): string | null {
  if (typeof rut !== "string" || !/^[1-9]\d?\.\d{3}\.\d{3}-[\dK]$/.test(rut))
    return "El RUT tiene que tener el formato 12.345.678-5, con puntos y guion (si termina en K, mayúscula).";
  const [numero, digito] = rut.replaceAll(".", "").split("-");
  return digitoVerificador(numero) === digito ? null : `El dígito verificador del RUT ${rut} no corresponde a ese número.`;
}

export const rutValido = (rut: unknown): rut is string => problemaRut(rut) === null;
