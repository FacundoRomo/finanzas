import { useMemo } from 'preact/hooks';
import { Search, Smartphone, Wallet, X } from 'lucide-preact';
import { useEstado } from '../store';
import { abrirInstalacion, ocultarBannerInstalacion, puedeMostrarInstalacion, usePWA } from '../pwa';
import { agruparPorDia, claveMes, esMesActual, formatMonto } from '../format';
import { ListaDias, NavMes, Vacio, useDeslizarMes } from '../ui';
import type { Mes, Movimiento } from '../types';

export function Inicio({ mes, setMes, onEditar, onBuscar }: { mes: Mes; setMes: (m: Mes) => void; onEditar: (m: Movimiento) => void; onBuscar: () => void }) {
  const { movimientos, categorias } = useEstado();
  const pwa = usePWA();
  const mostrarInstalar = !pwa.instalacionOculta && puedeMostrarInstalacion(pwa);
  const clave = claveMes(mes);
  const catMap = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);

  const { saldo, ingresos, egresos, dias } = useMemo(() => {
    let saldo = 0, ingresos = 0, egresos = 0;
    const delMes: Movimiento[] = [];
    for (const m of movimientos) {
      const k = m.fecha.slice(0, 7);
      const v = m.tipo === 'ingreso' ? m.monto : -m.monto;
      if (k <= clave) saldo += v; // saldo acumulado hasta el fin del mes visto
      if (k === clave) {
        delMes.push(m);
        if (m.tipo === 'ingreso') ingresos += m.monto;
        else egresos += m.monto;
      }
    }
    return { saldo, ingresos, egresos, dias: agruparPorDia(delMes) };
  }, [movimientos, clave]);

  const deslizar = useDeslizarMes(mes, setMes);

  return (
    <div class="pagina" {...deslizar}>
      <header class="top">
        <NavMes mes={mes} setMes={setMes} />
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

      {dias.length === 0 ? (
        <Vacio icono={<Wallet size={28} strokeWidth={1.6} />} titulo="Sin movimientos este mes" texto="Tocá + para cargar un ingreso o un egreso." />
      ) : (
        <ListaDias dias={dias} categorias={catMap} onEditar={onEditar} />
      )}
    </div>
  );
}
