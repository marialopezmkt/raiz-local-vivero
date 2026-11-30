import { Link } from "react-router-dom";
import { formatearFraccion } from "@/dominio/dinero";
import { metricasProveedores, resumenVentas } from "@/dominio/metricas";
import { Ficha, Monto, Titulo } from "@/componentes/ui";
import { useDatos } from "@/estado/Tienda";

export function Proveedores() {
  const { entidades: e } = useDatos();
  const metricas = metricasProveedores(e);
  return (
    <div>
      <Titulo bajada="Datos de contacto de ejemplo, ofertas y desempeño de cada proveedor.">Proveedores</Titulo>
      <ul className="grid gap-4 md:grid-cols-2">
        {e.proveedores.map((p) => {
          const m = metricas.find((x) => x.proveedorId === p.id)!;
          const r = resumenVentas(e, { periodo: null, proveedorId: p.id });
          const ofertas = e.ofertas.filter((o) => o.proveedorId === p.id);
          const pendientes = r.partesPorEstado.Pendiente;
          return (
            <li key={p.id}>
              <Ficha className="h-full">
                <h2 className="text-lg font-semibold">{p.nombre}</h2>
                <p className="text-sm text-piedra">{p.esPropio ? "El vivero mismo: sin comisión ni liquidación." : "Proveedor asociado: paga comisión y se liquida a fin de mes."}</p>
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-piedra">Correo</dt>
                  <dd className="break-all">{p.email}</dd>
                  <dt className="text-piedra">RUT</dt>
                  <dd>{p.rut}</dd>
                  <dt className="text-piedra">Ofertas</dt>
                  <dd>{ofertas.map((o) => o.nombre).join(", ")}</dd>
                  <dt className="text-piedra">Venta</dt>
                  <dd>
                    <Monto valor={r.ventaTotal} />
                  </dd>
                  {!p.esPropio && (
                    <>
                      <dt className="text-piedra">Comisión</dt>
                      <dd>
                        <Monto valor={r.comision} />
                      </dd>
                    </>
                  )}
                  <dt className="text-piedra">Tasa de rechazo</dt>
                  <dd>{m.tasaRechazo === null ? "Sin datos" : formatearFraccion(m.tasaRechazo)}</dd>
                  <dt className="text-piedra">Partes pendientes</dt>
                  <dd>{pendientes}</dd>
                </dl>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold">
                  <Link to={`/ventas/pedidos?proveedor=${p.id}`} className="text-monte underline">
                    Pedidos
                  </Link>
                  <Link to={`/admin/metricas?proveedor=${p.id}`} className="text-monte underline">
                    Métricas
                  </Link>
                </div>
              </Ficha>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
