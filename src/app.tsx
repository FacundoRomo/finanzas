import { useEffect, useRef, useState } from 'preact/hooks';
import { ChartPie, House, Plus, Settings, X } from 'lucide-preact';
import { useEstado } from './store';
import { aplicarActualizacion, descartarActualizacion, usePWA } from './pwa';
import { fechaSugerida, mesActual } from './format';
import { Inicio } from './pages/Inicio';
import { Estadisticas } from './pages/Estadisticas';
import { Ajustes } from './pages/Ajustes';
import { HojaMovimiento } from './pages/HojaMovimiento';
import { Buscar } from './pages/Buscar';
import type { Mes, Movimiento, Tema } from './types';

type Tab = 'inicio' | 'stats' | 'ajustes';

function useTema(tema: Tema) {
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const aplicar = () => {
      const oscuro = tema === 'oscuro' || (tema === 'auto' && mq.matches);
      document.documentElement.dataset.theme = oscuro ? 'dark' : 'light';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', oscuro ? '#0b0b0c' : '#f6f6f4');
    };
    aplicar();
    mq.addEventListener('change', aplicar);
    return () => mq.removeEventListener('change', aplicar);
  }, [tema]);
}

export function App() {
  const e = useEstado();
  const pwa = usePWA();
  const [tab, setTab] = useState<Tab>('inicio');
  const [mes, setMes] = useState<Mes>(mesActual);
  const [hoja, setHoja] = useState<{ mov?: Movimiento } | null>(null);
  const [buscando, setBuscando] = useState(false);
  const shortcutProcesado = useRef(false);
  useTema(e.tema);

  useEffect(() => {
    if (!e.cargado || shortcutProcesado.current) return;
    shortcutProcesado.current = true;
    const url = new URL(location.href);
    if (url.searchParams.get('nuevo') === '1') {
      setTab('inicio');
      setHoja({});
      url.searchParams.delete('nuevo');
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }, [e.cargado]);

  if (e.error) return <div class="error-inicial">{e.error}</div>;
  if (!e.cargado) return <div class="cargando" />;

  const editar = (mov: Movimiento) => setHoja({ mov });

  return (
    <div class="app">
      {pwa.actualizacionDisponible && !pwa.bannerOculto && (
        <div class="banner-act" role="status">
          <span>Hay una nueva versión</span>
          <button class="banner-act-btn" onClick={aplicarActualizacion}>Actualizar</button>
          <button class="banner-act-cerrar" onClick={descartarActualizacion} aria-label="Cerrar aviso">
            <X size={16} />
          </button>
        </div>
      )}

      <main class="contenido">
        {tab === 'inicio' && <Inicio mes={mes} setMes={setMes} onEditar={editar} onBuscar={() => setBuscando(true)} />}
        {tab === 'stats' && <Estadisticas mes={mes} setMes={setMes} />}
        {tab === 'ajustes' && <Ajustes />}
      </main>

      {tab === 'inicio' && (
        <button class="fab" onClick={() => setHoja({})} aria-label="Nuevo movimiento">
          <Plus size={28} strokeWidth={2.2} />
        </button>
      )}

      <nav class="nav">
        {([
          ['inicio', House, 'Inicio'],
          ['stats', ChartPie, 'Estadísticas'],
          ['ajustes', Settings, 'Ajustes'],
        ] as const).map(([id, Icono, texto]) => (
          <button key={id} class={tab === id ? 'activo' : ''} onClick={() => setTab(id)}>
            <Icono size={22} strokeWidth={tab === id ? 2.2 : 1.8} />
            <span>{texto}</span>
          </button>
        ))}
      </nav>

      {buscando && <Buscar onCerrar={() => setBuscando(false)} onEditar={editar} />}
      {hoja && <HojaMovimiento mov={hoja.mov} fechaInicial={fechaSugerida(mes)} onCerrar={() => setHoja(null)} />}
      {e.aviso && (
        <div class="aviso" key={e.aviso.id} role="status">
          {e.aviso.texto}
        </div>
      )}
    </div>
  );
}
