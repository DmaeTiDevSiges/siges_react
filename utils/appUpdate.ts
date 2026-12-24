import { useSyncExternalStore } from 'react';

/**
 * Versão nova do app encontrada pelo UpdateNotifier, para outras partes da tela avisarem.
 * Quem consulta o banco e sabe atualizar (web, APK, Play Store) continua sendo só o UpdateNotifier.
 */

/** Versão em uso (null quando o build não a definiu, como nos testes). */
export const CURRENT_VERSION: string | null = typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : null;

let availableVersion: string | null = null;
const versionListeners = new Set<() => void>();
const promptListeners = new Set<() => void>();

/** Informa a versão nova disponível; null = app em dia. */
export const setAvailableUpdate = (version: string | null): void => {
    if (version === availableVersion) return;
    availableVersion = version;
    versionListeners.forEach(notify => notify());
};

const subscribe = (listener: () => void) => {
    versionListeners.add(listener);
    return () => { versionListeners.delete(listener); };
};

export const useAvailableUpdate = (): string | null => useSyncExternalStore(subscribe, () => availableVersion);

/** Pede ao UpdateNotifier que abra a janela de atualização. */
export const openUpdatePrompt = (): void => promptListeners.forEach(open => open());

export const onOpenUpdatePrompt = (open: () => void): (() => void) => {
    promptListeners.add(open);
    return () => { promptListeners.delete(open); };
};
