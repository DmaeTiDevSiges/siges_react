import { useRef, useState } from 'react';
import type { HelpGuide } from '../utils/helpGuides';
import { openHelpGuide } from '../utils/openHelpGuide';

/** Abre um manual por vez: no celular o arquivo leva um instante e o toque repetido abriria duas vezes. */
export const useOpenHelpGuide = () => {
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
        }
    };
    return { open, openingId };
};
