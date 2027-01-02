import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import type { CommunityGroup, CommunityPerson } from '../../types/community';
import { Button } from '../ui/Button';
import { ConfirmDeleteModal } from '../ui/ConfirmDeleteModal';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { PeoplePicker } from './PeoplePicker';

const MAX_GROUP_NAME = 60;
const MAX_GROUP_PEOPLE = 200;

interface GroupEditorModalProps {
    /** Sem ele, cria um grupo. */
    group?: CommunityGroup;
    onClose: () => void;
    onSaved: (id: string) => void;
    onDeleted: () => void;
}

/** Abre de dentro de um formulário: por isso não tem <form>, que enviaria o de fora. */
export const GroupEditorModal: React.FC<GroupEditorModalProps> = ({ group, onClose, onSaved, onDeleted }) => {
    const client = useQueryClient();
    const [name, setName] = useState(group?.name ?? '');
    const [chosen, setChosen] = useState<CommunityPerson[]>(group?.people ?? []);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
    const [isConfirming, setIsConfirming] = useState(false);

    const run = async (kind: NonNullable<typeof busy>, action: () => Promise<void>) => {
        setBusy(kind);
        setError(null);
        try {
            await action();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Não foi possível concluir. Tente de novo.');
            setIsConfirming(false);
            setBusy(null);
        }
    };

    const save = () => {
        if (!name.trim()) return setError('Dê um nome ao grupo.');
        if (!chosen.length) return setError('Escolha pelo menos uma pessoa.');
        if (chosen.length > MAX_GROUP_PEOPLE) return setError('O grupo pode ter até 200 pessoas.');
        void run('save', async () => {
            const id = await dataService.saveCommunityGroup({ id: group?.id, name: name.trim(), userIds: chosen.map(p => p.id) });
            await client.invalidateQueries({ queryKey: ['community', 'groups'] });
            toast.success('Grupo salvo.');
            onSaved(id);
        });
    };

    const remove = () => run('delete', async () => {
        await dataService.deleteCommunityGroup(group!.id);
        await client.invalidateQueries({ queryKey: ['community', 'groups'] });
        toast.success('Grupo excluído.');
        onDeleted();
    });

    return (
        <>
            <Modal isOpen onClose={busy ? () => {} : onClose} title={group ? 'Editar grupo' : 'Novo grupo'} maxWidth="md" compact closeOnBackdrop={false}>
                <div className="flex flex-col gap-4 text-left">
                    <p className="text-label text-fg-muted">
                        Só você vê este grupo.{group && ' As mudanças valem para as próximas postagens; as já feitas não mudam.'}
                    </p>
                    <Input label="Nome do grupo" placeholder="Ex.: Obras" value={name} maxLength={MAX_GROUP_NAME} autoComplete="off" onChange={e => { setName(e.target.value); setError(null); }} />
                    <PeoplePicker
                        label="Adicionar pessoas" countLabel={count => `${count} ${count === 1 ? 'pessoa' : 'pessoas'} no grupo`} removeFrom="do grupo"
                        chosen={chosen} onChange={next => { setChosen(next); setError(null); }}
                    />
                    {error && <p role="alert" className="text-label text-danger-strong">{error}</p>}
                    <div className="flex justify-between gap-2">
                        {group ? <Button type="button" variant="danger" disabled={busy !== null} onClick={() => setIsConfirming(true)}>Excluir</Button> : <span />}
                        <Button type="button" loading={busy === 'save'} disabled={busy !== null} onClick={save}>Salvar</Button>
                    </div>
                </div>
            </Modal>
            <ConfirmDeleteModal
                isOpen={isConfirming}
                onClose={() => setIsConfirming(false)}
                onConfirm={remove}
                isLoading={busy === 'delete'}
                title="Excluir grupo?"
                description="As postagens já feitas para ele continuam visíveis para as mesmas pessoas."
            />
        </>
    );
};
