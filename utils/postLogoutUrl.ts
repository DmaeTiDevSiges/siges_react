import { Capacitor } from '@capacitor/core';

/**
 * Para onde ir depois de sair do sistema.
 * No navegador, a landing (/about.html), que é a página inicial do site.
 * No app Android/iOS e no desktop (Electron), a raiz, que mostra o login do próprio app.
 */
export function getPostLogoutUrl(): string {
    const isElectron = !!(window as unknown as { electronAPI?: { isElectron?: boolean } }).electronAPI?.isElectron;
    if (Capacitor.isNativePlatform() || isElectron) return '/';
    return '/about.html';
}
