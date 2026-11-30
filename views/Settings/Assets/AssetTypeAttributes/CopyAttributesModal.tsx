import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AssetType, TypeAttributeConfig } from '../../../../types';
import { dataService } from '../../../../services/dataService';
import { attributesToCopy } from '../../../../services/assets/assetAttributesService';
import { Modal } from '../../../../components/ui/Modal';
import { SearchInput } from '../../../../components/ui/SearchInput';
import { Button } from '../../../../components/ui/Button';
import { Loading } from '../../../../components/ui/Loading';

interface CopyAttributesModalProps {
    isOpen: boolean;
    onClose: () => void;
    targetType: AssetType;
    types: AssetType[];
    targetConfigs: TypeAttributeConfig[];
    /** A tela recarrega a lista do tipo de destino. */
    onCopied: () => void;
}

type ContentProps = Omit<CopyAttributesModalProps, 'isOpen'>;

/** Montado só com o modal aberto: cada abertura começa zerada. */
const CopyAttributesContent: React.FC<ContentProps> = ({ onClose, targetType, types, targetConfigs, onCopied }) => {
    const [search, setSearch] = useState('');
    const [sourceId, setSourceId] = useState('');
    const [copying, setCopying] = useState(false);
    const copyingRef = useRef(false);

    // A chave por origem impede que uma resposta atrasada apareça na prévia de outra.
    const { data: sourceConfigs, isFetching, isError } = useQuery({
        queryKey: ['asset-types', 'attributes', sourceId],
        queryFn: () => dataService.getTypeAttributeConfigs(sourceId),
        enabled: !!sourceId,
        gcTime: 0,
        retry: false,
    });

    useEffect(() => {
        if (isError) toast.error('Erro ao carregar atributos da origem');
    }, [isError, sourceId]);

    const term = search.trim().toLowerCase();
    const sources = types.filter(type => type.id !== targetType.id
        && `${type.code || ''} ${type.description || ''}`.toLowerCase().includes(term));
    const missing = sourceConfigs ? attributesToCopy(sourceConfigs, targetConfigs) : [];
    const existingCount = sourceConfigs ? sourceConfigs.filter(c => !c.isDeleted).length - missing.length : 0;

    const handleCopy = async () => {
        if (copyingRef.current) return;
        copyingRef.current = true;
        setCopying(true);
        try {
            const count = await dataService.copyTypeAttributes(sourceId, targetType.id);
            toast.success(`${count} atributo(s) copiado(s)`);
            onCopied();
            onClose();
        } catch (error) {
            console.error('Error copying attributes:', error);
            toast.error('Erro ao copiar atributos');
        } finally {
            copyingRef.current = false;
            setCopying(false);
        }
    };

    return (
        <div className="space-y-4">
            <p className="text-sm text-slate-500 dark:text-slate-400">
                Acrescenta a <strong>{targetType.description}</strong> os atributos que faltam. Os atuais não mudam.
            </p>
            <SearchInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar tipo..."
            />
            <div className="max-h-56 overflow-y-auto space-y-2">
                {sources.length === 0 ? (
                    <div className="text-center py-6 text-slate-500 text-sm">Nenhum tipo encontrado</div>
                ) : sources.map(type => (
                    <button
                        key={type.id}
                        type="button"
                        aria-pressed={sourceId === type.id}
                        onClick={() => setSourceId(type.id)}
                        disabled={copying}
                        className={`w-full text-left p-3 rounded-xl border transition-colors ${sourceId === type.id
                            ? 'border-primary bg-primary/10'
                            : 'border-slate-200 dark:border-slate-700 hover:border-primary'}`}
                    >
                        <div className="font-medium text-sm text-slate-900 dark:text-white">{type.description}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{type.code}</div>
                    </button>
                ))}
            </div>

            {sourceId && isFetching && (
                <div className="py-4 flex justify-center"><Loading size="sm" /></div>
            )}
            {sourceId && !isFetching && sourceConfigs && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3">
                    <p className="text-sm font-medium text-slate-900 dark:text-white">
                        {`${missing.length} a acrescentar · ${existingCount} já existem`}
                    </p>
                    <ul className="mt-2 max-h-32 overflow-y-auto text-xs text-slate-600 dark:text-slate-300 space-y-1">
                        {missing.map(config => <li key={config.attributeId}>{config.label}</li>)}
                    </ul>
                </div>
            )}

            <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={onClose}>Cancelar</Button>
                <Button size="sm" onClick={handleCopy} loading={copying} disabled={isFetching || missing.length === 0}>
                    Copiar
                </Button>
            </div>
        </div>
    );
};

export const CopyAttributesModal: React.FC<CopyAttributesModalProps> = ({ isOpen, ...props }) => (
    <Modal
        isOpen={isOpen}
        onClose={props.onClose}
        title="Copiar de outro tipo"
        maxWidth="lg"
        fullScreenMobile
        hideCancelButton
    >
        {isOpen && <CopyAttributesContent {...props} />}
    </Modal>
);
