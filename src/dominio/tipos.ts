// Modelo de dominio. Sin React: todo lo que está acá se prueba con Vitest.
//
// Tres clases de dato, siempre separadas:
//  - EDITABLE: lo que alguien cambia con un comando (precio vigente de una oferta,
//    porcentajes de comisión, estado de una parte).
//  - DERIVADO: se calcula cada vez y nunca se guarda (stock disponible, cupo de la
//    semana, estado del pedido, totales, métricas). Así no hay contadores que puedan
//    divergir de sus registros de origen.
//  - INSTANTÁNEA HISTÓRICA: se congela al confirmar y no se reescribe (precio,
//    proveedor y comisión de cada línea; versiones anteriores de una parte; partes y
//    montos de una liquidación cerrada). Una corrección crea un ajuste vinculado.
//
// Montos: enteros en pesos chilenos (CLP). Porcentajes: puntos básicos (18% = 1800).
// Instantes: texto ISO 8601 en UTC. Fechas de calendario: "AAAA-MM-DD" en America/Santiago.

export type Instante = string;
export type FechaISO = string;
export type Periodo = string; // "AAAA-MM"

// ---------- Roles y actores ----------

export type Rol = "cliente" | "proveedor" | "ventas" | "admin";

/** Persona sintética que ejecuta comandos. No es autenticación: acceso local sin verificación. */
export interface Actor {
  id: string;
  nombre: string;
  rol: Rol;
  /** Solo para rol "proveedor": a qué proveedor representa. */
  proveedorId?: string;
  /** Solo para rol "cliente". */
  clienteId?: string;
}

// ---------- Catálogo ----------

export type Categoria = "planta" | "insumo" | "servicio";
export type TipoOferta = "producto" | "servicio";

export interface Proveedor {
  id: string;
  nombre: string;
  /** El vivero mismo: no paga comisión ni recibe liquidación. */
  esPropio: boolean;
  email: string;
  rut: string;
  /** Categoría principal. La comisión de cada línea sale de la categoría de su oferta, no de acá. */
  rubro: Categoria;
  comuna: string;
  /** Sube con cada edición de estos datos. */
  revision: number;
}

export interface VersionOferta {
  version: number;
  precio: number;
  desde: Instante;
  actorId: string;
}

export interface Oferta {
  id: string;
  proveedorId: string;
  nombre: string;
  categoria: Categoria;
  tipo: TipoOferta;
  /** Ej.: "bolsa de 3 litros", "metro lineal". */
  unidad: string;
  /** Días que tarda el proveedor en tener la parte lista (productos) o en ejecutarla (servicios). */
  plazoDias: number;
  /** Solo servicios: capacidad por semana (lunes a domingo). Productos: null. */
  cupoSemanal: number | null;
  /** Filtro del catálogo: plantas de poco riego y lo que ayuda a ahorrar agua. */
  bajoConsumoAgua: boolean;
  /** Pausada: no se muestra en el catálogo ni se puede pedir. Lo ya pedido sigue igual. */
  pausada: boolean;
  /** Revisión de la entidad: sube con cada cambio de precio, stock, cupo o pausa. */
  revision: number;
  /** Historial de precios; la última es la vigente. Nunca se borra una versión. */
  versiones: VersionOferta[];
}

/** Ingreso (o ajuste) de stock de un producto. El stock disponible se deriva de estos ingresos y de las partes. */
export interface IngresoStock {
  id: string;
  ofertaId: string;
  cantidad: number;
  instante: Instante;
  actorId: string;
  motivo: string;
}

// ---------- Clientes y entrega ----------

export type RegionDespacho = "ohiggins" | "metropolitana" | "resto";

export interface Cliente {
  id: string;
  nombre: string;
  email: string;
  rut: string;
}

export type Entrega =
  | { modo: "retiro"; sedeId: string }
  | { modo: "despacho"; region: RegionDespacho; comuna: string; direccion: string };

// ---------- Pedidos y partes ----------

export type EstadoPedido = "Enviado" | "En curso" | "Completo" | "Cancelado";

export type EstadoParte =
  | "Pendiente"
  | "Confirmada"
  | "Rechazada"
  | "Lista"
  | "Realizada"
  | "Entregada"
  | "Liquidada"
  | "Cancelada";

