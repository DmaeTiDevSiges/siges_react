import React, { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import { HELP_GUIDE_FILES_KEY, useHelpGuides } from '../../hooks/useHelpGuides';
import { useNetworkStatus } from '../../hooks/useNetworkStatus';
import { downloadMissingGuides } from '../../services/help/helpGuideFiles';

/** No celular e no Wi-Fi, guarda os manuais de uso para abrir sem internet. Não desenha nada. */
export const HelpGuidesSync: React.FC = () => {
    const queryClient = useQueryClient();
    const { isConnected, connectionType } = useNetworkStatus();
    const { data: guides, isPlaceholderData } = useHelpGuides();
    const onWifi = Capacitor.isNativePlatform() && isConnected && connectionType === 'wifi';

    useEffect(() => {
        // Lista antiga não serve: apagaria do aparelho o que acabou de ser trocado.
        const available = isPlaceholderData ? [] : (guides ?? []).filter(g => g.isAvailable);
        if (!onWifi || !available.length) return;
        downloadMissingGuides(available)
            .then(() => queryClient.invalidateQueries({ queryKey: HELP_GUIDE_FILES_KEY }))
            .catch(error => console.warn('[HelpGuidesSync]', error));
    }, [onWifi, guides, isPlaceholderData, queryClient]);

    return null;
};
