import React from 'react';
import type { OrderBudgetValues } from '../../types';
import { CurrencyInput } from '../ui/CurrencyInput';

/** Rótulos das categorias, na ordem em que aparecem em todas as telas. */
export const BUDGET_CATEGORIES: { key: keyof OrderBudgetValues; label: string }[] = [
    { key: 'services', label: 'Serviços' },
    { key: 'materials', label: 'Materiais' },
    { key: 'vehicles', label: 'Transporte' },
];

interface BudgetValueFieldsProps {
    values: OrderBudgetValues;
    onChange: (values: OrderBudgetValues) => void;
    disabled?: boolean;
}

export const BudgetValueFields: React.FC<BudgetValueFieldsProps> = ({ values, onChange, disabled }) => (
    <>
        {BUDGET_CATEGORIES.map(({ key, label }) => (
            <CurrencyInput key={key} label={label} value={values[key]} disabled={disabled}
                onChange={value => onChange({ ...values, [key]: value })} />
        ))}
    </>
);
