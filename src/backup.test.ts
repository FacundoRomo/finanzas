import { describe, expect, it } from 'vitest';
import { generarBackupJSON, generarCSV, leerBackup } from './backup';
import type { Categoria, Movimiento } from './types';

const categoriasBase: Categoria[] = [
  { id: 'c-comida', tipo: 'egreso', nombre: 'Comida', icono: 'utensils', color: '#F97316', orden: 0 },
  { id: 'c-sueldo', tipo: 'ingreso', nombre: 'Sueldo', icono: 'briefcase', color: '#22C55E', orden: 1 },
];

const movimientosBase: Movimiento[] = [
  { id: 'm1', tipo: 'egreso', monto: 12550, categoriaId: 'c-comida', fecha: '2026-05-02', nota: 'Almuerzo "especial"; menú', creado: 2, editado: 2 },
  { id: 'm2', tipo: 'ingreso', monto: 500000, categoriaId: 'c-sueldo', fecha: '2026-05-01', nota: 'Haberes', creado: 1, editado: 1 },
];

describe('backup JSON', () => {
  it('realiza round-trip completo con generarBackupJSON y leerBackup', () => {
    const json = generarBackupJSON(categoriasBase, movimientosBase, '2026-05-03T12:00:00.000Z');
    const leido = leerBackup(json);

    expect(leido).toEqual({
      categorias: categoriasBase,
      movimientos: movimientosBase,
    });
  });

  it('aplica valores por defecto en campos opcionales', () => {
    const raw = JSON.stringify({
      app: 'finanzas',
      version: 1,
      exportado: '2026-05-03T00:00:00.000Z',
      categorias: [{ id: 'c1', tipo: 'egreso', nombre: 'Varios' }],
      movimientos: [{ id: 'm1', tipo: 'egreso', monto: 100, categoriaId: 'c1', fecha: '2026-05-01' }],
    });

    const leido = leerBackup(raw);
    expect(leido.categorias).toEqual([
      { id: 'c1', tipo: 'egreso', nombre: 'Varios', icono: 'otros', color: '#64748B', orden: 0 },
    ]);
    expect(leido.movimientos).toEqual([
      { id: 'm1', tipo: 'egreso', monto: 100, categoriaId: 'c1', fecha: '2026-05-01', nota: '', creado: 0, editado: 0 },
    ]);
  });

  it('rechaza backups corruptos o con datos inválidos', () => {
    expect(() => leerBackup('{no es json')).toThrow('no es un backup válido');
    expect(() => leerBackup(JSON.stringify({ app: 'otra', categorias: [], movimientos: [] }))).toThrow('no es un backup de Finanzas');

    // Categoría dañada o nombre vacío / solo espacios
    expect(() => leerBackup(JSON.stringify({
      app: 'finanzas',
      categorias: [{ id: 'c1', tipo: 'egreso', nombre: '   ' }],
      movimientos: [],
    }))).toThrow('categorías dañadas');

    const conCat = (mov: unknown) =>
      JSON.stringify({ app: 'finanzas', categorias: [categoriasBase[0]], movimientos: [mov] });

    // Montos inválidos
    expect(() => leerBackup(conCat({ id: 'm1', tipo: 'egreso', monto: 0, categoriaId: 'c-comida', fecha: '2026-05-01' }))).toThrow('movimientos dañados');
    expect(() => leerBackup(conCat({ id: 'm1', tipo: 'egreso', monto: -50, categoriaId: 'c-comida', fecha: '2026-05-01' }))).toThrow('movimientos dañados');
    expect(() => leerBackup(conCat({ id: 'm1', tipo: 'egreso', monto: 10.5, categoriaId: 'c-comida', fecha: '2026-05-01' }))).toThrow('movimientos dañados');

    // Categoría inexistente
    expect(() => leerBackup(conCat({ id: 'm1', tipo: 'egreso', monto: 100, categoriaId: 'inexistente', fecha: '2026-05-01' }))).toThrow('movimientos dañados');

    // Fechas con formato inválido o imposibles en calendario
    expect(() => leerBackup(conCat({ id: 'm1', tipo: 'egreso', monto: 100, categoriaId: 'c-comida', fecha: '01/05/2026' }))).toThrow('movimientos dañados');
    expect(() => leerBackup(conCat({ id: 'm1', tipo: 'egreso', monto: 100, categoriaId: 'c-comida', fecha: '2026-02-31' }))).toThrow('movimientos dañados');
    expect(() => leerBackup(conCat({ id: 'm1', tipo: 'egreso', monto: 100, categoriaId: 'c-comida', fecha: '2026-13-01' }))).toThrow('movimientos dañados');
  });
});

describe('generarCSV', () => {
  it('incluye BOM UTF-8, cabecera, orden cronológico, signo, coma decimal, escape y fallback de categoría', () => {
    const movs: Movimiento[] = [
      ...movimientosBase,
      { id: 'm3', tipo: 'egreso', monto: 99, categoriaId: 'borrada', fecha: '2026-05-02', nota: 'sin cat', creado: 3, editado: 3 },
    ];

    const csv = generarCSV(categoriasBase, movs);
    expect(csv.startsWith('\uFEFF')).toBe(true);

    const lineas = csv.slice(1).split('\r\n');
    expect(lineas).toEqual([
      'Fecha;Tipo;Categoría;Monto;Nota',
      '01/05/2026;Ingreso;Sueldo;5000,00;Haberes',
      '02/05/2026;Egreso;Comida;-125,50;"Almuerzo ""especial""; menú"',
      '02/05/2026;Egreso;Sin categoría;-0,99;sin cat',
    ]);
  });
});