/** Línea congelada al confirmar el pedido: proveedor, precio y comisión no cambian aunque cambie la oferta o la configuración. */
export interface Linea {
  id: string;
  ofertaId: string;
  ofertaVersion: number;
  nombre: string;
  unidad: string;
  categoria: Categoria;
  tipo: TipoOferta;
  cantidad: number;
  precioUnitario: number;
  /** Puntos básicos; 0 si el proveedor es el vivero propio. */
  comisionBps: number;
  /** Solo servicios: día en que se ejecuta (define la semana del cupo). */
  fechaServicio: FechaISO | null;
}

/** Versión anterior de una parte, guardada al reemplazarla. Instantánea histórica. */
export interface VersionParte {
  version: number;
  proveedorId: string;
  estado: EstadoParte;
  lineas: Linea[];
  asignadaEn: Instante;
  confirmadaEn: Instante | null;
  rechazadaEn: Instante | null;
  motivoRechazo: string | null;
  hasta: Instante;
  motivo: string;
  propuestaId: string;
}

export interface Parte {
  id: string;
  pedidoId: string;
  proveedorId: string;
  estado: EstadoParte;
  /** Revisión de la entidad: sube con cada cambio. Los comandos la usan como revisión esperada. */
  revision: number;
  /** Versión de contenido: sube solo cuando un reemplazo cambia proveedor o líneas. */
  version: number;
  lineas: Linea[];
  /** Momento desde el que el proveedor actual tiene la parte para responder. */
  asignadaEn: Instante;
  /** Cuándo la confirmó o rechazó el proveedor actual (para tasa de rechazo y horas de confirmación). */
  confirmadaEn: Instante | null;
  rechazadaEn: Instante | null;
  /** Lo que escribió el proveedor al rechazar (se muestra a la clienta y a Ventas). */
  motivoRechazo: string | null;
  /** Solo si está Cancelada: lo que escribió la clienta al cancelarla. */
  motivoCancelacion?: string;
  /** Cuándo quedó Entregada o Realizada: define el período de liquidación. */
  cerradaEn: Instante | null;
  historial: VersionParte[];
}

export interface Pedido {
  id: string;
  /** Correlativo visible: 1, 2, 3… */
  numero: number;
  clienteId: string;
  creado: Instante;
  revision: number;
  entrega: Entrega;
  /** Congelado al confirmar el pedido. */
  costoDespacho: number;
  pago: { instante: Instante; actorId: string } | null;
  cancelacion: { instante: Instante; actorId: string; motivo: string } | null;
}

// ---------- Propuestas, liquidaciones y ajustes ----------

export type TipoPropuesta = "reasignacion" | "ajuste";
export type EstadoPropuesta = "Pendiente" | "Aceptada" | "Rechazada";

export interface CambiosReasignacion {
  tipo: "reasignacion";
  /** Una oferta de reemplazo por línea, de la misma categoría y todas del mismo proveedor nuevo. */
  reemplazos: { lineaId: string; ofertaId: string; ofertaVersion: number; precioUnitario: number }[];
  proveedorNuevoId: string;
  totalAnterior: number;
  totalNuevo: number;
}

export interface CambiosAjuste {
  tipo: "ajuste";
  /** Positivo: se le debe más al proveedor. Negativo: se le pagó de más. */
  monto: number;
}

export interface Propuesta {
  id: string;
  tipo: TipoPropuesta;
  /** Registro de partida: una parte (reasignación) o una liquidación (ajuste). */
  registro: { entidad: "parte" | "liquidacion"; id: string };
  /** Revisión del registro cuando se creó la propuesta. */
  revisionPartida: number;
  cambios: CambiosReasignacion | CambiosAjuste;
  motivo: string;
  creadorId: string;
  creada: Instante;
  estado: EstadoPropuesta;
  decisorId: string | null;
  decidida: Instante | null;
  motivoDecision: string | null;
}

export interface LineaLiquidacion {
  parteId: string;
  pedidoId: string;
  bruto: number;
  comision: number;
  neto: number;
}

