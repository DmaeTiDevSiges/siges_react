import React, { useEffect, useRef, useState } from 'react';
import { Input } from '../../ui/Input';

interface Props {
    label: string;
    value: string;
    disabled?: boolean;
    onSave: (comments: string) => void;
}

/** Observações de um lançamento de custo (NF, fornecedor, prestador). Grava ao sair do campo ou da tela. */
export const CostCommentsField: React.FC<Props> = ({ label, value, disabled, onSave }) => {
    const [text, setText] = useState(value);
    const pending = useRef<string | null>(null);
    const saveRef = useRef(onSave);
    saveRef.current = onSave;

    useEffect(() => { setText(value); }, [value]);

    const flush = () => {
        const next = pending.current;
        pending.current = null;
        if (next !== null && next.trim() !== value.trim()) saveRef.current(next.trim());
    };
    const flushRef = useRef(flush);
    flushRef.current = flush;
    // Botão voltar do Android desmonta a tela sem disparar o blur.
    useEffect(() => () => flushRef.current(), []);

    return (
        <Input
            label={label}
            aria-label={label}
            type="text"
            maxLength={500}
            value={text}
            disabled={disabled}
            onChange={(e) => { pending.current = e.target.value; setText(e.target.value); }}
            onBlur={flush}
            className="disabled:opacity-60"
        />
    );
};
