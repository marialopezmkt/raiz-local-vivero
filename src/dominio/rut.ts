// RUT chileno: formato «12.345.678-5» y dígito verificador por módulo 11.

/** Dígito verificador de un número de RUT sin puntos: "0" a "9" o "K". */
export function digitoVerificador(numero: string): string {
  // De derecha a izquierda, cada cifra se multiplica por 2, 3, 4, 5, 6, 7 y se vuelve a empezar.
  const suma = [...numero].reverse().reduce((s, cifra, i) => s + Number(cifra) * (2 + (i % 6)), 0);
  const resto = 11 - (suma % 11);
  return resto === 11 ? "0" : resto === 10 ? "K" : String(resto);
}

/** Con puntos, guion y K mayúscula, y con el dígito verificador que corresponde. */
export function rutValido(rut: unknown): rut is string {
  if (typeof rut !== "string" || !/^\d{1,2}\.\d{3}\.\d{3}-[\dK]$/.test(rut)) return false;
  const [numero, digito] = rut.replaceAll(".", "").split("-");
  return digitoVerificador(numero) === digito;
}
