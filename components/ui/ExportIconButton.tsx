import React from 'react';
import { Loading } from './Loading';

export interface ExportButtonProps {
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
    loading?: boolean;
    disabled?: boolean;
    /** Quantidade de registros, no badge ao lado do ícone. Zero ou vazio: sem badge. */
    count?: number;
    className?: string;
    title?: string;
    /** Tamanho menor (32 px em vez de 36) — para cards e linhas compactas. */
    iconOnly?: boolean;
}

interface ExportIconButtonProps extends ExportButtonProps {
    title: string;
    icon: React.ReactNode;
    /** Cores do círculo. */
    tone: string;
    /** Cores do badge. */
    badgeTone: string;
}

/**
 * Base dos botões de exportação e envio: círculo com o ícone e a quantidade em um badge.
 * Nas telas use `PDFButton`, `ExcelButton` ou `WhatsAppButton`, que definem ícone e cor.
 */
export const ExportIconButton: React.FC<ExportIconButtonProps> = ({
    onClick,
    loading = false,
    disabled = false,
    count = 0,
    className = '',
    title,
    iconOnly = false,
    icon,
    tone,
    badgeTone,
}) => {
    const hasCount = count > 0;
    const name = hasCount ? `${title} (${count})` : title;
    const size = iconOnly ? 'w-8 h-8' : 'w-9 h-9';
    // A margem reserva o espaço do badge, que cresce para a direita sem cobrir o ícone.
    const badgeRoom = !hasCount ? '' : count > 99 ? 'mr-5' : 'mr-3';
    const cursor = loading ? 'disabled:cursor-wait' : 'disabled:cursor-not-allowed';

    return (
        <button
            type="button"
            onClick={onClick}
            disabled={loading || disabled}
            className={`relative flex items-center justify-center rounded-full border active:scale-95 transition-all shadow-sm disabled:opacity-50 shrink-0 text-[20px] ${tone} ${size} ${badgeRoom} ${cursor} ${className}`}
            title={name}
            aria-label={name}
        >
            {loading ? <Loading size="xs" /> : icon}
            {hasCount && (
                <span aria-hidden="true" className={`absolute -top-1.5 left-6 min-w-5 h-5 px-1 rounded-full text-caption font-bold tabular-nums flex items-center justify-center ${badgeTone}`}>
                    {count > 999 ? '999+' : count}
                </span>
            )}
        </button>
    );
};
