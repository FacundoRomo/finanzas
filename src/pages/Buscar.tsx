import { useMemo, useState } from 'preact/hooks';
import { Search, X } from 'lucide-preact';
import { useEstado } from '../store';
import { agruparPorDia, formatMonto, normalizar } from '../format';
import { ListaDias, Segmentado, Vacio } from '../ui';
import type { Movimiento, Tipo } from '../types';

type FiltroTipo = 'todos' | Tipo;

export function Buscar({ onEditar }: { onEditar: (m: Movimiento) => void }) {
  const { movimientos, categorias } = useEstado();
  const [texto, setTexto] = useState('');
  const [tipo, setTipo] = useState<FiltroTipo>('todos');
  const [catId, setCatId] = useState('');

  const catMap = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);
  const catsVisibles = tipo === 'todos' ? categorias : categorias.filter((c) => c.tipo === tipo);
  const hayFiltro = texto.trim() !== '' || tipo !== 'todos' || catId !== '';

  const { dias, cantidad, ingresos, egresos } = useMemo(() => {
    if (!hayFiltro) return { dias: [], cantidad: 0, ingresos: 0, egresos: 0 };
    const q = normalizar(texto);
    const res = movimientos.filter(
      (m) => (tipo === 'todos' || m.tipo === tipo) && (!catId || m.categoriaId === catId) && (!q || normalizar(m.nota).includes(q)),
    );
    let ingresos = 0, egresos = 0;
    for (const m of res) m.tipo === 'ingreso' ? (ingresos += m.monto) : (egresos += m.monto);
    return { dias: agruparPorDia(res), cantidad: res.length, ingresos, egresos };
  }, [movimientos, texto, tipo, catId, hayFiltro]);

  const cambiarTipo = (t: FiltroTipo) => {
    setTipo(t);
    if (t !== 'todos' && catId && catMap.get(catId)?.tipo !== t) setCatId('');
  };

  return (
    <div class="pagina">
      <header class="top">
        <h1 class="titulo">Buscar</h1>
      </header>

      <div class="buscar-campo">
        <Search size={18} class="buscar-icono" aria-hidden="true" />
        <input
          class="buscador"
          type="search"
          placeholder="Buscar en notas…"
          value={texto}
          enterKeyHint="search"
          onInput={(e) => setTexto(e.currentTarget.value)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        {texto !== '' && (
          <button class="buscar-limpiar" onClick={() => setTexto('')} aria-label="Limpiar búsqueda">
            <X size={16} />
          </button>
        )}
      </div>

      <div class="filtros">
        <Segmentado
          valor={tipo}
          onCambio={cambiarTipo}
          opciones={[
            { valor: 'todos', texto: 'Todos' },
            { valor: 'egreso', texto: 'Egresos' },
            { valor: 'ingreso', texto: 'Ingresos' },
          ]}
        />
        <div class="chips">
          {catsVisibles.map((c) => (
            <button
              key={c.id}
              class={`chip chip-cat ${catId === c.id ? 'activa' : ''}`}
              style={{ '--c': c.color }}
              onClick={() => setCatId(catId === c.id ? '' : c.id)}
            >
              <i class="punto" />
              {c.nombre}
            </button>
          ))}
        </div>
      </div>

      {!hayFiltro ? (
        <Vacio icono={<Search size={26} strokeWidth={1.6} />} titulo="Buscá en todos tus movimientos" texto="Escribí parte de una nota o elegí un tipo o categoría." />
      ) : cantidad === 0 ? (
        <Vacio icono={<Search size={26} strokeWidth={1.6} />} titulo="Sin resultados" />
      ) : (
        <>
          <div class="resultado-resumen">
            <span>{cantidad} {cantidad === 1 ? 'movimiento' : 'movimientos'}</span>
            <span class="num">
              {ingresos > 0 && <span class="ingreso">+ {formatMonto(ingresos)}</span>}
              {egresos > 0 && <span class="egreso">− {formatMonto(egresos)}</span>}
            </span>
          </div>
          <ListaDias dias={dias} categorias={catMap} onEditar={onEditar} conAnio />
        </>
      )}
    </div>
  );
}
