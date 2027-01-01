import React from 'react';
import { Avatar } from '../ui/Avatar';

/** Onde o serviço foi feito: foto da unidade (ou as iniciais), nome e setor/posição. */
export const ServicePlace: React.FC<{ unit: string; position: string; photoUrl?: string | null }> = ({ unit, position, photoUrl }) => (
    <div className="flex min-w-0 items-center gap-3">
        {unit && <Avatar src={photoUrl ?? undefined} alt={unit} size="sm" />}
        <div className="min-w-0 break-words">
            {unit && <p className="text-body font-semibold text-fg">{unit}</p>}
            {position && <p className="text-label text-fg-muted">{position}</p>}
        </div>
    </div>
);
