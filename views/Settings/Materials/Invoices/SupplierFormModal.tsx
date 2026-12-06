import React, { useState } from 'react';
import { toast } from 'sonner';
import { dataService } from '../../../../services/dataService';
import { Modal } from '../../../../components/ui/Modal';
import { Input } from '../../../../components/ui/Input';
import type { Supplier } from '../../../../types';
import { isValidCpfCnpj, maskCpfCnpj, maskPhone } from '../../../../utils/masks';
import { isValidPhone } from '../../../../utils/validators';

interface Props {
    supplier: Partial<Supplier>;
    onClose(): void;
    onSaved(saved: Supplier): void;
}

export const SupplierFormModal: React.FC<Props> = ({ supplier, onClose, onSaved }) => {
    const [form, setForm] = useState<Partial<Supplier>>({
        isAvailable: true, ...supplier,
        document: maskCpfCnpj(supplier.document || ''), phone: maskPhone(supplier.phone || ''),
    });
    const [errors, setErrors] = useState<{ document?: string; phone?: string }>({});
    const [saving, setSaving] = useState(false);
    const field = (key: 'name' | 'contactName' | 'email', label: string) => (
        <Input label={label} value={form[key] || ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    );
    const masked = (key: 'document' | 'phone', label: string, mask: (v: string) => string, placeholder: string) => (
        <Input label={label} inputMode="numeric" placeholder={placeholder} value={form[key] || ''} error={errors[key]}
            onChange={(e) => { setForm({ ...form, [key]: mask(e.target.value) }); setErrors(prev => ({ ...prev, [key]: undefined })); }} />
    );
    const validate = (): boolean => {
        const doc = (form.document || '').replace(/\D/g, '');
        const next = {
            document: !doc ? 'Informe o CNPJ ou CPF.' : isValidCpfCnpj(doc) ? undefined : doc.length > 11 ? 'CNPJ inválido.' : 'CPF inválido.',
            phone: form.phone && !isValidPhone(form.phone) ? 'Telefone incompleto.' : undefined,
        };
        setErrors(next);
        return !next.document && !next.phone;
    };
    const save = async () => {
        const valid = validate();
        if (!form.name?.trim()) { toast.error('Informe o nome do fornecedor.'); return; }
        if (!valid) return;
        try {
            setSaving(true);
            const saved = await dataService.saveSupplier(form);
            toast.success('Fornecedor salvo.');
            onSaved(saved);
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
                {masked('document', 'CNPJ ou CPF *', maskCpfCnpj, '00.000.000/0000-00')}
                {field('contactName', 'Contato')}
                {masked('phone', 'Telefone', maskPhone, '(00) 00000-0000')}
                {field('email', 'E-mail')}
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <input type="checkbox" checked={form.isAvailable !== false} onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })} />
                    Ativo
                </label>
            </div>
        </Modal>
    );
};
