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
const TICK_MS = 100;

export const coloringDuration = (sincePageOpenMs: number) => Math.max(MIN_COLORING_MS, SPLASH_TOTAL_MS - sincePageOpenMs);

interface SplashProgressProps {
    isDarkMode: boolean;
    isSeason: boolean;
    /** Avisa que a coloração terminou: só então a splash pode sair. Passe uma função estável. */
    onComplete?: () => void;
}

/**
 * Progresso da splash: o avatar da empresa começa cinza e vai ganhando cor de baixo para cima.
 * Sem avatar (sem internet na primeira abertura, imagem quebrada), volta o "Carregando..." com a barra.
 */
export const SplashProgress: React.FC<SplashProgressProps> = ({ isDarkMode, isSeason, onComplete }) => {
    const logoUrl = useSplashCompanyLogo();
    const [progress, setProgress] = useState(0);
    const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
    const [failedUrl, setFailedUrl] = useState<string | null>(null);

    const [waitedTooLong, setWaitedTooLong] = useState(false);

    const isLoaded = !!logoUrl && loadedUrl === logoUrl;
    const showBar = logoUrl === null || (!!logoUrl && logoUrl === failedUrl) || (waitedTooLong && !isLoaded);
    // A contagem só começa com a imagem na tela, para o avatar sempre partir do cinza.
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
            const next = Math.min(((Date.now() - startedAt) / duration) * 100, 100);
            setProgress(next);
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
                        className="absolute inset-0 w-full h-full object-cover grayscale"
                        onLoad={() => setLoadedUrl(logoUrl)}
                        onError={() => setFailedUrl(logoUrl)}
                    />
                    <img
                        src={logoUrl}
                        alt=""
                        data-testid="splash-logo-color"
                        className="absolute inset-0 w-full h-full object-cover"
                        style={{ clipPath: `inset(${100 - progress}% 0 0 0)`, transition: `clip-path ${TICK_MS}ms linear` }}
                    />
                </div>
            )}
        </div>
    );
};
