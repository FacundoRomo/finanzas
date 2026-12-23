import { describe, expect, it } from 'vitest';
import { CATEGORIAS_INICIALES } from './categorias';
import { unificarCategoriasSimilares } from './migracionCategorias';
import type { Categoria, Movimiento } from './types';

const cat = (
  id: string,
  tipo: Categoria['tipo'],
  nombre: string,
  icono: string,
  color: string,
  orden: number,
): Categoria => ({ id, tipo, nombre, icono, color, orden });

const mov = (id: string, tipo: Movimiento['tipo'], categoriaId: string, monto = 1000): Movimiento => ({
  id,
  tipo,
  monto,
  categoriaId,
  fecha: '2026-12-22',
  nota: id,
  creado: 100,
  editado: 100,
});

const CATEGORIAS_ORIGINALES_15: Categoria[] = [
  cat('e-comida', 'egreso', 'Comida', 'utensils', '#F97316', 0),
  cat('e-super', 'egreso', 'Supermercado', 'cart', '#22C55E', 1),
  cat('e-transporte', 'egreso', 'Transporte', 'bus', '#3B82F6', 2),
  cat('e-hogar', 'egreso', 'Hogar', 'house', '#A855F7', 3),
  cat('e-servicios', 'egreso', 'Servicios', 'zap', '#EAB308', 4),
  cat('e-salud', 'egreso', 'Salud', 'heart', '#EF4444', 5),
  cat('e-ocio', 'egreso', 'Ocio', 'gamepad', '#EC4899', 6),
  cat('e-ropa', 'egreso', 'Ropa', 'shirt', '#06B6D4', 7),
  cat('e-educacion', 'egreso', 'Educación', 'education', '#6366F1', 8),
  cat('e-otros', 'egreso', 'Otros', 'otros', '#64748B', 9),
  cat('i-sueldo', 'ingreso', 'Sueldo', 'briefcase', '#22C55E', 0),
  cat('i-freelance', 'ingreso', 'Freelance', 'laptop', '#14B8A6', 1),
  cat('i-ventas', 'ingreso', 'Ventas', 'store', '#3B82F6', 2),
  cat('i-regalos', 'ingreso', 'Regalos', 'gift', '#EC4899', 3),
  cat('i-otros', 'ingreso', 'Otros', 'otros', '#64748B', 4),
];

