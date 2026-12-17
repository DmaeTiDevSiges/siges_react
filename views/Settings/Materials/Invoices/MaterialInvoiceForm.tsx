/**
 * Compra direta: nota de entrada com vários itens. "Salvar rascunho" não mexe no
 * estoque; "Dar Entrada" atualiza o saldo do almoxarifado.
 */
import { InvoiceAttachmentButton } from './InvoiceAttachmentButton';
import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../../../services/dataService';
import { Button } from '../../../../components/ui/Button';
import { Input } from '../../../../components/ui/Input';
import { SearchInput } from '../../../../components/ui/SearchInput';
import { Select } from '../../../../components/ui/Select';
import { Modal } from '../../../../components/ui/Modal';
import { formatDateInBrazil, getBrazilDateInputValue } from '../../../../utils/formatters';
import { acceptsType } from '../../../../utils/suppliers';
import { usePermissions } from '../../../../contexts/PermissionsContext';
import { MaterialForm } from '../MaterialForm';
import { SupplierFormModal } from './SupplierFormModal';
import type { Material, MaterialInvoice, MaterialInvoiceInput, Supplier } from '../../../../types';
import { brl, caretAtEnd, maskedNumber, qty, twoDecimals } from './format';

/** Espera a pausa na digitação: uma consulta por termo, não por letra. */
const SEARCH_DELAY_MS = 400;

interface MaterialInvoiceFormProps {
    invoiceId?: string;
    initial?: MaterialInvoice;
    onSaved(): void;
    onCancel(): void;
}

interface Row {
    key: string;
    id?: string;
    materialId: string;
    description: string;
    code?: string;
    unit?: string;
    quantity: number;
    unitPrice: number;
    /** Já consumido nas visitas (nota finalizada). */
    used: number;
}

