import { useMemo, useState } from 'preact/hooks';
import { ChevronDown, ChevronLeft, ChevronRight, Smartphone, Wallet, X } from 'lucide-preact';
import { useEstado } from '../store';
import { abrirInstalacion, ocultarBannerInstalacion, puedeMostrarInstalacion, usePWA } from '../pwa';
import {
  agruparPorDia,
  calcularSaldoTotal,
  esMesActual,
  esPeriodoActual,
  etiquetaCorta,
  etiquetaSemana,
  fechaSugerida,
  formatMonto,
  hoy,
  moverPeriodo,
  nombreMes,
  parseFecha,
  resumirPeriodo,
} from '../format';
import { ListaDias, SelectorFecha, SelectorMesAnio, Vacio, useDeslizarHorizontal } from '../ui';
import type { Mes, Movimiento, Periodo, Tipo } from '../types';

const tituloEscala: Record<Periodo, string> = {
  hoy: 'Día',
  semana: 'Semana',
  mes: 'Mes',
  anio: 'Año',
};

export function Inicio({
  fechaRef,
  setFechaRef,
  tipo,
  onTipo,
  onEditar,
}: {
  fechaRef: string;
  setFechaRef: (f: string) => void;
  tipo: Tipo;
  onTipo: (t: Tipo) => void;
  onEditar: (m: Movimiento) => void;
}) {
  const { movimientos, categorias } = useEstado();
  const pwa = usePWA();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [selectorAbierto, setSelectorAbierto] = useState(false);
  const mostrarInstalar = !pwa.instalacionOculta && puedeMostrarInstalacion(pwa);
  const catMap = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);

  const refDate = useMemo(() => parseFecha(fechaRef), [fechaRef]);
  const mesRef = useMemo<Mes>(() => ({ y: refDate.getFullYear(), m: refDate.getMonth() }), [refDate]);
  const saldo = useMemo(() => calcularSaldoTotal(movimientos), [movimientos]);
  const { ingresos, egresos, movimientos: delPeriodo } = useMemo(
    () => resumirPeriodo(movimientos, periodo, fechaRef),
    [movimientos, periodo, fechaRef],
  );
  const dias = useMemo(
    () => agruparPorDia(delPeriodo.filter((m) => m.tipo === tipo)),
    [delPeriodo, tipo],
  );

  const deslizar = useDeslizarHorizontal(
    () => setPeriodo((p) => moverPeriodo(p, -1)),
    () => setPeriodo((p) => moverPeriodo(p, 1)),
  );

  const esActual = esPeriodoActual(periodo, fechaRef);
  const detallePeriodo =
    periodo === 'hoy'
      ? etiquetaCorta(fechaRef)
      : periodo === 'semana'
        ? etiquetaSemana(refDate)
        : periodo === 'mes'
          ? nombreMes(mesRef)
          : String(mesRef.y);

  const anioActual = new Date().getFullYear();
  const nombreTipo = tipo === 'egreso' ? 'egresos' : 'ingresos';
  const tituloVacio: Record<Periodo, string> = {
    hoy: esActual
      ? `Sin ${nombreTipo} hoy`
      : detallePeriodo === 'Ayer'
        ? `Sin ${nombreTipo} ayer`
        : `Sin ${nombreTipo} el ${detallePeriodo}`,
    semana: esActual ? `Sin ${nombreTipo} esta semana` : `Sin ${nombreTipo} en esa semana`,
    mes: esActual ? `Sin ${nombreTipo} este mes` : `Sin ${nombreTipo} en ${nombreMes(mesRef)}`,
    anio: esActual ? `Sin ${nombreTipo} este año` : `Sin ${nombreTipo} en ${mesRef.y}`,
  };

  return (
    <div class="pagina" {...deslizar}>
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
        <div class="saldo-hero">
          <span class="saldo-etiqueta">Saldo total</span>
          <strong class={`saldo-monto num ${saldo < 0 ? 'negativo' : ''}`}>{formatMonto(saldo)}</strong>
        </div>

        <div class="solapas-tipo" role="tablist">
          <button
            role="tab"
            aria-selected={tipo === 'ingreso'}
            class={`solapa ingreso ${tipo === 'ingreso' ? 'activa' : ''}`}
            onClick={() => onTipo('ingreso')}
          >
            <span class="solapa-cab">
              <i class="punto ingreso" />
              Ingreso
            </span>
            <strong class="solapa-monto num ingreso">{formatMonto(ingresos)}</strong>
          </button>
          <button
            role="tab"
            aria-selected={tipo === 'egreso'}
            class={`solapa egreso ${tipo === 'egreso' ? 'activa' : ''}`}
            onClick={() => onTipo('egreso')}
          >
            <span class="solapa-cab">
              <i class="punto egreso" />
              Egreso
            </span>
            <strong class="solapa-monto num egreso">{formatMonto(egresos)}</strong>
          </button>
        </div>

        <div class="escala-nav">
          <button
            class="icon-btn"
            disabled={periodo === 'hoy'}
            onClick={() => setPeriodo((p) => moverPeriodo(p, -1))}
            aria-label="Período más corto"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            class="escala-centro"
            onClick={() => setSelectorAbierto(true)}
            aria-label="Elegir fecha o período"
          >
            <span class="escala-titulo">{tituloEscala[periodo]}</span>
            <span class={`escala-sub ${!esActual ? 'pasado' : ''}`}>
              {detallePeriodo}
              <ChevronDown size={13} class="escala-caret" aria-hidden="true" />
            </span>
          </button>
          <button
            class="icon-btn"
            disabled={periodo === 'anio'}
            onClick={() => setPeriodo((p) => moverPeriodo(p, 1))}
            aria-label="Período más largo"
          >
            <ChevronRight size={20} />
          </button>
        </div>
      </section>

      {dias.length === 0 ? (
        <Vacio
          icono={<Wallet size={28} strokeWidth={1.6} />}
          titulo={tituloVacio[periodo]}
          texto="Tocá + para cargar un ingreso o un egreso."
        />
      ) : (
        <ListaDias
          dias={dias}
          categorias={catMap}
          onEditar={onEditar}
          conAnio={periodo === 'anio' || mesRef.y !== anioActual}
        />
      )}

      {selectorAbierto &&
        (periodo === 'hoy' || periodo === 'semana' ? (
          <SelectorFecha
            valor={fechaRef}
            onElegir={(f) => {
              setFechaRef(f);
              setSelectorAbierto(false);
            }}
            onCerrar={() => setSelectorAbierto(false)}
          />
        ) : (
          <SelectorMesAnio
            modo={periodo}
            valor={mesRef}
            onElegir={(m) => {
              if (periodo === 'mes') {
                setFechaRef(esMesActual(m) ? hoy() : fechaSugerida(m));
              } else {
                const actual = new Date().getFullYear();
                setFechaRef(m.y === actual ? hoy() : m.y < actual ? `${m.y}-12-31` : `${m.y}-01-01`);
              }
            }}
            onHoy={() => setFechaRef(hoy())}
            onCerrar={() => setSelectorAbierto(false)}
          />
        ))}
    </div>
  );
}
