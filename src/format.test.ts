import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  aCentavos,
  agruparPorDia,
  aplicarTecla,
  ayer,
  calcularSaldoTotal,
  claveMes,
  deCentavos,
  esPeriodoActual,
  etiquetaCorta,
  etiquetaDia,
  etiquetaSemana,
  fechaSugerida,
  filtrarPorPeriodo,
  mostrarTipeado,
  moverMes,
  moverPeriodo,
  nombreMes,
  normalizar,
  rangoSemana,
  resumirPeriodo,
} from './format';
import type { Movimiento } from './types';

describe('conversión de montos y teclado numérico', () => {
  it('convierte strings tipeados a centavos', () => {
    expect(aCentavos('')).toBe(0);
    expect(aCentavos('0')).toBe(0);
    expect(aCentavos('12')).toBe(1200);
    expect(aCentavos('12,5')).toBe(1250);
    expect(aCentavos('12,05')).toBe(1205);
    expect(aCentavos('1234,56')).toBe(123456);
    expect(aCentavos('0,99')).toBe(99);
    expect(aCentavos(',5')).toBe(50);
  });

  it('convierte centavos a string editable sin ceros sobrantes', () => {
    expect(deCentavos(0)).toBe('0');
    expect(deCentavos(1200)).toBe('12');
    expect(deCentavos(1250)).toBe('12,5');
    expect(deCentavos(1205)).toBe('12,05');
    expect(deCentavos(123456)).toBe('1234,56');
  });

  it('formatea el monto tipeado con separador de miles es-AR', () => {
    expect(mostrarTipeado('')).toBe('0');
    expect(mostrarTipeado('0')).toBe('0');
    expect(mostrarTipeado('1234')).toBe('1.234');
    expect(mostrarTipeado('1234,')).toBe('1.234,');
    expect(mostrarTipeado('1234,5')).toBe('1.234,5');
    expect(mostrarTipeado('1000000,05')).toBe('1.000.000,05');
  });

  it('aplica teclas respetando coma única, decimales, tope entero, 0 inicial y borrado', () => {
    expect(aplicarTecla('', '5')).toBe('5');
    expect(aplicarTecla('', ',')).toBe('0,');
    expect(aplicarTecla('12,3', ',')).toBe('12,3');
    expect(aplicarTecla('12,3', '4')).toBe('12,34');
    expect(aplicarTecla('12,34', '5')).toBe('12,34');
    expect(aplicarTecla('0', '7')).toBe('7');
    expect(aplicarTecla('0', '0')).toBe('0');
    expect(aplicarTecla('12345678901', '2')).toBe('12345678901');
    expect(aplicarTecla('12345678901', ',')).toBe('12345678901,');
    expect(aplicarTecla('12,3', 'borrar')).toBe('12,');
    expect(aplicarTecla('5', 'borrar')).toBe('');
    expect(aplicarTecla('', 'borrar')).toBe('');
  });
});

describe('meses y fechas', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('genera clave, mueve meses cruzando años y formatea nombre', () => {
    expect(claveMes({ y: 2026, m: 0 })).toBe('2026-01');
    expect(claveMes({ y: 2026, m: 11 })).toBe('2026-12');
    expect(moverMes({ y: 2026, m: 0 }, -1)).toEqual({ y: 2025, m: 11 });
    expect(moverMes({ y: 2025, m: 11 }, 1)).toEqual({ y: 2026, m: 0 });
    expect(nombreMes({ y: 2026, m: 0 })).toBe('Enero 2026');
    expect(nombreMes({ y: 2026, m: 11 })).toBe('Diciembre 2026');
  });

  it('calcula fechaSugerida para mes pasado (incluyendo bisiesto), actual y futuro', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));

    expect(fechaSugerida({ y: 2026, m: 5 })).toBe('2026-06-15');
    expect(fechaSugerida({ y: 2024, m: 1 })).toBe('2024-02-29');
    expect(fechaSugerida({ y: 2025, m: 1 })).toBe('2025-02-28');
    expect(fechaSugerida({ y: 2026, m: 6 })).toBe('2026-07-01');
  });

  it('calcula ayer, etiquetaDia y etiquetaCorta', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 1, 10, 0, 0)); // 1 marzo 2026

    expect(ayer()).toBe('2026-02-28');
    expect(etiquetaDia('2026-03-01')).toBe('Hoy');
    expect(etiquetaDia('2026-02-28')).toBe('Ayer');
    expect(etiquetaDia('2026-01-15')).toMatch(/15/);
    expect(etiquetaDia('2025-01-15', true)).toMatch(/2025/);

    expect(etiquetaCorta('2026-03-01')).toBe('Hoy');
    expect(etiquetaCorta('2026-02-28')).toBe('Ayer');
    expect(etiquetaCorta('2025-01-15')).toMatch(/2025/);
    expect(etiquetaCorta('2026-01-15')).not.toContain('.');
  });
});

