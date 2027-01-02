import React, { useRef, useState } from 'react';
import type { ChosenPhoto } from '../../hooks/useChosenPhotos';
import { MAX_PHOTOS } from '../../utils/communityRules';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { ImageUploadSheet } from '../ui/ImageUploadSheet';

/** Miniaturas das fotos escolhidas, com remover. */
export const ChosenPhotos: React.FC<{ photos: ChosenPhoto[]; disabled: boolean; onRemove(photo: ChosenPhoto): void }> = ({ photos, disabled, onRemove }) =>
    photos.length > 0 ? (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {photos.map((photo, index) => (
                <li key={photo.id} className="relative aspect-square overflow-hidden rounded-card bg-surface-2">
                    <img src={photo.previewUrl} alt={`Foto escolhida ${index + 1}`} className="h-full w-full object-cover" />
                    <IconButton
                        type="button"
                        icon="close"
                        variant="danger"
                        ariaLabel={`Remover foto ${index + 1}`}
                        disabled={disabled}
                        onClick={() => onRemove(photo)}
                        className="absolute top-1 right-1"
                    />
                </li>
            ))}
        </ul>
    ) : null;

/** Botão que escolhe fotos da galeria ou da câmera. */
export const AddPhotoButton: React.FC<{ count: number; disabled: boolean; onAdd(files: File[]): void }> = ({ count, disabled, onAdd }) => {
    const [isSheetOpen, setIsSheetOpen] = useState(false);
    const galleryRef = useRef<HTMLInputElement>(null);
    const cameraRef = useRef<HTMLInputElement>(null);

    const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = ''; // permite escolher a mesma foto outra vez
        onAdd(files);
    };

    return (
        <>
            <input ref={galleryRef} type="file" accept="image/*" multiple hidden aria-label="Escolher fotos da galeria" onChange={pick} />
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden aria-label="Tirar foto" onChange={pick} />
            <Button type="button" variant="secondary" aria-label="Adicionar foto" disabled={disabled || count >= MAX_PHOTOS} onClick={() => setIsSheetOpen(true)}>
                <span className="material-symbols-outlined mr-2 text-[20px]" aria-hidden="true">add_a_photo</span>
                Foto
            </Button>
            <ImageUploadSheet
                isOpen={isSheetOpen}
                onClose={() => setIsSheetOpen(false)}
                onSelectGallery={() => galleryRef.current?.click()}
                onTakeCamera={() => cameraRef.current?.click()}
                title="Adicionar foto"
            />
        </>
    );
};
