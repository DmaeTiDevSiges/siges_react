import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export interface FilterTooltipOption {
    value: string;
    label: string;
}

const MAX_ITEMS = 12;
const WIDTH = 280;
const MARGIN = 8;

/**
 * Nomes das opções selecionadas; um valor em texto que não é id já é o próprio rótulo.
 * Com todas as opções selecionadas devolve [] (listar tudo não informa nada), exceto
 * quando há uma opção só: aí o nome dela é a informação.
 */
export const getSelectedLabels = (value: string | string[], options: FilterTooltipOption[]): string[] => {
    const labels = new Map(options.map(option => [option.value, option.label]));
    if (!Array.isArray(value)) return value && value.toLowerCase() !== 'todos' ? [labels.get(value) ?? value] : [];
    const selected = new Set(value.map(String));
    if (options.length > 1 && options.every(option => selected.has(option.value))) return [];
    return value.map(String).flatMap(id => labels.get(id) ?? []);
};

/**
 * Balão com as opções selecionadas de um filtro, ao passar o mouse (no toque não aparece).
 * `options` pode ser função: só é chamada quando o mouse entra.
 */
export const useFilterSelectionTooltip = (
    value: string | string[],
    options: FilterTooltipOption[] | (() => FilterTooltipOption[]) = [],
) => {
    const [tooltip, setTooltip] = useState<{ labels: string[]; total: number; left: number; top: number } | null>(null);
    const hide = useCallback(() => setTooltip(null), []);
    const isOpen = tooltip !== null;

    // Rolar a barra de filtros ou a tela tira o filtro de baixo do balão.
    useEffect(() => {
        if (!isOpen) return;
        window.addEventListener('scroll', hide, true);
        return () => window.removeEventListener('scroll', hide, true);
    }, [isOpen, hide]);

    // Mudou a seleção (ex.: "limpar" com o mouse em cima): o conteúdo do balão ficou velho.
    const valueKey = Array.isArray(value) ? value.join('|') : value;
    useEffect(hide, [valueKey, hide]);

    const show = (event: React.PointerEvent<HTMLElement>) => {
        if (event.pointerType === 'touch') return;
        const labels = getSelectedLabels(value, typeof options === 'function' ? options() : options);
        if (labels.length === 0) return;
        const rect = event.currentTarget.getBoundingClientRect();
        setTooltip({
            labels,
            total: Array.isArray(value) ? value.length : 1,
            left: Math.max(MARGIN, Math.min(rect.left, window.innerWidth - WIDTH - MARGIN)),
            top: rect.bottom + 6,
        });
    };

    const shown = tooltip?.labels.slice(0, MAX_ITEMS) ?? [];
    const remaining = (tooltip?.total ?? 0) - shown.length;

    return {
        tooltipProps: { onPointerEnter: show, onPointerLeave: hide, onPointerDown: hide },
        tooltip: tooltip && createPortal(
            <div
                role="tooltip"
                className="pointer-events-none fixed rounded-xl border border-slate-200 bg-white p-3 text-left shadow-xl dark:border-slate-700 dark:bg-slate-900"
                style={{ left: tooltip.left, top: tooltip.top, width: 'max-content', maxWidth: WIDTH, zIndex: 10001 }}
            >
                <ul className="flex flex-col gap-1 text-xs font-medium text-slate-700 dark:text-slate-200">
                    {shown.map((item, index) => <li key={index} className="break-words">{item}</li>)}
                </ul>
                {remaining > 0 && <p className="mt-1.5 text-xs font-bold text-primary">e mais {remaining}</p>}
            </div>,
            document.body,
        ),
    };
};
