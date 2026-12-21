// Exportar / importar datos. Los archivos se generan en el propio teléfono.
import type { Categoria, Movimiento } from './types';
import { hoy } from './format';

interface Backup {
  app: 'finanzas';
  version: 1;
  exportado: string;
  categorias: Categoria[];
  movimientos: Movimiento[];
}

function descargar(nombre: string, contenido: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function exportarJSON(categorias: Categoria[], movimientos: Movimiento[]) {
  const data: Backup = { app: 'finanzas', version: 1, exportado: new Date().toISOString(), categorias, movimientos };
  descargar(`finanzas-backup-${hoy()}.json`, JSON.stringify(data, null, 1), 'application/json');
}

export function exportarCSV(categorias: Categoria[], movimientos: Movimiento[]) {
  const cat = new Map(categorias.map((c) => [c.id, c.nombre]));
  const celda = (s: string) => (/[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const filas = [...movimientos]
    .sort((a, b) => (a.fecha === b.fecha ? a.creado - b.creado : a.fecha < b.fecha ? -1 : 1))
    .map((m) => {
      const [y, mm, d] = m.fecha.split('-');
      const valor = ((m.tipo === 'egreso' ? -m.monto : m.monto) / 100).toFixed(2).replace('.', ',');
      return [`${d}/${mm}/${y}`, m.tipo === 'ingreso' ? 'Ingreso' : 'Egreso', celda(cat.get(m.categoriaId) ?? 'Sin categoría'), valor, celda(m.nota)].join(';');
    });
  // BOM + punto y coma: Excel en español lo abre bien con acentos y decimales con coma.
  const csv = '\uFEFF' + ['Fecha;Tipo;Categoría;Monto;Nota', ...filas].join('\r\n');
  descargar(`finanzas-${hoy()}.csv`, csv, 'text/csv;charset=utf-8');
}

const esTexto = (v: unknown): v is string => typeof v === 'string';
const esTipo = (v: unknown) => v === 'ingreso' || v === 'egreso';

/** Valida un backup. Devuelve los datos o lanza un Error con un mensaje legible. */
export function leerBackup(texto: string): { categorias: Categoria[]; movimientos: Movimiento[] } {
  let d: Partial<Backup>;
  try {
    d = JSON.parse(texto);
  } catch {
    throw new Error('El archivo no es un backup válido.');
  }
  if (!d || d.app !== 'finanzas' || !Array.isArray(d.categorias) || !Array.isArray(d.movimientos)) {
    throw new Error('El archivo no es un backup de Finanzas.');
  }
  const categorias: Categoria[] = d.categorias.map((c, i) => {
    if (!c || !esTexto(c.id) || !esTipo(c.tipo) || !esTexto(c.nombre)) throw new Error('El backup tiene categorías dañadas.');
    return { id: c.id, tipo: c.tipo, nombre: c.nombre, icono: esTexto(c.icono) ? c.icono : 'otros', color: esTexto(c.color) ? c.color : '#64748B', orden: Number.isFinite(c.orden) ? c.orden : i };
  });
  const ids = new Set(categorias.map((c) => c.id));
  const movimientos: Movimiento[] = d.movimientos.map((m) => {
    if (
      !m || !esTexto(m.id) || !esTipo(m.tipo) || !Number.isInteger(m.monto) || m.monto <= 0 ||
      !esTexto(m.categoriaId) || !ids.has(m.categoriaId) || !esTexto(m.fecha) || !/^\d{4}-\d{2}-\d{2}$/.test(m.fecha)
    ) {
      throw new Error('El backup tiene movimientos dañados.');
    }
    return {
      id: m.id, tipo: m.tipo, monto: m.monto, categoriaId: m.categoriaId, fecha: m.fecha,
      nota: esTexto(m.nota) ? m.nota : '', creado: Number(m.creado) || 0, editado: Number(m.editado) || 0,
    };
  });
  return { categorias, movimientos };
}
