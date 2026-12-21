/**
 * Na volta da visita, mantém o card aberto à vista por alguns segundos.
 *
 * Uma rolagem única não basta: o Layout leva a página ao topo quando o título
 * muda, e os blocos acima da lista (resumos, apropriação, equipes) terminam de
 * carregar depois e empurram o card. Enquanto o prazo corre, se o card sair da
 * tela, rola de novo. Para no primeiro gesto do usuário (roda, toque, tecla,
 * clique), no fim do prazo ou ao cancelar.
 */
const USER_EVENTS = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
const CHECK_EVERY_MS = 50;

export function keepCardInView(elementId: string, { durationMs = 3000 }: { durationMs?: number } = {}): () => void {
    let stopped = false;
    const startedAt = Date.now();

    const stop = () => {
        if (stopped) return;
        stopped = true;
        clearInterval(timer);
        USER_EVENTS.forEach(type => window.removeEventListener(type, stop, true));
    };

    const check = () => {
        if (stopped) return;
        if (Date.now() - startedAt > durationMs) {
            stop();
            return;
        }
        const card = document.getElementById(elementId);
        if (!card) return;
        const { top, bottom } = card.getBoundingClientRect();
        const visible = top >= 0 && bottom <= window.innerHeight;
        if (!visible) card.scrollIntoView({ block: 'center' });
    };

    USER_EVENTS.forEach(type => window.addEventListener(type, stop, { capture: true, passive: true }));
    const timer = setInterval(check, CHECK_EVERY_MS);
    return stop;
}
