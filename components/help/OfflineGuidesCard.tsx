import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { HELP_GUIDE_FILES_KEY } from '../../hooks/useHelpGuides';
import { downloadMissingGuides, listSavedGuides } from '../../services/help/helpGuideFiles';
import type { HelpGuide } from '../../types';
import { Button } from '../ui/Button';

/** No celular: quantos manuais abrem sem internet, com o botão para baixar o resto. */
export const OfflineGuidesCard: React.FC<{
    guides: HelpGuide[];
    /** Inclui os restritos: o download apaga do aparelho o que não estiver aqui. */
    toKeep: HelpGuide[];
}> = ({ guides, toKeep }) => {
    const queryClient = useQueryClient();
    const { data: saved } = useQuery({ queryKey: HELP_GUIDE_FILES_KEY, queryFn: listSavedGuides });
    const [downloading, setDownloading] = useState(false);
    if (!saved || !guides.length) return null;
    const ready = guides.filter(g => saved.includes(g.fileName)).length;

    const download = async () => {
        setDownloading(true);
        try {
            const failed = await downloadMissingGuides(toKeep);
            if (failed) toast.error(`${failed === 1 ? '1 manual não foi baixado' : `${failed} manuais não foram baixados`}. Confira a internet e tente de novo.`);
        } finally {
            await queryClient.invalidateQueries({ queryKey: HELP_GUIDE_FILES_KEY });
            setDownloading(false);
        }
    };

    return (
        <div className="flex items-center gap-3 rounded-2xl bg-surface px-4 py-3">
            <span aria-hidden="true" className="material-symbols-outlined text-fg-muted">{ready === guides.length ? 'download_done' : 'download'}</span>
            <p className="min-w-0 flex-1 text-label text-fg">{ready} de {guides.length} manuais disponíveis sem internet</p>
            {ready < guides.length && <Button size="sm" onClick={() => void download()} loading={downloading}>Baixar todos</Button>}
        </div>
    );
};
