import React, { useCallback, useState } from 'react';
import { PhotoViewer } from '../ui/PhotoViewer';
import { PrivatePhoto } from './PrivatePhoto';

interface CommunityPhotosProps {
    photos: string[];
    authorName: string;
    /** No comentário: miniaturas em linha, e não a grade da publicação. */
    small?: boolean;
}

/** Fotos de uma publicação ou de um comentário; tocar amplia. */
export const CommunityPhotos: React.FC<CommunityPhotosProps> = ({ photos, authorName, small = false }) => {
    const [urls, setUrls] = useState<Record<string, string | null>>({});
    const [openPhoto, setOpenPhoto] = useState<string | null>(null);
    const handleUrlChange = useCallback((path: string, url: string | null) => setUrls(current => ({ ...current, [path]: url })), []);

    if (!photos.length) return null;
    const ready = photos.filter(path => urls[path]);
    const shape = photos.length > 1 ? 'aspect-square' : 'aspect-[4/3]';
    const suffix = small ? `do comentário de ${authorName}` : `de ${authorName}`;

    return (
        <>
            <div className={small ? 'mt-2 flex flex-wrap gap-2' : `grid gap-2 ${photos.length > 1 ? 'grid-cols-2' : ''}`}>
                {photos.map((path, index) => (
                    <PrivatePhoto
                        key={path}
                        path={path}
                        alt={`Foto ${index + 1} ${suffix}`}
                        openLabel={`Ampliar foto ${index + 1} ${suffix}`}
                        onOpen={() => setOpenPhoto(path)}
                        onUrlChange={handleUrlChange}
                        className={small ? 'h-28 w-28' : shape}
                    />
                ))}
            </div>
            {openPhoto && urls[openPhoto] && (
                <PhotoViewer
                    images={ready.map(path => urls[path]!)}
                    initialIndex={ready.indexOf(openPhoto)}
                    alt={`Foto de ${authorName}`}
                    onClose={() => setOpenPhoto(null)}
                />
            )}
        </>
    );
};
