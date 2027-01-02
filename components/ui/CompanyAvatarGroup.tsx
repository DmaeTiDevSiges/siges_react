import React from 'react';
import { CompanyAvatar } from './CompanyAvatar';

/** Posições do grupo: é o que cabe ao lado do número no cartão do celular. */
const SLOTS = 3;

/** Logos sobrepostos de várias empresas (ex.: as das OS's de uma SS). Acima de três, dois logos e "+N". */
export const CompanyAvatarGroup: React.FC<{ companies?: { id: string; name: string; logo?: string }[]; label: string }> = ({ companies = [], label }) => {
    if (companies.length === 0) return null;
    const names = `${label}: ${companies.map(c => c.name).join(', ')}`;
    const shown = companies.length > SLOTS ? companies.slice(0, SLOTS - 1) : companies;
    const extra = companies.length - shown.length;
    return (
        <span role="img" aria-label={names} title={names} className="flex shrink-0 items-center -space-x-5">
            {shown.map(c => (
                <CompanyAvatar key={c.id} src={c.logo} name={c.name} size="md" className="ring-2 ring-surface" />
            ))}
            {extra > 0 && <span className="relative flex h-14 w-14 items-center justify-center rounded-xl bg-surface-2 text-label font-semibold text-fg ring-2 ring-surface">+{extra}</span>}
        </span>
    );
};
