import React from 'react';
import { Select } from '../ui/Select';
import type { SectorCount } from '../../utils/ssPeriods';

/** Setores de uma seção de SS ou OS, com a quantidade de cada um. Aceita mais de um. */
export const SectorSelect: React.FC<{
    label: string;
    sectors: SectorCount[];
    value: string[];
    onChange: (ids: string[]) => void;
}> = ({ label, sectors, value, onChange }) => {
    if (sectors.length === 0) return null;
    const chosen = sectors.filter(s => value.includes(s.id)).map(s => s.label).join(', ');
    return (
        <div className="min-w-0 flex-1 basis-40 sm:w-56 sm:flex-none mt-1">
            <Select
                pill
                multiple
                clearable
                className="border! border-fg/15! bg-surface!" // mesma altura e borda do CountFilterChip
                aria-label={`${label}: ${chosen || 'todos'}`}
                placeholder="Todos os setores"
                options={sectors.map(s => ({ value: s.id, label: `${s.label} (${s.count})` }))}
                value={value}
                onChange={e => onChange(e.target.value)}
            />
        </div>
    );
};
