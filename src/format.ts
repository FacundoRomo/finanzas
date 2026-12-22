import type { Mes, Movimiento, Periodo, Tipo } from './types';

const moneda = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatMonto = (centavos: number) => moneda.format(centavos / 100);

export const formatConSigno = (centavos: number, tipo: Tipo) =>
  (tipo === 'ingreso' ? '+ ' : '− ') + moneda.format(centavos / 100);

export const pad = (n: number) => String(n).padStart(2, '0');

export const aFecha = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hoy = () => aFecha(new Date());
export function ayer(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return aFecha(d);
}

export function parseFecha(f: string): Date {
  const [y, m, d] = f.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const mesActual = (): Mes => {
  const d = new Date();
  return { y: d.getFullYear(), m: d.getMonth() };
};
export const claveMes = ({ y, m }: Mes) => `${y}-${pad(m + 1)}`;
export const moverMes = ({ y, m }: Mes, delta: number): Mes => {
  const d = new Date(y, m + delta, 1);
  return { y: d.getFullYear(), m: d.getMonth() };
};
export const esMesActual = (mes: Mes) => claveMes(mes) === claveMes(mesActual());

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const nombreMes = ({ y, m }: Mes) => `${capitalizar(MESES[m])} ${y}`;

/** Fecha sugerida al cargar un movimiento estando parado en un mes dado. */
export function fechaSugerida(mes: Mes): string {
  const actual = mesActual();
  const k = claveMes(mes);
  if (k === claveMes(actual)) return hoy();
  if (k < claveMes(actual)) return aFecha(new Date(mes.y, mes.m + 1, 0)); // último día
  return aFecha(new Date(mes.y, mes.m, 1)); // primer día
}

const fmtDia = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtDiaAnio = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
const fmtCorto = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' });
const fmtCortoAnio = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });

export function etiquetaDia(f: string, conAnio = false): string {
  if (f === hoy()) return 'Hoy';
  if (f === ayer()) return 'Ayer';
  return capitalizar((conAnio ? fmtDiaAnio : fmtDia).format(parseFecha(f)));
}

export function etiquetaCorta(f: string): string {
  if (f === hoy()) return 'Hoy';
  if (f === ayer()) return 'Ayer';
  const d = parseFecha(f);
  return (d.getFullYear() === new Date().getFullYear() ? fmtCorto : fmtCortoAnio).format(d).replace('.', '');
}

// ---------- Monto tipeado en el teclado ("1234,5") <-> centavos ----------

export function aplicarTecla(s: string, k: string): string {
  if (k === 'borrar') return s.slice(0, -1);
  if (k === ',') return s.includes(',') ? s : (s || '0') + ',';
  if (s.includes(',')) return s.split(',')[1].length >= 2 ? s : s + k;
  if (s === '0') return k;
  return s.length >= 11 ? s : s + k;
}

export function aCentavos(s: string): number {
  if (!s) return 0;
  const [e, d = ''] = s.split(',');
  return Number(e || '0') * 100 + Number((d + '00').slice(0, 2));
}

export function deCentavos(c: number): string {
  const e = Math.floor(c / 100);
  const d = c % 100;
  return d ? `${e},${pad(d).replace(/0$/, '')}` : String(e);
}

export function mostrarTipeado(s: string): string {
  if (!s) return '0';
  const [e, d] = s.split(',');
  const entero = Number(e || '0').toLocaleString('es-AR');
  return d === undefined ? entero : `${entero},${d}`;
}

// ---------- Agrupación ----------

export interface Dia {
  fecha: string;
  items: Movimiento[];
  neto: number;
}

export function agruparPorDia(movs: Movimiento[]): Dia[] {
  const orden = [...movs].sort((a, b) => (a.fecha === b.fecha ? b.creado - a.creado : a.fecha < b.fecha ? 1 : -1));
  const dias: Dia[] = [];
  for (const m of orden) {
    let d = dias[dias.length - 1];
    if (!d || d.fecha !== m.fecha) dias.push((d = { fecha: m.fecha, items: [], neto: 0 }));
    d.items.push(m);
    d.neto += m.tipo === 'ingreso' ? m.monto : -m.monto;
  }
  return dias;
}

