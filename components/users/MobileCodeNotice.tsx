import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { User } from '../../types';
import { dataService } from '../../services/dataService';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { MobileVerification, mobileVerificationKey } from './MobileVerification';

interface MobileCodeNoticeProps {
    user?: Partial<User> | null;
    /** Há algo mais importante na frente (abertura, visita em andamento, alerta de turno…). */
    blocked: boolean;
    onVerified: (mobileDigits: string) => void;
}

/**
 * Pede o código de verificação do celular a quem tem um envio pendente (feito por ele ou
 * pelo administrador). Consulta ao abrir e ao voltar ao app, que é quando a pessoa chega
 * do WhatsApp; não há consulta periódica.
 */
export const MobileCodeNotice: React.FC<MobileCodeNoticeProps> = ({ user, blocked, onVerified }) => {
    const userId = user?.id ?? '';
    const [shown, setShown] = useState<{ requestId: string; mobile: string } | null>(null);
    const [closedId, setClosedId] = useState<string | null>(null);

    const { data } = useQuery({
        queryKey: mobileVerificationKey(userId),
        queryFn: () => dataService.getMobileVerificationStatus(userId),
        enabled: !!userId,
        refetchOnWindowFocus: 'always',
        retry: false,
    });
    const requestId = data?.pendingRequestId;
    const mobile = data?.pendingMobile;

    // Guarda o pedido ao abrir: se ele vencer, a janela continua para explicar e reenviar.
    useEffect(() => {
        if (blocked || !requestId || !mobile || requestId === closedId) return;
        setShown({ requestId, mobile });
    }, [blocked, requestId, mobile, closedId]);

    const close = () => {
        setClosedId(requestId ?? shown?.requestId ?? null);
        setShown(null);
    };

    return (
        <Modal isOpen={!!shown && !blocked} onClose={close} title="Confirme seu celular">
            {shown && (
                <div className="flex flex-col gap-4">
                    <MobileVerification
                        userId={userId}
                        mobile={shown.mobile}
                        savedMobile={user?.mobile}
                        onVerified={digits => { close(); onVerified(digits); }}
                    />
                    <Button fullWidth variant="ghost" onClick={close}>Agora não</Button>
                </div>
            )}
        </Modal>
    );
};
