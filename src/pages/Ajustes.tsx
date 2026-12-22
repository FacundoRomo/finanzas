import { useRef, useState } from 'preact/hooks';
import { ChevronRight, Download, FileSpreadsheet, FileUp, RefreshCw, Shapes, Smartphone, Upload } from 'lucide-preact';
import { avisar, cambiarTema, importarDatos, useEstado } from '../store';
import { abrirInstalacion, aplicarActualizacion, puedeMostrarInstalacion, usePWA } from '../pwa';
import { exportarJSON, leerBackup } from '../backup';
import { exportarExcel } from '../excel';
import { leerArchivoPlanilla, type ArchivoPlanilla } from '../importarExcel';
import { Dialogo, Segmentado } from '../ui';
import { Categorias } from './Categorias';
import { ImportarExcel } from './ImportarExcel';
import type { Categoria, Movimiento, Tema } from '../types';

export function Ajustes() {
  const { tema, categorias, movimientos } = useEstado();
  const pwa = usePWA();
  const [verCategorias, setVerCategorias] = useState(false);
  const [aImportar, setAImportar] = useState<{ categorias: Categoria[]; movimientos: Movimiento[] } | null>(null);
  const [excelAImportar, setExcelAImportar] = useState<ArchivoPlanilla | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const archivoExcel = useRef<HTMLInputElement>(null);
  const mostrarInstalar = puedeMostrarInstalacion(pwa);
  const mostrarSeccionApp = pwa.actualizacionDisponible || mostrarInstalar;

  const elegirArchivo = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      setAImportar(leerBackup(await f.text()));
    } catch (err) {
      avisar((err as Error).message);
    }
  };

  const elegirExcel = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      setExcelAImportar(await leerArchivoPlanilla(f.name, await f.arrayBuffer()));
    } catch (err) {
      avisar((err as Error).message);
    }
  };

  return (
    <div class="pagina">
      <header class="top">
        <h1 class="titulo">Ajustes</h1>
      </header>

      <section class="grupo">
        <h2>Apariencia</h2>
        <Segmentado<Tema>
          valor={tema}
          onCambio={cambiarTema}
          opciones={[
            { valor: 'auto', texto: 'Automático' },
            { valor: 'claro', texto: 'Claro' },
            { valor: 'oscuro', texto: 'Oscuro' },
          ]}
        />
      </section>

      {mostrarSeccionApp && (
        <section class="grupo">
          <h2>Aplicación</h2>
          <div class="tarjeta">
            {pwa.actualizacionDisponible && (
              <button class="fila" onClick={aplicarActualizacion}>
                <RefreshCw size={20} />
                <span>Actualizar versión<small>Hay una mejora lista para aplicar</small></span>
              </button>
            )}
            {mostrarInstalar && (
              <button class="fila" onClick={() => void abrirInstalacion()}>
                <Smartphone size={20} />
                <span>
                  Instalar aplicación
                  <small>{pwa.puedeInstalar ? 'Agregala a tu pantalla de inicio' : 'Ver cómo agregarla a tu pantalla de inicio'}</small>
                </span>
              </button>
            )}
          </div>
        </section>
      )}

      <section class="grupo">
        <h2>Categorías</h2>
        <div class="tarjeta">
          <button class="fila" onClick={() => setVerCategorias(true)}>
            <Shapes size={20} />
            <span>Administrar categorías</span>
            <ChevronRight size={18} class="fila-flecha" />
          </button>
        </div>
      </section>

      <section class="grupo">
        <h2>Datos</h2>
        <div class="tarjeta">
          <button class="fila" onClick={() => { exportarJSON(categorias, movimientos); avisar('Backup exportado'); }}>
            <Download size={20} />
            <span>Exportar backup<small>Archivo .json con todos tus datos</small></span>
          </button>
          <button class="fila" onClick={() => archivo.current?.click()}>
            <Upload size={20} />
            <span>Importar backup<small>Reemplaza los datos actuales</small></span>
          </button>
          <button class="fila" onClick={() => { exportarExcel(categorias, movimientos); avisar('Excel exportado'); }} disabled={!movimientos.length}>
            <FileSpreadsheet size={20} />
            <span>Exportar a Excel<small>Archivo .xlsx con movimientos y resúmenes</small></span>
          </button>
          <button class="fila" onClick={() => archivoExcel.current?.click()}>
            <FileUp size={20} />
            <span>Importar desde Excel<small>Archivo .xlsx o .csv de otra app</small></span>
          </button>
        </div>
        <input ref={archivo} type="file" accept=".json,application/json" hidden onChange={elegirArchivo} />
        <input
          ref={archivoExcel}
          type="file"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          hidden
          onChange={elegirExcel}
        />
      </section>

      <p class="pie">
        Tus datos se guardan solo en este dispositivo y nunca salen de él.
        <br />
        Hacé un backup de vez en cuando.
        <br />
        <span class="pie-version">
          Finanzas 1.0 · {movimientos.length === 1 ? '1 movimiento' : `${movimientos.length} movimientos`}{pwa.instalada ? ' · Instalada' : ''}
        </span>
      </p>

      {verCategorias && <Categorias onCerrar={() => setVerCategorias(false)} />}
      {excelAImportar && <ImportarExcel archivo={excelAImportar} onCerrar={() => setExcelAImportar(null)} />}
      {aImportar && (
        <Dialogo
          titulo="¿Reemplazar todos los datos?"
          confirmar="Importar"
          peligro
          onCerrar={() => setAImportar(null)}
          onConfirmar={async () => {
            const ok = await importarDatos(aImportar.categorias, aImportar.movimientos);
            setAImportar(null);
            if (ok) avisar('Backup importado');
          }}
        >
          El backup tiene {aImportar.movimientos.length} movimientos y {aImportar.categorias.length} categorías. Lo que tenés ahora se va a borrar.
        </Dialogo>
      )}
    </div>
  );
}
