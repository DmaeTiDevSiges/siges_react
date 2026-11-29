import React, { useState } from 'react';
import { toast } from 'sonner';
import type { UnitDocument, UnitDocumentFields, UnitDocumentType } from '../../types';
import { dataService } from '../../services/dataService';
import { getMaxUploadBytes } from '../../services/media/r2Service';
import { titleFromFileName, validatePdfFile } from '../../utils/unitDocuments';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';

interface UnitDocumentFormModalProps {
    isOpen: boolean;
    unitId: string;
    types: UnitDocumentType[];
    /** Presente na edição; o arquivo não é trocado. */
    document?: UnitDocument;
    onClose: () => void;
    onSaved: () => void;
}

/** Inclusão e edição de um documento. Montar de novo a cada abertura. */
export const UnitDocumentFormModal: React.FC<UnitDocumentFormModalProps> = ({
    isOpen, unitId, types, document: current, onClose, onSaved,
}) => {
    const [file, setFile] = useState<File | null>(null);
    const [typeId, setTypeId] = useState(current?.typeId ?? '');
    const [title, setTitle] = useState(current?.title ?? '');
    const [documentDate, setDocumentDate] = useState(current?.documentDate ?? '');
    const [expiresAt, setExpiresAt] = useState(current?.expiresAt ?? '');
    const [problem, setProblem] = useState('');
    const [progress, setProgress] = useState(0);
    const [busy, setBusy] = useState(false);

    const options = types.map(type => ({ value: type.id, label: type.description }));
    // Tipo excluído depois do envio: continua disponível para o próprio documento.
    if (current && !types.some(type => type.id === current.typeId)) {
        options.push({ value: current.typeId, label: current.typeDescription });
    }

    const pickFile = (picked: File | null) => {
        const error = picked ? validatePdfFile(picked, getMaxUploadBytes()) : null;
        setProblem(error ?? '');
        setFile(error ? null : picked);
        if (picked && !error && !title.trim()) setTitle(titleFromFileName(picked.name));
    };

    const save = async () => {
        if (!current && !file) {
            setProblem('Escolha o arquivo PDF.');
            return;
        }
        if (!typeId || !title.trim() || !documentDate) {
            setProblem('Preencha tipo, título e data do documento.');
            return;
        }
        if (expiresAt && expiresAt < documentDate) {
            setProblem('A validade não pode ser anterior à data do documento.');
            return;
        }
        setProblem('');
        setBusy(true);
        const fields: UnitDocumentFields = { typeId, title: title.trim(), documentDate, expiresAt: expiresAt || null };
        try {
            if (current) await dataService.updateUnitDocument(current.id, fields);
            else await dataService.uploadUnitDocument(unitId, fields, file!, setProgress);
            toast.success('Documento salvo.');
            onSaved();
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível salvar o documento.');
        } finally {
            setBusy(false);
            setProgress(0);
        }
    };

    return (
        <Modal
            isOpen={isOpen}
            // Durante o envio o formulário não fecha (toque fora, Esc ou voltar).
            onClose={busy ? () => { } : onClose}
            title={current ? 'Editar documento' : 'Novo documento'}
            onConfirm={save}
            confirmLabel="Salvar"
            confirmLoading={busy}
            confirmLoadingLabel={current ? 'Salvando...' : `Enviando ${progress}%`}
        >
            <div className="space-y-4">
                {!current && (
                    <Input
                        label="Arquivo PDF"
                        type="file"
                        accept="application/pdf,.pdf"
                        disabled={busy}
                        className="py-2.5"
                        onChange={e => pickFile(e.target.files?.[0] ?? null)}
                    />
                )}
                <Select label="Tipo" required options={options} value={typeId} disabled={busy}
                    onChange={e => setTypeId(e.target.value)} />
                <Input label="Título" required maxLength={200} value={title} disabled={busy}
                    onChange={e => setTitle(e.target.value)} />
                <Input label="Data do documento" required type="date" value={documentDate} disabled={busy}
                    onChange={e => setDocumentDate(e.target.value)} />
                <Input label="Validade (opcional)" type="date" value={expiresAt} disabled={busy}
                    onChange={e => setExpiresAt(e.target.value)} />
                {problem && <p role="alert" className="text-sm font-medium text-red-500">{problem}</p>}
            </div>
        </Modal>
    );
};
