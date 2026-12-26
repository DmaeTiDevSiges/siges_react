/** Preferências do aparelho, não da sessão: sobrevivem ao logout e à atualização do app. */
const DEVICE_KEYS = ['app_theme', 'app_ui_version', 'app_ui_notice'];

/** Limpa o localStorage mantendo as preferências do aparelho e as chaves aceitas por `alsoKeep`. */
export const clearLocalStorageKeepingDevicePrefs = (alsoKeep: (key: string) => boolean = () => false): void => {
    const kept = Object.keys(localStorage)
        .filter(key => DEVICE_KEYS.includes(key) || alsoKeep(key))
        .map(key => [key, localStorage.getItem(key)] as const);
    localStorage.clear();
    kept.forEach(([key, value]) => {
        if (value !== null) localStorage.setItem(key, value);
    });
};
