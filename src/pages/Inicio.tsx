import { useMemo, useState } from 'preact/hooks';
import { Search, Smartphone, Wallet, X } from 'lucide-preact';
import { useEstado } from '../store';
import { abrirInstalacion, ocultarBannerInstalacion, puedeMostrarInstalacion, usePWA } from '../pwa';
import {
  agruparPorDia,
  claveMes,
  esMesActual,
  etiquetaSemana,
  filtrarPorPeriodo,
  formatMonto,
  mesActual,
  nombreMes,
} from '../format';
import { ListaDias, NavMes, Segmentado, Vacio, useDeslizarMes } from '../ui';
import type { Mes, Movimiento, Periodo, Tipo } from '../types';

export function Inicio({
  mes,
  setMes,
  tipo,
  onTipo,
  onEditar,
  onBuscar,
}: {
  mes: Mes;
  setMes: (m: Mes) => void;
  tipo: Tipo;
  onTipo: (t: Tipo) => void;
  onEditar: (m: Movimiento) => void;
  onBuscar: () => void;
}) {
  const { movimientos, categorias } = useEstado();
  const pwa = usePWA();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const mostrarInstalar = !pwa.instalacionOculta && puedeMostrarInstalacion(pwa);
  const clave = claveMes(mes);
  const esAnioActual = mes.y === new Date().getFullYear();
  const catMap = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);

  const { saldo, total, dias } = useMemo(() => {
    let saldo = 0, total = 0;
    for (const m of movimientos) {
      if (m.fecha.slice(0, 7) <= clave) saldo += m.tipo === 'ingreso' ? m.monto : -m.monto;
    }
    const filtrados = filtrarPorPeriodo(movimientos, periodo, mes, new Date(), tipo);
    for (const m of filtrados) total += m.monto;
    return { saldo, total, dias: agruparPorDia(filtrados) };
  }, [movimientos, mes, clave, periodo, tipo]);

  const cambiarMes = (m: Mes) => {
    setMes(m);
    setPeriodo('mes');
  };

  const elegirPeriodo = (p: Periodo) => {
    if ((p === 'hoy' || p === 'semana') && !esMesActual(mes)) setMes(mesActual());
    setPeriodo(p);
  };

  const deslizar = useDeslizarMes(mes, cambiarMes);

  const opcionesPeriodo: { id: Periodo; label: string }[] = [
    { id: 'hoy', label: 'Hoy' },
    { id: 'semana', label: 'Semana' },
    { id: 'mes', label: 'Mes' },
    { id: 'anio', label: esAnioActual ? 'Año' : String(mes.y) },
  ];

  const etiquetaPeriodo =
    periodo === 'hoy'
      ? 'Hoy'
      : periodo === 'semana'
        ? etiquetaSemana()
        : periodo === 'mes'
          ? nombreMes(mes)
          : String(mes.y);

  const nombreTipo = tipo === 'egreso' ? 'egresos' : 'ingresos';
  const tituloVacio: Record<Periodo, string> = {
    hoy: `Sin ${nombreTipo} hoy`,
    semana: `Sin ${nombreTipo} esta semana`,
    mes: `Sin ${nombreTipo} este mes`,
    anio: esAnioActual ? `Sin ${nombreTipo} este año` : `Sin ${nombreTipo} en ${mes.y}`,
  };

  return (
    <div class="pagina" {...deslizar}>
      <header class="top">
        <NavMes mes={mes} setMes={cambiarMes} />
        <button class="icon-btn" onClick={onBuscar} aria-label="Buscar">
          <Search size={21} />
        </button>
      </header>

      {mostrarInstalar && (
        <div class="banner-instalar" role="region" aria-label="Instalar aplicación">
          <span class="instalar-icono" aria-hidden="true">
            <Smartphone size={18} />
          </span>
          <span class="instalar-texto">
            <strong>Instalar app</strong>
            <small>Usala sin conexión</small>
          </span>
          <button class="banner-act-btn" onClick={() => void abrirInstalacion()}>
            Instalar
          </button>
          <button class="banner-act-cerrar" onClick={ocultarBannerInstalacion} aria-label="Ocultar aviso de instalación">
            <X size={16} />
          </button>
        </div>
      )}

      <section class="inicio-panel">
        <div class="saldo-linea">
          <span class="etiqueta">{esMesActual(mes) ? 'Saldo actual' : 'Saldo al cierre'}</span>
          <strong class={`saldo-valor num ${saldo < 0 ? 'negativo' : ''}`}>{formatMonto(saldo)}</strong>
        </div>

        <Segmentado<Tipo>
          clase={`seg-tipo seg-inicio ${tipo}`}
          valor={tipo}
          onCambio={onTipo}
          opciones={[
            { valor: 'egreso', texto: 'Egresos' },
            { valor: 'ingreso', texto: 'Ingresos' },
          ]}
        />

        <div class="periodos-barra" role="group" aria-label="Período">
          {opcionesPeriodo.map(({ id, label }) => (
            <button
              key={id}
              class={periodo === id ? 'activo' : ''}
              aria-pressed={periodo === id}
              onClick={() => elegirPeriodo(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div class="total-periodo">
          <span class="etiqueta">
            <i class={`punto ${tipo}`} />
            {tipo === 'egreso' ? 'Egresos' : 'Ingresos'} · {etiquetaPeriodo}
          </span>
          <strong class={`num ${tipo}`}>{formatMonto(total)}</strong>
        </div>
      </section>

      {dias.length === 0 ? (
        <Vacio icono={<Wallet size={28} strokeWidth={1.6} />} titulo={tituloVacio[periodo]} texto="Tocá + para cargar un ingreso o un egreso." />
      ) : (
        <ListaDias dias={dias} categorias={catMap} onEditar={onEditar} conAnio={periodo === 'anio' && !esAnioActual} />
      )}
    </div>
  );
}
