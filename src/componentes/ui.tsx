// Piezas de interfaz reutilizadas en todas las pantallas.
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatearCLP } from "@/dominio/dinero";
import type { EstadoParte, EstadoPedido, EstadoPropuesta } from "@/dominio/tipos";

type Variante = "principal" | "secundario" | "peligro" | "texto";

const VARIANTES: Record<Variante, string> = {
  principal: "bg-salvia text-white hover:bg-monte",
  secundario: "border border-salvia text-monte bg-white hover:bg-salvia/10",
  peligro: "border border-terracota text-terracota bg-white hover:bg-terracota/10",
  texto: "text-monte underline underline-offset-4 hover:text-salvia px-0",
};

export function Boton({ variante = "principal", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTES[variante]} ${className}`}
      {...props}
    />
  );
}

export function EnlaceBoton({ to, children, variante = "secundario" }: { to: string; children: ReactNode; variante?: Variante }) {
  return (
    <Link to={to} className={`inline-flex min-h-11 items-center justify-center self-start rounded-lg px-4 py-2 text-sm font-semibold ${VARIANTES[variante]}`}>
      {children}
    </Link>
  );
}

export function Ficha({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-monte/15 bg-white p-4 sm:p-5 ${className}`}>{children}</section>;
}

export function Titulo({ children, bajada }: { children: ReactNode; bajada?: ReactNode }) {
  return (
    <header className="mb-5">
      <h1 className="text-2xl font-semibold sm:text-3xl">{children}</h1>
      {bajada && <p className="mt-1 text-piedra">{bajada}</p>}
    </header>
  );
}

export function Monto({ valor, className = "" }: { valor: number; className?: string }) {
  return <span className={`cifras whitespace-nowrap ${className}`}>{formatearCLP(valor)}</span>;
}

// ---------- Estados: siempre con color y con texto ----------

const ESTILO_PARTE: Record<EstadoParte, string> = {
  Pendiente: "bg-ocre/30 text-tinta border-ocre",
  Confirmada: "bg-salvia/15 text-monte border-salvia",
  Rechazada: "bg-terracota/15 text-ladrillo border-terracota",
  Lista: "bg-white text-monte border-monte",
  Realizada: "bg-salvia text-white border-salvia",
  Entregada: "bg-salvia text-white border-salvia",
  Liquidada: "bg-monte text-white border-monte",
  Cancelada: "bg-white text-piedra border-piedra",
};

const ESTILO_PEDIDO: Record<EstadoPedido, string> = {
  Enviado: "bg-ocre/30 text-tinta border-ocre",
  "En curso": "bg-salvia/15 text-monte border-salvia",
  Completo: "bg-salvia text-white border-salvia",
  Cancelado: "bg-terracota/15 text-ladrillo border-terracota",
};

const ESTILO_PROPUESTA: Record<EstadoPropuesta, string> = {
  Pendiente: "bg-ocre/30 text-tinta border-ocre",
  Aceptada: "bg-salvia text-white border-salvia",
  Rechazada: "bg-terracota/15 text-ladrillo border-terracota",
};

function Chip({ texto, estilo }: { texto: string; estilo: string }) {
  return <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${estilo}`}>{texto}</span>;
}

export const ChipParte = ({ estado }: { estado: EstadoParte }) => <Chip texto={estado} estilo={ESTILO_PARTE[estado]} />;
export const ChipPedido = ({ estado }: { estado: EstadoPedido }) => <Chip texto={estado} estilo={ESTILO_PEDIDO[estado]} />;
export const ChipPropuesta = ({ estado }: { estado: EstadoPropuesta }) => <Chip texto={`Propuesta ${estado.toLowerCase()}`} estilo={ESTILO_PROPUESTA[estado]} />;
export const ChipPago = ({ pagado }: { pagado: boolean }) =>
  pagado ? <Chip texto="Pagado" estilo="bg-salvia/15 text-monte border-salvia" /> : <Chip texto="Sin pagar" estilo="bg-white text-piedra border-piedra/50" />;
export const ChipAviso = ({ texto }: { texto: string }) => <Chip texto={texto} estilo="bg-terracota/15 text-ladrillo border-terracota" />;

/** Frase corta que acompaña cada estado de parte. */
export const FRASE_PARTE: Record<EstadoParte, string> = {
  Pendiente: "Esta parte todavía espera confirmación.",
  Confirmada: "El proveedor confirmó y reservó el stock o el cupo.",
  Rechazada: "El proveedor no puede hacer esta parte.",
  Lista: "Lista para retirar o despachar.",
  Realizada: "El trabajo ya está hecho.",
  Entregada: "Ya está entregada.",
  Liquidada: "Ya se le pagó al proveedor.",
  Cancelada: "La clienta la canceló antes de que se confirmara.",
};

// ---------- Avisos y estados vacíos ----------

export function Vacio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-monte/30 bg-white/60 p-6 text-center">
      <p className="font-titulo text-lg text-monte">{titulo}</p>
      {children && <div className="mt-2 text-sm text-piedra">{children}</div>}
    </div>
  );
}

export function AvisoError({ mensaje, onReintentar }: { mensaje: string; onReintentar?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-terracota bg-terracota/10 p-3 text-sm text-tinta">
      <p className="min-w-0 flex-1">
        <strong className="text-ladrillo">No se guardó. </strong>
        {mensaje}
      </p>
      {onReintentar && (
        <Boton variante="peligro" onClick={onReintentar}>
          Reintentar
        </Boton>
      )}
    </div>
  );
}

export function AvisoExito({ mensaje }: { mensaje: string }) {
  return (
    <div role="status" className="rounded-lg border border-salvia bg-salvia/10 p-3 text-sm text-monte">
      <strong>Listo. </strong>
      {mensaje}
    </div>
  );
}

export function Campo({ etiqueta, children, ayuda, id }: { etiqueta: string; children: ReactNode; ayuda?: ReactNode; id: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold text-tinta">
        {etiqueta}
      </label>
      {children}
      {ayuda && <p className="text-xs text-piedra">{ayuda}</p>}
    </div>
  );
}

export const estiloCampo =
  "min-h-11 w-full rounded-lg border border-monte/30 bg-white px-3 py-2 text-base text-tinta focus:border-salvia";

/** Fila «etiqueta ……… valor» para resúmenes de montos. */
export function FilaMonto({ etiqueta, valor, fuerte = false }: { etiqueta: ReactNode; valor: ReactNode; fuerte?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${fuerte ? "border-t border-monte/20 pt-2 text-base font-bold text-monte" : "text-sm"}`}>
      <span>{etiqueta}</span>
      <span className="cifras text-right">{valor}</span>
    </div>
  );
}
