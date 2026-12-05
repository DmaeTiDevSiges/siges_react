import React, { useState } from 'react';
import { toast } from 'sonner';
import { dataService } from '../../../../services/dataService';
import { Modal } from '../../../../components/ui/Modal';
import { Input } from '../../../../components/ui/Input';
import type { Supplier } from '../../../../types';

interface Props {
    supplier: Partial<Supplier>;
    onClose(): void;
    onSaved(): void;
}

export const SupplierFormModal: React.FC<Props> = ({ supplier, onClose, onSaved }) => {
    const [form, setForm] = useState<Partial<Supplier>>({ isAvailable: true, ...supplier });
    const [saving, setSaving] = useState(false);
    const field = (key: 'name' | 'document' | 'contactName' | 'phone' | 'email', label: string) => (
        <Input label={label} value={form[key] || ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    );
    const save = async () => {
        if (!form.name?.trim()) { toast.error('Informe o nome do fornecedor.'); return; }
        try {
            setSaving(true);
            await dataService.saveSupplier(form);
            toast.success('Fornecedor salvo.');
            onSaved();
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao salvar o fornecedor');
        } finally {
            setSaving(false);
        }
    };
    return (
        <Modal isOpen onClose={onClose} onConfirm={save} confirmLoading={saving} title={supplier.id ? 'Editar fornecedor' : 'Novo fornecedor'} confirmLabel="Salvar">
            <div className="space-y-3">
                {field('name', 'Nome *')}
                {field('document', 'CNPJ ou CPF')}
                {field('contactName', 'Contato')}
                {field('phone', 'Telefone')}
                {field('email', 'E-mail')}
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <input type="checkbox" checked={form.isAvailable !== false} onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })} />
                    Ativo
                </label>
            </div>
        </Modal>
    );
};
