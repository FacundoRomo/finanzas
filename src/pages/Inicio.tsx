import { useMemo, useState } from 'preact/hooks';
import { Search, Smartphone, Wallet, X } from 'lucide-preact';
import { useEstado } from '../store';
import { abrirInstalacion, ocultarBannerInstalacion, puedeMostrarInstalacion, usePWA } from '../pwa';
import {
  agruparPorDia,
  calcularGastosPeriodos,
  claveMes,
  esMesActual,
  etiquetaSemana,
  filtrarPorPeriodo,
  formatMonto,
  mesActual,
} from '../format';
import { ListaDias, NavMes, Vacio, useDeslizarMes } from '../ui';
import type { Mes, Movimiento, Periodo } from '../types';

export function Inicio({ mes, setMes, onEditar, onBuscar }: { mes: Mes; setMes: (m: Mes) => void; onEditar: (m: Movimiento) => void; onBuscar: () => void }) {
  const { movimientos, categorias } = useEstado();
  const pwa = usePWA();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const mostrarInstalar = !pwa.instalacionOculta && puedeMostrarInstalacion(pwa);
  const clave = claveMes(mes);
  const esAnioActual = mes.y === new Date().getFullYear();
  const catMap = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);

  const { saldo, gastos, ingresos, egresos, dias } = useMemo(() => {
    let saldo = 0, ingresos = 0, egresos = 0;
    for (const m of movimientos) {
      const k = m.fecha.slice(0, 7);
      if (k <= clave) saldo += m.tipo === 'ingreso' ? m.monto : -m.monto; // saldo acumulado hasta el fin del mes visto
    }
    const gastos = calcularGastosPeriodos(movimientos, mes);
    const filtrados = filtrarPorPeriodo(movimientos, periodo, mes);
    for (const m of filtrados) {
      if (m.tipo === 'ingreso') ingresos += m.monto;
      else egresos += m.monto;
    }
    return { saldo, gastos, ingresos, egresos, dias: agruparPorDia(filtrados) };
  }, [movimientos, mes, clave, periodo]);

  const cambiarMes = (m: Mes) => {
    setMes(m);
    setPeriodo('mes');
  };

  const elegirPeriodo = (p: Periodo) => {
    if ((p === 'hoy' || p === 'semana') && !esMesActual(mes)) {
      setMes(mesActual());
      setPeriodo(p);
      return;
    }
    setPeriodo((actual) => (actual === p && p !== 'mes' ? 'mes' : p));
  };

  const deslizar = useDeslizarMes(mes, cambiarMes);

  const opcionesPeriodo: { id: Periodo; label: string }[] = [
    { id: 'hoy', label: 'Hoy' },
    { id: 'semana', label: 'Semana' },
    { id: 'mes', label: 'Mes' },
    { id: 'anio', label: esAnioActual ? 'Año' : `Año ${mes.y}` },
  ];

  const tituloVacio: Record<Periodo, string> = {
    hoy: 'Sin movimientos hoy',
    semana: 'Sin movimientos esta semana',
    mes: 'Sin movimientos este mes',
    anio: esAnioActual ? 'Sin movimientos este año' : `Sin movimientos en ${mes.y}`,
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

      <section class="resumen" key={clave}>
        <span class="etiqueta">{esMesActual(mes) ? 'Saldo actual' : 'Saldo al cierre del mes'}</span>
        <div class={`saldo num ${saldo < 0 ? 'negativo' : ''}`}>{formatMonto(saldo)}</div>
        <div class="totales">
          <div>
            <span class="etiqueta"><i class="punto ingreso" />Ingresos</span>
            <strong class="num">{formatMonto(ingresos)}</strong>
          </div>
          <div>
            <span class="etiqueta"><i class="punto egreso" />Egresos</span>
            <strong class="num">{formatMonto(egresos)}</strong>
          </div>
        </div>
      </section>

      <section class="gastos-sec">
        <header class="gastos-cab">
          <span class="etiqueta"><i class="punto egreso" />Gastos</span>
          {periodo !== 'mes' && (
            <span class="gastos-filtro">
              {periodo === 'hoy' ? 'Hoy' : periodo === 'semana' ? etiquetaSemana() : String(mes.y)}
            </span>
          )}
        </header>
        <div class="gastos-periodos" role="group" aria-label="Gastos por período">
          {opcionesPeriodo.map(({ id, label }) => {
            const monto = gastos[id];
            const activo = periodo === id;
            return (
              <button
                key={id}
                class={`gasto-card ${activo ? 'activo' : ''} ${monto === 0 ? 'cero' : ''}`}
                aria-pressed={activo}
                onClick={() => elegirPeriodo(id)}
              >
                <span>{label}</span>
                <strong class="num">{formatMonto(monto)}</strong>
              </button>
            );
          })}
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
