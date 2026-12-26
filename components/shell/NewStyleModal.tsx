import React, { useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { useUiVersion } from '../../contexts/UiVersionContext';

/**
 * Aviso do estilo novo: aparece ao abrir o app até a pessoa responder (uma vez por aparelho),
 * também para quem já tinha um estilo guardado antes do aviso.
 * Esc e o botão voltar só adiam: sem resposta, o aviso volta na próxima abertura.
 * `blocked`: há outra coisa na frente (splash, alerta de turno); espera a vez.
 */
export const NewStyleModal: React.FC<{ blocked?: boolean }> = ({ blocked = false }) => {
    const { noticePending, isV2, setUiVersion } = useUiVersion();
    const [postponed, setPostponed] = useState(false);

    return (
        <Modal
            isOpen={noticePending && !postponed && !blocked}
            onClose={() => setPostponed(true)}
            title="O SIGES tem um novo estilo"
            hideHeader
            closeOnBackdrop={false}
        >
            <div className="flex flex-col items-center text-center">
                <div aria-hidden="true" className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-brand">
                    <span className="material-symbols-outlined text-3xl">palette</span>
                </div>
                <h2 className="text-title text-fg">O SIGES tem um novo estilo</h2>
                <p className="mt-2 text-sm text-fg-muted">
                    Topo na cor da marca, filtros mais compactos e cartões mais fáceis de ler. Suas telas e permissões continuam as mesmas.
                </p>
                <p className="mt-3 text-sm text-fg">
                    Você pode trocar quando quiser em <strong>Perfil › Estilo do app</strong>.
                </p>
                <div className="mt-6 flex w-full flex-col gap-3">
                    <Button fullWidth onClick={() => setUiVersion('v2')}>{isV2 ? 'Continuar no novo' : 'Ir para o novo'}</Button>
                    <Button fullWidth variant="secondary" onClick={() => setUiVersion('v1')}>{isV2 ? 'Voltar para o atual' : 'Manter o atual'}</Button>
                </div>
            </div>
        </Modal>
    );
};
