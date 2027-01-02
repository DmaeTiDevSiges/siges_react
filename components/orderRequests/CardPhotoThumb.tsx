import React from 'react';
import { Avatar } from '../ui/Avatar';

/** Primeira foto da SS ou OS, à direita da descrição no cartão. O "+N" conta as demais; o toque abre o visualizador. */
export const CardPhotoThumb: React.FC<{ images: string[]; onOpen: (e: React.MouseEvent) => void }> = ({ images, onOpen }) => {
    if (images.length === 0) return null;
    return (
        <button
            type="button"
            aria-label={images.length === 1 ? 'Ver foto' : `Ver ${images.length} fotos`}
            onClick={onOpen}
            className="relative h-18 w-18 shrink-0 cursor-pointer overflow-hidden rounded-xl bg-surface-2 transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
            <Avatar src={images[0]} alt="" shape="rounded" className="w-full! h-full! rounded-none!" imageClassName="object-cover" />
            {images.length > 1 && (
                <span aria-hidden="true" className="absolute bottom-1 right-1 rounded-full bg-surface px-1.5 text-caption font-semibold text-fg">+{images.length - 1}</span>
            )}
        </button>
    );
};
