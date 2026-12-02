import { Link } from "react-router-dom";
import { estadoPedido, partesDePedido, totalPedido } from "@/dominio/reglas";
import { formatearInstante } from "@/dominio/reloj";
import { ChipPago, ChipParte, ChipPedido, EnlaceBoton, Monto, Titulo, Vacio } from "@/componentes/ui";
import { nombreProveedor } from "@/estado/consultas";
import { useDatos, useTienda } from "@/estado/Tienda";

export function MisPedidos() {
  const { entidades: e } = useDatos();
  const { actor } = useTienda();
  const pedidos = e.pedidos.filter((p) => p.clienteId === actor?.clienteId).sort((a, b) => b.numero - a.numero);
  const pendientes = new Set(
    e.propuestas.filter((p) => p.estado === "Pendiente" && p.tipo === "reasignacion").map((p) => e.partes.find((x) => x.id === p.registro.id)?.pedidoId),
  );

  return (
    <div>
      <Titulo bajada="Cada pedido se reparte en partes, una por proveedor.">Mis pedidos</Titulo>
      {pedidos.length === 0 ? (
        <Vacio titulo="Todavía no hiciste pedidos.">
          <EnlaceBoton to="/catalogo" variante="principal">
            Ir al catálogo
          </EnlaceBoton>
        </Vacio>
      ) : (
        <ul className="flex flex-col gap-3">
          {pedidos.map((p) => {
            const partes = partesDePedido(e, p.id);
            return (
              <li key={p.id}>
                <Link to={`/mis-pedidos/${p.id}`} className="block rounded-xl border border-monte/15 bg-white p-4 hover:border-salvia">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-titulo text-lg text-monte">Pedido N.º {p.numero}</span>
                    <span className="font-semibold">
                      <Monto valor={totalPedido(p, partes).total} />
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-piedra">
                    <ChipPedido estado={estadoPedido(p, partes)} />
                    <ChipPago pagado={p.pago !== null} />
                    <span>
                      {formatearInstante(p.creado, e.configuracion.zonaHoraria)} · {partes.length} {partes.length === 1 ? "parte" : "partes"}
                    </span>
                  </div>
                  <ul className="mt-3 flex flex-col gap-1 border-t border-monte/10 pt-2 text-sm" aria-label="Estado de cada parte">
                    {partes.map((x) => (
                      <li key={x.id} className="flex items-center justify-between gap-2">
                        <span>{nombreProveedor(e, x.proveedorId)}</span>
                        <ChipParte estado={x.estado} />
                      </li>
                    ))}
                  </ul>
                  {pendientes.has(p.id) && <p className="mt-2 text-sm font-semibold text-ladrillo">Tenés un cambio de proveedor para revisar.</p>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
