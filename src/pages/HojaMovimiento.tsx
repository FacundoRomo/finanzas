import { useRef, useState } from 'preact/hooks';
import { Calendar, Check, Delete, Trash, X } from 'lucide-preact';
import { avisar, borrarMovimiento, guardarMovimiento, useEstado } from '../store';
import { aCentavos, deCentavos, etiquetaCorta, mostrarTipeado, uid } from '../format';
import { Dialogo, Hoja, IconoCat, Segmentado, SelectorFecha } from '../ui';
import type { Movimiento, Tipo } from '../types';

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'borrar'] as const;

function aplicarTecla(s: string, k: string): string {
  if (k === 'borrar') return s.slice(0, -1);
  if (k === ',') return s.includes(',') ? s : (s || '0') + ',';
  if (s.includes(',')) return s.split(',')[1].length >= 2 ? s : s + k;
  if (s === '0') return k;
  return s.length >= 11 ? s : s + k;
}

export function HojaMovimiento({ mov, fechaInicial, onCerrar }: { mov?: Movimiento; fechaInicial: string; onCerrar: () => void }) {
  const { categorias } = useEstado();
  const [tipo, setTipo] = useState<Tipo>(mov?.tipo ?? 'egreso');
  const [monto, setMonto] = useState(mov ? deCentavos(mov.monto) : '');
  const [catId, setCatId] = useState(mov?.categoriaId ?? '');
  const [fecha, setFecha] = useState(mov?.fecha ?? fechaInicial);
  const [nota, setNota] = useState(mov?.nota ?? '');
  const [confirmar, setConfirmar] = useState(false);
  const [eligiendoFecha, setEligiendoFecha] = useState(false);
  const guardando = useRef(false);

  const cats = categorias.filter((c) => c.tipo === tipo);
  const centavos = aCentavos(monto);
  const valido = centavos > 0 && cats.some((c) => c.id === catId) && /^\d{4}-\d{2}-\d{2}$/.test(fecha);

  const cambiarTipo = (t: Tipo) => {
    setTipo(t);
    if (!categorias.some((c) => c.id === catId && c.tipo === t)) setCatId('');
  };

  const tecla = (k: string) => {
    navigator.vibrate?.(6);
    setMonto((s) => aplicarTecla(s, k));
  };

  const guardar = async (cerrar: () => void) => {
    if (!valido || guardando.current) return;
    guardando.current = true;
    const ahora = Date.now();
    const ok = await guardarMovimiento({
      id: mov?.id ?? uid(),
      tipo,
      monto: centavos,
      categoriaId: catId,
      fecha,
      nota: nota.trim(),
      creado: mov?.creado ?? ahora,
      editado: ahora,
    });
    guardando.current = false;
    if (ok) {
      avisar(mov ? 'Movimiento actualizado' : 'Movimiento guardado');
      cerrar();
    }
  };

  return (
    <Hoja onCerrar={onCerrar} clase="hoja-mov">
      {(cerrar) => (
        <>
          <div class="hoja-cab">
            <button class="icon-btn" onClick={cerrar} aria-label="Cerrar">
              <X size={22} />
            </button>
            <Segmentado
              clase={`seg-tipo ${tipo}`}
              valor={tipo}
              onCambio={cambiarTipo}
              opciones={[
                { valor: 'egreso', texto: 'Egreso' },
                { valor: 'ingreso', texto: 'Ingreso' },
              ]}
            />
            {mov ? (
              <button class="icon-btn peligro" onClick={() => setConfirmar(true)} aria-label="Borrar">
                <Trash size={20} />
              </button>
            ) : (
              <span class="icon-btn-espacio" />
            )}
          </div>

          <div class={`monto-grande num ${tipo} ${monto ? '' : 'sin-monto'}`}>
            <span class="monto-signo">$</span>
            {mostrarTipeado(monto)}
          </div>

          <div class="cat-grilla">
            {cats.map((c) => (
              <button key={c.id} class={`cat-op ${c.id === catId ? 'activa' : ''}`} style={{ '--c': c.color }} onClick={() => setCatId(c.id)}>
                <IconoCat cat={c} tam={44} />
                <span>{c.nombre}</span>
              </button>
            ))}
          </div>

          <div class="fila-extra">
            <button class="chip" onClick={() => setEligiendoFecha(true)}>
              <Calendar size={16} />
              {etiquetaCorta(fecha)}
            </button>
            <input
              class="nota"
              type="text"
              placeholder="Nota (opcional)"
              value={nota}
              maxLength={120}
              enterKeyHint="done"
              onInput={(e) => setNota(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </div>

          <div class="teclado">
            {TECLAS.map((k) => (
              <button key={k} class="tecla" onClick={() => tecla(k)} aria-label={k === 'borrar' ? 'Borrar dígito' : k}>
                {k === 'borrar' ? <Delete size={22} /> : k}
              </button>
            ))}
          </div>

          <button class={`btn-guardar ${tipo}`} disabled={!valido} onClick={() => guardar(cerrar)}>
            <Check size={20} strokeWidth={2.4} />
            {mov ? 'Guardar cambios' : 'Guardar'}
          </button>

          {eligiendoFecha && (
            <SelectorFecha
              valor={fecha}
              onElegir={(f) => {
                setFecha(f);
                setEligiendoFecha(false);
              }}
              onCerrar={() => setEligiendoFecha(false)}
            />
          )}

          {confirmar && mov && (
            <Dialogo
              titulo="¿Borrar este movimiento?"
              confirmar="Borrar"
              peligro
              onCerrar={() => setConfirmar(false)}
              onConfirmar={async () => {
                const ok = await borrarMovimiento(mov.id);
                setConfirmar(false);
                if (ok) {
                  avisar('Movimiento borrado');
                  cerrar();
                }
              }}
            >
              Esta acción no se puede deshacer.
            </Dialogo>
          )}
        </>
      )}
    </Hoja>
  );
}
