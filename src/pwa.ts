// Estado reactivo y ciclo de vida de la PWA (instalación y actualizaciones).
import { useEffect, useState } from 'preact/hooks';
import { registerSW } from 'virtual:pwa-register';
import { avisar } from './store';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export interface EstadoPWA {
  instalada: boolean;
  puedeInstalar: boolean;
  esIOS: boolean;
  esMovil: boolean;
  instalacionOculta: boolean;
  guiaInstalacionAbierta: boolean;
  actualizacionDisponible: boolean;
  bannerOculto: boolean;
}

const INTERVALO_CHEQUEO_MS = 30 * 60 * 1000;
const CLAVE_INSTALAR_OCULTO = 'finanzas.instalarOculto';

function leerInstalarOculto(): boolean {
  try {
    return localStorage.getItem(CLAVE_INSTALAR_OCULTO) === '1';
  } catch {
    return false;
  }
}

function guardarInstalarOculto(oculta: boolean): void {
  try {
    if (oculta) localStorage.setItem(CLAVE_INSTALAR_OCULTO, '1');
    else localStorage.removeItem(CLAVE_INSTALAR_OCULTO);
  } catch {}
}

function detectarInstalada(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneIOS = Boolean((navigator as { standalone?: boolean }).standalone);
  return window.matchMedia('(display-mode: standalone)').matches || standaloneIOS;
}

export function detectarEntornoPWA(ua: string, platform: string, maxTouchPoints: number, coarsePointer: boolean): { esIOS: boolean; esMovil: boolean } {
  const esIOS = /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const esMovil = esIOS || /Android|webOS|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua) || coarsePointer;
  return { esIOS, esMovil };
}

export function puedeMostrarInstalacion(s: Pick<EstadoPWA, 'instalada' | 'puedeInstalar' | 'esMovil'>): boolean {
  return !s.instalada && (s.puedeInstalar || s.esMovil);
}

function entornoActual(): { esIOS: boolean; esMovil: boolean } {
  if (typeof navigator === 'undefined') return { esIOS: false, esMovil: false };
  const coarsePointer = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  return detectarEntornoPWA(navigator.userAgent, navigator.platform, navigator.maxTouchPoints ?? 0, coarsePointer);
}

const entornoInicial = entornoActual();

let estado: EstadoPWA = {
  instalada: detectarInstalada(),
  puedeInstalar: false,
  esIOS: entornoInicial.esIOS,
  esMovil: entornoInicial.esMovil,
  instalacionOculta: leerInstalarOculto(),
  guiaInstalacionAbierta: false,
  actualizacionDisponible: false,
  bannerOculto: false,
};

let iniciado = false;
let eventoInstalar: BeforeInstallPromptEvent | null = null;
let updateSW: ((reloadPage?: boolean) => Promise<void>) | null = null;

const subs = new Set<() => void>();
function actualizar(parcial: Partial<EstadoPWA>) {
  estado = { ...estado, ...parcial };
  subs.forEach((f) => f());
}

export function usePWA(): EstadoPWA {
  const [snap, setSnap] = useState(estado);
  useEffect(() => {
    const f = () => setSnap(estado);
    subs.add(f);
    f();
    return () => void subs.delete(f);
  }, []);
  return snap;
}

export function iniciarPWA() {
  if (iniciado || typeof window === 'undefined') return;
  iniciado = true;

  const mq = window.matchMedia('(display-mode: standalone)');
  const onDisplayChange = () => {
    const instalada = detectarInstalada();
    actualizar({ instalada, puedeInstalar: instalada ? false : estado.puedeInstalar });
  };
  mq.addEventListener?.('change', onDisplayChange);

  const mqCoarse = window.matchMedia('(pointer: coarse)');
  const onCoarseChange = () => {
    actualizar(entornoActual());
  };
  mqCoarse.addEventListener?.('change', onCoarseChange);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    eventoInstalar = e as BeforeInstallPromptEvent;
    actualizar({ puedeInstalar: !detectarInstalada() });
  });

  window.addEventListener('appinstalled', () => {
    eventoInstalar = null;
    guardarInstalarOculto(false);
    actualizar({
      instalada: true,
      puedeInstalar: false,
      guiaInstalacionAbierta: false,
      instalacionOculta: false,
    });
    avisar('Aplicación instalada');
  });

  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      actualizar({ actualizacionDisponible: true, bannerOculto: false });
    },
    onOfflineReady() {
      avisar('Lista para usar sin conexión');
    },
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      let ultimoChequeo = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        const ahora = Date.now();
        if (ahora - ultimoChequeo < INTERVALO_CHEQUEO_MS) return;
        ultimoChequeo = ahora;
        reg.update().catch(() => {});
      });
    },
  });
}

export async function instalarApp(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!eventoInstalar) return 'unavailable';
  const ev = eventoInstalar;
  eventoInstalar = null;
  actualizar({ puedeInstalar: false });
  await ev.prompt();
  const { outcome } = await ev.userChoice;
  return outcome;
}

export async function abrirInstalacion(): Promise<void> {
  if (eventoInstalar) {
    await instalarApp();
    return;
  }
  actualizar({ guiaInstalacionAbierta: true });
}

export function cerrarGuiaInstalacion(): void {
  actualizar({ guiaInstalacionAbierta: false });
}

export function ocultarBannerInstalacion(): void {
  guardarInstalarOculto(true);
  actualizar({ instalacionOculta: true });
}

export async function aplicarActualizacion(): Promise<void> {
  if (!updateSW) return;
  actualizar({ actualizacionDisponible: false, bannerOculto: true });
  await updateSW(true);
}

export function descartarActualizacion(): void {
  actualizar({ bannerOculto: true });
}
