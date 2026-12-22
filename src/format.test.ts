import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  aCentavos,
  agruparPorDia,
  aplicarTecla,
  ayer,
  calcularGastosPeriodos,
  claveMes,
  deCentavos,
  etiquetaCorta,
  etiquetaDia,
  etiquetaSemana,
  fechaSugerida,
  filtrarPorPeriodo,
  mostrarTipeado,
  moverMes,
  nombreMes,
  normalizar,
  rangoSemana,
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

  it('formatea etiquetaSemana dentro del mismo mes y cruzando meses', () => {
    expect(etiquetaSemana(new Date(2026, 11, 22, 12))).toBe('21 al 27 dic');
    expect(etiquetaSemana(new Date(2026, 11, 1, 12))).toBe('30 nov al 6 dic');
  });

  it('suma solo egresos en calcularGastosPeriodos y respeta el mes visto', () => {
    const movs: Movimiento[] = [
      { id: 'prev-year', tipo: 'egreso', monto: 9000, categoriaId: 'c1', fecha: '2025-12-31', nota: '', creado: 1, editado: 1 },
      { id: 'jan', tipo: 'egreso', monto: 4000, categoriaId: 'c1', fecha: '2026-01-10', nota: '', creado: 2, editado: 2 },
      { id: 'nov-in', tipo: 'ingreso', monto: 80000, categoriaId: 'c2', fecha: '2026-11-15', nota: '', creado: 3, editado: 3 },
      { id: 'dec-early', tipo: 'egreso', monto: 2000, categoriaId: 'c1', fecha: '2026-12-05', nota: '', creado: 4, editado: 4 },
      { id: 'mon', tipo: 'egreso', monto: 500, categoriaId: 'c1', fecha: '2026-12-21', nota: '', creado: 5, editado: 5 },
      { id: 'today-out', tipo: 'egreso', monto: 1000, categoriaId: 'c1', fecha: '2026-12-22', nota: '', creado: 6, editado: 6 },
      { id: 'today-in', tipo: 'ingreso', monto: 50000, categoriaId: 'c2', fecha: '2026-12-22', nota: '', creado: 7, editado: 7 },
    ];
    const ref = new Date(2026, 11, 22, 12); // martes 22 dic 2026

    expect(calcularGastosPeriodos(movs, { y: 2026, m: 11 }, ref)).toEqual({
      hoy: 1000,
      semana: 1500,
      mes: 3500,
      anio: 7500,
    });

    // Con mes distinto (enero 2026), mes y año reflejan 2026-01 y 2026; hoy/semana siguen en referencia
    expect(calcularGastosPeriodos(movs, { y: 2026, m: 0 }, ref)).toEqual({
      hoy: 1000,
      semana: 1500,
      mes: 4000,
      anio: 7500,
    });

    // Con año anterior (diciembre 2025)
    expect(calcularGastosPeriodos(movs, { y: 2025, m: 11 }, ref)).toEqual({
      hoy: 1000,
      semana: 1500,
      mes: 9000,
      anio: 9000,
    });
  });

  it('filtra ingresos y egresos por período en filtrarPorPeriodo', () => {
    const movs: Movimiento[] = [
      { id: 'prev-year', tipo: 'egreso', monto: 9000, categoriaId: 'c1', fecha: '2025-12-31', nota: '', creado: 1, editado: 1 },
      { id: 'jan', tipo: 'egreso', monto: 4000, categoriaId: 'c1', fecha: '2026-01-10', nota: '', creado: 2, editado: 2 },
      { id: 'dec-early', tipo: 'egreso', monto: 2000, categoriaId: 'c1', fecha: '2026-12-05', nota: '', creado: 3, editado: 3 },
      { id: 'mon', tipo: 'egreso', monto: 500, categoriaId: 'c1', fecha: '2026-12-21', nota: '', creado: 4, editado: 4 },
      { id: 'today-out', tipo: 'egreso', monto: 1000, categoriaId: 'c1', fecha: '2026-12-22', nota: '', creado: 5, editado: 5 },
      { id: 'today-in', tipo: 'ingreso', monto: 50000, categoriaId: 'c2', fecha: '2026-12-22', nota: '', creado: 6, editado: 6 },
    ];
    const ref = new Date(2026, 11, 22, 12);
    const mes = { y: 2026, m: 11 };

    expect(filtrarPorPeriodo(movs, 'hoy', mes, ref).map((m) => m.id)).toEqual(['today-out', 'today-in']);
    expect(filtrarPorPeriodo(movs, 'semana', mes, ref).map((m) => m.id)).toEqual(['mon', 'today-out', 'today-in']);
    expect(filtrarPorPeriodo(movs, 'mes', mes, ref).map((m) => m.id)).toEqual(['dec-early', 'mon', 'today-out', 'today-in']);
    expect(filtrarPorPeriodo(movs, 'anio', mes, ref).map((m) => m.id)).toEqual(['jan', 'dec-early', 'mon', 'today-out', 'today-in']);
  });
});
