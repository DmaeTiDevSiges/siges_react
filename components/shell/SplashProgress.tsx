import React, { useEffect, useState } from 'react';
import { useSplashCompanyLogo } from '../../hooks/useSplashCompanyLogo';

/** Tempo total de abertura, contado desde que a página abriu. */
const SPLASH_TOTAL_MS = 7000;
/** A coloração nunca é mais rápida que isto, mesmo que a abertura já tenha demorado. */
export const MIN_COLORING_MS = 3000;
/** Espera máxima pela imagem; passou disso, usa a barra para não prender o app. */
export const LOGO_WAIT_MS = 3000;
/** Pausa com o avatar todo colorido antes de liberar o app. */
export const FULL_COLOR_HOLD_MS = 400;
const TICK_MS = 50;

/** Altura da onda, em % do avatar. */
const WAVE_HEIGHT = 4;
/** Tempo para a onda atravessar o avatar. */
const WAVE_PERIOD_MS = 1600;
const WAVE_STEPS = 24;

/**
 * Recorte do líquido no recipiente: superfície ondulada na altura do progresso e tudo abaixo dela.
 * A onda nasce e some aos poucos, para o avatar partir vazio e terminar totalmente cheio.
 */
export const liquidClip = (progress: number, elapsedMs: number, phase = 0, isMoving = true) => {
    const height = isMoving ? WAVE_HEIGHT * Math.min(1, progress / 10, (100 - progress) / 10) : 0;
    const surface = Array.from({ length: WAVE_STEPS + 1 }, (_, i) => {
        const x = i / WAVE_STEPS;
        const wave = Math.sin(2 * Math.PI * (x - elapsedMs / WAVE_PERIOD_MS) + phase);
        const y = Math.min(100, Math.max(0, 100 - progress + height * wave));
        return `${(x * 100).toFixed(2)}% ${y.toFixed(2)}%`;
    });
    return `polygon(${surface.join(', ')}, 100% 100%, 0% 100%)`;
};

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

export const coloringDuration = (sincePageOpenMs: number) => Math.max(MIN_COLORING_MS, SPLASH_TOTAL_MS - sincePageOpenMs);

interface SplashProgressProps {
    isDarkMode: boolean;
    isSeason: boolean;
    /** Avisa que a coloração terminou: só então a splash pode sair. Passe uma função estável. */
    onComplete?: () => void;
}

/**
 * Progresso da splash: o avatar da empresa começa apagado e enche de baixo para cima, como um líquido num recipiente.
 * Sem avatar (sem internet na primeira abertura, imagem quebrada), volta o "Carregando..." com a barra.
 */
export const SplashProgress: React.FC<SplashProgressProps> = ({ isDarkMode, isSeason, onComplete }) => {
    const logoUrl = useSplashCompanyLogo();
    const [{ progress, elapsed }, setFill] = useState({ progress: 0, elapsed: 0 });
    const [isMoving] = useState(() => !prefersReducedMotion());
    const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);

    const [waitedTooLong, setWaitedTooLong] = useState(false);

    const isLoaded = !!logoUrl && loadedUrl === logoUrl;
    const showBar = logoUrl === null || (!!logoUrl && logoUrl === failedUrl) || (waitedTooLong && !isLoaded);
    // A contagem só começa com a imagem na tela, para o avatar sempre partir do vazio.
    const [started, setStarted] = useState(false);
    if (!started && (isLoaded || showBar)) setStarted(true);

    useEffect(() => {
        if (started) return;
        const timer = setTimeout(() => setWaitedTooLong(true), LOGO_WAIT_MS);
        return () => clearTimeout(timer);
    }, [started]);

    useEffect(() => {
        if (!started) return;
        const startedAt = Date.now();
        const duration = coloringDuration(performance.now());
        const interval = setInterval(() => {
            const elapsedMs = Date.now() - startedAt;
            const next = Math.min((elapsedMs / duration) * 100, 100);
            setFill({ progress: next, elapsed: elapsedMs });
            if (next >= 100) clearInterval(interval);
        }, TICK_MS);
        return () => clearInterval(interval);
    }, [started]);

    const isComplete = progress >= 100;
    useEffect(() => {
        if (!isComplete) return;
        const timer = setTimeout(() => onComplete?.(), FULL_COLOR_HOLD_MS);
        return () => clearTimeout(timer);
    }, [isComplete, onComplete]);

    const aria = {
        role: 'progressbar',
        'aria-label': 'Carregando',
        'aria-valuemin': 0,
        'aria-valuemax': 100,
        'aria-valuenow': Math.round(progress),
    };

    if (showBar) {
        return (
            <div {...aria} className="flex flex-col items-center gap-4 w-48">
                <span className={`text-xs font-medium tracking-[0.3em] uppercase animate-pulse ${isSeason ? 'text-white/80' : isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    Carregando...
                </span>
                <div className={`w-full h-[2px] rounded-full overflow-hidden ${isDarkMode ? 'bg-white/5' : 'bg-slate-300/50'}`}>
                    <div
                        className={`h-full transition-all duration-300 ease-out ${isSeason ? 'bg-[#ffd27a]' : 'bg-primary shadow-[0_0_10px_#137fec]'}`}
                        style={{ width: `${progress}%` }}
                    />
                </div>
            </div>
        );
    }

    return (
        <div
            {...aria}
            className={`relative w-28 h-28 rounded-2xl overflow-hidden ring-2 ${isDarkMode ? 'bg-white/10 ring-white/30' : 'bg-slate-300/50 ring-white'}`}
        >
            {logoUrl && (
                <div className={`absolute inset-0 transition-opacity duration-500 ${isLoaded ? 'opacity-100' : 'opacity-0'}`}>
                    <img
                        src={logoUrl}
                        alt=""
                        data-testid="splash-logo-gray"
                        className="absolute inset-0 w-full h-full object-cover grayscale opacity-30"
                        onLoad={() => setLoadedUrl(logoUrl)}
                        onError={() => setFailedUrl(logoUrl)}
                    />
                    {/* Onda de trás: aparece só na crista, dando profundidade à superfície */}
                    <div
                        className="absolute inset-0 bg-sky-400/70"
                        style={{ clipPath: liquidClip(progress, elapsed, Math.PI, isMoving), transition: `clip-path ${TICK_MS}ms linear` }}
                    />
                    <img
                        src={logoUrl}
                        alt=""
                        data-testid="splash-logo-color"
                        className="absolute inset-0 w-full h-full object-cover"
                        style={{ clipPath: liquidClip(progress, elapsed, 0, isMoving), transition: `clip-path ${TICK_MS}ms linear` }}
                    />
                </div>
            )}
        </div>
    );
};
