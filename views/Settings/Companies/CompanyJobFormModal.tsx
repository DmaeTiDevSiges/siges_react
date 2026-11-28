import React, { useState } from 'react';
import type { CompanyJob } from '../../../types';
import { Input } from '../../../components/ui/Input';
import { Modal } from '../../../components/ui/Modal';
import { ButtonSave } from '../../../components/ui/ButtonSave';
import { JOB_DESCRIPTION_MAX } from '../../../utils/companyJobs';

export type CompanyJobFormInput = Pick<CompanyJob, 'code' | 'description'>;

interface CompanyJobFormModalProps {
    /** Cargo em edição; ausente = novo. */
    initial?: CompanyJob | null;
    /** Rejeita quando não salvou: o formulário continua aberto. */
    onSave: (input: CompanyJobFormInput) => Promise<void>;
    onClose: () => void;
}

export const CompanyJobFormModal: React.FC<CompanyJobFormModalProps> = ({ initial, onSave, onClose }) => {
    const [code, setCode] = useState(initial?.code || '');
    const [description, setDescription] = useState(initial?.description || '');
    const [isSaving, setIsSaving] = useState(false);

    const handleSubmit = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (isSaving || !code.trim() || !description.trim()) return;
        setIsSaving(true);
        try {
            await onSave({ code: code.trim(), description: description.trim() });
        } catch {
            // O erro já foi mostrado por quem salvou.
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Modal isOpen onClose={onClose} title={initial ? 'Editar Cargo' : 'Novo Cargo'} maxWidth="md">
            <form onSubmit={handleSubmit} className="flex flex-col">
                <div className="p-4 space-y-5">
                    <Input
                        label="Código"
                        placeholder="Ex: TEC-II"
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase())}
                        required
                    />
                    <Input
                        label="Descrição"
                        placeholder="Ex: Técnico II"
                        maxLength={JOB_DESCRIPTION_MAX}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        required
                    />
                </div>
                <ButtonSave onSave={handleSubmit} onCancel={onClose} isSaving={isSaving} />
            </form>
        </Modal>
    );
};
