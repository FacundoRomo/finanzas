import { useMemo } from 'preact/hooks';
import { ChartPie } from 'lucide-preact';
import { useEstado } from '../store';
import { CATEGORIA_DESCONOCIDA } from '../categorias';
import { claveMes, formatMonto } from '../format';
import { IconoCat, NavMes, Vacio, useDeslizarMes } from '../ui';
import type { Categoria, Mes } from '../types';

interface Porcion {
  cat: Categoria;
  total: number;
}

function Dona({ porciones, total }: { porciones: Porcion[]; total: number }) {
  const R = 80, GROSOR = 22, C = 2 * Math.PI * R;
  const separacion = porciones.length > 1 ? 3 : 0;
  let acumulado = 0;
  return (
    <div class="dona">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r={R} fill="none" stroke="var(--surface-2)" stroke-width={GROSOR} />
        {porciones.map((p) => {
          const largo = (p.total / total) * C;
          const el = (
            <circle
              key={p.cat.id}
              class="dona-porcion"
              cx="100"
              cy="100"
              r={R}
              fill="none"
              stroke={p.cat.color}
              stroke-width={GROSOR}
              stroke-dasharray={`${Math.max(largo - separacion, 0.5)} ${C}`}
              stroke-dashoffset={-acumulado}
              transform="rotate(-90 100 100)"
            />
          );
          acumulado += largo;
          return el;
        })}
      </svg>
      <div class="dona-centro">
        <span class="etiqueta">Egresos</span>
        <strong class="num">{formatMonto(total)}</strong>
      </div>
    </div>
  );
}

export function Estadisticas({ mes, setMes }: { mes: Mes; setMes: (m: Mes) => void }) {
  const { movimientos, categorias } = useEstado();
  const clave = claveMes(mes);

  const { porciones, total } = useMemo(() => {
    const catMap = new Map(categorias.map((c) => [c.id, c]));
    const sumas = new Map<string, number>();
    let total = 0;
    for (const m of movimientos) {
      if (m.tipo !== 'egreso' || m.fecha.slice(0, 7) !== clave) continue;
      sumas.set(m.categoriaId, (sumas.get(m.categoriaId) ?? 0) + m.monto);
      total += m.monto;
    }
    const porciones: Porcion[] = [...sumas]
      .map(([id, t]) => ({ cat: catMap.get(id) ?? CATEGORIA_DESCONOCIDA, total: t }))
      .sort((a, b) => b.total - a.total);
    return { porciones, total };
  }, [movimientos, categorias, clave]);

  const deslizar = useDeslizarMes(mes, setMes);

  return (
    <div class="pagina" {...deslizar}>
      <header class="top">
        <NavMes mes={mes} setMes={setMes} />
      </header>

      {total === 0 ? (
        <Vacio icono={<ChartPie size={28} strokeWidth={1.6} />} titulo="Sin egresos este mes" texto="Cuando cargues egresos vas a ver en qué se va tu plata." />
      ) : (
        <div key={clave} class="aparecer">
          <Dona porciones={porciones} total={total} />
          <ul class="tarjeta ranking">
            {porciones.map((p) => {
              const pct = (p.total / total) * 100;
              return (
                <li key={p.cat.id} class="rank">
                  <IconoCat cat={p.cat} tam={36} />
                  <div class="rank-cuerpo">
                    <div class="rank-linea">
                      <span class="rank-nombre">{p.cat.nombre}</span>
                      <span class="num">{formatMonto(p.total)}</span>
                    </div>
                    <div class="rank-linea">
                      <span class="barra">
                        <span style={{ width: `${pct}%`, background: p.cat.color }} />
                      </span>
                      <span class="rank-pct num">{pct < 1 ? '<1' : Math.round(pct)}%</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
