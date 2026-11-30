import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

/** Só avisa queda que dure pelo menos isto; sinal oscilando em campo não gera aviso. */
export const OFFLINE_NOTICE_DELAY_MS = 5000;

/**
 * Avisos de conexão: "Sem conexão" depois de a queda durar a espera acima e
 * "Conectado novamente" apenas se a queda chegou a ser avisada.
 */
export const useConnectivityToasts = (isConnected: boolean, connectionType: string | null | undefined) => {
    const announcedRef = useRef(false);
    // Lido na volta da conexão, sem reiniciar a contagem quando só o tipo de rede muda.
    const typeRef = useRef(connectionType);
    typeRef.current = connectionType;

    useEffect(() => {
        if (!isConnected) {
            const timer = setTimeout(() => {
                announcedRef.current = true;
                toast.error('⚠️ Sem conexão de internet', {
                    description: 'Verifique sua conexão WiFi ou dados móveis',
                    duration: 5000,
                });
            }, OFFLINE_NOTICE_DELAY_MS);
            return () => clearTimeout(timer);
        }
        if (announcedRef.current) {
            announcedRef.current = false;
            const typeLabel = typeRef.current ? ` via ${typeRef.current.toUpperCase()}` : '';
            toast.success('✅ Conectado novamente' + typeLabel, { duration: 3000 });
        }
        return undefined;
    }, [isConnected]);
};
