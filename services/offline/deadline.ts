/** Quanto a tela espera o servidor quando o aparelho tem uma cópia. */
export const READ_DEADLINE_MS = 2000;

/**
 * Resposta do servidor; passado o prazo, a cópia do aparelho. `fallback`
 * devolvendo undefined = não há cópia: espera o servidor. A requisição não é
 * cancelada; erro dela depois do prazo é ignorado.
 */
export const withDeadline = <T>(
    server: () => Promise<T>,
    fallback: () => Promise<T | undefined>,
    ms: number = READ_DEADLINE_MS,
    onLate?: () => void,
): Promise<T> =>
    new Promise<T>((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(async () => {
            let copy: T | undefined;
            try {
                copy = await fallback();
            } catch {
                return;
            }
            if (settled || copy === undefined) return;
            settled = true;
            onLate?.();
            resolve(copy);
        }, ms);
        const finish = (done: () => void) => {
            clearTimeout(timer);
            if (settled) return;
            settled = true;
            done();
        };
        server().then(
            value => finish(() => resolve(value)),
            error => finish(() => reject(error)),
        );
    });
