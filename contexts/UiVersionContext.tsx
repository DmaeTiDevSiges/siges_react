import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

/**
 * Estilo do app. Desde 26/12/2026 o Novo é o único: não há escolha no Perfil, aviso nem chave de build,
 * e a preferência antiga guardada no aparelho (`app_ui_version`) é ignorada.
 *
 * A classe `ui-v2`, que ativa os tokens do Novo em index.css, vem fixa no <html> de index.html,
 * então vale desde a primeira pintura, inclusive na tela de entrada.
 *
 * `isV2` é sempre true: existe só até os ramos do desenho antigo serem removidos das telas.
 * Código novo não deve consultá-lo.
 */

const HIDE_VALUES_KEY = 'app_hide_values';

interface UiVersionContextValue {
    isV2: boolean;
    /** "Ocultar valores" (ícone de olho) — ver HiddenValue. */
    hideValues: boolean;
    toggleHideValues: () => void;
}

/** Fora do provider (testes, telas isoladas) nunca quebra. */
const FALLBACK: UiVersionContextValue = { isV2: true, hideValues: false, toggleHideValues: () => {} };

const UiVersionContext = createContext<UiVersionContextValue>(FALLBACK);

const readHideValues = (): boolean => {
    try { return localStorage.getItem(HIDE_VALUES_KEY) === 'true'; } catch { return false; }
};

export const UiVersionProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [hideValues, setHideValues] = useState<boolean>(readHideValues);

    const toggleHideValues = useCallback(() => {
        setHideValues(prev => {
            const next = !prev;
            try { localStorage.setItem(HIDE_VALUES_KEY, String(next)); } catch { /* sem storage: só a sessão */ }
            return next;
        });
    }, []);

    const value = useMemo<UiVersionContextValue>(() => ({ isV2: true, hideValues, toggleHideValues }), [hideValues, toggleHideValues]);

    return <UiVersionContext.Provider value={value}>{children}</UiVersionContext.Provider>;
};

export const useUiVersion = (): UiVersionContextValue => useContext(UiVersionContext);
