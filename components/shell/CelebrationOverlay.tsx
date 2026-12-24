import React, { useEffect, useMemo, useRef, useState } from 'react';
import { seasonNow } from '../../utils/season';
import { flakeWind, GUST_SECONDS } from './SeasonSky';
import {
    celebrationAt, celebrationTitle, countdownLabel, msUntilNextCelebration,
    PARTY_MS, type CelebrationKind, type CelebrationPhase,
} from '../../utils/celebration';

const ACTIVE_TICK_MS = 200;
const IDLE_MAX_WAIT_MS = 60_000;

const prefersReducedMotion = () =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Contagem 15 → 1 antes da meia-noite de 25/12 e 01/01 e, na virada, 30 s de animação.
 * Fica por cima de tudo sem bloquear: a tela de baixo continua clicável (pointer-events: none);
 * só o ✕ recebe toque. Montado uma vez em index.tsx (vale também na tela de login).
 */
export const CelebrationOverlay: React.FC = () => {
    const [phase, setPhase] = useState<CelebrationPhase | null>(() => celebrationAt(seasonNow()));
    const [dismissed, setDismissed] = useState<number | null>(null);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const tick = () => {
            clearTimeout(timer);
            const now = seasonNow();
            const current = celebrationAt(now);
            setPhase((prev) => samePhase(prev, current) ? prev : current);
            if (current) {
                timer = setTimeout(tick, ACTIVE_TICK_MS);
            } else {
                const wait = msUntilNextCelebration(now);
                if (wait !== null) timer = setTimeout(tick, Math.min(wait, IDLE_MAX_WAIT_MS));
            }
        };
        const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
        tick();
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, []);

    if (!phase || dismissed === phase.target) return null;

    return (
        <div className="celebration-overlay fixed inset-0 z-[9999] pointer-events-none overflow-hidden" data-testid={`celebration-${phase.kind}-${phase.phase}`}>
            {phase.phase === 'countdown'
                ? <Countdown kind={phase.kind} seconds={phase.seconds} />
                : <Party key={phase.target} kind={phase.kind} elapsedMs={phase.elapsedMs} />}
            <button
                type="button"
                onClick={() => setDismissed(phase.target)}
                aria-label="Fechar animação"
                className="celebration-close pointer-events-auto absolute right-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white text-xl leading-none backdrop-blur-sm hover:bg-black/60"
            >
                ✕
            </button>
        </div>
    );
};

const samePhase = (a: CelebrationPhase | null, b: CelebrationPhase | null) => {
    if (!a || !b) return a === b;
    if (a.target !== b.target || a.phase !== b.phase) return false;
    // Na festa só importa a fase (o tempo decorrido serve para entrar no meio da animação).
    return a.phase === 'party' || (b.phase === 'countdown' && a.seconds === b.seconds);
};

const Countdown: React.FC<{ kind: CelebrationKind; seconds: number }> = ({ kind, seconds }) => (
    <div className="absolute inset-0 flex items-center justify-center">
        <div className={`celebration-count-disc celebration-${kind} flex flex-col items-center justify-center rounded-full`}>
            <span className="text-sm font-semibold uppercase tracking-widest text-white/90">{countdownLabel(kind)}</span>
            {/* key: reinicia o "pulso" a cada segundo */}
            <span key={seconds} className="celebration-count-number font-black text-white tabular-nums" aria-live="off">
                {seconds}
            </span>
        </div>
    </div>
);

const Party: React.FC<{ kind: CelebrationKind; elapsedMs: number }> = ({ kind, elapsedMs }) => {
    const reduced = useMemo(prefersReducedMotion, []);
    // Quem abre o app no meio da festa entra no ponto certo da linha do tempo (e do fade final).
    const [offset] = useState(() => `${-elapsedMs}ms`);

    return (
        <div className={`celebration-party celebration-party-${kind} absolute inset-0`} style={{ animationDelay: offset, animationDuration: `${PARTY_MS}ms` }}>
            {!reduced && (kind === 'christmas' ? <Snow /> : <><Fireworks /><Confetti /></>)}
            <div className="absolute inset-0 flex items-center justify-center px-6">
                <div role="status" className={`celebration-title celebration-${kind} text-center`}>
                    <p className="text-5xl sm:text-7xl font-black text-white">{celebrationTitle(kind)}</p>
                    <p className="mt-2 text-lg sm:text-2xl font-semibold text-white/90">
                        {kind === 'christmas' ? 'Boas festas!' : 'Um ótimo ano novo!'}
                    </p>
                </div>
            </div>
        </div>
    );
};

