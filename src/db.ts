// Envoltorio mínimo sobre IndexedDB. Todo queda guardado solo en este dispositivo.
import type { Categoria, Movimiento } from './types';

type Store = 'movimientos' | 'categorias' | 'ajustes';

const NOMBRE = 'finanzas';
const VERSION = 1;
let conexion: Promise<IDBDatabase> | null = null;

function abrir(): Promise<IDBDatabase> {
  if (!conexion) {
    conexion = new Promise((resolve, reject) => {
      const r = indexedDB.open(NOMBRE, VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('movimientos')) db.createObjectStore('movimientos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('categorias')) db.createObjectStore('categorias', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('ajustes')) db.createObjectStore('ajustes', { keyPath: 'clave' });
      };
      r.onsuccess = () => {
        const db = r.result;
        db.onclose = () => {
          conexion = null;
        };
        db.onversionchange = () => {
          db.close();
          conexion = null;
        };
        resolve(db);
      };
      r.onerror = () => {
        conexion = null;
        reject(r.error);
      };
    });
  }
  return conexion;
}

function completar(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function obtenerTodos<T>(store: Store): Promise<T[]> {
  const db = await abrir();
  return new Promise((resolve, reject) => {
    const r = db.transaction(store).objectStore(store).getAll();
    r.onsuccess = () => resolve(r.result as T[]);
    r.onerror = () => reject(r.error);
  });
}

export async function guardar<T>(store: Store, items: T | T[]): Promise<void> {
  const db = await abrir();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const it of Array.isArray(items) ? items : [items]) os.put(it);
  return completar(tx);
}

export async function borrar(store: Store, id: string): Promise<void> {
  const db = await abrir();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(id);
  return completar(tx);
}

export async function obtenerAjuste<T>(clave: string): Promise<T | undefined> {
  const db = await abrir();
  return new Promise((resolve, reject) => {
    const r = db.transaction('ajustes').objectStore('ajustes').get(clave);
    r.onsuccess = () => resolve(r.result?.valor as T | undefined);
    r.onerror = () => reject(r.error);
  });
}

export function guardarAjuste(clave: string, valor: unknown): Promise<void> {
  return guardar('ajustes', { clave, valor });
}

/** Reemplaza todos los datos (usado al importar un backup), en una sola transacción. */
export async function reemplazarTodo(categorias: Categoria[], movimientos: Movimiento[]): Promise<void> {
  const db = await abrir();
  const tx = db.transaction(['categorias', 'movimientos', 'ajustes'], 'readwrite');
  const cs = tx.objectStore('categorias');
  const ms = tx.objectStore('movimientos');
  cs.clear();
  ms.clear();
  categorias.forEach((c) => cs.put(c));
  movimientos.forEach((m) => ms.put(m));
  tx.objectStore('ajustes').put({ clave: 'inicializado', valor: true });
  return completar(tx);
}

/** Reasigna movimientos (si los hay) y borra una categoría en una sola transacción. */
export async function borrarCategoriaConReasignacion(id: string, movidos: Movimiento[]): Promise<void> {
  const db = await abrir();
  const tx = db.transaction(['categorias', 'movimientos'], 'readwrite');
  const ms = tx.objectStore('movimientos');
  for (const m of movidos) ms.put(m);
  tx.objectStore('categorias').delete(id);
  return completar(tx);
}

/** Agrega categorías nuevas y movimientos importados en una sola transacción. */
export async function agregarImportados(categorias: Categoria[], movimientos: Movimiento[]): Promise<void> {
  const db = await abrir();
  const tx = db.transaction(['categorias', 'movimientos'], 'readwrite');
  const cs = tx.objectStore('categorias');
  const ms = tx.objectStore('movimientos');
  for (const c of categorias) cs.put(c);
  for (const m of movimientos) ms.put(m);
  return completar(tx);
}

/** Aplica la migración única de categorías y movimientos junto con su bandera en una sola transacción. */
export async function aplicarMigracionCategorias(
  modificadas: Categoria[],
  eliminadas: string[],
  movidos: Movimiento[],
  claveBandera: string,
): Promise<void> {
  const db = await abrir();
  const tx = db.transaction(['categorias', 'movimientos', 'ajustes'], 'readwrite');
  const cs = tx.objectStore('categorias');
  const ms = tx.objectStore('movimientos');
  for (const c of modificadas) cs.put(c);
  for (const id of eliminadas) cs.delete(id);
  for (const m of movidos) ms.put(m);
  tx.objectStore('ajustes').put({ clave: claveBandera, valor: true });
  return completar(tx);
}
