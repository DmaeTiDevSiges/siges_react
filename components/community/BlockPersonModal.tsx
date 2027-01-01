import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import type { CommunityPerson } from '../../types/community';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

interface BlockPersonModalProps {
    person: CommunityPerson;
    isOpen: boolean;
    onClose(): void;
    /** Depois de bloquear: a tela aberta é da pessoa e deixa de existir para quem bloqueou. */
    onBlocked?(): void;
}

export const BlockPersonModal: React.FC<BlockPersonModalProps> = ({ person, isOpen, onClose, onBlocked }) => {
    const client = useQueryClient();
    const [isSaving, setIsSaving] = useState(false);

    const block = async () => {
        setIsSaving(true);
        try {
            await dataService.setCommunityBlock(person.id, true);
            toast.success(`Você bloqueou ${person.name}.`);
            void client.invalidateQueries({ queryKey: ['community'] });
            onClose();
            onBlocked?.();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Não foi possível bloquear. Tente de novo.');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={isSaving ? () => {} : onClose} title={`Bloquear ${person.name}?`} compact>
            <div className="flex flex-col gap-4 text-left">
                <p className="text-body text-fg">
                    Vocês deixam de ver as publicações, os comentários e o perfil um do outro, e não podem se mencionar nem se elogiar.
                </p>
                <p className="text-label text-fg-muted">
                    {person.name} não recebe aviso. Para desfazer, abra Pessoas bloqueadas, no menu da Comunidade.
                </p>
                <div className="flex flex-col gap-2">
                    <Button type="button" variant="danger" fullWidth loading={isSaving} onClick={block}>Bloquear</Button>
                    <Button type="button" variant="ghost" fullWidth disabled={isSaving} onClick={onClose}>Cancelar</Button>
                </div>
            </div>
        </Modal>
    );
};
