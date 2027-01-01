import React, { useState } from 'react';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/** Texto aprovado em 01/01/2027. Mudou? Aumente fc_community_rules_version() no banco, para pedir o aceite de novo. */
const RULES = 'Este espaço é para quem trabalha com o SIGES. Trate todos com respeito. Não publique ofensa, assédio, '
    + 'discriminação, ameaça, conteúdo sexual ou violento, nem informação falsa. Não exponha dados pessoais, de clientes ou '
    + 'senhas, e só publique fotos de pessoas que concordaram. Os administradores podem remover publicações. Você pode '
    + 'denunciar conteúdo e bloquear pessoas a qualquer momento.';

interface CommunityRulesModalProps {
    /** Se falhar, a janela continua aberta com o erro. */
    onAccept(): Promise<void>;
    onClose(): void;
}

export const CommunityRulesModal: React.FC<CommunityRulesModalProps> = ({ onAccept, onClose }) => {
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const accept = async () => {
        setIsSaving(true);
        setError(null);
        try {
            await onAccept();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Não foi possível registrar o aceite. Tente de novo.');
            setIsSaving(false);
        }
    };

    return (
        <Modal isOpen onClose={isSaving ? () => {} : onClose} title="Regras da Comunidade" compact closeOnBackdrop={false}>
            <div className="flex flex-col gap-4 text-left">
                <p className="text-body text-fg">{RULES}</p>
                {error && <p role="alert" className="text-label text-danger-strong">{error}</p>}
                <div className="flex flex-col gap-2">
                    <Button type="button" fullWidth loading={isSaving} onClick={accept}>Aceitar e continuar</Button>
                    <Button type="button" variant="ghost" fullWidth disabled={isSaving} onClick={onClose}>Agora não</Button>
                </div>
            </div>
        </Modal>
    );
};
