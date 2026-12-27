import React from 'react';

interface ReviewOptionProps {
    label: string;
    description?: string;
    icon?: string;
    disabled?: boolean;
    onClick: () => void;
}

/** Linha de escolha dos modais da revisão da equipe. */
export const ReviewOption: React.FC<ReviewOptionProps> = ({ label, description, icon = 'group', disabled, onClick }) => (
    <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-card bg-surface-2 px-4 py-2 text-left hover:bg-brand-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50"
    >
        <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-brand">{icon}</span>
        <span className="min-w-0 flex-1">
            <span className="block truncate text-label font-semibold text-fg">{label}</span>
            {description && <span className="block truncate text-caption text-fg-muted">{description}</span>}
        </span>
    </button>
);
