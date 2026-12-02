import { describe, it, expect } from "vitest";
import { CLIENTES, PROVEEDORES } from "@/dominio/catalogo";
import { digitoVerificador, rutValido } from "@/dominio/rut";

describe("RUT: formato y dígito verificador", () => {
  it("calcula el dígito con módulo 11, incluidos los casos 0 y K", () => {
    expect(digitoVerificador("15234567")).toBe("4");
    expect(digitoVerificador("76555666")).toBe("K");
    expect(digitoVerificador("11111117")).toBe("0"); // suma 44, resto 0: 11 − 0 = 11 se escribe 0
  });

  it("todos los RUT de proveedores y clientes de ejemplo son válidos", () => {
    for (const x of [...PROVEEDORES, ...CLIENTES]) expect(rutValido(x.rut), `${x.nombre}: ${x.rut}`).toBe(true);
  });

  it.each([
    ["dígito que no corresponde", "15.234.567-5"],
    ["K donde va un número", "15.234.567-K"],
    ["sin puntos", "15234567-4"],
    ["sin guion", "15.234.5674"],
    ["k minúscula", "76.555.666-k"],
    ["con espacios", " 15.234.567-4"],
    ["con cero adelante", "01.234.567-4"],
    ["vacío", ""],
    ["ausente", undefined],
  ])("rechaza un RUT %s", (_n, rut) => {
    expect(rutValido(rut)).toBe(false);
  });
});
