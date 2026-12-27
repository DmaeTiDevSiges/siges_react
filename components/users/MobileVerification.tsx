import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dataService } from '../../services/dataService';
import type { MobileCodeResult } from '../../services/users/mobileVerificationService';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { formatDateInBrazil } from '../../utils/formatters';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

const RESEND_SECONDS = 60;
const SEND_FAILED = 'Não foi possível enviar o código. Tente de novo.';
const RESULT_TEXT: Record<Exclude<MobileCodeResult, 'OK'>, string> = {
    WRONG: 'Código incorreto.',
    EXPIRED: 'Código vencido. Envie outro.',
    LOCKED: 'Muitas tentativas. Envie outro código.',
};

const onlyDigits = (value: string) => (value || '').replace(/\D/g, '');
const messageOf = (error: unknown) => (error instanceof Error && error.message) || SEND_FAILED;

export const mobileVerificationKey = (userId: string) => ['mobile-verification', userId];

interface MobileVerificationProps {
    userId: string;
    /** Número que está no campo, mesmo ainda não salvo: é para ele que o código vai. */
    mobile: string;
    /** Número salvo no cadastro: só ele pode constar como verificado. */
    savedMobile?: string;
    /** Recebe o número confirmado (só dígitos), que o banco já gravou no cadastro. */
    onVerified?: (mobileDigits: string) => void;
}

/** Verificação do celular por código no WhatsApp: a própria pessoa ou o administrador digita. */
export const MobileVerification: React.FC<MobileVerificationProps> = ({ userId, mobile, savedMobile, onVerified }) => {
    const { isConnected: isOnline } = useNetworkStatus();
    const queryClient = useQueryClient();
    const [sent, setSent] = useState<{ requestId: string; digits: string } | null>(null);
    const [code, setCode] = useState('');
    const [error, setError] = useState('');
    const [wait, setWait] = useState(0);

    const { data: status } = useQuery({
        queryKey: mobileVerificationKey(userId),
        queryFn: () => dataService.getMobileVerificationStatus(userId),
        // Ao voltar a internet, consulta de novo.
        enabled: !!userId && isOnline,
        retry: 1,
    });

    useEffect(() => {
        if (wait <= 0) return;
        const timer = setTimeout(() => setWait(wait - 1), 1000);
        return () => clearTimeout(timer);
    }, [wait]);

    const digits = onlyDigits(mobile);
    const isComplete = digits.length === 10 || digits.length === 11;
    const isVerified = !!status?.isVerified && digits === onlyDigits(savedMobile || '');
    const requestId = sent?.requestId ?? status?.pendingRequestId ?? null;
    const sentTo = sent?.digits ?? status?.pendingMobile ?? '';

    const refresh = () => queryClient.invalidateQueries({ queryKey: mobileVerificationKey(userId) });

    const send = useMutation({
        mutationFn: () => dataService.requestMobileVerification(userId, mobile),
        onMutate: () => { setError(''); setCode(''); },
        onSuccess: async result => {
            if (result.status === 'SENT') {
                setSent({ requestId: result.requestId, digits });
                setWait(RESEND_SECONDS);
                return;
            }
            setSent(null);
            setError(result.status === 'NO_WHATSAPP' ? 'Este número não tem WhatsApp.' : SEND_FAILED);
            await refresh();
        },
        onError: err => setError(messageOf(err)),
    });

    const confirm = useMutation({
        mutationFn: () => dataService.confirmMobileVerification(requestId!, code),
        onMutate: () => setError(''),
        onSuccess: async result => {
            if (result === 'WRONG') {
                setError(RESULT_TEXT.WRONG);
                return;
            }
            // Pedido encerrado: some do cache antes de consultar de novo, para o campo não voltar.
            queryClient.setQueryData(mobileVerificationKey(userId), status && { ...status, pendingRequestId: null, pendingMobile: null });
            setSent(null);
            setCode('');
            setWait(0);
            if (result === 'OK') onVerified?.(sentTo);
            else setError(RESULT_TEXT[result]);
            await refresh();
        },
        onError: err => setError(messageOf(err)),
    });

    // Sem permissão (administrador de outra empresa) ou banco sem a verificação: nada a oferecer.
    // Falha ao reconsultar mantém a última situação: o campo do código não pode sumir.
    if (isOnline && !status) return null;

    const sendLabel = wait > 0 ? `Reenviar em ${wait} s` : requestId ? 'Reenviar código' : 'Enviar código';

    return (
        <div className="flex flex-col gap-3">
            {isVerified && !requestId && (
                <div className="flex flex-col gap-1 text-sm">
                    <p className="flex items-center gap-1.5 font-semibold text-fg">
                        <span aria-hidden="true" className="material-symbols-outlined text-lg text-brand">verified</span>
                        Celular verificado em {formatDateInBrazil(status!.verifiedAt!, 'date')}
                    </p>
                    {status!.sharedWith.length > 0 && (
                        <p className="text-fg-muted">Também usado por {status!.sharedWith.join(', ')}</p>
                    )}
                </div>
            )}

            {requestId && (
                <form
                    className="flex flex-col gap-3"
                    onSubmit={e => { e.preventDefault(); e.stopPropagation(); confirm.mutate(); }}
                >
                    <p className="text-sm text-fg-muted">Enviamos um código ao WhatsApp com final {sentTo.slice(-4)}. Ele vale por 10 minutos.</p>
                    <Input
                        label="Código de 6 dígitos"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={10}
                        value={code}
                        onChange={e => setCode(e.target.value)}
                    />
                    <Button type="submit" size="sm" disabled={onlyDigits(code).length !== 6 || !isOnline} loading={confirm.isPending}>
                        Confirmar
                    </Button>
                </form>
            )}

            {error && <p role="alert" className="text-sm text-danger-strong">{error}</p>}

            {(!isVerified || requestId) && (
                <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!isOnline || !isComplete || wait > 0}
                    loading={send.isPending}
                    onClick={() => send.mutate()}
                >
                    {sendLabel}
                </Button>
            )}
            {!isOnline && <p className="text-xs text-fg-muted">Conecte-se à internet para verificar o celular.</p>}
        </div>
    );
};
