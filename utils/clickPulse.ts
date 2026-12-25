/**
 * Efeito de pulso circular ("gota") ao clicar/tocar em botões e ícones, no app todo.
 *
 * Um único ouvinte no document: acha o elemento clicável mais próximo do alvo e
 * desenha um círculo que se espalha a partir do ponto tocado (elemento fixo, sem
 * mexer no botão — não altera escala nem layout e não é cortado por
 * overflow:hidden). Sai ao encostar, antes do trabalho da tela. Com "reduzir movimento"
 * só aparece e some, sem crescer. Para excluir um elemento: data-no-pulse. Área clicável
 * que não é <button> precisa de `cursor-pointer` para ser reconhecida.
 */

const PULSE_CLASS = 'click-pulse-ring';
const PULSE_MS = 500;
const MAX_LEVELS = 6;
/** Diâmetro final da gota (px): acompanha o botão, dentro destes limites. */
const MIN_DIAMETER = 44;
const MAX_DIAMETER = 84;
/** Toque: espera antes da gota e distância que já conta como rolagem. */
const TOUCH_DELAY_MS = 50;
const SCROLL_SLOP_PX = 10;

const CLICKABLE = [
    'button',
    'a[href]',
    'summary',
    '[role="button"]',
    '[role="tab"]',
    '[role="menuitem"]',
    '[role="menuitemradio"]',
    '[role="switch"]',
    '[role="option"]',
    'input[type="button"]',
    'input[type="submit"]',
    'input[type="checkbox"]',
    'input[type="radio"]',
].join(',');

const isDisabled = (el: Element) =>
    (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';

/** Elemento que o usuário percebe como "o botão" (ou null se o clique não foi em algo clicável). */
export const findPulseTarget = (start: EventTarget | null): HTMLElement | null => {
    let el = start instanceof Element ? start : null;
    for (let level = 0; el && el !== document.body && level < MAX_LEVELS; level++, el = el.parentElement) {
        if (el.closest('[data-no-pulse]')) return null; // o próprio elemento ou um ancestral
        const clickable = el.matches(CLICKABLE) || getComputedStyle(el).cursor === 'pointer';
        if (!clickable) continue;
        // Ícone/texto dentro de um botão: sobe até o botão.
        const outer = el.closest(CLICKABLE);
        const target = (outer ?? el) as HTMLElement;
        return isDisabled(target) ? null : target;
    }
    return null;
};

/** Cor da gota: a do texto/ícone, que sempre contrasta com o fundo (com a cor do fundo ela sumia em botão cinza e cartão branco). */
const ringColor = (el: HTMLElement) => getComputedStyle(el).color || 'currentColor';

const reducedMotion = () =>
    typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `point` = onde foi o toque; sem ele (teclado), a gota sai do centro do elemento. */
export const pulseElement = (el: HTMLElement, point?: { x: number; y: number }) => {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = point?.x ?? rect.left + rect.width / 2;
    const y = point?.y ?? rect.top + rect.height / 2;
    const diameter = Math.round(Math.min(MAX_DIAMETER, Math.max(MIN_DIAMETER, Math.min(rect.width, rect.height) * 1.8)));
    const drop = document.createElement('div');
    // Com "reduzir movimento" a gota não cresce, só aparece e some: o toque continua tendo resposta.
    drop.className = reducedMotion() ? `${PULSE_CLASS} ${PULSE_CLASS}--still` : PULSE_CLASS;
    drop.setAttribute('aria-hidden', 'true');
    drop.style.left = `${x - diameter / 2}px`;
    drop.style.top = `${y - diameter / 2}px`;
    drop.style.width = `${diameter}px`;
    drop.style.height = `${diameter}px`;
    drop.style.setProperty('--pulse-color', ringColor(el));
    document.body.appendChild(drop);
    const remove = () => drop.remove();
    drop.addEventListener('animationend', remove, { once: true });
    window.setTimeout(remove, PULSE_MS + 150); // garantia (aba em segundo plano não dispara animationend)
};

let installed = false;

/** Instala o ouvinte global (uma vez). Retorna a função que o remove. */
export const installClickPulse = (): (() => void) => {
    if (installed || typeof document === 'undefined') return () => undefined;
    installed = true;
    let pending: { target: HTMLElement; x: number; y: number; timer: number } | null = null;
    /** A gota deste toque já saiu; o clique que vem em seguida não desenha outra. */
    let shown = false;

    const cancel = () => {
        if (pending) window.clearTimeout(pending.timer);
        pending = null;
    };
    const flush = () => {
        if (!pending) return;
        const { target, x, y } = pending;
        cancel();
        shown = true;
        pulseElement(target, { x, y });
    };
    // Ao ENCOSTAR, não ao soltar: o clique dispara o trabalho da tela, e a gota só apareceria depois dele.
    const onDown = (event: PointerEvent) => {
        cancel();
        shown = false;
        if (event.button > 0 || event.isPrimary === false) return;
        const target = findPulseTarget(event.target);
        if (!target) return;
        pending = { target, x: event.clientX, y: event.clientY, timer: 0 };
        // No toque, espera um instante para não piscar quando a pessoa só está rolando a lista.
        if (event.pointerType === 'touch') pending.timer = window.setTimeout(flush, TOUCH_DELAY_MS);
        else flush();
    };
    const onMove = (event: PointerEvent) => {
        if (pending && Math.hypot(event.clientX - pending.x, event.clientY - pending.y) > SCROLL_SLOP_PX) cancel();
    };
    const onClick = (event: MouseEvent) => {
        // detail 0 = clique pelo teclado ou por código: não há ponto de toque.
        if (event.detail > 0 && shown) {
            shown = false;
            return;
        }
        const target = findPulseTarget(event.target);
        if (target) pulseElement(target, event.detail > 0 ? { x: event.clientX, y: event.clientY } : undefined);
    };
    // Captura: continua valendo se a tela chamar stopPropagation.
    const options = { capture: true, passive: true };
    document.addEventListener('pointerdown', onDown, options);
    document.addEventListener('pointermove', onMove, options);
    document.addEventListener('pointerup', flush, options);
    document.addEventListener('pointercancel', cancel, options);
    document.addEventListener('click', onClick, true);
    return () => {
        cancel();
        document.removeEventListener('pointerdown', onDown, true);
        document.removeEventListener('pointermove', onMove, true);
        document.removeEventListener('pointerup', flush, true);
        document.removeEventListener('pointercancel', cancel, true);
        document.removeEventListener('click', onClick, true);
        installed = false;
    };
};
