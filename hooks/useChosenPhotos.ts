import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { uploadCommunityPhoto } from '../services/community/communityPhotos';
import { newOfflineUuid } from '../services/offline/offlineUuid';
import { MAX_PHOTOS } from '../utils/communityRules';

export interface ChosenPhoto {
    id: string;
    file: File;
    previewUrl: string;
    /** Já enviada: a nova tentativa não manda de novo. */
    path?: string;
}

/** Fotos escolhidas para uma publicação ou um comentário da Comunidade, antes e durante o envio. */
export const useChosenPhotos = () => {
    const [photos, setPhotos] = useState<ChosenPhoto[]>([]);

    const current = useRef(photos);
    current.current = photos;
    useEffect(() => () => current.current.forEach(photo => URL.revokeObjectURL(photo.previewUrl)), []);

    const add = (files: File[]) => {
        const room = MAX_PHOTOS - photos.length;
        if (files.length > room) toast.info('Adicione até 4 fotos.');
        setPhotos([...photos, ...files.slice(0, room).map(file => ({ id: newOfflineUuid(), file, previewUrl: URL.createObjectURL(file) }))]);
    };

    const remove = (photo: ChosenPhoto) => {
        URL.revokeObjectURL(photo.previewUrl);
        setPhotos(photos.filter(p => p.id !== photo.id));
    };

    const clear = () => {
        photos.forEach(photo => URL.revokeObjectURL(photo.previewUrl));
        setPhotos([]);
    };

    /** Envia as que faltam e devolve os caminhos. Uma de cada vez: preparar várias fotos juntas pesa em celular simples. */
    const upload = async (userId: string, onProgress: (message: string) => void): Promise<string[]> => {
        const paths: string[] = [];
        for (const [index, photo] of photos.entries()) {
            onProgress(`Enviando foto ${index + 1} de ${photos.length}…`);
            const path = photo.path ?? await uploadCommunityPhoto(photo.file, userId);
            setPhotos(list => list.map(p => (p.id === photo.id ? { ...p, path } : p)));
            paths.push(path);
        }
        return paths;
    };

    return { photos, add, remove, clear, upload };
};
