export type Tipo = 'ingreso' | 'egreso';
export type Tema = 'auto' | 'claro' | 'oscuro';
export type Periodo = 'hoy' | 'semana' | 'mes' | 'anio';

export interface Movimiento {
  id: string;
  tipo: Tipo;
  /** Monto en centavos (entero positivo). */
  monto: number;
  categoriaId: string;
  /** Fecha local en formato YYYY-MM-DD. */
  fecha: string;
  nota: string;
  creado: number;
  editado: number;
}

export interface Categoria {
  id: string;
  tipo: Tipo;
  nombre: string;
  icono: string;
  color: string;
  orden: number;
}

export interface Mes {
  y: number;
  /** 0 = enero … 11 = diciembre */
  m: number;
}
