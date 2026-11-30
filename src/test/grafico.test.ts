import { describe, it, expect } from "vitest";
import { techo } from "@/componentes/GraficoMeses";

describe("escala del gráfico", () => {
  it("el tope cubre el máximo y no lo duplica de más", () => {
    for (const max of [1, 950, 89_400, 235_000, 1_215_100, 4_959_900]) {
      const t = techo(max);
      expect(t).toBeGreaterThanOrEqual(max);
      expect(t).toBeLessThanOrEqual(max * 2);
    }
    expect(techo(1_215_100)).toBe(1_600_000);
  });
});