export const MESES_CORTOS_CAP = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'] as const;
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const ESCALAS_PERIODO: readonly Periodo[] = ['hoy', 'semana', 'mes', 'anio'];

export function moverPeriodo(periodo: Periodo, delta: -1 | 1): Periodo {
  const i = ESCALAS_PERIODO.indexOf(periodo);
  const next = Math.min(ESCALAS_PERIODO.length - 1, Math.max(0, i + delta));
  return ESCALAS_PERIODO[next];
}

/** Semana calendario de lunes a domingo que contiene a `referencia`. */
export function rangoSemana(referencia = new Date()): { inicio: string; fin: string } {
  const offset = (referencia.getDay() + 6) % 7; // 0 = lunes … 6 = domingo
  const y = referencia.getFullYear();
  const m = referencia.getMonth();
  const d = referencia.getDate();
  return {
    inicio: aFecha(new Date(y, m, d - offset)),
    fin: aFecha(new Date(y, m, d - offset + 6)),
  };
}

export function etiquetaSemana(referencia = new Date(), ahora = new Date()): string {
  const { inicio, fin } = rangoSemana(referencia);
  const di = parseFecha(inicio);
  const df = parseFecha(fin);
  const sufijoAnio = df.getFullYear() !== ahora.getFullYear() ? ` ${df.getFullYear()}` : '';
  if (di.getMonth() === df.getMonth() && di.getFullYear() === df.getFullYear()) {
    return `${di.getDate()} al ${df.getDate()} ${MESES_CORTOS[df.getMonth()]}${sufijoAnio}`;
  }
  return `${di.getDate()} ${MESES_CORTOS[di.getMonth()]} al ${df.getDate()} ${MESES_CORTOS[df.getMonth()]}${sufijoAnio}`;
}

export function esPeriodoActual(periodo: Periodo, fechaRef: string, ahora = new Date()): boolean {
  if (periodo === 'hoy') return fechaRef === aFecha(ahora);
  if (periodo === 'semana') return rangoSemana(parseFecha(fechaRef)).inicio === rangoSemana(ahora).inicio;
  if (periodo === 'mes') return fechaRef.slice(0, 7) === aFecha(ahora).slice(0, 7);
  return fechaRef.slice(0, 4) === String(ahora.getFullYear());
}

export function calcularSaldoTotal(movimientos: Movimiento[], fechaCorte = hoy()): number {
  let saldo = 0;
  for (const m of movimientos) {
    if (m.fecha <= fechaCorte) saldo += m.tipo === 'ingreso' ? m.monto : -m.monto;
  }
  return saldo;
}

export function filtrarPorPeriodo(
  movimientos: Movimiento[],
  periodo: Periodo,
  mes: Mes,
  referencia = new Date(),
  tipo?: Tipo,
): Movimiento[] {
  const base = tipo ? movimientos.filter((m) => m.tipo === tipo) : movimientos;
  if (periodo === 'hoy') {
    const fechaHoy = aFecha(referencia);
    return base.filter((m) => m.fecha === fechaHoy);
  }
  if (periodo === 'semana') {
    const { inicio, fin } = rangoSemana(referencia);
    return base.filter((m) => m.fecha >= inicio && m.fecha <= fin);
  }
  if (periodo === 'mes') {
    const kMes = claveMes(mes);
    return base.filter((m) => m.fecha.slice(0, 7) === kMes);
  }
  const kAnio = String(mes.y);
  return base.filter((m) => m.fecha.slice(0, 4) === kAnio);
}

export function resumirPeriodo(
  movimientos: Movimiento[],
  periodo: Periodo,
  fechaRef: string,
): { ingresos: number; egresos: number; movimientos: Movimiento[] } {
  const ref = parseFecha(fechaRef);
  const mes: Mes = { y: ref.getFullYear(), m: ref.getMonth() };
  const delPeriodo = filtrarPorPeriodo(movimientos, periodo, mes, ref);
  let ingresos = 0;
  let egresos = 0;
  for (const m of delPeriodo) {
    if (m.tipo === 'ingreso') ingresos += m.monto;
    else egresos += m.monto;
  }
  return { ingresos, egresos, movimientos: delPeriodo };
}

export const normalizar = (s: string) =>
  s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
