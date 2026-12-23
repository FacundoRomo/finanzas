// Estado global mínimo con suscripción (sin librerías).
import { useEffect, useState } from 'preact/hooks';
import * as db from './db';
import { CATEGORIAS_INICIALES } from './categorias';
import { CLAVE_MIGRACION_CATS, unificarCategoriasSimilares } from './migracionCategorias';
import type { Categoria, Movimiento, Tema } from './types';

export interface Estado {
  cargado: boolean;
  error: string | null;
  movimientos: Movimiento[];
  categorias: Categoria[];
  tema: Tema;
  aviso: { texto: string; id: number } | null;
}

const CLAVE_TEMA = 'finanzas.tema';

function leerTema(): Tema {
  try {
    const v = localStorage.getItem(CLAVE_TEMA);
    if (v === 'auto' || v === 'claro' || v === 'oscuro') return v;
  } catch {}
  return 'auto';
}

function guardarTema(tema: Tema): void {
  try {
    localStorage.setItem(CLAVE_TEMA, tema);
  } catch {}
}

let estado: Estado = {
  cargado: false,
  error: null,
  movimientos: [],
  categorias: [],
  tema: leerTema(),
  aviso: null,
};

const subs = new Set<() => void>();
function actualizar(parcial: Partial<Estado>) {
  estado = { ...estado, ...parcial };
  subs.forEach((f) => f());
}

export function useEstado(): Estado {
  const [snap, setSnap] = useState(estado);
  useEffect(() => {
    const f = () => setSnap(estado);
    subs.add(f);
    f(); // sincroniza si iniciar() terminó antes de suscribirse
    return () => void subs.delete(f);
  }, []);
  return snap;
}

const ordenar = (cs: Categoria[]) => [...cs].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));

export async function iniciar() {
  try {
    let categorias = await db.obtenerTodos<Categoria>('categorias');
    let movimientos = await db.obtenerTodos<Movimiento>('movimientos');
    const inicializado = await db.obtenerAjuste<boolean>('inicializado');
    if (!inicializado && categorias.length === 0) {
      categorias = CATEGORIAS_INICIALES.map((c) => ({ ...c }));
      await db.guardar('categorias', categorias);
      await db.guardarAjuste('inicializado', true);
      await db.guardarAjuste(CLAVE_MIGRACION_CATS, true);
    } else {
      const migrado = await db.obtenerAjuste<boolean>(CLAVE_MIGRACION_CATS);
      if (!migrado) {
        const res = unificarCategoriasSimilares(categorias, movimientos);
        if (res.huboCambios) {
          await db.aplicarMigracionCategorias(res.modificadas, res.eliminadas, res.movidos, CLAVE_MIGRACION_CATS);
          categorias = res.categorias;
          movimientos = res.movimientos;
        } else {
          await db.guardarAjuste(CLAVE_MIGRACION_CATS, true);
        }
      }
    }
    actualizar({ cargado: true, movimientos, categorias: ordenar(categorias) });
    // Pide al navegador no borrar los datos aunque falte espacio.
    navigator.storage?.persist?.().catch(() => {});
  } catch (e) {
    actualizar({ error: 'No se pudo abrir la base de datos del dispositivo.' });
  }
}

let avisoTimer: number | undefined;
export function avisar(texto: string) {
  clearTimeout(avisoTimer);
  actualizar({ aviso: { texto, id: Date.now() } });
  avisoTimer = window.setTimeout(() => actualizar({ aviso: null }), 2200);
}

async function seguro(fn: () => Promise<void>, error = 'No se pudo guardar. Probá de nuevo.') {
  try {
    await fn();
    return true;
  } catch {
    avisar(error);
    return false;
  }
}

export const guardarMovimiento = (m: Movimiento) =>
  seguro(async () => {
    await db.guardar('movimientos', m);
    const resto = estado.movimientos.filter((x) => x.id !== m.id);
    actualizar({ movimientos: [...resto, m] });
  });

export const borrarMovimiento = (id: string) =>
  seguro(async () => {
    await db.borrar('movimientos', id);
    actualizar({ movimientos: estado.movimientos.filter((x) => x.id !== id) });
  });

export const guardarCategoria = (c: Categoria) =>
  seguro(async () => {
    await db.guardar('categorias', c);
    actualizar({ categorias: ordenar([...estado.categorias.filter((x) => x.id !== c.id), c]) });
  });

/** Borra una categoría; si tiene movimientos, los pasa a `destino`. */
export const borrarCategoria = (id: string, destino?: string) =>
  seguro(async () => {
    let movimientos = estado.movimientos;
    let movidos: Movimiento[] = [];
    if (destino) {
      const ahora = Date.now();
      movidos = movimientos.filter((m) => m.categoriaId === id).map((m) => ({ ...m, categoriaId: destino, editado: ahora }));
      const porId = new Map(movidos.map((m) => [m.id, m]));
      movimientos = movimientos.map((m) => porId.get(m.id) ?? m);
    }
    await db.borrarCategoriaConReasignacion(id, movidos);
    actualizar({ movimientos, categorias: estado.categorias.filter((c) => c.id !== id) });
  });

export const importarDatos = (categorias: Categoria[], movimientos: Movimiento[]) =>
  seguro(async () => {
    await db.reemplazarTodo(categorias, movimientos);
    actualizar({ categorias: ordenar(categorias), movimientos });
  }, 'No se pudo importar el backup.');

export const importarMovimientos = (
  nuevasCategorias: Categoria[],
  nuevosMovimientos: Movimiento[],
  modo: 'sumar' | 'reemplazar',
) =>
  seguro(async () => {
    const categoriasFinales = ordenar([...estado.categorias, ...nuevasCategorias]);
    if (modo === 'sumar') {
      await db.agregarImportados(nuevasCategorias, nuevosMovimientos);
      actualizar({
        categorias: categoriasFinales,
        movimientos: [...estado.movimientos, ...nuevosMovimientos],
      });
    } else {
      await db.reemplazarTodo(categoriasFinales, nuevosMovimientos);
      actualizar({
        categorias: categoriasFinales,
        movimientos: nuevosMovimientos,
      });
    }
  }, 'No se pudo importar el archivo.');

export function cambiarTema(tema: Tema) {
  guardarTema(tema);
  actualizar({ tema });
}
