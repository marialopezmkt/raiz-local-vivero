// Catálogo y configuración inicial, tal como los define el encargo.
// Nombres de proveedores, personas, correos y RUT son inventados (datos sintéticos).
import type {
  Actor,
  Categoria,
  Cliente,
  Configuracion,
  Oferta,
  Proveedor,
  RegionDespacho,
} from "./tipos";

/** Desde cuándo rige la versión 1 de cada precio del catálogo. */
export const INICIO_CATALOGO = "2026-05-01T12:00:00.000Z";

export const PROVEEDORES: Proveedor[] = [
  { id: "prov-vivero", nombre: "Vivero propio", esPropio: true, email: "vivero@example.com", rut: "76.111.222-8", rubro: "planta", comuna: "Pichilemu", revision: 1 },
  { id: "prov-nativas", nombre: "Productor de nativas del secano", esPropio: false, email: "nativas@example.com", rut: "77.222.333-1", rubro: "planta", comuna: "Marchigüe", revision: 1 },
  { id: "prov-suculentas", nombre: "Productor de suculentas y gramíneas", esPropio: false, email: "suculentas@example.com", rut: "76.333.444-9", rubro: "planta", comuna: "Paredones", revision: 1 },
  { id: "prov-riego", nombre: "Técnico de riego", esPropio: false, email: "riego@example.com", rut: "77.444.555-2", rubro: "servicio", comuna: "Santa Cruz", revision: 1 },
  { id: "prov-cercos", nombre: "Cuadrilla de cercos y caminos", esPropio: false, email: "cercos@example.com", rut: "76.555.666-K", rubro: "servicio", comuna: "Litueche", revision: 1 },
  { id: "prov-sustratos", nombre: "Distribuidor de sustratos", esPropio: false, email: "sustratos@example.com", rut: "77.666.777-3", rubro: "insumo", comuna: "Rancagua", revision: 1 },
];

/** Stock inicial de cada producto del encargo. Se carga como primer ingreso de stock. */
export const STOCK_INICIAL: Record<string, number> = {
  "of-lavanda": 120,
  "of-salvia": 80,
  "of-pack": 15,
  "of-quillay": 25,
  "of-romerillo": 60,
  "of-agave": 30,
  "of-graminea": 90,
  "of-sustrato": 200,
  "of-hidrogel": 40,
  "of-kit-riego": 18,
};

const v1 = (precio: number) => [{ version: 1, precio, desde: INICIO_CATALOGO, actorId: "act-admin" }];

export const OFERTAS: Oferta[] = [
  { id: "of-lavanda", proveedorId: "prov-vivero", nombre: "Lavanda", unidad: "bolsa de 3 litros", categoria: "planta", tipo: "producto", plazoDias: 2, cupoSemanal: null, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(4500) },
  { id: "of-salvia", proveedorId: "prov-vivero", nombre: "Salvia", unidad: "bolsa de 3 litros", categoria: "planta", tipo: "producto", plazoDias: 2, cupoSemanal: null, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(4900) },
  { id: "of-pack", proveedorId: "prov-vivero", nombre: "Pack jardín seco de 12 plantas con plano y guía", unidad: "pack", categoria: "planta", tipo: "producto", plazoDias: 4, cupoSemanal: null, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(59000) },
  { id: "of-quillay", proveedorId: "prov-nativas", nombre: "Quillay", unidad: "bolsa de 10 litros", categoria: "planta", tipo: "producto", plazoDias: 4, cupoSemanal: null, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(14900) },
  { id: "of-romerillo", proveedorId: "prov-nativas", nombre: "Romerillo", unidad: "bolsa de 3 litros", categoria: "planta", tipo: "producto", plazoDias: 3, cupoSemanal: null, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(5200) },
  { id: "of-agave", proveedorId: "prov-suculentas", nombre: "Agave", unidad: "maceta de 5 litros", categoria: "planta", tipo: "producto", plazoDias: 3, cupoSemanal: null, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(12500) },
  { id: "of-graminea", proveedorId: "prov-suculentas", nombre: "Gramínea ornamental", unidad: "bolsa de 3 litros", categoria: "planta", tipo: "producto", plazoDias: 3, cupoSemanal: null, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(4200) },
  { id: "of-sustrato", proveedorId: "prov-sustratos", nombre: "Sustrato para jardín seco", unidad: "saco de 50 litros", categoria: "insumo", tipo: "producto", plazoDias: 2, cupoSemanal: null, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(6900) },
  { id: "of-hidrogel", proveedorId: "prov-sustratos", nombre: "Hidrogel", unidad: "bolsa de 1 kilo", categoria: "insumo", tipo: "producto", plazoDias: 2, cupoSemanal: null, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(9800) },
  { id: "of-kit-riego", proveedorId: "prov-riego", nombre: "Kit de riego por goteo para 20 plantas", unidad: "kit", categoria: "insumo", tipo: "producto", plazoDias: 3, cupoSemanal: null, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(38000) },
  { id: "of-instalacion-riego", proveedorId: "prov-riego", nombre: "Instalación de riego por goteo hasta 50 m²", unidad: "instalación", categoria: "servicio", tipo: "servicio", plazoDias: 1, cupoSemanal: 6, bajoConsumoAgua: true, pausada: false, revision: 1, versiones: v1(85000) },
  { id: "of-cerco", proveedorId: "prov-cercos", nombre: "Cerco de coligüe", unidad: "metro lineal", categoria: "servicio", tipo: "servicio", plazoDias: 2, cupoSemanal: 40, bajoConsumoAgua: false, pausada: false, revision: 1, versiones: v1(18000) },
  { id: "of-camino", proveedorId: "prov-cercos", nombre: "Camino de maicillo", unidad: "metro cuadrado", categoria: "servicio", tipo: "servicio", plazoDias: 2, cupoSemanal: 60, bajoConsumoAgua: false, pausada: false, revision: 1, versiones: v1(14000) },
  { id: "of-asesoria", proveedorId: "prov-vivero", nombre: "Asesoría de diseño a distancia", unidad: "sesión", categoria: "servicio", tipo: "servicio", plazoDias: 1, cupoSemanal: 8, bajoConsumoAgua: false, pausada: false, revision: 1, versiones: v1(35000) },
];

