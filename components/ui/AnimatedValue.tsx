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
    /** Lembra o valor ao sair da tela: ao voltar, conta do valor anterior até o novo. */
    memoryKey?: string;
    className?: string;
}

/**
 * Valor de card que rola até o novo número quando muda, crescendo e voltando
 * ao tamanho original no fim. Sem mudança, nada se mexe.
 */
export const AnimatedValue: React.FC<AnimatedValueProps> = ({ value, format, animate = true, resetKey, memoryKey, className = '' }) => {
    const { display, changeTick } = useAnimatedNumber(value, { enabled: animate, resetKey, memoryKey });
    const grow = animate && changeTick > 0 ? 'animate-value-grow' : '';
    return (
        <span
            key={changeTick}
            className={`inline-block tabular-nums rounded-sm -mx-0.5 px-0.5 ${grow} ${className}`}
        >
            {format(display)}
        </span>
    );
};

interface AnimatedCountProps {
    value: number;
    animate?: boolean;
    resetKey?: unknown;
    memoryKey?: string;
    /** Estilo do contador (ex.: badge); a animação fica no número, por dentro. */
    className?: string;
}

/** Contador (badge): mesmo efeito dos valores — rola até o número novo crescendo e voltando. */
export const AnimatedCount: React.FC<AnimatedCountProps> = ({ value, animate, resetKey, memoryKey, className = '' }) => (
    <span className={className}>
        <AnimatedValue value={value} format={formatCount} animate={animate} resetKey={resetKey} memoryKey={memoryKey} />
    </span>
);
