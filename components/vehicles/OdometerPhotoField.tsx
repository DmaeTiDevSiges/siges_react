import React, { useRef, useState } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import { odometerReadingService } from '../../services/ai/odometerReadingService';
import { getPublicImageUrl } from '../../services/media/imageUtils';
import { CAMERA_PHOTO_LIMITS } from '../../utils/cameraOptions';
import { ImageUploadSheet } from '../ui/ImageUploadSheet';
import { PhotoViewer } from '../ui/PhotoViewer';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { Loading } from '../ui/Loading';

interface OdometerPhotoFieldProps {
    visitVehicleId: string;
    type: 'initial' | 'final';
    path?: string | null;
    name?: string | null;
    isEditable?: boolean;
    onChange?: (path: string | null, name: string | null) => void;
    /** Km informado no campo, para comparar com o lido na foto. */
    currentKm?: number | null;
    /** Informado, liga a leitura do Km pela foto; chamado só quando o técnico aceita a sugestão. */
    onUseKm?: (km: number) => void;
}

type Reading = { status: 'reading' } | { status: 'done'; km: number | null } | null;

/** Foto do odômetro que comprova a leitura de Km (opcional, uma por leitura). */
export const OdometerPhotoField: React.FC<OdometerPhotoFieldProps> = ({
    visitVehicleId, type, path, name, isEditable = false, onChange, currentKm, onUseKm,
}) => {
    // 0 é o campo ainda não apurado: conta como vazio na comparação com a foto
    const informedKm = currentKm || null;
    const [sheetOpen, setSheetOpen] = useState(false);
    const [viewing, setViewing] = useState(false);
    const [confirmingRemoval, setConfirmingRemoval] = useState(false);
    const [busy, setBusy] = useState(false);
    const [reading, setReading] = useState<Reading>(null);
    // Só vale a leitura da foto mais recente (trocar/excluir descarta a anterior)
    const readingSeq = useRef(0);

    const discardReading = () => {
        readingSeq.current += 1;
        setReading(null);
    };

    const readKm = async (file: File) => {
        if (!onUseKm || !navigator.onLine) return;
        const seq = ++readingSeq.current;
        setReading({ status: 'reading' });
        let km: number | null = null;
        try {
            km = await odometerReadingService.readOdometer(file);
        } catch (error) {
            console.warn('Não foi possível ler o Km pela foto:', error);
        }
        if (seq === readingSeq.current) setReading({ status: 'done', km });
    };

    const label = type === 'initial' ? 'inicial' : 'final';
    const url = name ? getPublicImageUrl(path, name) : undefined;

    const upload = async (webPath: string, format: string) => {
        discardReading();
        setBusy(true);
        try {
            const blob = await (await fetch(webPath)).blob();
            const file = new File([blob], `odometer_${Date.now()}.${format}`, { type: blob.type });
            const result = await dataService.uploadVehicleOdometerPhoto(visitVehicleId, type, file);
            onChange?.(result.path, result.filename);
            toast.success('Foto do odômetro salva.');
            void readKm(file); // não segura a tela: o Km pode ser digitado enquanto lê
        } catch (error: any) {
            console.error('Error uploading odometer photo:', error);
            toast.error(`Erro ao salvar a foto do odômetro: ${error?.message || 'Erro desconhecido'}`);
        } finally {
            setBusy(false);
        }
    };

    const pick = async (source: 'camera' | 'gallery') => {
        try {
            if (source === 'camera') {
                const photo = await Camera.getPhoto({
                    ...CAMERA_PHOTO_LIMITS,
                    resultType: CameraResultType.Uri,
                    source: CameraSource.Camera,
                });
                if (photo.webPath) await upload(photo.webPath, photo.format);
            } else {
                const { photos } = await Camera.pickImages({ quality: 80, limit: 1 });
                if (photos[0]?.webPath) await upload(photos[0].webPath, photos[0].format);
            }
        } catch (error: any) {
            // Fechar a câmera/galeria sem escolher não é erro
            if (/cancel/i.test(String(error?.message))) return;
            console.error('Error picking odometer photo:', error);
            toast.error('Não foi possível obter a foto.');
        }
    };

    const remove = async () => {
        setBusy(true);
        try {
            await dataService.removeVehicleOdometerPhoto(visitVehicleId, type);
            discardReading();
            onChange?.(null, null);
            setConfirmingRemoval(false);
        } catch (error: any) {
            console.error('Error removing odometer photo:', error);
            toast.error(`Erro ao excluir a foto: ${error?.message || 'Erro desconhecido'}`);
        } finally {
            setBusy(false);
        }
    };

    if (!url && !isEditable) return null;

    const actionBase = 'flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider';
    const actionClass = `${actionBase} bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-300`;

    return (
        <div className="mt-2">
            {busy ? (
                <div className="flex justify-center py-2"><Loading size="sm" /></div>
            ) : url ? (
                <div className="space-y-1.5">
                    <button type="button" onClick={() => setViewing(true)} aria-label={`Ampliar foto do odômetro ${label}`} className="block w-full">
                        <img src={url} alt={`Odômetro ${label}`} className="w-full h-24 object-cover rounded-lg" />
                    </button>
                    {isEditable && (
                        <div className="grid grid-cols-2 gap-1.5">
                            <button type="button" onClick={() => setSheetOpen(true)} aria-label={`Trocar foto do odômetro ${label}`} className={actionClass}>
                                Trocar
                            </button>
                            <button type="button" onClick={() => setConfirmingRemoval(true)} aria-label={`Excluir foto do odômetro ${label}`} className={`${actionBase} bg-danger text-on-danger`}>
                                Excluir
                            </button>
                        </div>
                    )}
                </div>
            ) : (
                <button type="button" onClick={() => setSheetOpen(true)} aria-label={`Anexar foto do odômetro ${label}`} className={`w-full ${actionClass}`}>
                    <span className="material-symbols-outlined text-base">photo_camera</span>
                    Foto
                </button>
            )}

            {reading && isEditable && (
                <div role="status" className="mt-1.5 text-[11px] font-bold leading-snug text-slate-500 dark:text-slate-400">
                    {reading.status === 'reading' ? 'Lendo o Km na foto…'
                        : reading.km == null ? 'Não foi possível ler o Km na foto. Informe manualmente.'
                            : reading.km === informedKm ? 'O Km da foto confere com o informado.'
                                : (
                                    <div className="space-y-1.5">
                                        <p className={informedKm != null ? 'text-amber-600 dark:text-amber-300' : undefined}>
                                            Km lido na foto: {reading.km.toLocaleString('pt-BR')}
                                            {informedKm != null ? ` — diferente do informado (${informedKm.toLocaleString('pt-BR')}).` : '. Confira na imagem.'}
                                        </p>
                                        <div className="grid grid-cols-2 gap-1.5">
                                            <button type="button" className={actionClass} onClick={() => { const km = reading.km!; discardReading(); onUseKm?.(km); }}>
                                                Usar
                                            </button>
                                            <button type="button" className={actionClass} onClick={discardReading}>
                                                Ignorar
                                            </button>
                                        </div>
                                    </div>
                                )}
                </div>
            )}

            {sheetOpen && (
                <ImageUploadSheet
                    isOpen
                    title={`Foto do odômetro ${label}`}
                    onClose={() => setSheetOpen(false)}
                    onTakeCamera={() => pick('camera')}
                    onSelectGallery={() => pick('gallery')}
                />
            )}
            {viewing && url && <PhotoViewer src={url} alt={`Odômetro ${label}`} onClose={() => setViewing(false)} />}
            <ConfirmDeleteModal
                isOpen={confirmingRemoval}
                onClose={() => setConfirmingRemoval(false)}
                onConfirm={remove}
                title="Excluir foto"
                description={`Confirma a exclusão da foto do odômetro ${label}?`}
                isLoading={busy}
            />
        </div>
    );
};