describe('agruparPorDia y normalizar', () => {
  it('agrupa por día descendente, ordena por creado desc y calcula neto diario', () => {
    const movs: Movimiento[] = [
      { id: '1', tipo: 'egreso', monto: 500, categoriaId: 'c1', fecha: '2026-05-01', nota: 'primero', creado: 10, editado: 10 },
      { id: '2', tipo: 'ingreso', monto: 2000, categoriaId: 'c2', fecha: '2026-05-02', nota: 'sueldo', creado: 5, editado: 5 },
      { id: '3', tipo: 'egreso', monto: 300, categoriaId: 'c1', fecha: '2026-05-02', nota: 'café', creado: 20, editado: 20 },
      { id: '4', tipo: 'ingreso', monto: 800, categoriaId: 'c2', fecha: '2026-05-01', nota: 'venta', creado: 30, editado: 30 },
    ];

    const dias = agruparPorDia(movs);
    expect(dias.map((d) => d.fecha)).toEqual(['2026-05-02', '2026-05-01']);
    expect(dias[0].items.map((m) => m.id)).toEqual(['3', '2']);
    expect(dias[0].neto).toBe(1700);
    expect(dias[1].items.map((m) => m.id)).toEqual(['4', '1']);
    expect(dias[1].neto).toBe(300);
  });

  it('normaliza acentos, mayúsculas y espacios', () => {
    expect(normalizar('  Café con Leche — ÁÉÍÓÚ üñ  ')).toBe('cafe con leche — aeiou un');
  });
});

