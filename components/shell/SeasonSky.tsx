import React, { useMemo } from 'react';
import type { Season } from '../../utils/season';

/** Pontos do caminho entre o alto e o pé da tela (--x1 a --x5 em @keyframes season-path). */
const PATH_POINTS = 5;

/**
 * Caminho sorteado para cada floco: direção própria (a maioria para a direita, levada pelo vento) e desvios
 * para os lados em cada ponto. Floco mais próximo (`depth` 1) se desvia mais. Nasce também fora da tela, para não faltar neve nas bordas.
 */
export const flakePath = (depth: number) => {
    const drift = -10 + Math.random() * 35;
    const sway = 20 + depth * 40;
    const style: Record<string, string> = { left: `${-20 + Math.random() * 130}%` };
    for (let i = 1; i <= PATH_POINTS; i++) {
        const offset = (Math.random() * 2 - 1) * sway;
        style[`--x${i}`] = `calc(${(drift * i / PATH_POINTS).toFixed(1)}vw + ${offset.toFixed(0)}px)`;
    }
    return style as React.CSSProperties;
};

/** Neve (Natal) ou fogos (Ano Novo) da tela de abertura. Só CSS: não disputa a CPU com o carregamento do app. */
export const SeasonSky: React.FC<{ season: Season }> = ({ season }) => {
    const flakes = useMemo(() => Array.from({ length: 36 }, (_, i) => {
        const depth = Math.random();
        return {
            key: i,
            style: {
                ...flakePath(depth),
                width: 3 + depth * 4,
                height: 3 + depth * 4,
                opacity: 0.35 + depth * 0.5,
                animationDuration: `${11 - depth * 6 + Math.random() * 2}s`,
                animationDelay: `${-Math.random() * 13}s`,
            },
        };
    }), []);

    return (
        <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true" data-testid={`season-sky-${season}`}>
            {season === 'christmas'
                ? flakes.map((f) => <span key={f.key} className="season-flake" style={f.style} />)
                : BURSTS.map((b, i) => (
                    <svg key={i} viewBox="-50 -50 100 100" className="season-burst" style={{ left: b.x, top: b.y, width: b.size, height: b.size, color: b.color, animationDelay: b.delay }}>
                        {RAYS.map((a) => (
                            <line key={a} x1="0" y1={a % 30 ? -22 : -30} x2="0" y2={a % 30 ? -32 : -46} transform={`rotate(${a})`} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                        ))}
                    </svg>
                ))}
        </div>
    );
};

const RAYS = Array.from({ length: 24 }, (_, i) => i * 15);
const BURSTS = [
    { x: '20%', y: '16%', size: 190, color: '#ffd27a', delay: '0s' },
    { x: '80%', y: '22%', size: 230, color: '#ffffff', delay: '.5s' },
    { x: '50%', y: '9%', size: 150, color: '#8fb8ff', delay: '1s' },
    { x: '14%', y: '76%', size: 170, color: '#8fb8ff', delay: '1.4s' },
    { x: '86%', y: '72%', size: 190, color: '#ffd27a', delay: '.9s' },
];
