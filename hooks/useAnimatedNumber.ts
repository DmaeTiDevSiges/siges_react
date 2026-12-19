import { useEffect, useRef, useState } from 'react';

export type ChangeDirection = 'up' | 'down' | null;

interface Options {
    /** Desligado: mostra o valor direto, sem contagem nem realce. */
    enabled?: boolean;
    /** Mudou (ex.: competência): o valor novo entra direto, sem animar — é troca de contexto, não atualização. */
    resetKey?: unknown;
    /** Duração da contagem em ms. */
    duration?: number;
}

const prefersReducedMotion = (): boolean => {
    try {
        return typeof window !== 'undefined'
            && typeof window.matchMedia === 'function'
            && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
        return false;
    }
};

// Acelera e desacelera: a contagem fica visível do começo ao fim (ease-out puro passava quase tudo nos primeiros quadros)
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Número que "rola" do valor anterior até o novo quando muda de verdade.
 * Primeira renderização, troca de `resetKey` e valor igual não animam.
 * Com "reduzir movimento" do sistema, troca direto (o realce continua, é só cor).
 *
 * `changeTick` incrementa a cada mudança animada: use como `key` para reiniciar
 * a animação CSS de realce; `direction` diz se subiu ou desceu.
 */
export const useAnimatedNumber = (value: number, { enabled = true, resetKey, duration = 1000 }: Options = {}) => {
    const [display, setDisplay] = useState(value);
    const [changeTick, setChangeTick] = useState(0);
    const [direction, setDirection] = useState<ChangeDirection>(null);
    const displayRef = useRef(value);
    const prevValueRef = useRef(value);
    const prevResetKeyRef = useRef(resetKey);
    const frameRef = useRef<number | null>(null);

    useEffect(() => {
        const from = prevValueRef.current;
        const resetChanged = !Object.is(prevResetKeyRef.current, resetKey);
        prevValueRef.current = value;
        prevResetKeyRef.current = resetKey;

        if (frameRef.current != null) {
            cancelAnimationFrame(frameRef.current);
            frameRef.current = null;
        }

        const jump = () => {
            displayRef.current = value;
            setDisplay(value);
        };

        if (!enabled || resetChanged || Object.is(from, value) || !Number.isFinite(from) || !Number.isFinite(value)) {
            if (resetChanged) setDirection(null);
            jump();
            return;
        }

        setDirection(value > from ? 'up' : 'down');
        setChangeTick(t => t + 1);

        if (prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
            jump();
            return;
        }

        // Parte do número que está na tela (pode estar no meio de outra contagem)
        const start = displayRef.current;
        const startedAt = performance.now();
        const step = (now: number) => {
            const t = Math.min(1, (now - startedAt) / duration);
            const current = t >= 1 ? value : start + (value - start) * easeInOutCubic(t);
            displayRef.current = current;
            setDisplay(current);
            frameRef.current = t < 1 ? requestAnimationFrame(step) : null;
        };
        frameRef.current = requestAnimationFrame(step);
    }, [value, enabled, resetKey, duration]);

    useEffect(() => () => {
        if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    }, []);

    return { display, direction, changeTick };
};
