import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { HelpGuide } from '../types';
import { openHelpGuide } from '../utils/openHelpGuide';
import { HELP_GUIDE_FILES_KEY } from './useHelpGuides';

/** Abre um manual por vez: o arquivo pode levar um instante e o toque repetido abriria duas vezes. */
export const useOpenHelpGuide = () => {
    const queryClient = useQueryClient();
    const busy = useRef(false);
    const [openingId, setOpeningId] = useState<string | null>(null);
    const open = async (guide: HelpGuide) => {
        if (busy.current) return;
        busy.current = true;
        setOpeningId(guide.id);
        try {
            await openHelpGuide(guide);
        } finally {
            busy.current = false;
            setOpeningId(null);
            void queryClient.invalidateQueries({ queryKey: HELP_GUIDE_FILES_KEY });
        }
    };
    return { open, openingId };
};
