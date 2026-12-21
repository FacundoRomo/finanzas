import type { Mes, Movimiento, Tipo } from './types';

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
  const h = hoy();
  const ayer = aFecha(new Date(Date.now() - 864e5));
  if (f === h) return 'Hoy';
  if (f === ayer) return 'Ayer';
  return capitalizar((conAnio ? fmtDiaAnio : fmtDia).format(parseFecha(f)));
}

export function etiquetaCorta(f: string): string {
  if (f === hoy()) return 'Hoy';
  if (f === aFecha(new Date(Date.now() - 864e5))) return 'Ayer';
  const d = parseFecha(f);
  return (d.getFullYear() === new Date().getFullYear() ? fmtCorto : fmtCortoAnio).format(d).replace('.', '');
}

// ---------- Monto tipeado en el teclado ("1234,5") <-> centavos ----------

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

export const normalizar = (s: string) =>
  s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
