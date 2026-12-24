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
    /** `cfg_services.id` dos que já estão na visita. */
    addedServiceIds: Set<string>;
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
    services, results, addedServiceIds, addingId, hasError, onRetry, filter, onFilterChange, onAdd, className = '',
}) => (
    <section aria-label="Serviços do contrato" className={`space-y-2 ${className}`}>
        <h3 className="px-1 text-label font-semibold text-fg-muted">Toque para adicionar</h3>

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
                    if (addedServiceIds.has(service.serviceId)) {
                        return (
                            <li key={service.id} className={ROW}>
                                <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand">
                                    <span className="material-symbols-outlined text-[18px]">check</span>
                                </span>
                                <ServiceText service={service} />
                                <span className="shrink-0 rounded-full bg-brand-soft px-3 py-1 text-label font-semibold text-fg">Na visita</span>
                            </li>
                        );
                    }
                    const isAdding = addingId === service.id;
                    return (
                        <li key={service.id}>
                            <button
                                type="button"
                                onClick={() => onAdd(service)}
                                disabled={addingId !== null}
                                aria-label={`Adicionar ${service.serviceDescription}, ${priceLabel(service)}`}
                                className={`${ROW} cursor-pointer transition-colors hover:bg-surface-2 active:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40 disabled:cursor-default`}
                            >
                                {isAdding
                                    ? <span aria-hidden="true" className="material-symbols-outlined w-7 shrink-0 animate-spin text-center text-[24px] text-brand">progress_activity</span>
                                    : <span aria-hidden="true" className="h-7 w-7 shrink-0 rounded-full border-2 border-fg/30" />}
                                <ServiceText service={service} />
                            </button>
                        </li>
                    );
                })}
            </ul>
        )}
    </section>
);
