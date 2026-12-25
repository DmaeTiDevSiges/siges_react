import { Capacitor } from '@capacitor/core';
import { CurrentPositionError, getCurrentPosition } from './currentPositionService';

/** Navegador de celular/tablet. O app instalado tem a própria trava (LocationBlockedScreen). */
export const isMobileWeb = (): boolean => {
    if (Capacitor.isNativePlatform() || typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    if (/Android|iPhone|iPad|iPod/i.test(ua)) return true;
    // iPad se apresenta como Mac; só a tela de toque o diferencia.
    return /Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
};

/** Início com data manual pode ser lançado depois, longe do local: não exige localização. */
export const requiresLocationToStartVisit = (startedAt?: string): boolean => !startedAt && isMobileWeb();

/** Lança CurrentPositionError quando o aparelho não entrega a posição. */
export async function ensureLocationToStartVisit(): Promise<void> {
    try {
        await getCurrentPosition({ enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 });
    } catch (err) {
        if (err instanceof CurrentPositionError && ['permission_denied', 'unsupported', 'services_disabled'].includes(err.code)) throw err;
        // Dentro de prédio o GPS preciso costuma falhar: aceita a posição aproximada (rede).
        await getCurrentPosition({ enableHighAccuracy: false, timeout: 12_000, maximumAge: 5 * 60_000 });
    }
}
