import React, { useEffect, useRef, useState } from 'react';
import { Input } from '../../ui/Input';

interface Props {
    value: string;
    disabled?: boolean;
    onSave: (comments: string) => void;
}

/** Observações do material (NF, fornecedor). Grava ao sair do campo ou da tela. */
export const MaterialCommentsField: React.FC<Props> = ({ value, disabled, onSave }) => {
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
            label="Observações (NF, fornecedor)"
            aria-label="Observações (NF, fornecedor)"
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
