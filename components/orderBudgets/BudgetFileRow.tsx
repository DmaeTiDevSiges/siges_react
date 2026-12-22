import React from 'react';
import { IconButton } from '../ui/IconButton';

/** Arquivo escolhido (ou já anexado) com o botão de remover. */
export const BudgetFileRow: React.FC<{ name: string; disabled: boolean; onRemove: () => void }> = ({ name, disabled, onRemove }) => (
    <li className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">attach_file</span>
        <span className="flex-1 min-w-0 break-words">{name}</span>
        <IconButton icon="close" size="sm" variant="ghost" ariaLabel={`Remover ${name}`} disabled={disabled} onClick={onRemove} />
    </li>
);
