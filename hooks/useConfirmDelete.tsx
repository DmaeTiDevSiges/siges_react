import React, { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDeleteModal } from '../components/ui/ConfirmDeleteModal';

export interface DeleteRequest {
    title: string;
    description: React.ReactNode;
    /** Exclui e sai da tela. Se lançar erro, a janela continua aberta para tentar de novo. */
    onConfirm: () => Promise<void>;
    errorMessage: string | ((error: unknown) => string);
    /** Padrão: "Excluir". */
    confirmText?: string;
}

/** Exclusão com confirmação: `askDelete` abre a janela do app; renderize `confirmDeleteModal` uma vez no componente. */
export const useConfirmDelete = () => {
    const [request, setRequest] = useState<DeleteRequest | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const confirm = async () => {
        if (!request || isDeleting) return;
        setIsDeleting(true);
        try {
            await request.onConfirm();
            setRequest(null);
        } catch (error) {
            console.error(`${request.title}:`, error);
            toast.error(typeof request.errorMessage === 'string' ? request.errorMessage : request.errorMessage(error));
        } finally {
            setIsDeleting(false);
        }
    };

    const confirmDeleteModal = (
        <ConfirmDeleteModal
            isOpen={!!request}
            onClose={() => setRequest(null)}
            onConfirm={confirm}
            isLoading={isDeleting}
            title={request?.title}
            description={request?.description}
            confirmText={request?.confirmText ?? 'Excluir'}
            cancelText="Cancelar"
        />
    );

    return { askDelete: setRequest as (request: DeleteRequest) => void, confirmDeleteModal };
};