describe('unificarCategoriasSimilares', () => {
  it('migra las 15 categorías originales a 7 egresos + 4 ingresos sin perder movimientos', () => {
    const movs: Movimiento[] = [
      mov('m-comida', 'egreso', 'e-comida'),
      mov('m-super', 'egreso', 'e-super'),
      mov('m-hogar', 'egreso', 'e-hogar'),
      mov('m-serv', 'egreso', 'e-servicios'),
      mov('m-ocio', 'egreso', 'e-ocio'),
      mov('m-ropa', 'egreso', 'e-ropa'),
      mov('m-sueldo', 'ingreso', 'i-sueldo'),
      mov('m-free', 'ingreso', 'i-freelance'),
      mov('m-ventas', 'ingreso', 'i-ventas'),
    ];

    const res = unificarCategoriasSimilares(CATEGORIAS_ORIGINALES_15, movs, 999);
    expect(res.huboCambios).toBe(true);

    const egresos = res.categorias.filter((c) => c.tipo === 'egreso');
    const ingresos = res.categorias.filter((c) => c.tipo === 'ingreso');

    expect(egresos.map((c) => c.nombre)).toEqual([
      'Comida',
      'Transporte',
      'Hogar',
      'Salud',
      'Personal',
      'Educación',
      'Otros',
    ]);
    expect(egresos.map((c) => c.orden)).toEqual([0, 1, 2, 3, 4, 5, 6]);

    expect(ingresos.map((c) => c.nombre)).toEqual(['Trabajo', 'Ventas', 'Regalos', 'Otros']);
    expect(ingresos.map((c) => c.orden)).toEqual([0, 1, 2, 3]);

    const personal = egresos.find((c) => c.nombre === 'Personal')!;
    expect(personal.id).toBe('e-ocio');
    expect(personal.icono).toBe('sparkles');
    expect(personal.color).toBe('#EC4899');

    const trabajo = ingresos.find((c) => c.nombre === 'Trabajo')!;
    expect(trabajo.id).toBe('i-sueldo');
    expect(trabajo.icono).toBe('briefcase');
    expect(trabajo.color).toBe('#22C55E');

    expect(res.eliminadas.sort()).toEqual(['e-ropa', 'e-servicios', 'e-super', 'i-freelance']);
    expect(res.movimientos).toHaveLength(movs.length);

    const porId = new Map(res.movimientos.map((m) => [m.id, m]));
    expect(porId.get('m-comida')!.categoriaId).toBe('e-comida');
    expect(porId.get('m-super')!.categoriaId).toBe('e-comida');
    expect(porId.get('m-super')!.editado).toBe(999);
    expect(porId.get('m-hogar')!.categoriaId).toBe('e-hogar');
    expect(porId.get('m-serv')!.categoriaId).toBe('e-hogar');
    expect(porId.get('m-ocio')!.categoriaId).toBe('e-ocio');
    expect(porId.get('m-ropa')!.categoriaId).toBe('e-ocio');
    expect(porId.get('m-sueldo')!.categoriaId).toBe('i-sueldo');
    expect(porId.get('m-free')!.categoriaId).toBe('i-sueldo');
    expect(porId.get('m-ventas')!.categoriaId).toBe('i-ventas');
    expect(res.movidos.map((m) => m.id).sort()).toEqual(['m-free', 'm-ropa', 'm-serv', 'm-super']);
  });

  it('unifica categorías importadas de Excel con variaciones de mayúsculas, espacios o tildes', () => {
    const cats: Categoria[] = [
      cat('e-comida', 'egreso', 'Comida', 'utensils', '#F97316', 0),
      cat('imp-super', 'egreso', '  SUPERMERCADO  ', 'otros', '#64748B', 1),
      cat('imp-serv', 'egreso', 'servicios', 'otros', '#64748B', 2),
      cat('imp-ropa', 'egreso', 'Ropa', 'otros', '#64748B', 3),
      cat('i-sueldo', 'ingreso', 'Sueldo', 'briefcase', '#22C55E', 0),
      cat('imp-free', 'ingreso', '  Freelance ', 'otros', '#64748B', 1),
    ];
    const movs: Movimiento[] = [
      mov('m1', 'egreso', 'imp-super'),
      mov('m2', 'egreso', 'imp-serv'),
      mov('m3', 'egreso', 'imp-ropa'),
      mov('m4', 'ingreso', 'imp-free'),
    ];

    const res = unificarCategoriasSimilares(cats, movs, 555);
    expect(res.huboCambios).toBe(true);
    expect(res.categorias.filter((c) => c.tipo === 'egreso').map((c) => c.nombre)).toEqual([
      'Comida',
      'Hogar',
      'Personal',
    ]);
    expect(res.categorias.filter((c) => c.tipo === 'ingreso').map((c) => c.nombre)).toEqual(['Trabajo']);

    const hogar = res.categorias.find((c) => c.nombre === 'Hogar')!;
    const personal = res.categorias.find((c) => c.nombre === 'Personal')!;
    const trabajo = res.categorias.find((c) => c.nombre === 'Trabajo')!;

    expect(hogar.icono).toBe('house');
    expect(personal.icono).toBe('sparkles');
    expect(trabajo.icono).toBe('briefcase');

    const porId = new Map(res.movimientos.map((m) => [m.id, m]));
    expect(porId.get('m1')!.categoriaId).toBe('e-comida');
    expect(porId.get('m2')!.categoriaId).toBe('imp-serv');
    expect(porId.get('m3')!.categoriaId).toBe('imp-ropa');
    expect(porId.get('m4')!.categoriaId).toBe('i-sueldo');
  });

  it('es idempotente al ejecutarse dos veces sobre su propio resultado', () => {
    const movs = [mov('m1', 'egreso', 'e-super'), mov('m2', 'ingreso', 'i-freelance')];
    const primero = unificarCategoriasSimilares(CATEGORIAS_ORIGINALES_15, movs, 123);
    const segundo = unificarCategoriasSimilares(primero.categorias, primero.movimientos, 456);

    expect(segundo.huboCambios).toBe(false);
    expect(segundo.modificadas).toEqual([]);
    expect(segundo.eliminadas).toEqual([]);
    expect(segundo.movidos).toEqual([]);
    expect(segundo.categorias).toEqual(primero.categorias);
    expect(segundo.movimientos).toEqual(primero.movimientos);
  });

  it('no fusiona una categoría predeterminada renombrada manualmente a otro concepto', () => {
    const cats: Categoria[] = [
      cat('e-comida', 'egreso', 'Comida', 'utensils', '#F97316', 0),
      cat('e-super', 'egreso', 'Mascotas', 'paw', '#22C55E', 1),
    ];
    const movs = [mov('m1', 'egreso', 'e-super')];

    const res = unificarCategoriasSimilares(cats, movs, 777);
    expect(res.huboCambios).toBe(false);
    expect(res.categorias.map((c) => c.nombre)).toEqual(['Comida', 'Mascotas']);
    expect(res.movimientos[0].categoriaId).toBe('e-super');
  });

  it('no genera cambios sobre CATEGORIAS_INICIALES nuevas', () => {
    const res = unificarCategoriasSimilares(CATEGORIAS_INICIALES, [], 100);
    expect(res.huboCambios).toBe(false);
    expect(res.modificadas).toEqual([]);
    expect(res.eliminadas).toEqual([]);
    expect(res.movidos).toEqual([]);
  });

  it('no recrea grupos que el usuario ya había eliminado', () => {
    const cats: Categoria[] = [
      cat('e-comida', 'egreso', 'Comida', 'utensils', '#F97316', 0),
      cat('e-otros', 'egreso', 'Otros', 'otros', '#64748B', 1),
    ];
    const res = unificarCategoriasSimilares(cats, [], 100);
    expect(res.huboCambios).toBe(false);
    expect(res.categorias.map((c) => c.nombre)).toEqual(['Comida', 'Otros']);
  });
});