/** Cierre de un proveedor por período. Una vez creada no se edita: las correcciones son ajustes. */
export interface Liquidacion {
  id: string;
  numero: number;
  proveedorId: string;
  periodo: Periodo;
  confirmada: Instante;
  actorId: string;
  lineas: LineaLiquidacion[];
  bruto: number;
  comision: number;
  neto: number;
}

/** Corrección autorizada de una liquidación cerrada. No la reescribe: se suma aparte. */
export interface Ajuste {
  id: string;
  liquidacionId: string;
  propuestaId: string;
  monto: number;
  motivo: string;
  instante: Instante;
  autorizadoPor: string;
}

// ---------- Configuración ----------

export interface Configuracion {
  revision: number;
  comisionesBps: Record<Categoria, number>;
  despacho: {
    umbralGratis: number;
    costoPorRegion: Record<RegionDespacho, number>;
  };
  anticipacionServicioDias: number;
  zonaHoraria: string;
}

// ---------- Comandos y eventos ----------

export type TipoComando =
  | "crearPedido"
  | "confirmarParte"
  | "rechazarParte"
  | "marcarLista"
  | "marcarRealizada"
  | "marcarEntregada"
  | "marcarPagado"
  | "cancelarPedido"
  | "cancelarParte"
  | "proponerReasignacion"
  | "proponerAjuste"
  | "decidirPropuesta"
  | "cambiarPrecioOferta"
  | "ingresarStock"
  | "cambiarCupoSemanal"
  | "crearOferta"
  | "cambiarPausaOferta"
  | "cambiarComision"
  | "crearProveedor"
  | "editarProveedor"
  | "confirmarLiquidacion";

export type EntidadRef = {
  entidad: "pedido" | "parte" | "oferta" | "propuesta" | "liquidacion" | "configuracion" | "proveedor";
  id: string;
};

export type ResultadoComando =
  | { ok: true; revision: number; eventos: string[]; creados: string[] }
  | { ok: false; codigo: CodigoRechazo; mensaje: string };

export type CodigoRechazo =
  | "id-repetido-otros-datos"
  | "revision-desactualizada"
  | "no-encontrado"
  | "transicion-invalida"
  | "sin-stock"
  | "sin-cupo"
  | "oferta-pausada"
  | "anticipacion"
  | "comuna-fuera-de-region"
  | "datos-invalidos"
  | "permiso"
  | "mismo-actor"
  | "guardado-fallido";

export interface Comando {
  id: string;
  tipo: TipoComando;
  entidad: EntidadRef;
  actorId: string;
  instante: Instante;
  /** Revisión de la entidad que la persona tenía en pantalla. null al crear. */
  revisionEsperada: number | null;
  datos: Record<string, unknown>;
}

/** Comando ya procesado, guardado con su huella para reconocer reintentos. */
export interface ComandoAplicado extends Comando {
  huella: string;
  resultado: ResultadoComando;
}

export interface Evento {
  id: string;
  comandoId: string;
  instante: Instante;
  entidad: EntidadRef;
  tipo: string;
  estadoAnterior: string | null;
  estadoNuevo: string | null;
  /** Frase corta que se muestra en el historial. */
  efecto: string;
  /** Solo cuando hay corrección, rechazo o reemplazo. */
  motivo: string | null;
  /** Montos que fija el evento (al crear o reasignar una parte, al cerrar una liquidación). Permiten reconstruir totales. */
  montos?: { bruto: number; comision: number };
}

// ---------- Estado completo ----------

export interface Entidades {
  actores: Actor[];
  proveedores: Proveedor[];
  ofertas: Oferta[];
  ingresosStock: IngresoStock[];
  clientes: Cliente[];
  pedidos: Pedido[];
  partes: Parte[];
  propuestas: Propuesta[];
  liquidaciones: Liquidacion[];
  ajustes: Ajuste[];
  configuracion: Configuracion;
}

/** Lo que se guarda en localStorage (versión 2 del formato). */
export interface EstadoV2 {
  schemaVersion: 2;
  /** Revisión global: sube una vez por comando aplicado. */
  revision: number;
  entidades: Entidades;
  eventos: Evento[];
  comandos: ComandoAplicado[];
}

/** Formato viejo: solo entidades, sin eventos ni comandos. Se migra al cargar. */
export interface EstadoV1 {
  schemaVersion: 1;
  entidades: Entidades;
}
