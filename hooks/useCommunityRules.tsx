import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CommunityRulesModal } from '../components/community/CommunityRulesModal';
import { dataService } from '../services/dataService';

const RULES_KEY = ['community', 'rules'];

/** Publicar, comentar, editar e reagir exigem o aceite das regras. O banco confere de novo. */
export const useCommunityRules = (): { requireAcceptance(action: () => void): void; modal: React.ReactNode } => {
    const client = useQueryClient();
    const { data: isAccepted, refetch } = useQuery({
        queryKey: RULES_KEY,
        queryFn: () => dataService.getCommunityRulesAccepted(),
        staleTime: Infinity,
    });
    const [pending, setPending] = useState<(() => void) | null>(null);
    const isChecking = useRef(false);

    const decide = (accepted: boolean, action: () => void) => {
        if (accepted) action();
        else setPending(() => action);
    };

    const requireAcceptance = (action: () => void) => {
        if (isAccepted !== undefined) return decide(isAccepted, action);
        // Ainda sem resposta (ou ela falhou): confere agora. Toques seguidos não repetem a ação.
        if (isChecking.current) return;
        isChecking.current = true;
        void refetch({ cancelRefetch: false }).then(({ data, error }) => {
            isChecking.current = false;
            if (data === undefined) toast.error(error?.message ?? 'Não foi possível conferir as regras. Tente de novo.');
            else decide(data, action);
        });
    };

    const accept = async () => {
        await dataService.acceptCommunityRules();
        client.setQueryData(RULES_KEY, true);
        setPending(null);
        pending?.();
    };

    return {
        requireAcceptance,
        modal: pending && <CommunityRulesModal onAccept={accept} onClose={() => setPending(null)} />,
    };
};
