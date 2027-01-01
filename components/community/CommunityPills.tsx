import React from 'react';
import { TOOLBAR_FOCUS, TOOLBAR_PILL } from '../ui/toolbarStyles';

interface CommunityPillsProps<T extends string> {
    label: string;
    options: { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
    disabled?: boolean;
}

/** Escolha de uma entre poucas opções, todas à vista. */
export const CommunityPills = <T extends string>({ label, options, value, onChange, disabled }: CommunityPillsProps<T>) => (
    <div role="group" aria-label={label} className="flex flex-wrap gap-x-2">
        {options.map(option => (
            <button
                key={option.value}
                type="button"
                aria-pressed={option.value === value}
                disabled={disabled}
                onClick={() => onChange(option.value)}
                className={`px-4 font-semibold disabled:opacity-60 ${TOOLBAR_PILL} ${TOOLBAR_FOCUS} ${option.value === value ? 'bg-brand! text-on-brand!' : ''}`}
            >
                {option.label}
            </button>
        ))}
    </div>
);
