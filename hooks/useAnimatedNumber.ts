import { useEffect, useRef, useState } from 'react';

export type ChangeDirection = 'up' | 'down' | null;

interface Options {
    /** Desligado: mostra o valor direto, sem contagem nem realce. */
    enabled?: boolean;
    /** Mudou (ex.: competência): o valor novo entra direto, sem animar — é troca de contexto, não atualização. */
    resetKey?: unknown;
    /** Duração da contagem em ms. */
    duration?: number;
    /**
     * Identifica o valor entre montagens (ex.: `costs:2026-11:veiculo-12:aluguel`).
     * Ao sair da tela e voltar, a contagem parte do último valor exibido até o novo,
     * em vez de mostrar o novo direto. Vale durante a sessão (memória do app).
     */
    memoryKey?: string;
}

/** Último valor exibido por `memoryKey` (sobrevive à desmontagem da tela). */
const lastShown = new Map<string, number>();

/** Só para testes: esquece os valores lembrados. */
export const clearAnimatedNumberMemory = () => lastShown.clear();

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
 * Número que "rola" do valor que está na tela até o novo quando muda de verdade.
 * Troca de `resetKey` e valor igual não animam. A primeira renderização só anima
 * se `memoryKey` lembrar um valor diferente (o da última vez que a tela foi vista).
 * Com "reduzir movimento" do sistema, troca direto.
 *
 * `changeTick` incrementa a cada mudança animada: use como `key` para reiniciar
 * a animação CSS; `direction` diz se subiu ou desceu.
 */
export const useAnimatedNumber = (value: number, { enabled = true, resetKey, duration = 1000, memoryKey }: Options = {}) => {
    // Valor que estava na tela antes de sair dela: a primeira renderização parte dele
    const [initial] = useState(() => {
        const remembered = memoryKey != null && enabled ? lastShown.get(memoryKey) : undefined;
        return remembered !== undefined && Number.isFinite(remembered) ? remembered : value;
    });
    const [display, setDisplay] = useState(initial);
    const [changeTick, setChangeTick] = useState(0);
    const [direction, setDirection] = useState<ChangeDirection>(null);
    const displayRef = useRef(initial);
    const prevValueRef = useRef(initial);
    const prevResetKeyRef = useRef(resetKey);
    const frameRef = useRef<number | null>(null);

    useEffect(() => {
        const from = prevValueRef.current;
        const resetChanged = !Object.is(prevResetKeyRef.current, resetKey);
        prevValueRef.current = value;
        prevResetKeyRef.current = resetKey;
        if (memoryKey != null) lastShown.set(memoryKey, value);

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
    }, [value, enabled, resetKey, duration, memoryKey]);

    useEffect(() => () => {
        if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    }, []);

    return { display, direction, changeTick };
};
