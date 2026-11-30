// Gráfico de barras agrupadas: venta contra comisión por mes. Un solo eje (ambas en CLP).
// Colores validados con el validador de paletas (CVD ΔE 18,6). El ocre queda bajo 3:1
// contra el fondo, por eso hay leyenda visible y tabla con los mismos números.
import { useLayoutEffect, useRef, useState } from "react";
import { formatearCLP } from "@/dominio/dinero";
import { nombrePeriodo } from "@/dominio/reloj";

export const COLOR_VENTA = "#3d6a28";
export const COLOR_COMISION = "#c4973a";

interface Punto {
  periodo: string;
  venta: number;
  comision: number;
}

function compacto(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toLocaleString("es-CL", { maximumFractionDigits: 1 })} M`;
  if (n >= 1000) return `$${Math.round(n / 1000).toLocaleString("es-CL")} mil`;
  return `$${n}`;
}

/** Tope del eje: 4 pasos "redondos" que cubren el máximo sin dejar las barras chatas. */
export function techo(max: number): number {
  if (max <= 0) return 100_000;
  const aproximado = max / 4;
  const base = 10 ** Math.floor(Math.log10(aproximado));
  const paso = [1, 1.5, 2, 2.5, 3, 4, 5, 10].map((m) => m * base).find((v) => v >= aproximado)!;
  return paso * 4;
}

export function GraficoMeses({ datos }: { datos: Punto[] }) {
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(600);
  const [activo, setActivo] = useState<number | null>(null);

  // Se mide apenas se monta (antes de pintar) y después ante cada cambio de tamaño.
  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = (w: number) => setAncho(Math.max(240, Math.floor(w)));
    medir(el.clientWidth);
    const ro = new ResizeObserver(([e]) => medir(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const alto = 220;
  const margen = { arriba: 12, abajo: 28, izq: 56, der: 8 };
  const max = techo(Math.max(...datos.map((d) => d.venta), 0));
  const anchoPlot = ancho - margen.izq - margen.der;
  const altoPlot = alto - margen.arriba - margen.abajo;
  const grupo = anchoPlot / datos.length;
  const barra = Math.min(28, Math.max(8, (grupo - 14) / 2));
  const y = (v: number) => margen.arriba + altoPlot - (v / max) * altoPlot;
  const marcas = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);

  const rect = (x: number, valor: number, color: string) => {
    const h = Math.max(0, (valor / max) * altoPlot);
    if (h === 0) return null;
    const r = Math.min(4, h);
    const top = margen.arriba + altoPlot - h;
    // Solo las esquinas de arriba redondeadas; la base queda pegada al eje.
    const d = `M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + barra - r} Q${x + barra},${top} ${x + barra},${top + r} V${top + h} Z`;
    return <path d={d} fill={color} />;
  };

  const punto = activo !== null ? datos[activo] : null;

  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-4 text-sm" aria-label="Leyenda">
        <li className="flex items-center gap-2">
          <span className="inline-block size-3 rounded-sm" style={{ background: COLOR_VENTA }} aria-hidden="true" /> Venta
        </li>
        <li className="flex items-center gap-2">
          <span className="inline-block size-3 rounded-sm" style={{ background: COLOR_COMISION }} aria-hidden="true" /> Comisión
        </li>
      </ul>
      <div ref={caja} className="relative">
        <svg width={ancho} height={alto} role="img" aria-label="Venta y comisión de los últimos 6 meses. Los valores están en la tabla de abajo.">
          {marcas.map((m) => (
            <g key={m}>
              <line x1={margen.izq} x2={ancho - margen.der} y1={y(m)} y2={y(m)} stroke="#23261f" strokeOpacity={m === 0 ? 0.35 : 0.08} />
              <text x={margen.izq - 6} y={y(m)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill="#5d6257">
                {compacto(m)}
              </text>
            </g>
          ))}
          {datos.map((d, i) => {
            const x0 = margen.izq + i * grupo + (grupo - (barra * 2 + 2)) / 2;
            return (
              <g key={d.periodo}>
                {rect(x0, d.venta, COLOR_VENTA)}
                {rect(x0 + barra + 2, d.comision, COLOR_COMISION)}
                <text x={margen.izq + i * grupo + grupo / 2} y={alto - 8} textAnchor="middle" fontSize={11} fill="#5d6257">
                  {nombrePeriodo(d.periodo).slice(0, 3)}
                </text>
                {/* Área de hover/foco más grande que las barras. */}
                <rect
                  x={margen.izq + i * grupo}
                  y={margen.arriba}
                  width={grupo}
                  height={altoPlot}
                  fill={activo === i ? "#23261f" : "transparent"}
                  fillOpacity={activo === i ? 0.04 : 0}
                  tabIndex={0}
                  aria-label={`${nombrePeriodo(d.periodo)}: venta ${formatearCLP(d.venta)}, comisión ${formatearCLP(d.comision)}`}
                  onMouseEnter={() => setActivo(i)}
                  onMouseLeave={() => setActivo(null)}
                  onFocus={() => setActivo(i)}
                  onBlur={() => setActivo(null)}
                  style={{ outline: "none" }}
                />
              </g>
            );
          })}
        </svg>
        {punto && activo !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 rounded-lg border border-monte/20 bg-white px-3 py-2 text-xs shadow-md"
            style={{ left: Math.min(ancho - 170, Math.max(0, margen.izq + activo * grupo + grupo / 2 - 85)), width: 170 }}
          >
            <p className="font-semibold capitalize">{nombrePeriodo(punto.periodo)}</p>
            <p className="flex justify-between gap-2">
              <span>Venta</span> <span className="cifras">{formatearCLP(punto.venta)}</span>
            </p>
            <p className="flex justify-between gap-2">
              <span>Comisión</span> <span className="cifras">{formatearCLP(punto.comision)}</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