describe('períodos de gastos (hoy, semana, mes y año)', () => {
  it('calcula rangoSemana de lunes a domingo incluyendo cruces de mes y año', () => {
    // Lunes 21 dic 2026
    expect(rangoSemana(new Date(2026, 11, 21, 12))).toEqual({ inicio: '2026-12-21', fin: '2026-12-27' });
    // Martes 22 dic 2026
    expect(rangoSemana(new Date(2026, 11, 22, 12))).toEqual({ inicio: '2026-12-21', fin: '2026-12-27' });
    // Domingo 27 dic 2026
    expect(rangoSemana(new Date(2026, 11, 27, 12))).toEqual({ inicio: '2026-12-21', fin: '2026-12-27' });
    // Cruce de mes: martes 1 dic 2026 -> 30 nov al 6 dic
    expect(rangoSemana(new Date(2026, 11, 1, 12))).toEqual({ inicio: '2026-11-30', fin: '2026-12-06' });
    // Cruce de año: jueves 31 dic 2026 -> 28 dic al 3 ene 2027
    expect(rangoSemana(new Date(2026, 11, 31, 12))).toEqual({ inicio: '2026-12-28', fin: '2027-01-03' });
  });

  it('formatea etiquetaSemana dentro del mismo mes, cruzando meses y en otro año', () => {
    const ahora = new Date(2026, 11, 22, 12);
    expect(etiquetaSemana(new Date(2026, 11, 22, 12), ahora)).toBe('21 al 27 dic');
    expect(etiquetaSemana(new Date(2026, 11, 1, 12), ahora)).toBe('30 nov al 6 dic');
    expect(etiquetaSemana(new Date(2025, 11, 22, 12), ahora)).toBe('22 al 28 dic 2025');
    expect(etiquetaSemana(new Date(2024, 11, 1, 12), ahora)).toBe('25 nov al 1 dic 2024');
    expect(etiquetaSemana(new Date(2026, 11, 31, 12), ahora)).toBe('28 dic al 3 ene 2027');
  });

  it('filtra por período y opcionalmente por tipo (egreso / ingreso)', () => {
    const movs: Movimiento[] = [
      { id: 'prev-year', tipo: 'egreso', monto: 9000, categoriaId: 'c1', fecha: '2025-12-31', nota: '', creado: 1, editado: 1 },
      { id: 'jan-out', tipo: 'egreso', monto: 4000, categoriaId: 'c1', fecha: '2026-01-10', nota: '', creado: 2, editado: 2 },
      { id: 'nov-in', tipo: 'ingreso', monto: 80000, categoriaId: 'c2', fecha: '2026-11-15', nota: '', creado: 3, editado: 3 },
      { id: 'dec-early', tipo: 'egreso', monto: 2000, categoriaId: 'c1', fecha: '2026-12-05', nota: '', creado: 4, editado: 4 },
      { id: 'mon', tipo: 'egreso', monto: 500, categoriaId: 'c1', fecha: '2026-12-21', nota: '', creado: 5, editado: 5 },
      { id: 'today-out', tipo: 'egreso', monto: 1000, categoriaId: 'c1', fecha: '2026-12-22', nota: '', creado: 6, editado: 6 },
      { id: 'today-in', tipo: 'ingreso', monto: 50000, categoriaId: 'c2', fecha: '2026-12-22', nota: '', creado: 7, editado: 7 },
    ];
    const ref = new Date(2026, 11, 22, 12);
    const mes = { y: 2026, m: 11 };

    // Sin filtro de tipo (todos)
    expect(filtrarPorPeriodo(movs, 'hoy', mes, ref).map((m) => m.id)).toEqual(['today-out', 'today-in']);
    expect(filtrarPorPeriodo(movs, 'semana', mes, ref).map((m) => m.id)).toEqual(['mon', 'today-out', 'today-in']);
    expect(filtrarPorPeriodo(movs, 'mes', mes, ref).map((m) => m.id)).toEqual(['dec-early', 'mon', 'today-out', 'today-in']);
    expect(filtrarPorPeriodo(movs, 'anio', mes, ref).map((m) => m.id)).toEqual(['jan-out', 'nov-in', 'dec-early', 'mon', 'today-out', 'today-in']);

    // Filtrando solo egresos
    expect(filtrarPorPeriodo(movs, 'hoy', mes, ref, 'egreso').map((m) => m.id)).toEqual(['today-out']);
    expect(filtrarPorPeriodo(movs, 'semana', mes, ref, 'egreso').map((m) => m.id)).toEqual(['mon', 'today-out']);
    expect(filtrarPorPeriodo(movs, 'mes', mes, ref, 'egreso').map((m) => m.id)).toEqual(['dec-early', 'mon', 'today-out']);
    expect(filtrarPorPeriodo(movs, 'anio', mes, ref, 'egreso').map((m) => m.id)).toEqual(['jan-out', 'dec-early', 'mon', 'today-out']);

    // Filtrando solo ingresos
    expect(filtrarPorPeriodo(movs, 'hoy', mes, ref, 'ingreso').map((m) => m.id)).toEqual(['today-in']);
    expect(filtrarPorPeriodo(movs, 'semana', mes, ref, 'ingreso').map((m) => m.id)).toEqual(['today-in']);
    expect(filtrarPorPeriodo(movs, 'mes', mes, ref, 'ingreso').map((m) => m.id)).toEqual(['today-in']);
    expect(filtrarPorPeriodo(movs, 'anio', mes, ref, 'ingreso').map((m) => m.id)).toEqual(['nov-in', 'today-in']);

    // Mes / año distinto al actual
    expect(filtrarPorPeriodo(movs, 'mes', { y: 2026, m: 0 }, ref, 'egreso').map((m) => m.id)).toEqual(['jan-out']);
    expect(filtrarPorPeriodo(movs, 'anio', { y: 2025, m: 11 }, ref, 'egreso').map((m) => m.id)).toEqual(['prev-year']);
    expect(filtrarPorPeriodo(movs, 'anio', { y: 2025, m: 11 }, ref, 'ingreso')).toEqual([]);
  });

  it('mueve escalas con moverPeriodo frenando en los extremos sin dar la vuelta', () => {
    expect(moverPeriodo('hoy', -1)).toBe('hoy');
    expect(moverPeriodo('hoy', 1)).toBe('semana');
    expect(moverPeriodo('semana', -1)).toBe('hoy');
    expect(moverPeriodo('semana', 1)).toBe('mes');
    expect(moverPeriodo('mes', -1)).toBe('semana');
    expect(moverPeriodo('mes', 1)).toBe('anio');
    expect(moverPeriodo('anio', -1)).toBe('mes');
    expect(moverPeriodo('anio', 1)).toBe('anio');
  });

  it('evalúa esPeriodoActual en las 4 escalas para fechas actuales, pasadas y futuras', () => {
    const ahora = new Date(2026, 11, 22, 12); // martes 22 dic 2026 (semana 21..27 dic)

    expect(esPeriodoActual('hoy', '2026-12-22', ahora)).toBe(true);
    expect(esPeriodoActual('hoy', '2026-12-21', ahora)).toBe(false);
    expect(esPeriodoActual('hoy', '2026-12-23', ahora)).toBe(false);

    expect(esPeriodoActual('semana', '2026-12-21', ahora)).toBe(true);
    expect(esPeriodoActual('semana', '2026-12-27', ahora)).toBe(true);
    expect(esPeriodoActual('semana', '2026-12-20', ahora)).toBe(false);
    expect(esPeriodoActual('semana', '2026-12-28', ahora)).toBe(false);

    expect(esPeriodoActual('mes', '2026-12-01', ahora)).toBe(true);
    expect(esPeriodoActual('mes', '2026-12-31', ahora)).toBe(true);
    expect(esPeriodoActual('mes', '2026-11-30', ahora)).toBe(false);
    expect(esPeriodoActual('mes', '2027-01-01', ahora)).toBe(false);

    expect(esPeriodoActual('anio', '2026-01-01', ahora)).toBe(true);
    expect(esPeriodoActual('anio', '2026-12-31', ahora)).toBe(true);
    expect(esPeriodoActual('anio', '2025-12-31', ahora)).toBe(false);
    expect(esPeriodoActual('anio', '2027-01-01', ahora)).toBe(false);
  });

  it('calcula saldo total hasta fechaCorte excluyendo movimientos futuros y soportando saldo negativo', () => {
    const movs: Movimiento[] = [
      { id: '1', tipo: 'ingreso', monto: 50000, categoriaId: 'c2', fecha: '2025-01-10', nota: '', creado: 1, editado: 1 },
      { id: '2', tipo: 'egreso', monto: 12000, categoriaId: 'c1', fecha: '2026-12-21', nota: '', creado: 2, editado: 2 },
      { id: '3', tipo: 'egreso', monto: 8000, categoriaId: 'c1', fecha: '2026-12-22', nota: '', creado: 3, editado: 3 },
      { id: '4', tipo: 'ingreso', monto: 99999, categoriaId: 'c2', fecha: '2026-12-23', nota: 'futuro', creado: 4, editado: 4 },
    ];
    expect(calcularSaldoTotal(movs, '2026-12-22')).toBe(30000);
    expect(calcularSaldoTotal(movs, '2026-12-23')).toBe(129999);

    const negativo: Movimiento[] = [
      { id: 'a', tipo: 'ingreso', monto: 1000, categoriaId: 'c2', fecha: '2026-12-20', nota: '', creado: 1, editado: 1 },
      { id: 'b', tipo: 'egreso', monto: 4500, categoriaId: 'c1', fecha: '2026-12-22', nota: '', creado: 2, editado: 2 },
      { id: 'c', tipo: 'ingreso', monto: 10000, categoriaId: 'c2', fecha: '2026-12-25', nota: '', creado: 3, editado: 3 },
    ];
    expect(calcularSaldoTotal(negativo, '2026-12-22')).toBe(-3500);
    expect(calcularSaldoTotal([], '2026-12-22')).toBe(0);
  });

  it('resume ingresos, egresos y movimientos con resumirPeriodo en las 4 escalas y fechas pasadas', () => {
    const movs: Movimiento[] = [
      { id: 'prev-year-in', tipo: 'ingreso', monto: 15000, categoriaId: 'c2', fecha: '2025-11-10', nota: '', creado: 1, editado: 1 },
      { id: 'prev-year-out', tipo: 'egreso', monto: 9000, categoriaId: 'c1', fecha: '2025-12-31', nota: '', creado: 2, editado: 2 },
      { id: 'jan-out', tipo: 'egreso', monto: 4000, categoriaId: 'c1', fecha: '2026-01-10', nota: '', creado: 3, editado: 3 },
      { id: 'nov-in', tipo: 'ingreso', monto: 80000, categoriaId: 'c2', fecha: '2026-11-15', nota: '', creado: 4, editado: 4 },
      { id: 'dec-early', tipo: 'egreso', monto: 2000, categoriaId: 'c1', fecha: '2026-12-05', nota: '', creado: 5, editado: 5 },
      { id: 'mon', tipo: 'egreso', monto: 500, categoriaId: 'c1', fecha: '2026-12-21', nota: '', creado: 6, editado: 6 },
      { id: 'today-out', tipo: 'egreso', monto: 1000, categoriaId: 'c1', fecha: '2026-12-22', nota: '', creado: 7, editado: 7 },
      { id: 'today-in', tipo: 'ingreso', monto: 50000, categoriaId: 'c2', fecha: '2026-12-22', nota: '', creado: 8, editado: 8 },
    ];

    expect(resumirPeriodo(movs, 'hoy', '2026-12-22')).toEqual({
      ingresos: 50000,
      egresos: 1000,
      movimientos: [movs[6], movs[7]],
    });
    expect(resumirPeriodo(movs, 'semana', '2026-12-22')).toEqual({
      ingresos: 50000,
      egresos: 1500,
      movimientos: [movs[5], movs[6], movs[7]],
    });
    expect(resumirPeriodo(movs, 'mes', '2026-12-22')).toEqual({
      ingresos: 50000,
      egresos: 3500,
      movimientos: [movs[4], movs[5], movs[6], movs[7]],
    });
    expect(resumirPeriodo(movs, 'anio', '2026-12-22')).toEqual({
      ingresos: 130000,
      egresos: 7500,
      movimientos: [movs[2], movs[3], movs[4], movs[5], movs[6], movs[7]],
    });

    // Fechas pasadas (semana cruzando año, mes pasado y año pasado)
    expect(resumirPeriodo(movs, 'semana', '2025-12-30')).toEqual({
      ingresos: 0,
      egresos: 9000,
      movimientos: [movs[1]],
    });
    expect(resumirPeriodo(movs, 'mes', '2026-01-20')).toEqual({
      ingresos: 0,
      egresos: 4000,
      movimientos: [movs[2]],
    });
    expect(resumirPeriodo(movs, 'anio', '2025-06-15')).toEqual({
      ingresos: 15000,
      egresos: 9000,
      movimientos: [movs[0], movs[1]],
    });
  });
});
