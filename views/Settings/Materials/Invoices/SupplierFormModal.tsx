import React, { useState } from 'react';
import { toast } from 'sonner';
import { dataService } from '../../../../services/dataService';
import { Modal } from '../../../../components/ui/Modal';
import { Input } from '../../../../components/ui/Input';
import { AlertModal } from '../../../../components/ui/AlertModal';
import { usePermissions } from '../../../../contexts/PermissionsContext';
import type { Supplier, SupplierType } from '../../../../types';
import { SUPPLIER_TYPE_LABEL, SupplierTypeConflictError } from '../../../../utils/suppliers';
import { isValidCpfCnpj, maskCpfCnpj, maskPhone } from '../../../../utils/masks';
import { isValidPhone } from '../../../../utils/validators';

interface Props {
    supplier: Partial<Supplier>;
    /** Tipo sugerido no cadastro novo, conforme a tela que abriu. */
    defaultType?: SupplierType;
    onClose(): void;
    onSaved(saved: Supplier): void;
}

export const SupplierFormModal: React.FC<Props> = ({ supplier, defaultType = 'supplier', onClose, onSaved }) => {
    // Só os tipos que o usuário pode gravar (mesma regra do banco), mais o atual do cadastro.
    const { canCreate, canEdit } = usePermissions();
    const can = (key: string) => canCreate(key) || canEdit(key);
    const allowed = (Object.keys(SUPPLIER_TYPE_LABEL) as SupplierType[]).filter(type => type === supplier.supplierType
        || (type !== 'service' && type !== 'both' ? can('materials_invoices') : type === 'service' ? can('services_invoices') : can('materials_invoices') && can('services_invoices')));
    const initialType = allowed.includes(defaultType) ? defaultType : allowed[0];
    const [form, setForm] = useState<Partial<Supplier>>({
        isAvailable: true, supplierType: initialType, ...supplier,
        document: maskCpfCnpj(supplier.document || ''), phone: maskPhone(supplier.phone || ''),
    });
    const [errors, setErrors] = useState<{ document?: string; phone?: string }>({});
    const [saving, setSaving] = useState(false);
    const [conflict, setConflict] = useState<SupplierTypeConflictError | null>(null);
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
            if (error instanceof SupplierTypeConflictError) { setConflict(error); return; }
            toast.error(error?.message || 'Erro ao salvar o fornecedor');
        } finally {
            setSaving(false);
        }
    };
    const applyBoth = async () => {
        if (!conflict) return;
        try {
            setSaving(true);
            const saved = await dataService.addSupplierType(conflict.supplierId, form.supplierType || defaultType);
            toast.success('Cadastro atualizado para ambos.');
            onSaved(saved);
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao atualizar o cadastro');
        } finally {
            setSaving(false);
            setConflict(null);
        }
    };
    return (
        <>
        <Modal isOpen onClose={onClose} onConfirm={save} confirmLoading={saving} title={supplier.id ? 'Editar fornecedor' : 'Novo fornecedor'} confirmLabel="Salvar">
            <div className="space-y-3">
                <fieldset>
                    <legend className="text-xs font-bold uppercase text-slate-500">Tipo *</legend>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2">
                        {allowed.map(type => (
                            <label key={type} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                                <input type="radio" name="supplier-type" checked={form.supplierType === type} onChange={() => setForm({ ...form, supplierType: type })} />
                                {SUPPLIER_TYPE_LABEL[type]}
                            </label>
                        ))}
                    </div>
                </fieldset>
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
        <AlertModal
            isOpen={!!conflict}
            onClose={() => setConflict(null)}
            title="CNPJ/CPF já cadastrado"
            icon="group"
            description={`${conflict?.supplierName} já está cadastrado com outro tipo. Usar para ambos?`}
            primaryAction={{ label: 'Usar para ambos', onClick: applyBoth, variant: 'primary' }}
            secondaryAction={{ label: 'Voltar', onClick: () => setConflict(null) }}
            isLoading={saving}
        />
        </>
    );
};
