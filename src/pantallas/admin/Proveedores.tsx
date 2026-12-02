import { useState } from "react";
import { Link } from "react-router-dom";
import { NOMBRE_CATEGORIA } from "@/dominio/catalogo";
import { formatearFraccion, formatearPct } from "@/dominio/dinero";
import { metricasProveedores, resumenVentas } from "@/dominio/metricas";
import type { Categoria, Proveedor } from "@/dominio/tipos";
import { AvisoError, AvisoExito, Boton, Campo, Ficha, Monto, Titulo, estiloCampo } from "@/componentes/ui";
import { useDatos, useOperacion } from "@/estado/Tienda";

export function Proveedores() {
  const { entidades: e } = useDatos();
  const metricas = metricasProveedores(e);
  /** Qué formulario está abierto: "nuevo", el id de un proveedor o ninguno. */
  const [abierto, setAbierto] = useState<string | null>(null);
  /** El éxito se muestra donde estaba el formulario: arriba si es nuevo, en su ficha si se editó. */
  const [aviso, setAviso] = useState<{ donde: string; mensaje: string } | null>(null);
  const abrir = (cual: string) => {
    setAviso(null);
    setAbierto(cual);
  };
  const alGuardar = (mensaje: string) => {
    setAviso({ donde: abierto!, mensaje });
    setAbierto(null);
  };
  const cerrar = () => setAbierto(null);
  return (
    <div>
      <Titulo bajada="Datos de contacto de ejemplo, ofertas y desempeño de cada proveedor.">Proveedores</Titulo>
      <div className="mb-4 flex flex-col gap-4">
        {aviso?.donde === "nuevo" && <AvisoExito mensaje={aviso.mensaje} />}
        {abierto === "nuevo" ? (
          <Ficha>
            <FormularioProveedor onGuardado={alGuardar} onCerrar={cerrar} />
          </Ficha>
        ) : (
          <Boton className="self-start" onClick={() => abrir("nuevo")}>
            Agregar proveedor
          </Boton>
        )}
      </div>
      <ul className="grid gap-4 md:grid-cols-2">
        {e.proveedores.map((p) => {
          const m = metricas.find((x) => x.proveedorId === p.id)!;
          const r = resumenVentas(e, { periodo: null, proveedorId: p.id });
          const ofertas = e.ofertas.filter((o) => o.proveedorId === p.id);
          const pendientes = r.partesPorEstado.Pendiente;
          if (abierto === p.id)
            return (
              <li key={p.id}>
                <Ficha className="h-full">
                  <FormularioProveedor proveedor={p} onGuardado={alGuardar} onCerrar={cerrar} />
                </Ficha>
              </li>
            );
          return (
            <li key={p.id}>
              <Ficha className="h-full">
                {aviso?.donde === p.id && (
                  <div className="mb-3">
                    <AvisoExito mensaje={aviso.mensaje} />
                  </div>
                )}
                <h2 className="text-lg font-semibold">{p.nombre}</h2>
                <p className="text-sm text-piedra">{p.esPropio ? "El vivero mismo: sin comisión ni liquidación." : "Proveedor asociado: paga comisión y se liquida a fin de mes."}</p>
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-piedra">Correo</dt>
                  <dd className="break-all">{p.email}</dd>
                  <dt className="text-piedra">RUT</dt>
                  <dd>{p.rut}</dd>
                  <dt className="text-piedra">Rubro</dt>
                  <dd>
                    {NOMBRE_CATEGORIA[p.rubro]} · {p.esPropio ? "sin comisión" : `comisión ${formatearPct(e.configuracion.comisionesBps[p.rubro])}`}
                  </dd>
                  <dt className="text-piedra">Comuna</dt>
                  <dd>{p.comuna}</dd>
                  <dt className="text-piedra">Ofertas</dt>
                  <dd>{ofertas.map((o) => o.nombre).join(", ") || "Todavía no tiene ofertas"}</dd>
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
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold">
                  <Boton variante="secundario" onClick={() => abrir(p.id)} aria-label={`Editar ${p.nombre}`}>
                    Editar
                  </Boton>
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

function FormularioProveedor({ proveedor, onGuardado, onCerrar }: { proveedor?: Proveedor; onGuardado: (mensaje: string) => void; onCerrar: () => void }) {
  const { comisionesBps } = useDatos().entidades.configuracion;
  const op = useOperacion();
  const [d, setD] = useState({
    nombre: proveedor?.nombre ?? "",
    rut: proveedor?.rut ?? "",
    rubro: proveedor?.rubro ?? ("" as Categoria | ""),
    email: proveedor?.email ?? "",
    comuna: proveedor?.comuna ?? "",
  });
  // Revisión que la persona tenía en pantalla al abrir el formulario.
  const [revision] = useState(proveedor?.revision ?? null);
  const cambiar = (campo: keyof typeof d, valor: string) => {
    setD((previo) => ({ ...previo, [campo]: valor }));
    op.limpiar();
  };
  const id = (campo: string) => `${proveedor?.id ?? "nuevo"}-${campo}`;
  const exito = proveedor ? `Se guardaron los datos de ${d.nombre.trim()}.` : `Agregaste a ${d.nombre.trim()}. Ya aparece en el inicio para entrar con ese proveedor.`;
  const alTerminar = (r: { ok: boolean } | null) => {
    if (r?.ok) onGuardado(exito);
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(ev) => {
        ev.preventDefault();
        alTerminar(op.hacer(proveedor ? "editarProveedor" : "crearProveedor", { entidad: "proveedor", id: proveedor?.id ?? "nuevo" }, d, revision, exito));
      }}
    >
      <h2 className="text-lg font-semibold">{proveedor ? `Editar ${proveedor.nombre}` : "Proveedor nuevo"}</h2>
      <Campo id={id("nombre")} etiqueta="Nombre comercial">
        <input id={id("nombre")} autoFocus value={d.nombre} onChange={(ev) => cambiar("nombre", ev.target.value)} className={estiloCampo} />
      </Campo>
      <Campo id={id("rut")} etiqueta="RUT" ayuda="Con puntos, guion y dígito verificador: 12.345.678-5. No se puede repetir.">
        <input id={id("rut")} value={d.rut} onChange={(ev) => cambiar("rut", ev.target.value)} className={estiloCampo} />
      </Campo>
      <Campo
        id={id("rubro")}
        etiqueta="Rubro"
        ayuda={
          proveedor?.esPropio
            ? "Lo propio del vivero no paga comisión."
            : d.rubro
              ? `Comisión de ${NOMBRE_CATEGORIA[d.rubro]}: ${formatearPct(comisionesBps[d.rubro])}. Si ofrece algo de otra categoría, esa oferta usa la comisión de la suya.`
              : "Define la comisión: cada categoría tiene la suya."
        }
      >
        <select id={id("rubro")} value={d.rubro} onChange={(ev) => cambiar("rubro", ev.target.value)} className={estiloCampo}>
          {!proveedor && <option value="">Elegí un rubro</option>}
          {(Object.keys(NOMBRE_CATEGORIA) as Categoria[]).map((c) => (
            <option key={c} value={c}>
              {NOMBRE_CATEGORIA[c]}
            </option>
          ))}
        </select>
      </Campo>
      <Campo id={id("email")} etiqueta="Correo">
        <input id={id("email")} type="email" value={d.email} onChange={(ev) => cambiar("email", ev.target.value)} className={estiloCampo} />
      </Campo>
      <Campo id={id("comuna")} etiqueta="Comuna">
        <input id={id("comuna")} value={d.comuna} onChange={(ev) => cambiar("comuna", ev.target.value)} className={estiloCampo} />
      </Campo>
      {op.error && <AvisoError mensaje={op.error} onReintentar={op.puedeReintentar ? () => alTerminar(op.reintentar()) : undefined} />}
      <div className="flex flex-wrap gap-2">
        <Boton type="submit">{proveedor ? "Guardar cambios" : "Agregar proveedor"}</Boton>
        <Boton variante="secundario" onClick={onCerrar}>
          Volver
        </Boton>
      </div>
    </form>
  );
}
