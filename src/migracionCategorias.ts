import { normalizar } from './format';
import type { Categoria, Movimiento, Tipo } from './types';

export const CLAVE_MIGRACION_CATS = 'migracionCategoriasV1';

interface ReglaUnificacion {
  tipo: Tipo;
  canonica: { id: string; nombre: string; icono: string };
  ids: readonly string[];
  nombres: readonly string[];
}

const REGLAS: readonly ReglaUnificacion[] = [
  {
    tipo: 'egreso',
    canonica: { id: 'e-comida', nombre: 'Comida', icono: 'utensils' },
    ids: ['e-comida', 'e-super'],
    nombres: ['comida', 'supermercado'],
  },
  {
    tipo: 'egreso',
    canonica: { id: 'e-hogar', nombre: 'Hogar', icono: 'house' },
    ids: ['e-hogar', 'e-servicios'],
    nombres: ['hogar', 'servicios'],
  },
  {
    tipo: 'egreso',
    canonica: { id: 'e-personal', nombre: 'Personal', icono: 'sparkles' },
    ids: ['e-personal', 'e-ocio', 'e-ropa'],
    nombres: ['personal', 'ocio', 'ropa'],
  },
  {
    tipo: 'ingreso',
    canonica: { id: 'i-trabajo', nombre: 'Trabajo', icono: 'briefcase' },
    ids: ['i-trabajo', 'i-sueldo', 'i-freelance'],
    nombres: ['trabajo', 'sueldo', 'freelance'],
  },
];

export interface ResultadoMigracion {
  categorias: Categoria[];
  movimientos: Movimiento[];
  modificadas: Categoria[];
  eliminadas: string[];
  movidos: Movimiento[];
  huboCambios: boolean;
}

const comparar = (a: Categoria, b: Categoria) => a.orden - b.orden || a.nombre.localeCompare(b.nombre);

function elegirSuperviviente(coincidencias: Categoria[], regla: ReglaUnificacion): Categoria {
  const porIdCanonico = coincidencias.find((c) => c.id === regla.canonica.id);
  if (porIdCanonico) return porIdCanonico;

  const nombreCanonico = normalizar(regla.canonica.nombre);
  const porNombreCanonico = coincidencias.find((c) => normalizar(c.nombre) === nombreCanonico);
  if (porNombreCanonico) return porNombreCanonico;

  for (const id of regla.ids) {
    const match = coincidencias.find((c) => c.id === id);
    if (match) return match;
  }

  return coincidencias[0];
}

/**
 * Unifica categorías equivalentes (por nombre normalizado dentro de cada tipo)
 * y reasigna sus movimientos sin perder datos. Función pura e idempotente.
 */
export function unificarCategoriasSimilares(
  categorias: Categoria[],
  movimientos: Movimiento[],
  ahora = Date.now(),
): ResultadoMigracion {
  const ordenadasPorTipo: Record<Tipo, Categoria[]> = {
    egreso: categorias.filter((c) => c.tipo === 'egreso').sort(comparar),
    ingreso: categorias.filter((c) => c.tipo === 'ingreso').sort(comparar),
  };

  const eliminadasSet = new Set<string>();
  const mapaReasignacion = new Map<string, string>();
  const actualizaciones = new Map<string, { nombre: string; icono: string }>();

  for (const regla of REGLAS) {
    const coincidencias = ordenadasPorTipo[regla.tipo].filter((c) => regla.nombres.includes(normalizar(c.nombre)));
    if (coincidencias.length === 0) continue;

    const superviviente = elegirSuperviviente(coincidencias, regla);
    if (normalizar(superviviente.nombre) !== normalizar(regla.canonica.nombre)) {
      actualizaciones.set(superviviente.id, {
        nombre: regla.canonica.nombre,
        icono: regla.canonica.icono,
      });
    }

    for (const c of coincidencias) {
      if (c.id !== superviviente.id) {
        eliminadasSet.add(c.id);
        mapaReasignacion.set(c.id, superviviente.id);
      }
    }
  }

  const supervivientes: Categoria[] = [];
  const modificadas: Categoria[] = [];

  for (const tipo of ['egreso', 'ingreso'] as const) {
    const lista = ordenadasPorTipo[tipo].filter((c) => !eliminadasSet.has(c.id));
    lista.forEach((original, orden) => {
      const upd = actualizaciones.get(original.id);
      const nombre = upd ? upd.nombre : original.nombre;
      const icono = upd ? upd.icono : original.icono;
      if (nombre !== original.nombre || icono !== original.icono || orden !== original.orden) {
        const nueva: Categoria = { ...original, nombre, icono, orden };
        supervivientes.push(nueva);
        modificadas.push(nueva);
      } else {
        supervivientes.push(original);
      }
    });
  }

  const movidos: Movimiento[] = [];
  const movimientosActualizados = movimientos.map((m) => {
    const destino = mapaReasignacion.get(m.categoriaId);
    if (!destino) return m;
    const movido: Movimiento = { ...m, categoriaId: destino, editado: ahora };
    movidos.push(movido);
    return movido;
  });

  const eliminadas = [...eliminadasSet];
  const huboCambios = modificadas.length > 0 || eliminadas.length > 0 || movidos.length > 0;

  return {
    categorias: supervivientes,
    movimientos: movimientosActualizados,
    modificadas,
    eliminadas,
    movidos,
    huboCambios,
  };
}
