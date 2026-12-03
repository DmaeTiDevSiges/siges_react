import React, { useCallback, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import { useVisitTeamAdd } from '../../hooks/useVisitTeamAdd';
import type { OrderVisit, OrderVisitTeam } from '../../types';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { UserAvatar } from '../ui/UserAvatar';
import { Loading } from '../ui/Loading';
import { UserJobCode } from '../ui/UserJobCode';
import { RemoveMemberButton } from './RemoveMemberButton';
import { OrderVisitVehiclesList } from '../../views/OrderVisit/OrderVisitVehicle/OrderVisitVehiclesList';

interface VisitSetupWizardProps {
    visit: Pick<OrderVisit, 'id' | 'ovTeamLeadId' | 'providerCompanyId'> & Partial<OrderVisit>;
    currentUserId: string;
    onConfirmed: () => void;
    /** Equipe que a tela já carregou: aparece na hora enquanto o assistente atualiza. */
    initialTeam?: OrderVisitTeam[];
}

const STEP_LABELS = ['Equipe', 'Transporte'];

/**
 * Início da visita: o líder confirma/corrige a equipe (passo 1) e o transporte com
 * o km inicial (passo 2). Sem botão de fechar: só sai confirmando.
 */
export const VisitSetupWizard: React.FC<VisitSetupWizardProps> = ({ visit, currentUserId, onConfirmed, initialTeam }) => {
    const visitId = String(visit.id);
    const queryClient = useQueryClient();
    const [step, setStep] = useState<1 | 2>(1);
    const [confirming, setConfirming] = useState(false);


    const teamQuery = useQuery({
        queryKey: ['visit-setup-team', visitId],
        queryFn: () => dataService.getOrderVisitTeam(visitId),
        placeholderData: initialTeam?.length ? initialTeam : undefined,
    });
    const vehiclesQuery = useQuery({
        queryKey: ['visit-setup-vehicles', visitId],
        queryFn: () => dataService.getOrderVisitVehicles(visitId),
    });
    // Quem está sendo excluído some na hora; o servidor responde depois.
    const [removing, setRemoving] = useState<string[]>([]);
    // Referência estável: o useVisitTeamAdd recarrega os usuários sempre que a equipe muda.
    const team = useMemo(
        () => (teamQuery.data || []).filter(m => !removing.includes(String(m.userId))),
        [teamQuery.data, removing],
    );
    // Só as linhas de Km contam: rateio/aluguel e ociosidade não têm km inicial nem se removem aqui.
    const vehicles = (vehiclesQuery.data || []).filter(v => !v.costType || v.costType === 'odometer');

    const refreshTeam = useCallback(
        () => queryClient.invalidateQueries({ queryKey: ['visit-setup-team', visitId] }),
        [queryClient, visitId],
    );

    const handleRemove = async (userId: string) => {
        setRemoving(list => [...list, String(userId)]);
        try {
            await dataService.removeTeamMember(visitId, userId);
            await refreshTeam();
        } catch (e) {
            console.error(e);
            toast.error('Erro ao remover membro');
        } finally {
            setRemoving(list => list.filter(id => id !== String(userId)));
        }
    };

    // Estável pelo mesmo motivo da equipe: recriado a cada render, o hook entraria em laço.
    const handleAdd = useCallback(async (userId: string) => {
        try {
            await dataService.addTeamMember(visitId, userId);
            await refreshTeam();
        } catch (e) {
            console.error(e);
            toast.error(e instanceof Error ? e.message : 'Erro ao adicionar membro');
        }
    }, [visitId, refreshTeam]);

    const { availableUsers, selectedUserId, setSelectedUserId, isAdding, handleAddClick } =
        useVisitTeamAdd(visit as OrderVisit, team, handleAdd);

    // Sem veículo informado também confirma; havendo veículo, todos precisam de km inicial.
    const transportOk = vehicles.every(v => v.recorderStart != null);

    const handleConfirm = async () => {
        if (confirming) return;
        setConfirming(true);
        try {
            await dataService.confirmVisitSetup(visitId, currentUserId);
            onConfirmed();
        } catch (e) {
            console.error(e);
            toast.error(e instanceof Error ? e.message : 'Erro ao confirmar');
            setConfirming(false);
        }
    };

    // Modal padrão que não fecha: Esc, clique fora e voltar do Android só retornam do passo 2 ao 1.
    return (
        <Modal
            isOpen
            onClose={() => { if (step === 2) setStep(1); }}
            title={step === 1 ? 'Confirme a equipe da visita' : 'Confirme o transporte'}
            hideHeader
            noPadding
            maxWidth="lg"
        >
        <div className="flex flex-col min-h-0">
            {/* Indicador de passos (mesmo padrão do AssetCloneWizard) */}
            <div className="px-4 pt-2">
                <div className="flex items-center justify-center gap-2 py-4" aria-label={`Passo ${step} de 2`}>
                    {[1, 2].map(n => (
                        <React.Fragment key={n}>
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                                step === n
                                    ? 'bg-blue-500 text-white shadow-lg shadow-blue-500/30'
                                    : step > n
                                        ? 'bg-emerald-500 text-white'
                                        : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                            }`}>
                                {step > n ? '✓' : n}
                            </div>
                            {n < 2 && (
                                <div className={`w-12 h-1 rounded-full transition-all ${step > n ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`} />
                            )}
                        </React.Fragment>
                    ))}
                </div>
                <p className="text-center text-xs font-bold text-slate-400 uppercase tracking-wider">
                    {STEP_LABELS[step - 1]}
                </p>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4">
                {/* Conteúdo direto no modal: um cartão aqui dentro parecia um modal sobre outro. */}
                <div className="mt-4">
                    {/* No transporte a própria lista já tem o título. */}
                    {step === 1 && (
                        <h3 className="text-sm font-black text-slate-900 dark:text-white mb-4">
                            Confirme a equipe da visita
                        </h3>
                    )}

                    {step === 1 && (
                        <>
                            {teamQuery.isLoading ? <Loading size="md" /> : (
                                <div className="flex flex-wrap gap-4 mb-4 pt-1">
                                    {team.map(member => (
                                        <div key={member.userId} className="flex flex-col items-center gap-1">
                                            <div className="relative h-14 w-14 flex items-center justify-center">
                                                <UserAvatar src={member.userAvatarUrl} name={member.userName || 'Membro'} size="md" />
                                                {!member.isLeader && (
                                                    <RemoveMemberButton label="Remover membro da equipe" onClick={() => handleRemove(member.userId)} />
                                                )}
                                            </div>
                                            <span className="text-[10px] font-black text-slate-500 text-center w-14 truncate">
                                                {member.userName?.split(' ')[0] || 'Nome'}
                                            </span>
                                            <UserJobCode member={member} className="w-14 text-center" />
                                            {member.isLeader && (
                                                <span className="text-[9px] font-black text-blue-500 uppercase tracking-wider">Líder</span>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                            <div className="pt-2 flex gap-2">
                                <div className="flex-1">
                                    <Select
                                        id="setup-user-selector"
                                        value={selectedUserId}
                                        onChange={e => setSelectedUserId(e.target.value)}
                                        placeholder="Adicionar membro..."
                                        options={availableUsers.map(u => ({ value: u.id, label: u.nameShort || u.nameFull || 'Sem nome' }))}
                                        className="h-11!"
                                    />
                                </div>
                                <Button
                                    type="button"
                                    aria-label="Adicionar membro"
                                    onClick={handleAddClick}
                                    disabled={isAdding || !selectedUserId}
                                    className="w-11 h-11 px-0!"
                                >
                                    {isAdding ? <Loading size="xs" /> : <span className="material-symbols-outlined font-black" aria-hidden="true">add</span>}
                                </Button>
                            </div>
                        </>
                    )}

                    {step === 2 && (
                        <div className="space-y-4">
                            {(
                                <OrderVisitVehiclesList
                                    visitId={visitId}
                                    isEditable
                                    stacked
                                    initialPhotoOnly
                                    companyId={visit.providerCompanyId}
                                    onVisitRefresh={() => { vehiclesQuery.refetch(); }}
                                />
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Rodapé */}
            <div className="shrink-0 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] border-t border-slate-100 dark:border-slate-800">
                <div className="flex gap-3">
                    {step === 2 ? (
                        <Button type="button" variant="secondary" fullWidth onClick={() => setStep(1)}>
                            <span className="material-symbols-outlined mr-1 text-base" aria-hidden="true">arrow_back</span>Voltar
                        </Button>
                    ) : null}
                    {step === 1 ? (
                        <Button type="button" fullWidth onClick={() => setStep(2)}>
                            Próximo<span className="material-symbols-outlined ml-1 text-base" aria-hidden="true">arrow_forward</span>
                        </Button>
                    ) : (
                        <Button type="button" fullWidth disabled={!transportOk || confirming || removing.length > 0} onClick={handleConfirm}>
                            Confirmar e entrar
                        </Button>
                    )}
                </div>
            </div>
        </div>
        </Modal>
    );
};
