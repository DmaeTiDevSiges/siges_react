import React from 'react';
import { IconButton } from '../ui/IconButton';

interface AssetLoanCustomChecklistItemProps {
    value: string;
    onChange: (value: string) => void;
    onRemove: () => void;
    readonly?: boolean;
}

export const AssetLoanCustomChecklistItem: React.FC<AssetLoanCustomChecklistItemProps> = ({
    value,
    onChange,
    onRemove,
    readonly = false,
}) => {
    return (
        <div className="flex items-center gap-2">
            <input aria-label="Descrição do item personalizado"
                type="text"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder="Descrição do item personalizado"
                disabled={readonly}
                className="flex-1 px-3 py-2 text-xs font-bold text-slate-900 dark:text-white bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary disabled:opacity-50"
            />
            {!readonly && (
                <IconButton icon="delete" variant="danger" ariaLabel="Remover item" className="w-8! h-8!" onClick={onRemove} />
            )}
        </div>
    );
};
