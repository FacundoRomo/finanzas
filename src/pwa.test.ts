import { describe, expect, it, vi } from 'vitest';

vi.mock('virtual:pwa-register', () => ({
  registerSW: vi.fn(() => vi.fn()),
}));

import { detectarEntornoPWA, puedeMostrarInstalacion } from './pwa';

describe('detectarEntornoPWA', () => {
  it('detecta iPhone Safari como iOS y móvil', () => {
    const res = detectarEntornoPWA(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      'iPhone',
      5,
      true,
    );
    expect(res).toEqual({ esIOS: true, esMovil: true });
  });

  it('detecta iPadOS con MacIntel y maxTouchPoints > 1 como iOS y móvil', () => {
    const res = detectarEntornoPWA(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      'MacIntel',
      5,
      true,
    );
    expect(res).toEqual({ esIOS: true, esMovil: true });
  });

  it('detecta Android Chrome como no-iOS y móvil', () => {
    const res = detectarEntornoPWA(
      'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
      'Linux armv81',
      5,
      true,
    );
    expect(res).toEqual({ esIOS: false, esMovil: true });
  });

  it('detecta desktop con mouse como no-iOS y no-móvil', () => {
    const res = detectarEntornoPWA(
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      'Linux x86_64',
      0,
      false,
    );
    expect(res).toEqual({ esIOS: false, esMovil: false });
  });

  it('detecta dispositivo táctil (pointer: coarse) como móvil aunque el UA parezca desktop', () => {
    const res = detectarEntornoPWA(
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      'Linux x86_64',
      0,
      true,
    );
    expect(res).toEqual({ esIOS: false, esMovil: true });
  });
});

describe('puedeMostrarInstalacion', () => {
  it('oculta la instalación si la app ya está instalada', () => {
    expect(puedeMostrarInstalacion({ instalada: true, puedeInstalar: true, esMovil: true })).toBe(false);
    expect(puedeMostrarInstalacion({ instalada: true, puedeInstalar: false, esMovil: true })).toBe(false);
  });

  it('muestra la instalación cuando puedeInstalar o esMovil y no está instalada', () => {
    expect(puedeMostrarInstalacion({ instalada: false, puedeInstalar: true, esMovil: false })).toBe(true);
    expect(puedeMostrarInstalacion({ instalada: false, puedeInstalar: false, esMovil: true })).toBe(true);
    expect(puedeMostrarInstalacion({ instalada: false, puedeInstalar: true, esMovil: true })).toBe(true);
  });

  it('oculta la instalación en desktop cuando el navegador no ofreció beforeinstallprompt', () => {
    expect(puedeMostrarInstalacion({ instalada: false, puedeInstalar: false, esMovil: false })).toBe(false);
  });
});
