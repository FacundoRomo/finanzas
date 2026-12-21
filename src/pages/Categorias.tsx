import { useState } from 'preact/hooks';
import { Check, ChevronRight, Plus, Trash } from 'lucide-preact';
import { avisar, borrarCategoria, guardarCategoria, useEstado } from '../store';
import { COLORES, ICONOS } from '../categorias';
import { uid } from '../format';
import { Dialogo, Hoja, IconoCat, Pantalla, Segmentado } from '../ui';
import type { Categoria, Tipo } from '../types';

export function Categorias({ onCerrar }: { onCerrar: () => void }) {
  const { categorias, movimientos } = useEstado();
  const [tipo, setTipo] = useState<Tipo>('egreso');
  const [editando, setEditando] = useState<Categoria | 'nueva' | null>(null);
  const lista = categorias.filter((c) => c.tipo === tipo);
  const usos = (id: string) => movimientos.reduce((n, m) => n + (m.categoriaId === id ? 1 : 0), 0);

  return (
    <Pantalla titulo="Categorías" onCerrar={onCerrar}>
      {() => (
        <div class="pagina">
          <Segmentado
            valor={tipo}
            onCambio={setTipo}
            opciones={[
              { valor: 'egreso', texto: 'Egresos' },
              { valor: 'ingreso', texto: 'Ingresos' },
            ]}
          />
          <ul class="tarjeta lista-cats">
            {lista.map((c) => {
              const n = usos(c.id);
              return (
                <li key={c.id}>
                  <button class="fila" onClick={() => setEditando(c)}>
                    <IconoCat cat={c} tam={36} />
                    <span>
                      {c.nombre}
                      <small>{n === 0 ? 'Sin movimientos' : n === 1 ? '1 movimiento' : `${n} movimientos`}</small>
                    </span>
                    <ChevronRight size={18} class="fila-flecha" />
                  </button>
                </li>
              );
            })}
          </ul>
          <button class="btn-secundario" onClick={() => setEditando('nueva')}>
            <Plus size={18} /> Nueva categoría
          </button>

          {editando && (
            <FormCategoria
              cat={editando === 'nueva' ? undefined : editando}
              tipo={tipo}
              usos={editando === 'nueva' ? 0 : usos(editando.id)}
              onCerrar={() => setEditando(null)}
            />
          )}
        </div>
      )}
    </Pantalla>
  );
}

function FormCategoria({ cat, tipo, usos, onCerrar }: { cat?: Categoria; tipo: Tipo; usos: number; onCerrar: () => void }) {
  const { categorias } = useEstado();
  const hermanas = categorias.filter((c) => c.tipo === (cat?.tipo ?? tipo) && c.id !== cat?.id);
  const [nombre, setNombre] = useState(cat?.nombre ?? '');
  const [color, setColor] = useState(cat?.color ?? COLORES[(hermanas.length * 3) % COLORES.length]);
  const [icono, setIcono] = useState(cat?.icono ?? 'otros');
  const [borrando, setBorrando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [destino, setDestino] = useState(hermanas.find((c) => c.icono === 'otros')?.id ?? hermanas[0]?.id ?? '');

  const nombreLimpio = nombre.trim();
  const repetido = hermanas.some((c) => c.nombre.toLowerCase() === nombreLimpio.toLowerCase());
  const valido = nombreLimpio.length > 0 && !repetido;
  const vista: Categoria = { id: cat?.id ?? '', tipo: cat?.tipo ?? tipo, nombre: nombreLimpio || 'Categoría', icono, color, orden: 0 };

  const guardar = async (cerrar: () => void) => {
    if (!valido || guardado) return;
    setGuardado(true);
    const orden = cat?.orden ?? Math.max(-1, ...hermanas.map((c) => c.orden)) + 1;
    const ok = await guardarCategoria({ ...vista, id: cat?.id ?? uid(), nombre: nombreLimpio, orden });
    if (ok) {
      avisar(cat ? 'Categoría actualizada' : 'Categoría creada');
      cerrar();
    } else {
      setGuardado(false);
    }
  };

  return (
    <Hoja onCerrar={onCerrar} clase="hoja-cat">
      {(cerrar) => (
        <>
          <div class="cat-vista">
            <IconoCat cat={vista} tam={56} />
            <input
              class="cat-nombre"
              type="text"
              placeholder="Nombre"
              value={nombre}
              maxLength={24}
              enterKeyHint="done"
              onInput={(e) => setNombre(e.currentTarget.value)}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </div>
          {!guardado && repetido && <p class="ayuda error">Ya existe una categoría con ese nombre.</p>}

          <h4 class="subtitulo">Color</h4>
          <div class="colores">
            {COLORES.map((c) => (
              <button key={c} class={`color ${c === color ? 'activo' : ''}`} style={{ '--c': c }} onClick={() => setColor(c)} aria-label={`Color ${c}`}>
                {c === color && <Check size={16} strokeWidth={3} />}
              </button>
            ))}
          </div>

          <h4 class="subtitulo">Ícono</h4>
          <div class="iconos">
            {Object.entries(ICONOS).map(([id, I]) => (
              <button key={id} class={`icono-op ${id === icono ? 'activo' : ''}`} style={{ '--c': color }} onClick={() => setIcono(id)} aria-label={id}>
                <I size={22} />
              </button>
            ))}
          </div>

          <div class="form-acciones">
            {cat && (
              <button
                class="icon-btn peligro grande"
                aria-label="Eliminar categoría"
                onClick={() => (hermanas.length === 0 ? avisar('Tiene que quedar al menos una categoría.') : setBorrando(true))}
              >
                <Trash size={20} />
              </button>
            )}
            <button class="btn-guardar" disabled={!valido} onClick={() => guardar(cerrar)}>
              <Check size={20} strokeWidth={2.4} /> {cat ? 'Guardar cambios' : 'Crear categoría'}
            </button>
          </div>

          {borrando && cat && (
            <Dialogo
              titulo={`¿Eliminar "${cat.nombre}"?`}
              confirmar={usos > 0 ? 'Mover y eliminar' : 'Eliminar'}
              peligro
              deshabilitado={usos > 0 && !destino}
              onCerrar={() => setBorrando(false)}
              onConfirmar={async () => {
                const ok = await borrarCategoria(cat.id, usos > 0 ? destino : undefined);
                setBorrando(false);
                if (ok) {
                  avisar('Categoría eliminada');
                  cerrar();
                }
              }}
            >
              {usos > 0 ? (
                <>
                  <p>Tiene {usos === 1 ? '1 movimiento' : `${usos} movimientos`}. ¿A qué categoría los pasamos?</p>
                  <div class="opciones-destino">
                    {hermanas.map((c) => (
                      <button key={c.id} class={`destino ${destino === c.id ? 'activo' : ''}`} onClick={() => setDestino(c.id)}>
                        <IconoCat cat={c} tam={28} />
                        {c.nombre}
                        {destino === c.id && <Check size={16} class="destino-check" />}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                'No tiene movimientos asociados.'
              )}
            </Dialogo>
          )}
        </>
      )}
    </Hoja>
  );
}
