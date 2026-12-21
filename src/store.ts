// Estado global mínimo con suscripción (sin librerías).
import { useEffect, useState } from 'preact/hooks';
import * as db from './db';
import { CATEGORIAS_INICIALES } from './categorias';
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

let estado: Estado = {
  cargado: false,
  error: null,
  movimientos: [],
  categorias: [],
  tema: (localStorage.getItem(CLAVE_TEMA) as Tema) || 'auto',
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
    const inicializado = await db.obtenerAjuste<boolean>('inicializado');
    if (!inicializado && categorias.length === 0) {
      categorias = CATEGORIAS_INICIALES.map((c) => ({ ...c }));
      await db.guardar('categorias', categorias);
      await db.guardarAjuste('inicializado', true);
    }
    const movimientos = await db.obtenerTodos<Movimiento>('movimientos');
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
    if (destino) {
      const ahora = Date.now();
      const movidos = movimientos.filter((m) => m.categoriaId === id).map((m) => ({ ...m, categoriaId: destino, editado: ahora }));
      if (movidos.length) await db.guardar('movimientos', movidos);
      const porId = new Map(movidos.map((m) => [m.id, m]));
      movimientos = movimientos.map((m) => porId.get(m.id) ?? m);
    }
    await db.borrar('categorias', id);
    actualizar({ movimientos, categorias: estado.categorias.filter((c) => c.id !== id) });
  });

export const importarDatos = (categorias: Categoria[], movimientos: Movimiento[]) =>
  seguro(async () => {
    await db.reemplazarTodo(categorias, movimientos);
    actualizar({ categorias: ordenar(categorias), movimientos });
  }, 'No se pudo importar el backup.');

export function cambiarTema(tema: Tema) {
  localStorage.setItem(CLAVE_TEMA, tema);
  actualizar({ tema });
}
