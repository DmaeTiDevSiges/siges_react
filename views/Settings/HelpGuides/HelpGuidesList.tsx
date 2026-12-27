import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '../../../components/ui/Button';
import { ConfirmDeleteModal } from '../../../components/ui/ConfirmDeleteModal';
import { EmptyState } from '../../../components/ui/EmptyState';
import { IconButton } from '../../../components/ui/IconButton';
import { Loading } from '../../../components/ui/Loading';
import { SearchInput } from '../../../components/ui/SearchInput';
import { usePermissions } from '../../../contexts/PermissionsContext';
import { HELP_GUIDES_KEY, useHelpGuides } from '../../../hooks/useHelpGuides';
import { useOpenHelpGuide } from '../../../hooks/useOpenHelpGuide';
import { dataService } from '../../../services/dataService';
import type { HelpGuide } from '../../../types';
import { groupGuides, HELP_SCREENS, searchGuides } from '../../../utils/helpGuides';
import { formatFileSize } from '../../../utils/unitDocuments';
import { HelpGuideFormModal } from './HelpGuideFormModal';

const ROUTE = 'help_guides';

const screenLabels = (guide: HelpGuide) => HELP_SCREENS.filter(s => guide.screens.includes(s.value)).map(s => s.label).join(', ');

/** Cadastro dos manuais de uso mostrados na tela Ajuda (Ajustes → Manuais de uso). */
export const HelpGuidesList: React.FC = () => {
    const { canView, canCreate, canEdit, canDelete } = usePermissions();
    const queryClient = useQueryClient();
    const allowed = canView(ROUTE);
    const { data: guides = [], isPending, isError, refetch } = useHelpGuides(allowed);
    const { open } = useOpenHelpGuide();
    const [search, setSearch] = useState('');
    /** `null` = formulário fechado; sem `guide` = inclusão. */
    const [form, setForm] = useState<{ guide?: HelpGuide } | null>(null);
    const [deleting, setDeleting] = useState<HelpGuide | null>(null);
    const [busy, setBusy] = useState(false);

    if (!allowed) return <p className="p-6 text-center text-label text-fg-muted">Sem permissão para ver os manuais de uso.</p>;

    const reload = () => queryClient.invalidateQueries({ queryKey: HELP_GUIDES_KEY });

    const remove = async () => {
        if (!deleting) return;
        setBusy(true);
        try {
            await dataService.deleteHelpGuide(deleting);
            toast.success('Manual excluído.');
            await reload();
        } catch (error: any) {
            toast.error(error?.message || 'Não foi possível excluir o manual.');
        } finally {
            setBusy(false);
            setDeleting(null);
        }
    };

    const groups = groupGuides(searchGuides(guides, search));

    return (
        <div className="mx-auto max-w-3xl space-y-6 p-4 pb-32">
            <div className="flex flex-wrap items-center gap-2">
                <SearchInput containerClassName="min-w-[180px] flex-1" placeholder="Buscar manual" value={search}
                    onChange={e => setSearch(e.target.value)} onClear={() => setSearch('')} />
                {canCreate(ROUTE) && <Button onClick={() => setForm({})}>Novo manual</Button>}
            </div>

            {isError ? (
                <EmptyState icon="error" message="Não foi possível carregar os manuais." action={{ label: 'Tentar de novo', onClick: () => void refetch() }} />
            ) : isPending ? (
                <Loading />
            ) : !groups.length ? (
                <EmptyState message={search.trim() ? `Nenhum manual encontrado para “${search.trim()}”.` : 'Nenhum manual cadastrado.'} />
            ) : groups.map(({ topic, guides: items }) => (
                <section key={topic} aria-label={topic}>
                    <h2 className="mb-2 px-1 text-label text-fg-muted">{topic}</h2>
                    <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-surface">
                        {items.map(guide => (
                            <li key={guide.id} className="flex items-center gap-1 px-4 py-3">
                                <div className="min-w-0 flex-1">
                                    <p className="text-body font-medium text-fg">{guide.title}</p>
                                    <p className="text-label font-normal text-fg-muted">
                                        {[!guide.isAvailable && 'Oculto', formatFileSize(guide.fileSizeBytes), guide.permissionKey && 'Acesso restrito', guide.screens.length > 0 && `“?” em ${screenLabels(guide)}`].filter(Boolean).join(' · ')}
                                    </p>
                                </div>
                                <IconButton icon="open_in_new" size="sm" variant="ghost" ariaLabel={`Abrir ${guide.title}`} onClick={() => void open(guide)} />
                                {canEdit(ROUTE) && <IconButton icon="edit" size="sm" variant="ghost" ariaLabel={`Editar ${guide.title}`} onClick={() => setForm({ guide })} />}
                                {canDelete(ROUTE) && <IconButton icon="delete" size="sm" variant="danger" ariaLabel={`Excluir ${guide.title}`} onClick={() => setDeleting(guide)} />}
                            </li>
                        ))}
                    </ul>
                </section>
            ))}

            {form && (
                <HelpGuideFormModal
                    guide={form.guide}
                    topics={[...new Set(guides.map(g => g.topic))]}
                    onClose={() => setForm(null)}
                    onSaved={() => { setForm(null); void reload(); }}
                />
            )}

            <ConfirmDeleteModal
                isOpen={!!deleting}
                onClose={() => setDeleting(null)}
                onConfirm={() => void remove()}
                isLoading={busy}
                description={<>Excluir o manual <strong>{deleting?.title}</strong>? Ele sai da Ajuda para todos os usuários.</>}
            />
        </div>
    );
};
