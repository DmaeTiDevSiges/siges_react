import React from 'react';
import { useSeason } from '../../utils/season';

interface SigesLogoProps {
    /** Largura e altura (o logo é quadrado). */
    className: string;
    alt?: string;
    style?: React.CSSProperties;
}

/**
 * Logo do SIGES com o enfeite de fim de ano por cima, trocado pela data (utils/season.ts).
 * Os SVGs de public/season ocupam a mesma área do siges_logo.png. Não usar em logo que gira (Loading).
 */
export const SigesLogo: React.FC<SigesLogoProps> = ({ className, alt = 'Siges', style }) => {
    const season = useSeason();
    return (
        <span className={`relative block shrink-0 ${className}`} style={style}>
            <img src="/siges_logo.png" alt={alt} className="w-full h-full object-contain" />
            {season && (
                <img
                    src={`/season/logo-${season}.svg`}
                    alt=""
                    data-testid="logo-decoration"
                    className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />
            )}
        </span>
    );
};
