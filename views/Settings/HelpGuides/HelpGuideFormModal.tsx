import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { Select } from '../../../components/ui/Select';
import { dataService } from '../../../services/dataService';
import { getMaxUploadBytes } from '../../../services/media/r2Service';
import type { HelpGuide, HelpGuideFields } from '../../../types';
import { HELP_SCREENS } from '../../../utils/helpGuides';
import { titleFromFileName, validatePdfFile } from '../../../utils/unitDocuments';

interface HelpGuideFormModalProps {
    /** Presente na edição. */
    guide?: HelpGuide;
    topics: string[];
    onClose: () => void;
    onSaved: () => void;
}

const TITLE_MAX = 120;
const EVERYONE = 'all';

/** Inclusão e edição de um manual de uso. Montar só enquanto estiver aberto. */
export const HelpGuideFormModal: React.FC<HelpGuideFormModalProps> = ({ guide, topics, onClose, onSaved }) => {
    const [file, setFile] = useState<File | null>(null);
    const [fields, setFields] = useState<HelpGuideFields>({
        title: guide?.title ?? '',
        description: guide?.description ?? '',
        topic: guide?.topic ?? '',
        screens: guide?.screens ?? [],
        permissionKey: guide?.permissionKey ?? null,
        isAvailable: guide?.isAvailable ?? true,
    });
    const [problem, setProblem] = useState('');
    const [progress, setProgress] = useState(0);
    const [busy, setBusy] = useState(false);
    const { data: routes = [] } = useQuery({ queryKey: ['routes'], queryFn: () => dataService.getAllRoutes() });

    const set = (changes: Partial<HelpGuideFields>) => setFields(current => ({ ...current, ...changes }));

    const topicOptions = [...new Set([...topics, fields.topic])].filter(Boolean).map(topic => ({ value: topic, label: topic }));
    const audienceOptions = [
        { value: EVERYONE, label: 'Todos' },
        ...routes.map(r => ({ value: r.routeKey, label: `Quem pode cadastrar em: ${r.description}` })),
    ];
    // Rota desativada depois: continua na lista, para salvar não liberar o manual para todos.
    if (fields.permissionKey && !audienceOptions.some(o => o.value === fields.permissionKey)) {
        audienceOptions.push({ value: fields.permissionKey, label: `Quem pode cadastrar em: ${fields.permissionKey}` });
    }

    const pickFile = (picked: File | null) => {
        const error = picked ? validatePdfFile(picked, getMaxUploadBytes()) : null;
        setProblem(error ?? '');
        setFile(error ? null : picked);
        if (picked && !error && !fields.title.trim()) set({ title: titleFromFileName(picked.name).slice(0, TITLE_MAX) });
    };

    const save = async () => {
        if (!guide && !file) return setProblem('Escolha o arquivo PDF.');
        if (!fields.title.trim() || !fields.topic.trim()) return setProblem('Preencha título e assunto.');
        setProblem('');
        setBusy(true);
        try {
            if (guide) await dataService.updateHelpGuide(guide, fields, file ?? undefined, setProgress);
            else await dataService.createHelpGuide(fields, file!, setProgress);
            toast.success('Manual salvo.');
            onSaved();
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível salvar o manual.');
        } finally {
            setBusy(false);
            setProgress(0);
        }
    };

    return (
        <Modal
            isOpen
            // Durante o envio o formulário não fecha (toque fora, Esc ou voltar).
            onClose={busy ? () => { } : onClose}
            closeOnBackdrop={false}
            title={guide ? 'Editar manual' : 'Novo manual'}
            onConfirm={save}
            confirmLabel="Salvar"
            confirmLoading={busy}
            confirmLoadingLabel={file ? `Enviando ${progress}%` : 'Salvando...'}
        >
            <div className="space-y-4">
                <Input
                    label={guide ? 'Trocar o PDF (opcional)' : 'Arquivo PDF'}
                    type="file"
                    accept="application/pdf,.pdf"
                    disabled={busy}
                    className="py-2.5"
                    onChange={e => pickFile(e.target.files?.[0] ?? null)}
                />
                <Input label="Título" required maxLength={TITLE_MAX} value={fields.title} disabled={busy}
                    onChange={e => set({ title: e.target.value })} />
                <Input label="Descrição (opcional)" maxLength={200} value={fields.description} disabled={busy}
                    onChange={e => set({ description: e.target.value })} />
                <Select label="Assunto" required options={topicOptions} value={fields.topic} disabled={busy}
                    createAction={{ label: 'Novo assunto', onCreate: term => term ? set({ topic: term.slice(0, 60) }) : setProblem('Digite o nome do assunto na busca e toque em Novo assunto.') }}
                    onChange={e => set({ topic: e.target.value })} />
                <Select label='Telas com o "?" deste manual' multiple placeholder="Nenhuma" options={HELP_SCREENS} value={fields.screens} disabled={busy}
                    onChange={e => set({ screens: e.target.value })} />
                <Select label="Quem vê" options={audienceOptions} value={fields.permissionKey ?? EVERYONE} disabled={busy}
                    onChange={e => set({ permissionKey: e.target.value === EVERYONE ? null : e.target.value })} />
                <Select label="Situação" options={[{ value: 'on', label: 'Disponível na Ajuda' }, { value: 'off', label: 'Oculto' }]}
                    value={fields.isAvailable ? 'on' : 'off'} disabled={busy}
                    onChange={e => set({ isAvailable: e.target.value === 'on' })} />
                {problem && <p role="alert" className="text-label text-danger">{problem}</p>}
            </div>
        </Modal>
    );
};
