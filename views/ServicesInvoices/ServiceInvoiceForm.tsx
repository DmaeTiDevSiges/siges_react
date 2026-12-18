/**
 * NF de serviço: "Salvar rascunho" ou "Finalizar" (exige o PDF). Só a finalizada
 * pode ser associada aos serviços das visitas, e ela não se edita mais.
 */
import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Modal } from '../../components/ui/Modal';
import { getBrazilDateInputValue } from '../../utils/formatters';
import { usePermissions } from '../../contexts/PermissionsContext';
import { useBackToClose } from '../../hooks/useBackToClose';
import { acceptsType } from '../../utils/suppliers';
import { SupplierFormModal } from '../Settings/Materials/Invoices/SupplierFormModal';
import { InvoiceAttachmentButton } from '../Settings/Materials/Invoices/InvoiceAttachmentButton';
import { brl, caretAtEnd, maskedNumber, twoDecimals } from '../Settings/Materials/Invoices/format';
import type { ServiceInvoice, ServiceInvoiceInput, Supplier } from '../../types';

interface Props {
    initial?: ServiceInvoice;
    onSaved(): void;
    onCancel(): void;
}

export const ServiceInvoiceForm: React.FC<Props> = ({ initial, onSaved, onCancel }) => {
    const queryClient = useQueryClient();
    const { canCreate } = usePermissions();
    const [savedId, setSavedId] = useState<string | null>(initial?.id || null);
    const [supplierId, setSupplierId] = useState(initial?.supplierId || '');
    const [number, setNumber] = useState(initial?.number || '');
    const [issuedAt, setIssuedAt] = useState(initial?.issuedAt || getBrazilDateInputValue());
    const [description, setDescription] = useState(initial?.description || '');
    const [amount, setAmount] = useState(initial?.amount || 0);
    const [file, setFile] = useState<File | undefined>();
    /** PDF já enviado: a nova tentativa não sobe de novo. */
    const [uploaded, setUploaded] = useState<{ path: string; name: string } | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const [newSupplier, setNewSupplier] = useState<string | null>(null);
    const [confirming, setConfirming] = useState(false);
    const [saving, setSaving] = useState(false);
    useBackToClose(true, onCancel);

    const { data: suppliers = [] } = useQuery({ queryKey: ['materialSuppliers'], queryFn: () => dataService.getSuppliers() });

    const selectNewSupplier = (saved: Supplier) => {
        queryClient.setQueryData<Supplier[]>(['materialSuppliers'], (list = []) => [...list.filter(s => s.id !== saved.id), saved]);
        queryClient.invalidateQueries({ queryKey: ['materialSuppliers'] });
        setSupplierId(saved.id);
        setNewSupplier(null);
    };

    const buildInput = (): ServiceInvoiceInput | null => {
        if (!supplierId || !number.trim() || !issuedAt || !description.trim() || !(amount > 0)) {
            toast.error('Informe prestador, número, data de emissão, descrição e valor.');
            return null;
        }
        return { supplierId, number, issuedAt, description, amount, file: undefined, filePath: uploaded?.path ?? initial?.filePath, fileName: uploaded?.name ?? initial?.fileName };
    };

    const hasPdf = () => {
        const name = file ? file.name : uploaded?.path ?? initial?.filePath;
        if (name?.toLowerCase().endsWith('.pdf')) return true;
        toast.error('Anexe o PDF da NF para finalizar.');
        return false;
    };

    const submit = async (finalize: boolean) => {
        setConfirming(false);
        const input = buildInput();
        if (!input) return;
        try {
            setSaving(true);
            if (file) {
                const path = await dataService.uploadServiceInvoiceFile(file);
                setUploaded({ path, name: file.name });
                setFile(undefined);
                input.filePath = path;
                input.fileName = file.name;
            }
            const id = await dataService.saveServiceInvoice(savedId, input);
            // Se a finalização falhar, a nova tentativa grava o mesmo rascunho.
            setSavedId(id);
            if (finalize) await dataService.finalizeServiceInvoice(id);
            toast.success(finalize ? 'NF finalizada.' : 'Rascunho salvo.');
            queryClient.invalidateQueries({ queryKey: ['servicesInvoices'] });
            onSaved();
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao salvar a NF');
        } finally {
            setSaving(false);
        }
    };

    const pdfName = file ? file.name : uploaded ? uploaded.name : initial?.filePath ? (initial.fileName || 'nota.pdf') : '';

    return (
        <div className="space-y-4 p-4">
            <h2 className="text-lg font-black text-slate-900 dark:text-white">{savedId ? 'NF de serviço' : 'Nova NF de serviço'}</h2>
            <Select createAction={canCreate('services_invoices') ? { label: 'Cadastrar novo prestador', onCreate: setNewSupplier } : undefined}
                label="Prestador *" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} placeholder="Selecione o prestador">
                <option value="">Selecione...</option>
                {suppliers.filter(s => (s.isAvailable && acceptsType(s, 'service')) || s.id === supplierId).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <div className="grid grid-cols-2 gap-3">
                <Input label="Número da NF *" value={number} onChange={(e) => setNumber(e.target.value)} />
                <Input label="Emissão *" type="date" value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} />
            </div>
            <Input label="Descrição *" value={description} onChange={(e) => setDescription(e.target.value)} />
            <Input label="Valor da NF *" inputMode="numeric" className="text-right" onFocus={caretAtEnd} onClick={caretAtEnd}
                leftIcon={<span className="text-sm font-bold opacity-50" aria-hidden="true">R$</span>}
                value={twoDecimals(amount)} onChange={(e) => setAmount(maskedNumber(e.target.value))} />
            <div className="flex flex-col gap-1.5">
                <span className="text-xs font-bold uppercase text-slate-500">PDF da NF *</span>
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 dark:text-slate-200">
                    {initial?.filePath && !file && <InvoiceAttachmentButton iconOnly filePath={initial.filePath} invoiceNumber={initial.number} />}
                    <span className="min-w-0 flex-1 truncate">{pdfName || 'Nenhum PDF anexado'}</span>
                    <input ref={fileInput} type="file" accept="application/pdf" aria-label="PDF da NF *" className="hidden"
                        onChange={(e) => { setFile(e.target.files?.[0] || file); e.target.value = ''; }} />
                    <Button size="sm" variant="secondary" onClick={() => fileInput.current?.click()}>{pdfName ? 'Trocar PDF' : 'Escolher PDF'}</Button>
                </div>
            </div>

            <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={onCancel} disabled={saving}>Voltar</Button>
                <Button variant="secondary" onClick={() => submit(false)} loading={saving}>Salvar rascunho</Button>
                <Button onClick={() => { if (buildInput() && hasPdf()) setConfirming(true); }} disabled={saving}>Finalizar</Button>
            </div>

            {newSupplier !== null && <SupplierFormModal supplier={{ name: newSupplier }} defaultType="service" onClose={() => setNewSupplier(null)} onSaved={selectNewSupplier} />}
            <Modal isOpen={confirming} onClose={() => setConfirming(false)} onConfirm={() => submit(true)} title="Finalizar a NF?"
                message={`NF ${number.trim()} · ${brl(amount)}. Depois de finalizada, a NF poderá ser associada aos serviços das visitas e não poderá ser editada.`}
                confirmLabel="Finalizar NF" cancelLabel="Voltar" />
        </div>
    );
};
