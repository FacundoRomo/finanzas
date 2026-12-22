import { useMemo, useState } from 'preact/hooks';
import { Check, FileSpreadsheet } from 'lucide-preact';
import { avisar, importarMovimientos, useEstado } from '../store';
import {
  cantidadColumnas,
  construirImportacion,
  detectarMapeo,
  elegirHojaInicial,
  type ArchivoPlanilla,
  type MapeoColumnas,
  type ModoImportacion,
} from '../importarExcel';
import { etiquetaCorta, formatConSigno } from '../format';
import { Pantalla, Segmentado } from '../ui';
import type { Tipo } from '../types';

function colLetra(i: number): string {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function ImportarExcel({ archivo, onCerrar }: { archivo: ArchivoPlanilla; onCerrar: () => void }) {
  const { categorias, movimientos } = useEstado();
  const [hojaIdx, setHojaIdx] = useState(() => elegirHojaInicial(archivo.hojas));
  const hoja = archivo.hojas[hojaIdx] ?? archivo.hojas[0];
  const [mapeo, setMapeo] = useState<MapeoColumnas>(() => detectarMapeo(hoja.filas, hoja.date1904));
  const [modo, setModo] = useState<ModoImportacion>('sumar');
  const [importando, setImportando] = useState(false);

  const numCols = useMemo(() => cantidadColumnas(hoja.filas), [hoja]);

  const opcionesCol = useMemo(() => {
    const filaHeader = mapeo.filaEncabezado >= 0 ? hoja.filas[mapeo.filaEncabezado] : undefined;
    const primeraDatos = hoja.filas[Math.max(0, mapeo.filaEncabezado + 1)];
    return Array.from({ length: numCols }, (_, i) => {
      const ref = filaHeader?.[i]?.valor ?? primeraDatos?.[i]?.valor;
      const texto = ref !== null && ref !== undefined ? String(ref).trim().slice(0, 26) : '';
      return {
        valor: i,
        etiqueta: texto ? `Columna ${colLetra(i)}: ${texto}` : `Columna ${colLetra(i)}`,
      };
    });
  }, [hoja, mapeo.filaEncabezado, numCols]);

  const resultado = useMemo(
    () => construirImportacion(hoja.filas, mapeo, categorias, hoja.date1904),
    [hoja, mapeo, categorias],
  );

  const cambiarHoja = (idx: number) => {
    setHojaIdx(idx);
    const nueva = archivo.hojas[idx];
    if (nueva) setMapeo(detectarMapeo(nueva.filas, nueva.date1904));
  };

  const cambiarEncabezado = (tiene: boolean) => {
    if (!tiene) {
      setMapeo((m) => ({ ...m, filaEncabezado: -1 }));
      return;
    }
    const detectada = detectarMapeo(hoja.filas, hoja.date1904).filaEncabezado;
    setMapeo((m) => ({ ...m, filaEncabezado: detectada >= 0 ? detectada : 0 }));
  };

  const setCampo = <K extends keyof MapeoColumnas>(clave: K, valor: MapeoColumnas[K]) => {
    setMapeo((m) => ({ ...m, [clave]: valor }));
  };

  const confirmar = async (cerrar: () => void) => {
    if (!resultado.movimientos.length || importando) return;
    setImportando(true);
    const ok = await importarMovimientos(resultado.nuevasCategorias, resultado.movimientos, modo);
    setImportando(false);
    if (ok) {
      const n = resultado.movimientos.length;
      const textoMov = n === 1 ? '1 movimiento importado' : `${n} movimientos importados`;
      const textoCat = resultado.nuevasCategorias.length > 0
        ? ` · ${resultado.nuevasCategorias.length} ${resultado.nuevasCategorias.length === 1 ? 'categoría nueva' : 'categorías nuevas'}`
        : '';
      avisar(`${textoMov}${textoCat}`);
      cerrar();
    }
  };

  const cantidad = resultado.movimientos.length;
  const cantNuevas = resultado.nuevasCategorias.length;
  const avisaReemplazo = modo === 'reemplazar' && movimientos.length > 0;

  return (
    <Pantalla titulo="Importar Excel" onCerrar={onCerrar}>
      {(cerrar) => (
        <div class="pagina imp-pagina">
          <section class="grupo">
            <div class="imp-archivo">
              <FileSpreadsheet size={20} />
              <span>{archivo.nombreArchivo}</span>
            </div>
            {archivo.hojas.length > 1 && (
              <label class="imp-fila-campo imp-hoja">
                <span>Hoja</span>
                <select
                  class="campo-select"
                  value={hojaIdx}
                  onChange={(e) => cambiarHoja(Number(e.currentTarget.value))}
                >
                  {archivo.hojas.map((h, i) => (
                    <option key={`${h.nombre}-${i}`} value={i}>{h.nombre}</option>
                  ))}
                </select>
              </label>
            )}
          </section>

          <section class="grupo">
            <h2>Vista previa</h2>
            <div class="imp-resumen">
              <strong>
                {cantidad === 1 ? '1 movimiento listo' : `${cantidad} movimientos listos`}
              </strong>
              <div class="imp-chips">
                {cantNuevas > 0 && (
                  <span class="imp-chip">
                    + {cantNuevas} {cantNuevas === 1 ? 'categoría nueva' : 'categorías nuevas'}
                  </span>
                )}
                {resultado.omitidas > 0 && (
                  <span class="imp-chip muted">
                    {resultado.omitidas} {resultado.omitidas === 1 ? 'fila omitida' : 'filas omitidas'}
                  </span>
                )}
              </div>
            </div>

            {resultado.muestra.length > 0 ? (
              <ul class="tarjeta imp-muestra">
                {resultado.muestra.map((m, i) => (
                  <li key={i} class="mov">
                    <span class="mov-texto">
                      <span class="mov-cat">{m.categoria}</span>
                      <span class="mov-nota">
                        {etiquetaCorta(m.fecha)}{m.nota ? ` · ${m.nota}` : ''}
                      </span>
                    </span>
                    <span class={`mov-monto num ${m.tipo}`}>{formatConSigno(m.monto, m.tipo)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p class="imp-vacio">
                No se encontraron movimientos con estas columnas. Ajustá <strong>Fecha</strong> y <strong>Monto</strong> abajo.
              </p>
            )}
          </section>

          <section class="grupo">
            <h2>Columnas</h2>
            <div class="tarjeta imp-campos">
              <label class="imp-check">
                <input
                  type="checkbox"
                  checked={mapeo.filaEncabezado >= 0}
                  onChange={(e) => cambiarEncabezado(e.currentTarget.checked)}
                />
                <span>Primera fila con encabezados</span>
              </label>

              <label class="imp-fila-campo">
                <span>Fecha</span>
                <select
                  class="campo-select"
                  value={mapeo.colFecha}
                  onChange={(e) => setCampo('colFecha', Number(e.currentTarget.value))}
                >
                  <option value={-1}>Elegir columna…</option>
                  {opcionesCol.map((o) => (
                    <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                  ))}
                </select>
              </label>

              <div class="imp-seg">
                <Segmentado<'unico' | 'separado'>
                  valor={mapeo.modoMonto}
                  onCambio={(v) => setCampo('modoMonto', v)}
                  opciones={[
                    { valor: 'unico', texto: 'Una columna' },
                    { valor: 'separado', texto: 'Ingreso / Egreso' },
                  ]}
                />
              </div>

              {mapeo.modoMonto === 'unico' ? (
                <>
                  <label class="imp-fila-campo">
                    <span>Monto</span>
                    <select
                      class="campo-select"
                      value={mapeo.colMonto}
                      onChange={(e) => setCampo('colMonto', Number(e.currentTarget.value))}
                    >
                      <option value={-1}>Elegir columna…</option>
                      {opcionesCol.map((o) => (
                        <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                      ))}
                    </select>
                  </label>

                  <label class="imp-fila-campo">
                    <span>Tipo</span>
                    <select
                      class="campo-select"
                      value={mapeo.colTipo}
                      onChange={(e) => setCampo('colTipo', Number(e.currentTarget.value))}
                    >
                      <option value={-1}>Según signo (+/−)</option>
                      {opcionesCol.map((o) => (
                        <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                      ))}
                    </select>
                  </label>

                  {mapeo.colTipo === -1 && (
                    <div class="imp-seg">
                      <span class="imp-sub">Montos sin signo:</span>
                      <Segmentado<Tipo>
                        valor={mapeo.tipoPorDefecto}
                        onCambio={(v) => setCampo('tipoPorDefecto', v)}
                        opciones={[
                          { valor: 'egreso', texto: 'Egreso' },
                          { valor: 'ingreso', texto: 'Ingreso' },
                        ]}
                      />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <label class="imp-fila-campo">
                    <span>Ingresos</span>
                    <select
                      class="campo-select"
                      value={mapeo.colIngreso}
                      onChange={(e) => setCampo('colIngreso', Number(e.currentTarget.value))}
                    >
                      <option value={-1}>Ninguna</option>
                      {opcionesCol.map((o) => (
                        <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                      ))}
                    </select>
                  </label>

                  <label class="imp-fila-campo">
                    <span>Egresos</span>
                    <select
                      class="campo-select"
                      value={mapeo.colEgreso}
                      onChange={(e) => setCampo('colEgreso', Number(e.currentTarget.value))}
                    >
                      <option value={-1}>Ninguna</option>
                      {opcionesCol.map((o) => (
                        <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                      ))}
                    </select>
                  </label>
                </>
              )}

              <label class="imp-fila-campo">
                <span>Categoría</span>
                <select
                  class="campo-select"
                  value={mapeo.colCategoria}
                  onChange={(e) => setCampo('colCategoria', Number(e.currentTarget.value))}
                >
                  <option value={-1}>Usar «Otros»</option>
                  {opcionesCol.map((o) => (
                    <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                  ))}
                </select>
              </label>

              <label class="imp-fila-campo">
                <span>Nota</span>
                <select
                  class="campo-select"
                  value={mapeo.colNota}
                  onChange={(e) => setCampo('colNota', Number(e.currentTarget.value))}
                >
                  <option value={-1}>Ninguna</option>
                  {opcionesCol.map((o) => (
                    <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          <section class="grupo">
            <h2>Qué hacer con los datos actuales</h2>
            <Segmentado<ModoImportacion>
              valor={modo}
              onCambio={setModo}
              opciones={[
                { valor: 'sumar', texto: 'Sumar a los actuales' },
                { valor: 'reemplazar', texto: 'Reemplazar todo' },
              ]}
            />
            {avisaReemplazo && (
              <p class="imp-alerta">
                Se van a borrar los {movimientos.length === 1 ? '1 movimiento actual' : `${movimientos.length} movimientos actuales`}.
              </p>
            )}
          </section>

          <button
            class={`btn-guardar ${avisaReemplazo ? 'egreso' : ''}`}
            disabled={cantidad === 0 || importando}
            onClick={() => void confirmar(cerrar)}
          >
            <Check size={20} strokeWidth={2.4} />
            {`Importar ${cantidad === 1 ? '1 movimiento' : `${cantidad} movimientos`}`}
          </button>
        </div>
      )}
    </Pantalla>
  );
}