export const NOMBRE_CATEGORIA: Record<Categoria, string> = {
  planta: "Plantas",
  insumo: "Insumos y sustratos",
  servicio: "Servicios de instalación",
};

export const SEDES = [
  { id: "sede-costa", nombre: "Sede costa", direccion: "Camino a la playa 120, Pichilemu" },
  { id: "sede-secano", nombre: "Sede secano", direccion: "Ruta del vino 455, Marchigüe" },
];

export const NOMBRE_REGION: Record<RegionDespacho, string> = {
  ohiggins: "Región de O'Higgins",
  metropolitana: "Región Metropolitana",
  resto: "Resto del país",
};

/** Comunas de la región donde se prestan servicios (solo despacho a O'Higgins). */
export const COMUNAS_REGION = [
  "Pichilemu",
  "Navidad",
  "Litueche",
  "La Estrella",
  "Marchigüe",
  "Paredones",
  "Santa Cruz",
  "Rancagua",
];

export const CONFIGURACION_INICIAL: Configuracion = {
  revision: 1,
  comisionesBps: { planta: 1800, insumo: 1200, servicio: 1500 },
  despacho: {
    umbralGratis: 100000,
    costoPorRegion: { ohiggins: 8000, metropolitana: 15000, resto: 25000 },
  },
  anticipacionServicioDias: 5,
  zonaHoraria: "America/Santiago",
};

export const CLIENTES: Cliente[] = [
  { id: "cli-carla", nombre: "Carla Fuentes", email: "carla.fuentes@example.com", rut: "15.234.567-4" },
  { id: "cli-diego", nombre: "Diego Morales", email: "diego.morales@example.com", rut: "16.345.678-8" },
  { id: "cli-paula", nombre: "Paula Soto", email: "paula.soto@example.com", rut: "17.456.789-1" },
  { id: "cli-tomas", nombre: "Tomás Herrera", email: "tomas.herrera@example.com", rut: "18.567.890-3" },
  { id: "cli-ines", nombre: "Inés Vergara", email: "ines.vergara@example.com", rut: "12.678.901-7" },
  { id: "cli-marco", nombre: "Marco Riquelme", email: "marco.riquelme@example.com", rut: "13.789.012-7" },
  { id: "cli-elena", nombre: "Elena Pizarro", email: "elena.pizarro@example.com", rut: "14.890.123-6" },
  { id: "cli-bruno", nombre: "Bruno Cáceres", email: "bruno.caceres@example.com", rut: "19.012.345-6" },
  { id: "cli-nora", nombre: "Nora Valdés", email: "nora.valdes@example.com", rut: "11.234.098-K" },
  { id: "cli-ivan", nombre: "Iván Sepúlveda", email: "ivan.sepulveda@example.com", rut: "17.345.109-1" },
  { id: "cli-lucia", nombre: "Lucía Contreras", email: "lucia.contreras@example.com", rut: "16.456.210-7" },
  { id: "cli-andres", nombre: "Andrés Bravo", email: "andres.bravo@example.com", rut: "15.567.321-4" },
  { id: "cli-camila", nombre: "Camila Orellana", email: "camila.orellana@example.com", rut: "18.678.432-4" },
  { id: "cli-hugo", nombre: "Hugo Navarrete", email: "hugo.navarrete@example.com", rut: "12.789.543-0" },
  { id: "cli-marta", nombre: "Marta Cornejo", email: "marta.cornejo@example.com", rut: "13.890.654-K" },
  { id: "cli-felipe", nombre: "Felipe Aránguiz", email: "felipe.aranguiz@example.com", rut: "19.123.765-K" },
  { id: "cli-rosa", nombre: "Rosa Maldonado", email: "rosa.maldonado@example.com", rut: "14.234.876-4" },
  { id: "cli-julian", nombre: "Julián Espinoza", email: "julian.espinoza@example.com", rut: "17.890.987-8" },
];

/** Actores sintéticos. Hay dos de Administración para que quien crea una propuesta no sea quien la decide. */
export const ACTORES: Actor[] = [
  ...CLIENTES.map((c): Actor => ({ id: `act-${c.id}`, nombre: c.nombre, rol: "cliente", clienteId: c.id })),
  ...PROVEEDORES.map((p): Actor => ({ id: `act-${p.id}`, nombre: p.nombre, rol: "proveedor", proveedorId: p.id })),
  { id: "act-ventas", nombre: "Beto Díaz", rol: "ventas" },
  { id: "act-admin", nombre: "Ana Reyes", rol: "admin" },
  { id: "act-admin-2", nombre: "Rocío Vidal", rol: "admin" },
];
