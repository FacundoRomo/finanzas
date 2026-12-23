import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-preact';
import { CATEGORIA_DESCONOCIDA, ICONOS } from './categorias';
import { aFecha, etiquetaDia, esMesActual, formatConSigno, formatMonto, hoy, mesActual, MESES_CORTOS_CAP, moverMes, nombreMes, parseFecha, type Dia } from './format';
import type { Categoria, Mes, Movimiento } from './types';

// ---------- Botón "atrás" de Android: cierra la capa superior ----------

const pila: { cerrar: () => void; porPop: boolean }[] = [];
let ignorarPops = 0;
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    if (ignorarPops > 0) {
      ignorarPops--;
      return;
    }
    const capa = pila.pop();
    if (capa) {
      capa.porPop = true;
      capa.cerrar();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || pila.length === 0) return;
    e.preventDefault();
    pila[pila.length - 1].cerrar();
  });
}

export function useAtras(cerrar: () => void) {
  const ref = useRef(cerrar);
  ref.current = cerrar;
  useEffect(() => {
    const capa = { cerrar: () => ref.current(), porPop: false };
    pila.push(capa);
    history.pushState({ capa: pila.length }, '');
    return () => {
      if (!capa.porPop) {
        const i = pila.indexOf(capa);
        if (i >= 0) pila.splice(i, 1);
        ignorarPops++;
        history.back();
      }
    };
  }, []);
}

/** Maneja la animación de salida antes de desmontar. */
function useSalida(onCerrar: () => void, ms = 200) {
  const [saliendo, setSaliendo] = useState(false);
  const cerrado = useRef(false);
  const cerrar = () => {
    if (cerrado.current) return;
    cerrado.current = true;
    setSaliendo(true);
    setTimeout(onCerrar, ms);
  };
  useAtras(cerrar);
  return { saliendo, cerrar };
}

// ---------- Capas ----------

export function Hoja({ onCerrar, children, clase = '' }: { onCerrar: () => void; children: (cerrar: () => void) => ComponentChildren; clase?: string }) {
  const { saliendo, cerrar } = useSalida(onCerrar);
  return (
    <div class={`capa ${saliendo ? 'saliendo' : ''}`}>
      <div class="velo" onClick={cerrar} />
      <div class={`hoja ${clase}`} role="dialog" aria-modal="true">
        <div class="asa" />
        {children(cerrar)}
      </div>
    </div>
  );
}

export function Pantalla({ titulo, onCerrar, children, accion }: { titulo: ComponentChildren; onCerrar: () => void; children: (cerrar: () => void) => ComponentChildren; accion?: ComponentChildren }) {
  const { saliendo, cerrar } = useSalida(onCerrar);
  return (
    <div class={`pantalla ${saliendo ? 'saliendo' : ''}`} role="dialog" aria-modal="true">
      <header class="top">
        <button class="icon-btn" onClick={cerrar} aria-label="Volver">
          <ArrowLeft size={22} />
        </button>
        <div class="top-titulo">{titulo}</div>
        {accion}
      </header>
      <div class="pantalla-cuerpo">{children(cerrar)}</div>
    </div>
  );
}