const Snow: React.FC = () => {
    const flakes = useMemo(() => Array.from({ length: 70 }, (_, i) => {
        const depth = Math.random();
        return {
            key: i,
            style: {
                ...flakeWind(depth),
                width: 4 + depth * 6,
                height: 4 + depth * 6,
                opacity: 0.5 + depth * 0.5,
                animationDuration: `${9 - depth * 4}s, ${GUST_SECONDS}s`,
                animationDelay: `${-Math.random() * 9}s, 0s`,
            },
        };
    }), []);
    return (
        <div className="absolute inset-0" aria-hidden="true">
            {flakes.map((f) => <span key={f.key} className="season-flake celebration-flake" style={f.style} />)}
        </div>
    );
};

const CONFETTI_COLORS = ['#ffd27a', '#ffffff', '#8fb8ff', '#ff8fa3', '#9be7c4', '#e0a93b'];

const Confetti: React.FC = () => {
    const pieces = useMemo(() => Array.from({ length: 50 }, (_, i) => ({
        key: i,
        style: {
            left: `${Math.random() * 100}%`,
            background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            animationDuration: `${4 + Math.random() * 4}s`,
            animationDelay: `${-Math.random() * 8}s`,
        },
    })), []);
    return (
        <div className="absolute inset-0" aria-hidden="true">
            {pieces.map((p) => <span key={p.key} className="celebration-confetti" style={p.style} />)}
        </div>
    );
};

type Particle = { x: number; y: number; px: number; py: number; vx: number; vy: number; life: number; color: string };
type Rocket = { x: number; y: number; vy: number; burstY: number; color: string };

const FIREWORK_COLORS = ['#ffd27a', '#ffffff', '#8fb8ff', '#ff8fa3', '#9be7c4', '#c9a2ff'];

/** Fogos em canvas transparente (a tela do app continua visível por baixo). */
const Fireworks: React.FC = () => {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        let w = 0;
        let h = 0;
        const resize = () => {
            w = window.innerWidth;
            h = window.innerHeight;
            canvas.width = w * dpr;
            canvas.height = h * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        resize();
        window.addEventListener('resize', resize);

        const rockets: Rocket[] = [];
        const particles: Particle[] = [];
        const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
        let lastLaunch = 0;
        let frame = 0;

        const explode = (r: Rocket) => {
            const count = 50 + Math.floor(Math.random() * 30);
            const speed = 2.5 + Math.random() * 2.5;
            for (let i = 0; i < count; i++) {
                const angle = (Math.PI * 2 * i) / count;
                const s = speed * (0.6 + Math.random() * 0.4);
                particles.push({
                    x: r.x, y: r.y, px: r.x, py: r.y,
                    vx: Math.cos(angle) * s, vy: Math.sin(angle) * s,
                    life: 1, color: Math.random() < 0.8 ? r.color : '#ffffff',
                });
            }
        };

        const loop = (t: number) => {
            if (t - lastLaunch > 450) {
                lastLaunch = t;
                rockets.push({
                    x: w * (0.1 + Math.random() * 0.8), y: h,
                    vy: -(8 + Math.random() * 4),
                    burstY: h * (0.12 + Math.random() * 0.35),
                    color: pick(FIREWORK_COLORS),
                });
            }
            ctx.clearRect(0, 0, w, h);
            ctx.lineCap = 'round';

            for (let i = rockets.length - 1; i >= 0; i--) {
                const r = rockets[i];
                ctx.strokeStyle = r.color;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(r.x, r.y);
                r.y += r.vy;
                r.vy *= 0.985;
                ctx.lineTo(r.x, r.y + 10);
                ctx.stroke();
                if (r.y <= r.burstY || r.vy > -2) {
                    explode(r);
                    rockets.splice(i, 1);
                }
            }

            for (let i = particles.length - 1; i >= 0; i--) {
                const p = particles[i];
                p.px = p.x; p.py = p.y;
                p.vx *= 0.97; p.vy = p.vy * 0.97 + 0.06;
                p.x += p.vx; p.y += p.vy;
                p.life -= 0.012;
                if (p.life <= 0) { particles.splice(i, 1); continue; }
                ctx.globalAlpha = p.life;
                ctx.strokeStyle = p.color;
                ctx.lineWidth = 2.2;
                ctx.beginPath();
                ctx.moveTo(p.px, p.py);
                ctx.lineTo(p.x, p.y);
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
            frame = requestAnimationFrame(loop);
        };
        frame = requestAnimationFrame(loop);

        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('resize', resize);
        };
    }, []);

    return <canvas ref={ref} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
};
