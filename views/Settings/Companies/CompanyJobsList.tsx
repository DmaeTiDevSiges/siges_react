import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { CompanyJob } from '../../../types';
import { dataService } from '../../../services/dataService';
import { SearchInput } from '../../../components/ui/SearchInput';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { IconButton } from '../../../components/ui/IconButton';
import { CompanyJobFormModal, CompanyJobFormInput } from './CompanyJobFormModal';

const errorMessage = (error: unknown): string =>
    error instanceof Error ? error.message : 'Erro ao salvar o cargo';

interface CompanyJobsListProps {
    /** Empresa já aberta (aba Cargos); ausente = o usuário escolhe no seletor. */
    companyId?: string;
}

/** Cadastro de cargos por empresa: Ajustes › Empresas › Cargos e aba da empresa. */
export const CompanyJobsList: React.FC<CompanyJobsListProps> = ({ companyId: fixedCompanyId }) => {
    const queryClient = useQueryClient();
    const [selectedCompanyId, setSelectedCompanyId] = useState('');
    const companyId = fixedCompanyId || selectedCompanyId;
    const [search, setSearch] = useState('');
    /** `null` = formulário fechado; `'new'` = novo cargo. */
    const [editing, setEditing] = useState<CompanyJob | 'new' | null>(null);

    const { data: companies = [] } = useQuery({
        queryKey: ['companies', 'for-jobs'],
        queryFn: () => dataService.getCompanies(),
        enabled: !fixedCompanyId,
    });
    const { data: jobs = [], isPending, isError } = useQuery({
        queryKey: ['company-jobs', 'list'],
        queryFn: () => dataService.getCompanyJobs(),
        refetchOnMount: 'always',
    });
    const reload = () => queryClient.invalidateQueries({ queryKey: ['company-jobs'] });

    const term = search.trim().toLowerCase();
    const filtered = jobs.filter(job =>
        job.companyId === companyId &&
        (job.code.toLowerCase().includes(term) || job.description.toLowerCase().includes(term)),
    );

    const handleSave = async (input: CompanyJobFormInput) => {
        const current = editing === 'new' ? null : editing;
        try {
            if (current) {
                // Só o que mudou: cargo já usado em visita aceita salvar sem alteração.
                await dataService.updateCompanyJob(current.id, {
                    ...(input.code !== current.code ? { code: input.code } : {}),
                    ...(input.description !== current.description ? { description: input.description } : {}),
                });
            } else {
                await dataService.createCompanyJob({ companyId, ...input, isAvailable: true });
            }
        } catch (error) {
            console.error('Error saving company job', error);
            toast.error(errorMessage(error));
            throw error;
        }
        toast.success(current ? 'Cargo atualizado!' : 'Cargo criado!');
        setEditing(null);
        await reload();
    };

    const toggleStatus = async (job: CompanyJob) => {
        try {
            await dataService.updateCompanyJob(job.id, { isAvailable: !job.isAvailable });
            await reload();
        } catch (error) {
            console.error('Error updating company job status', error);
            toast.error(errorMessage(error));
        }
    };

    return (
        <div className="flex flex-col h-full bg-background-light dark:bg-background-dark">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
                {!fixedCompanyId && (
                    <select
                        aria-label="Empresa"
                        value={companyId}
                        onChange={(e) => setSelectedCompanyId(e.target.value)}
                        className="w-full h-12 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
                    >
                        <option value="">Selecione uma empresa...</option>
                        {companies.map(company => (
                            <option key={company.id} value={company.id}>{company.name}</option>
                        ))}
                    </select>
                )}
                {companyId && (
                    <div className="flex gap-3">
                        <div className="flex-1">
                            <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar cargos..." />
                        </div>
                        <IconButton icon="add" variant="primary" size="lg" onClick={() => setEditing('new')} title="Novo Cargo" />
                    </div>
                )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 pb-32 space-y-3 no-scrollbar">
                {!companyId && <div className="py-12 text-center text-slate-500">Selecione uma empresa</div>}
                {companyId && isPending && <div className="p-8 text-center text-slate-500">Carregando cargos...</div>}
                {companyId && isError && <div className="p-8 text-center text-red-500">Erro ao carregar os cargos.</div>}

                {companyId && filtered.map(job => (
                    <div
                        key={job.id}
                        onClick={() => setEditing(job)}
                        className="bg-white dark:bg-surface-dark rounded-xl p-4 border border-slate-200 dark:border-slate-800 hover:border-primary dark:hover:border-primary transition-colors cursor-pointer flex items-center justify-between gap-4"
                    >
                        <div className="min-w-0">
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{job.code}</span>
                            <h3 className="font-bold text-slate-900 dark:text-white truncate">{job.description}</h3>
                        </div>
                        <button
                            type="button"
                            title={job.isAvailable ? 'Inativar cargo' : 'Ativar cargo'}
                            onClick={(e) => { e.stopPropagation(); void toggleStatus(job); }}
                            className="cursor-pointer shrink-0"
                        >
                            <StatusBadge status={job.isAvailable ? 'active' : 'inactive'} size="sm" />
                        </button>
                    </div>
                ))}

                {companyId && !isPending && !isError && filtered.length === 0 && (
                    <div className="text-center py-12 text-slate-500">
                        {term ? 'Nenhum cargo encontrado' : 'Nenhum cargo cadastrado'}
                    </div>
                )}
            </div>

            {editing && (
                <CompanyJobFormModal
                    initial={editing === 'new' ? null : editing}
                    onSave={handleSave}
                    onClose={() => setEditing(null)}
                />
            )}
        </div>
    );
};