export const MaterialInvoiceForm: React.FC<MaterialInvoiceFormProps> = ({ invoiceId, initial, onSaved, onCancel }) => {
    const queryClient = useQueryClient();
    const isFinalized = initial?.status === 'finalized';
    const [savedId, setSavedId] = useState<string | null>(invoiceId || initial?.id || null);
    const [supplierId, setSupplierId] = useState(initial?.supplierId || '');
    const [number, setNumber] = useState(initial?.number || '');
    const [series, setSeries] = useState(initial?.series || '');
    const [issuedAt, setIssuedAt] = useState(initial ? initial.issuedAt : getBrazilDateInputValue());
    const [warehouseId, setWarehouseId] = useState(initial?.warehouseId || '');
    const [file, setFile] = useState<File | undefined>();
    const fileInput = useRef<HTMLInputElement>(null);
    const nextKey = useRef(0);
    const [rows, setRows] = useState<Row[]>(() => (initial?.items || []).map(item => ({
        key: item.id || `i${nextKey.current++}`,
        id: item.id,
        materialId: item.materialId,
        description: item.materialDescription || 'Material',
        code: item.materialCode,
        unit: item.unit,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        used: isFinalized && item.balance !== undefined ? item.quantity - item.balance : 0,
    })));
    const [search, setSearch] = useState('');
    const [results, setResults] = useState<Material[]>([]);
    const searchSeq = useRef(0);
    /** Termo cuja busca já terminou: só então se sabe que o material não apareceu. */
    const [searched, setSearched] = useState('');
    const [creating, setCreating] = useState(false);
    const { canCreate, canEdit } = usePermissions();
    const canNewMaterial = canCreate('materials_create_edit_delete') && canEdit('materials_create_edit_delete');
    /** Nome digitado no filtro quando se vai cadastrar um fornecedor. */
    const [newSupplier, setNewSupplier] = useState<string | null>(null);
    const [confirming, setConfirming] = useState(false);
    const [saving, setSaving] = useState(false);
    const hasUse = rows.some(r => r.used > 0);

    const { data: suppliers = [] } = useQuery({ queryKey: ['materialSuppliers'], queryFn: () => dataService.getSuppliers() });
    const { data: invoicesList = [] } = useQuery({ queryKey: ['materialInvoices'], queryFn: () => dataService.getMaterialInvoices() });
    const { data: warehouses = [] } = useQuery({ queryKey: ['warehouses', 'invoiceForm'], queryFn: () => dataService.getWarehouses() });

    const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(searchTimer.current), []);

    const runSearch = async (term: string, seq: number) => {
        try {
            const found = await dataService.getAvailableMaterials(term.trim(), 0, 20);
            if (seq === searchSeq.current) { setResults(found); setSearched(term.trim()); }
        } catch {
            if (seq === searchSeq.current) toast.error('Erro ao buscar materiais');
        }
    };

    const handleSearch = (term: string) => {
        setSearch(term);
        const seq = ++searchSeq.current;
        setSearched('');
        clearTimeout(searchTimer.current);
        if (term.trim().length < 2) { setResults([]); return; }
        searchTimer.current = setTimeout(() => runSearch(term, seq), SEARCH_DELAY_MS);
    };

    const addMaterial = (material: Material) => {
        setRows(prev => [...prev, { key: `i${nextKey.current++}`, materialId: material.id, description: material.description, code: material.code, unit: material.unit, quantity: 0, unitPrice: material.priceUnit || 0, used: 0 }]);
    };

    const createMaterial = async (data: Partial<Material>) => {
        try {
            const created = await dataService.createMaterial(data);
            addMaterial(created);
            setCreating(false);
            handleSearch('');
            toast.success('Material cadastrado e incluído na nota.');
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao cadastrar o material');
        }
    };

    const selectNewSupplier = (saved: Supplier) => {
        // Entra na lista já, sem esperar a releitura, para aparecer selecionado.
        queryClient.setQueryData<Supplier[]>(['materialSuppliers'], (list = []) => [...list.filter(s => s.id !== saved.id), saved]);
        queryClient.invalidateQueries({ queryKey: ['materialSuppliers'] });
        setSupplierId(saved.id);
        setNewSupplier(null);
    };

    const update = (key: string, patch: Partial<Row>) => setRows(prev => prev.map(r => (r.key === key ? { ...r, ...patch } : r)));

    const values = rows.map(r => ({ ...r, q: r.quantity, p: r.unitPrice }));
    const totalQuantity = values.reduce((sum, r) => sum + (r.q || 0), 0);
    const totalValue = values.reduce((sum, r) => sum + (r.q || 0) * (r.p || 0), 0);

    const buildInput = (): MaterialInvoiceInput | null => {
        if (!supplierId || !number.trim() || !issuedAt || !warehouseId || rows.length === 0) {
            toast.error('Informe fornecedor, número, data de emissão, almoxarifado e ao menos um item.');
            return null;
        }
        // Mesma regra do banco, mas sem olhar a série: fornecedor + número iguais = nota repetida.
        const norm = (v: string) => v.toLowerCase().replace(/[^0-9a-z]/g, '').replace(/^0+/, '');
        const dup = invoicesList.find(i => !i.isOpening && i.status !== 'cancelled' && i.id !== savedId && i.id !== invoiceId
            && i.supplierId === supplierId && norm(i.number) === norm(number));
        if (dup) {
            toast.error('Já existe uma NF com este número para o fornecedor selecionado.');
            return null;
        }
        const invalid = values.find(r => !(r.q > 0) || !(r.p >= 0));
        if (invalid) {
            toast.error(`Informe quantidade e valor unitário de ${invalid.description}.`);
            return null;
        }
        const below = values.find(r => r.q < r.used);
        if (below) {
            toast.error(`${below.description}: já foram usados ${qty(below.used)}.`);
            return null;
        }
        return {
            supplierId, number, series, issuedAt, warehouseId, file,
            filePath: initial?.filePath, fileName: initial?.fileName,
            items: values.map(r => ({ id: r.id, materialId: r.materialId, quantity: r.q, unitPrice: r.p })),
        };
    };

    // Só dá entrada com o PDF da nota (migration 20261241).
    const hasPdf = () => {
        const name = file ? file.name : initial?.filePath;
        if (name?.toLowerCase().endsWith('.pdf')) return true;
        toast.error('Anexe o PDF da NF para dar entrada.');
        return false;
    };

    const submit = async (finalize: boolean) => {
        setConfirming(false);
        const input = buildInput();
        if (!input) return;
        try {
            setSaving(true);
            const id = await dataService.saveMaterialInvoice(savedId, input);
            // Se a finalização falhar, uma nova tentativa corrige o mesmo rascunho.
            setSavedId(id);
            if (finalize) await dataService.finalizeMaterialInvoice(id);
            toast.success(finalize ? 'Entrada no estoque realizada!' : 'Nota salva.');
            queryClient.invalidateQueries({ queryKey: ['materialInvoices'] });
            onSaved();
        } catch (error: any) {
            toast.error(error?.message || 'Erro ao salvar a nota');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-4 p-4">
            <h2 className="text-lg font-black text-slate-900 dark:text-white">{savedId ? 'NF de entrada' : 'Nova NF de entrada'}</h2>
            <Select createAction={canCreate('materials_invoices') ? { label: 'Cadastrar novo fornecedor', onCreate: setNewSupplier } : undefined}
                label="Fornecedor *" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} placeholder="Selecione o fornecedor">
                <option value="">Selecione...</option>
                {suppliers.filter(s => (s.isAvailable && acceptsType(s, 'supplier')) || s.id === supplierId).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <Input label="Número da NF *" value={number} onChange={(e) => setNumber(e.target.value)} />
                <Input label="Série" value={series} onChange={(e) => setSeries(e.target.value)} />
                <Input label="Emissão *" type="date" value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} />
            </div>
            <Select label="Almoxarifado *" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} placeholder="Selecione o almoxarifado" disabled={hasUse}>
                <option value="">Selecione...</option>
                {warehouses.map(w => <option key={w.id} value={w.id}>{w.description}</option>)}
            </Select>
            <div className="flex flex-col gap-1.5">
                <span className="text-xs font-bold uppercase text-slate-500">PDF da NF *</span>
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700">
                    {initial?.filePath && !file && <InvoiceAttachmentButton iconOnly filePath={initial.filePath} invoiceNumber={initial.number} />}
                    <span className="min-w-0 flex-1 truncate">
                        {file ? file.name : initial?.filePath ? (initial.fileName || 'nota.pdf') : 'Nenhum PDF anexado'}
                    </span>
                    <input ref={fileInput} type="file" accept="application/pdf" aria-label="PDF da NF *" className="hidden"
                        onChange={(e) => { setFile(e.target.files?.[0] || file); e.target.value = ''; }} />
                    <Button size="sm" variant="secondary" onClick={() => fileInput.current?.click()}>
                        {file || initial?.filePath ? 'Trocar PDF' : 'Escolher PDF'}
                    </Button>
                </div>
            </div>

            <section className="space-y-2" aria-label="Itens da nota">
                <h3 className="text-[11px] font-black text-slate-500 uppercase tracking-widest">Materiais da nota</h3>
                <SearchInput placeholder="Buscar material por nome ou código" value={search} onChange={(e) => handleSearch(e.target.value)} onClear={() => handleSearch('')} />
                {results.length > 0 && (
                    <ul className="max-h-72 overflow-y-auto space-y-1" aria-label="Resultados da busca">
                        {results.map(m => {
                            const added = rows.some(r => r.materialId === m.id);
                            return (
                                <li key={m.id}>
                                    <button type="button" disabled={added} onClick={() => addMaterial(m)}
                                        aria-label={added ? `${m.description} já está na nota` : `Incluir ${m.description}`}
                                        className="flex w-full items-center justify-between gap-2 text-left px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 disabled:opacity-60">
                                        <span>{m.code} · {m.description}</span>
                                        <span className={`material-symbols-outlined text-[20px] ${added ? 'text-emerald-500' : 'text-primary'}`} aria-hidden="true">{added ? 'check_circle' : 'add_circle'}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
                {searched && searched === search.trim() && (
                    <div className="space-y-2">
                        {results.length === 0 && <p className="text-sm text-slate-400">Nenhum material encontrado.</p>}
                        {canNewMaterial && <Button variant="dashed" fullWidth onClick={() => setCreating(true)}>+ Cadastrar novo material</Button>}
                    </div>
                )}
                {values.map(r => (
                    <div key={r.key} className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-card-dark p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{r.code ? `${r.code} - ` : ''}{r.description}</p>
                            <button type="button" aria-label={`Remover ${r.description}`} disabled={r.used > 0} onClick={() => setRows(prev => prev.filter(x => x.key !== r.key))} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-600 hover:bg-red-700 text-white disabled:opacity-30">
                                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                            </button>
                        </div>
                        <div className="grid grid-cols-3 gap-3 items-end">
                            <Input label="Qtde" aria-label={`Quantidade de ${r.description}`} inputMode="numeric" className="text-right" onFocus={caretAtEnd} onClick={caretAtEnd} rightIcon={r.unit ? <span className="text-sm font-bold opacity-50">{r.unit}</span> : undefined} value={twoDecimals(r.quantity)} onChange={(e) => update(r.key, { quantity: maskedNumber(e.target.value) })} />
                            <Input label="Valor unit." aria-label={`Valor unitário de ${r.description}`} inputMode="numeric" className="text-right" onFocus={caretAtEnd} onClick={caretAtEnd} leftIcon={<span className="text-sm font-bold opacity-50" aria-hidden="true">R$</span>} value={twoDecimals(r.unitPrice)} disabled={r.used > 0} onChange={(e) => update(r.key, { unitPrice: maskedNumber(e.target.value) })} />
                            <p className="text-sm font-bold text-primary text-right">{brl((r.q || 0) * (r.p || 0))}</p>
                        </div>
                        {r.used > 0 && <p className="text-xs text-amber-600">Já usados nas visitas: {qty(r.used)}</p>}
                    </div>
                ))}
            </section>

            <p data-testid="invoice-totals" className="text-sm font-bold text-slate-700 dark:text-slate-200">
                {rows.length} {rows.length === 1 ? 'item' : 'itens'} · quantidade {qty(totalQuantity)} · {brl(totalValue)}
            </p>
            {isFinalized && initial?.issuedAt && <p className="text-xs text-slate-500">Nota emitida em {formatDateInBrazil(initial.issuedAt, 'date')}, já com entrada no estoque.</p>}

            <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={onCancel} disabled={saving}>Voltar</Button>
                <Button variant={isFinalized ? 'primary' : 'secondary'} onClick={() => submit(false)} loading={saving}>
                    {isFinalized ? 'Salvar alterações' : 'Salvar rascunho'}
                </Button>
                {!isFinalized && <Button onClick={() => { if (buildInput() && hasPdf()) setConfirming(true); }} disabled={saving}>Dar Entrada</Button>}
            </div>

            {newSupplier !== null && <SupplierFormModal supplier={{ name: newSupplier }} defaultType="supplier" onClose={() => setNewSupplier(null)} onSaved={selectNewSupplier} />}

            <Modal isOpen={creating} onClose={() => setCreating(false)} title="Novo Material" maxWidth="lg" noPadding hideCancelButton>
                {creating && (
                    <div className="max-h-[70vh] flex flex-col overflow-y-auto">
                        <p className="px-4 pt-3 text-xs font-bold text-amber-600">A quantidade desta nota entra no estoque ao finalizar: deixe a Quantidade Inicial em 0 para não contar em dobro.</p>
                        <MaterialForm initialMaterial={{ description: search.trim(), warehouseId }} onSave={createMaterial} onCancel={() => setCreating(false)} />
                    </div>
                )}
            </Modal>

            <Modal isOpen={confirming} onClose={() => setConfirming(false)} onConfirm={() => submit(true)} title="Dar entrada no estoque?"
                message={`${rows.length} ${rows.length === 1 ? 'item' : 'itens'}, ${brl(totalValue)}. O saldo do almoxarifado será atualizado. Depois de finalizada, a nota não poderá ser editada nem cancelada.`} confirmLabel="Dar entrada" />
        </div>
    );
};
