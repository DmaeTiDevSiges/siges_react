import React from 'react';
import { useAnimatedNumber } from '../../hooks/useAnimatedNumber';

/** Contagem inteira sem separador, como os contadores dos painéis já mostram. */
export const formatCount = (n: number): string => String(Math.round(n));

interface AnimatedValueProps {
    value: number;
    /** Formata o número exibido (recebe valores intermediários durante a contagem). */
    format: (n: number) => string;
    /** Desligado: só o texto formatado, sem contagem nem realce. */
    animate?: boolean;
    /** Troca de contexto (ex.: competência): entra direto, sem animar. */
    resetKey?: unknown;
    className?: string;
}

/**
 * Valor de card que rola até o novo número e pisca um realce quando muda:
 * verde se subiu, âmbar se desceu. Sem mudança, nada se mexe.
 */
export const AnimatedValue: React.FC<AnimatedValueProps> = ({ value, format, animate = true, resetKey, className = '' }) => {
    const { display, direction, changeTick } = useAnimatedNumber(value, { enabled: animate, resetKey });
    const flash = animate && changeTick > 0 && direction
        ? (direction === 'up' ? 'animate-value-flash-up' : 'animate-value-flash-down')
        : '';
    return (
        <span
            key={changeTick}
            className={`tabular-nums rounded-sm -mx-0.5 px-0.5 ${flash} ${className}`}
        >
            {format(display)}
        </span>
    );
};

interface AnimatedCountProps {
    value: number;
    animate?: boolean;
    resetKey?: unknown;
    /** Estilo do contador (ex.: badge); o realce fica no número, por dentro. */
    className?: string;
}

/** Contador (badge): mesmo efeito dos valores — rola até o número novo e pisca a cor. */
export const AnimatedCount: React.FC<AnimatedCountProps> = ({ value, animate, resetKey, className = '' }) => (
    <span className={className}>
        <AnimatedValue value={value} format={formatCount} animate={animate} resetKey={resetKey} />
    </span>
);