export function Dialogo(props: {
  titulo: string;
  children?: ComponentChildren;
  confirmar: string;
  peligro?: boolean;
  deshabilitado?: boolean;
  onConfirmar: () => void;
  onCerrar: () => void;
}) {
  useAtras(props.onCerrar);
  return (
    <div class="capa">
      <div class="velo" onClick={props.onCerrar} />
      <div class="dialogo" role="alertdialog" aria-modal="true">
        <h3>{props.titulo}</h3>
        {props.children && <div class="dialogo-texto">{props.children}</div>}
        <div class="dialogo-acciones">
          <button class="btn-texto" onClick={props.onCerrar}>Cancelar</button>
          <button class={`btn-texto ${props.peligro ? 'peligro' : 'fuerte'}`} disabled={props.deshabilitado} onClick={props.onConfirmar}>
            {props.confirmar}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Piezas ----------

export function Segmentado<T extends string>({ opciones, valor, onCambio, clase = '' }: { opciones: { valor: T; texto: string }[]; valor: T; onCambio: (v: T) => void; clase?: string }) {
  const i = Math.max(0, opciones.findIndex((o) => o.valor === valor));
  return (
    <div class={`segmentado ${clase}`} style={{ '--n': opciones.length, '--i': i }}>
      <span class="segmentado-marca" />
      {opciones.map((o) => (
        <button key={o.valor} class={o.valor === valor ? 'activo' : ''} onClick={() => onCambio(o.valor)}>
          {o.texto}
        </button>
      ))}
    </div>
  );
}

export function NavMes({ mes, setMes }: { mes: Mes; setMes: (m: Mes) => void }) {
  return (
    <div class="navmes">
      <button class="icon-btn" onClick={() => setMes(moverMes(mes, -1))} aria-label="Mes anterior">
        <ChevronLeft size={22} />
      </button>
      <button class="navmes-titulo" onClick={() => setMes(mesActual())} title="Ir al mes actual">
        {nombreMes(mes)}
        {!esMesActual(mes) && <span class="navmes-hoy">volver a hoy</span>}
      </button>
      <button class="icon-btn" onClick={() => setMes(moverMes(mes, 1))} aria-label="Mes siguiente">
        <ChevronRight size={22} />
      </button>
    </div>
  );
}

export function IconoCat({ cat, tam = 40 }: { cat: Categoria; tam?: number }) {
  const I = ICONOS[cat.icono] ?? ICONOS.otros;
  return (
    <span class="icat" style={{ '--c': cat.color, width: `${tam}px`, height: `${tam}px` }}>
      <I size={Math.round(tam * 0.48)} strokeWidth={2} />
    </span>
  );
}

export function ListaDias({ dias, categorias, onEditar, conAnio = false }: { dias: Dia[]; categorias: Map<string, Categoria>; onEditar: (m: Movimiento) => void; conAnio?: boolean }) {
  return (
    <div class="dias">
      {dias.map((d) => (
        <section key={d.fecha} class="dia">
          <header class="dia-cab">
            <span>{etiquetaDia(d.fecha, conAnio)}</span>
            <span class="num">{d.neto > 0 ? '+ ' : d.neto < 0 ? '− ' : ''}{formatMonto(Math.abs(d.neto))}</span>
          </header>
          <ul class="tarjeta">
            {d.items.map((m) => {
              const cat = categorias.get(m.categoriaId) ?? CATEGORIA_DESCONOCIDA;
              return (
                <li key={m.id}>
                  <button class="mov" onClick={() => onEditar(m)}>
                    <IconoCat cat={cat} />
                    <span class="mov-texto">
                      <span class="mov-cat">{cat.nombre}</span>
                      {m.nota && <span class="mov-nota">{m.nota}</span>}
                    </span>
                    <span class={`mov-monto num ${m.tipo}`}>{formatConSigno(m.monto, m.tipo)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function Vacio({ icono, titulo, texto }: { icono: ComponentChildren; titulo: string; texto?: string }) {
  return (
    <div class="vacio">
      <div class="vacio-icono">{icono}</div>
      <p class="vacio-titulo">{titulo}</p>
      {texto && <p class="vacio-texto">{texto}</p>}
    </div>
  );
}

export function SelectorFecha({ valor, onElegir, onCerrar }: { valor: string; onElegir: (f: string) => void; onCerrar: () => void }) {
  useAtras(onCerrar);
  const [vista, setVista] = useState<Mes>(() => {
    const d = parseFecha(valor);
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const fechaHoy = hoy();
  const offset = (new Date(vista.y, vista.m, 1).getDay() + 6) % 7;
  const diasMes = new Date(vista.y, vista.m + 1, 0).getDate();
  const dias = Array.from({ length: diasMes }, (_, i) => i + 1);

  return (
    <div class="capa">
      <div class="velo" onClick={onCerrar} />
      <div class="dialogo cal" role="dialog" aria-modal="true" aria-label="Elegir fecha">
        <div class="cal-cab">
          <button class="icon-btn" onClick={() => setVista(moverMes(vista, -1))} aria-label="Mes anterior">
            <ChevronLeft size={20} />
          </button>
          <span class="cal-titulo">{nombreMes(vista)}</span>
          <button class="icon-btn" onClick={() => setVista(moverMes(vista, 1))} aria-label="Mes siguiente">
            <ChevronRight size={20} />
          </button>
        </div>
        <div class="cal-sem" aria-hidden="true">
          {['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div class="cal-dias">
          {Array.from({ length: offset }, (_, i) => (
            <span key={`v-${i}`} />
          ))}
          {dias.map((d) => {
            const f = aFecha(new Date(vista.y, vista.m, d));
            const clases = ['cal-dia', f === valor ? 'activo' : '', f === fechaHoy ? 'hoy' : ''].filter(Boolean).join(' ');
            return (
              <button
                key={f}
                class={clases}
                aria-label={etiquetaDia(f, true)}
                aria-pressed={f === valor}
                onClick={() => {
                  onElegir(f);
                  onCerrar();
                }}
              >
                {d}
              </button>
            );
          })}
        </div>
        <div class="cal-pie">
          <button
            class="btn-texto fuerte"
            onClick={() => {
              onElegir(fechaHoy);
              onCerrar();
            }}
          >
            Hoy
          </button>
          <button class="btn-texto" onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

export function SelectorMesAnio({
  modo,
  valor,
  onElegir,
  onHoy,
  onCerrar,
}: {
  modo: 'mes' | 'anio';
  valor: Mes;
  onElegir: (m: Mes) => void;
  onHoy: () => void;
  onCerrar: () => void;
}) {
  useAtras(onCerrar);
  const [anio, setAnio] = useState(valor.y);
  const actual = mesActual();
  const inicio = Math.floor(anio / 12) * 12;
  const anios = Array.from({ length: 12 }, (_, i) => inicio + i);

  return (
    <div class="capa">
      <div class="velo" onClick={onCerrar} />
      <div class="dialogo cal" role="dialog" aria-modal="true" aria-label={modo === 'mes' ? 'Elegir mes' : 'Elegir año'}>
        {modo === 'mes' ? (
          <>
            <div class="cal-cab">
              <button class="icon-btn" onClick={() => setAnio((a) => a - 1)} aria-label="Año anterior">
                <ChevronLeft size={20} />
              </button>
              <span class="cal-titulo">{anio}</span>
              <button class="icon-btn" onClick={() => setAnio((a) => a + 1)} aria-label="Año siguiente">
                <ChevronRight size={20} />
              </button>
            </div>
            <div class="meses-grilla">
              {MESES_CORTOS_CAP.map((nombre, idx) => {
                const activo = anio === valor.y && idx === valor.m;
                const esHoy = anio === actual.y && idx === actual.m;
                const clases = ['mes-op', activo ? 'activo' : '', esHoy ? 'hoy' : ''].filter(Boolean).join(' ');
                return (
                  <button
                    key={nombre}
                    class={clases}
                    aria-pressed={activo}
                    onClick={() => {
                      onElegir({ y: anio, m: idx });
                      onCerrar();
                    }}
                  >
                    {nombre}
                  </button>
                );
              })}
            </div>
            <div class="cal-pie">
              <button
                class="btn-texto fuerte"
                onClick={() => {
                  onHoy();
                  onCerrar();
                }}
              >
                Mes actual
              </button>
              <button class="btn-texto" onClick={onCerrar}>Cancelar</button>
            </div>
          </>
        ) : (
          <>
            <div class="cal-cab">
              <button class="icon-btn" onClick={() => setAnio((a) => a - 12)} aria-label="Años anteriores">
                <ChevronLeft size={20} />
              </button>
              <span class="cal-titulo">{`${inicio} – ${inicio + 11}`}</span>
              <button class="icon-btn" onClick={() => setAnio((a) => a + 12)} aria-label="Años siguientes">
                <ChevronRight size={20} />
              </button>
            </div>
            <div class="meses-grilla">
              {anios.map((y) => {
                const activo = y === valor.y;
                const esHoy = y === actual.y;
                const clases = ['mes-op', activo ? 'activo' : '', esHoy ? 'hoy' : ''].filter(Boolean).join(' ');
                return (
                  <button
                    key={y}
                    class={clases}
                    aria-pressed={activo}
                    onClick={() => {
                      onElegir({ y, m: valor.m });
                      onCerrar();
                    }}
                  >
                    {y}
                  </button>
                );
              })}
            </div>
            <div class="cal-pie">
              <button
                class="btn-texto fuerte"
                onClick={() => {
                  onHoy();
                  onCerrar();
                }}
              >
                Año actual
              </button>
              <button class="btn-texto" onClick={onCerrar}>Cancelar</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Deslizar horizontalmente para disparar navegación anterior / siguiente. */
export function useDeslizarHorizontal(onAnterior: () => void, onSiguiente: () => void) {
  const inicio = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      inicio.current = { x: t.clientX, y: t.clientY };
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = inicio.current;
      inicio.current = null;
      if (!s) return;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) {
        if (dx > 0) onAnterior();
        else onSiguiente();
      }
    },
  };
}

/** Deslizar horizontalmente para cambiar de mes. */
export function useDeslizarMes(mes: Mes, setMes: (m: Mes) => void) {
  const inicio = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const t = e.touches[0];
      inicio.current = { x: t.clientX, y: t.clientY };
    },
    onTouchEnd: (e: TouchEvent) => {
      const s = inicio.current;
      inicio.current = null;
      if (!s) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) setMes(moverMes(mes, dx < 0 ? 1 : -1));
    },
  };
}
