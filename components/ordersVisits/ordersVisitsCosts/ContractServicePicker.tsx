import React from 'react';
import type { ContractService } from '../../../types';
import { Button } from '../../ui/Button';
import { Loading } from '../../ui/Loading';
import { SearchInput } from '../../ui/SearchInput';
import { brl } from './CostFields';

/** Até esta quantidade a lista cabe à vista: o filtro não ajuda. */
const FILTER_FROM = 6;

interface ContractServicePickerProps {
    /** `null` = ainda não carregou. */
    services: ContractService[] | null;
    /** Serviços que passam pelo filtro. */
    results: ContractService[];
    /** Quantas vezes cada `cfg_services.id` já está na visita; repetir é permitido (ex.: dois técnicos). */
    addedCounts: Map<string, number>;
    addingId: string | null;
    hasError: boolean;
    onRetry: () => void;
    filter: string;
    onFilterChange: (term: string) => void;
    onAdd: (service: ContractService) => void;
    className?: string;
}

const priceLabel = (cs: ContractService) =>
    `${brl(cs.valueUnit)}${cs.serviceUnit ? ` por ${cs.serviceUnit}` : ''}`;

const ServiceText: React.FC<{ service: ContractService }> = ({ service }) => (
    <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold leading-snug text-fg">{service.serviceDescription}</span>
        <span className="mt-0.5 block text-label text-fg-muted">
            {priceLabel(service)}{service.serviceCode ? ` · cód. ${service.serviceCode}` : ''}
        </span>
    </span>
);

const ROW = 'flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left';

/** Serviços do contrato em lista aberta: tocar na linha inclui o serviço na visita (visual novo). */
export const ContractServicePicker: React.FC<ContractServicePickerProps> = ({
    services, results, addedCounts, addingId, hasError, onRetry, filter, onFilterChange, onAdd, className = '',
}) => (
    <section aria-label="Serviços do contrato" className={`space-y-2 ${className}`}>
        <h3 className="px-1 text-label font-semibold text-fg-muted">Adicionar serviço</h3>

        {services && services.length >= FILTER_FROM && (
            <SearchInput
                inputMode="search"
                aria-label="Filtrar serviços do contrato"
                placeholder="Filtrar por nome ou código"
                value={filter}
                onChange={e => onFilterChange(e.target.value)}
                onClear={() => onFilterChange('')}
                className="text-base"
            />
        )}

        {!services && !hasError && <div className="flex justify-center py-6"><Loading size="xs" /></div>}
        {!services && hasError && (
            <div className="flex flex-col items-center gap-3 py-4 text-center text-label text-fg-muted">
                Não foi possível carregar os serviços do contrato.
                <Button type="button" size="sm" variant="secondary" onClick={onRetry}>Tentar novamente</Button>
            </div>
        )}
        {services && results.length === 0 && (
            <p className="px-1 py-3 text-label text-fg-muted">
                {services.length === 0 ? 'Este contrato não tem serviços cadastrados.' : `Nenhum serviço encontrado para "${filter}".`}
            </p>
        )}

        {results.length > 0 && (
            <ul className="divide-y divide-fg/10 overflow-hidden rounded-2xl border border-fg/10 bg-surface lg:max-h-[calc(100vh-18rem)] lg:overflow-y-auto">
                {results.map(service => {
                    const added = addedCounts.get(service.serviceId) ?? 0;
                    const isAdding = addingId === service.id;
                    return (
                        <li key={service.id}>
                            <button
                                type="button"
                                onClick={() => onAdd(service)}
                                disabled={addingId !== null}
                                aria-label={`${added ? 'Adicionar de novo' : 'Adicionar'} ${service.serviceDescription}, ${priceLabel(service)}`}
                                className={`group/row ${ROW} cursor-pointer transition-colors duration-150 hover:bg-brand-soft active:bg-brand-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40 disabled:cursor-default`}
                            >
                                <span aria-hidden="true" className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors duration-150 ${added
                                    ? 'bg-brand text-on-brand'
                                    : 'border-2 border-brand/40 text-brand group-hover/row:border-brand'}`}>
                                    <span className={`material-symbols-outlined text-[18px] ${isAdding ? 'animate-spin' : ''}`}>
                                        {isAdding ? 'progress_activity' : added ? 'check' : 'add'}
                                    </span>
                                </span>
                                <ServiceText service={service} />
                                {added > 0 && (
                                    <>
                                        <span className="shrink-0 rounded-full bg-brand-soft px-3 py-1 text-label font-semibold tabular-nums text-fg group-hover/row:bg-surface">
                                            {added > 1 ? `Na visita ${added}×` : 'Na visita'}
                                        </span>
                                        <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-[20px] text-brand">add</span>
                                    </>
                                )}
                            </button>
                        </li>
                    );
                })}
            </ul>
        )}
    </section>
);
