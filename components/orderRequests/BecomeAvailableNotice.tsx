import React, { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../ui/Button';

/** Na OS do próprio líder: explica por que não há "Iniciar visita" e resolve ali mesmo. */
export const BecomeAvailableNotice: React.FC<{ onBecomeAvailable: () => Promise<void> }> = ({ onBecomeAvailable }) => {
    const [isSaving, setIsSaving] = useState(false);
    const save = async () => {
        setIsSaving(true);
        try {
            await onBecomeAvailable();
        } catch {
            toast.error('Não foi possível atualizar o status. Tente de novo.');
        } finally {
            setIsSaving(false);
        }
    };
    return (
        <div className="mx-1 flex flex-wrap items-center justify-between gap-3 rounded-card bg-warning-soft p-4">
            <p className="text-label text-warning-strong">Você está indisponível. Para iniciar a visita, fique disponível.</p>
            <Button type="button" size="sm" loading={isSaving} onClick={save}>Ficar disponível</Button>
        </div>
    );
};
