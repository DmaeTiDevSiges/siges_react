import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { r2Service } from '../../services/media/r2Service';

interface PrivatePhotoProps {
    path: string;
    alt: string;
    /** Nome do botão que amplia. */
    openLabel: string;
    onOpen: () => void;
    /** Endereço temporário da foto neste aparelho; null quando deixa de valer. */
    onUrlChange: (path: string, url: string | null) => void;
    className?: string;
}

/** Foto do bucket privado: não tem endereço público, então é baixada com o login, só quando chega perto da tela. */
export const PrivatePhoto: React.FC<PrivatePhotoProps> = ({ path, alt, openLabel, onOpen, onUrlChange, className = '' }) => {
    const boxRef = useRef<HTMLDivElement>(null);
    const [isNear, setIsNear] = useState(false);
    const [url, setUrl] = useState<string | null>(null);

    useEffect(() => {
        const observer = new IntersectionObserver(entries => {
            if (!entries.some(entry => entry.isIntersecting)) return;
            setIsNear(true);
            observer.disconnect();
        }, { rootMargin: '400px' });
        observer.observe(boxRef.current!);
        return () => observer.disconnect();
    }, []);

    const { data: blob, isError, isFetching, refetch } = useQuery({
        queryKey: ['community', 'photo', path],
        queryFn: () => r2Service.downloadPrivateFile(path),
        enabled: isNear,
        staleTime: Infinity,
    });

    const notify = useRef(onUrlChange);
    notify.current = onUrlChange;
    useEffect(() => {
        if (!blob) return;
        const next = URL.createObjectURL(blob);
        setUrl(next);
        notify.current(path, next);
        return () => {
            URL.revokeObjectURL(next);
            notify.current(path, null);
        };
    }, [blob, path]);

    const fill = 'h-full w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40';
    return (
        <div ref={boxRef} className={`overflow-hidden rounded-card bg-surface-2 ${url ? '' : 'motion-safe:animate-pulse'} ${className}`}>
            {url && (
                <button type="button" aria-label={openLabel} onClick={onOpen} className={fill}>
                    <img src={url} alt={alt} className="h-full w-full object-cover" />
                </button>
            )}
            {!url && isError && !isFetching && (
                <button type="button" onClick={() => void refetch()} className={`flex flex-col items-center justify-center gap-1 p-3 text-caption text-fg-muted ${fill}`}>
                    <span className="material-symbols-outlined" aria-hidden="true">image_not_supported</span>
                    Foto indisponível. Tentar de novo
                </button>
            )}
        </div>
    );
};
