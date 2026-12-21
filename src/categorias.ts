import {
  Baby, Banknote, Beer, BookOpen, Briefcase, Bus, Car, Coffee, CreditCard, Dumbbell, Ellipsis, Film, Fuel,
  Gamepad2, Gift, GraduationCap, Headphones, HeartPulse, House, Laptop, PawPrint, PiggyBank, Pill, Pizza, Plane,
  Receipt, Scissors, Shirt, ShoppingCart, Smartphone, Sparkles, Store, TrendingUp, Utensils, Wallet, Wifi, Wrench, Zap,
} from 'lucide-preact';
import type { ComponentType } from 'preact';
import type { Categoria } from './types';

type Icono = ComponentType<{ size?: number; strokeWidth?: number }>;

export const ICONOS: Record<string, Icono> = {
  utensils: Utensils, pizza: Pizza, coffee: Coffee, beer: Beer, cart: ShoppingCart, bus: Bus, car: Car, fuel: Fuel,
  plane: Plane, house: House, zap: Zap, wifi: Wifi, phone: Smartphone, heart: HeartPulse, pill: Pill,
  gamepad: Gamepad2, film: Film, music: Headphones, shirt: Shirt, scissors: Scissors, sparkles: Sparkles,
  education: GraduationCap, book: BookOpen, gym: Dumbbell, paw: PawPrint, baby: Baby, wrench: Wrench,
  receipt: Receipt, card: CreditCard, briefcase: Briefcase, laptop: Laptop, store: Store, gift: Gift,
  trending: TrendingUp, piggy: PiggyBank, banknote: Banknote, wallet: Wallet, otros: Ellipsis,
};

export const COLORES = [
  '#F97316', '#F59E0B', '#EAB308', '#84CC16', '#22C55E', '#14B8A6', '#06B6D4',
  '#3B82F6', '#6366F1', '#A855F7', '#EC4899', '#EF4444', '#78716C', '#64748B',
];

const c = (id: string, tipo: Categoria['tipo'], nombre: string, icono: string, color: string, orden: number): Categoria =>
  ({ id, tipo, nombre, icono, color, orden });

export const CATEGORIAS_INICIALES: Categoria[] = [
  c('e-comida', 'egreso', 'Comida', 'utensils', '#F97316', 0),
  c('e-super', 'egreso', 'Supermercado', 'cart', '#22C55E', 1),
  c('e-transporte', 'egreso', 'Transporte', 'bus', '#3B82F6', 2),
  c('e-hogar', 'egreso', 'Hogar', 'house', '#A855F7', 3),
  c('e-servicios', 'egreso', 'Servicios', 'zap', '#EAB308', 4),
  c('e-salud', 'egreso', 'Salud', 'heart', '#EF4444', 5),
  c('e-ocio', 'egreso', 'Ocio', 'gamepad', '#EC4899', 6),
  c('e-ropa', 'egreso', 'Ropa', 'shirt', '#06B6D4', 7),
  c('e-educacion', 'egreso', 'Educación', 'education', '#6366F1', 8),
  c('e-otros', 'egreso', 'Otros', 'otros', '#64748B', 9),
  c('i-sueldo', 'ingreso', 'Sueldo', 'briefcase', '#22C55E', 0),
  c('i-freelance', 'ingreso', 'Freelance', 'laptop', '#14B8A6', 1),
  c('i-ventas', 'ingreso', 'Ventas', 'store', '#3B82F6', 2),
  c('i-regalos', 'ingreso', 'Regalos', 'gift', '#EC4899', 3),
  c('i-otros', 'ingreso', 'Otros', 'otros', '#64748B', 4),
];

export const CATEGORIA_DESCONOCIDA: Categoria = c('?', 'egreso', 'Sin categoría', 'otros', '#64748B', 99);
