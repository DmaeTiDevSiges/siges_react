import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../services/dataService';
import { useBackToClose } from '../../hooks/useBackToClose';
import { useVisitTeamAdd } from '../../hooks/useVisitTeamAdd';
import type { OrderVisit } from '../../types';
import { Card } from '../ui/Card';
import { Select } from '../ui/Select';
import { UserAvatar } from '../ui/UserAvatar';
import { Loading } from '../ui/Loading';
import { RemoveMemberButton } from './RemoveMemberButton';
import { OrderVisitVehiclesList } from '../../views/OrderVisit/OrderVisitVehicle/OrderVisitVehiclesList';

interface VisitSetupWizardProps {
    visit: Pick<OrderVisit, 'id' | 'ovTeamLeadId' | 'providerCompanyId'> & Partial<OrderVisit>;
    currentUserId: string;
    onConfirmed: () => void;
    /** Deixa a tela sem confirmar (a confirmação continua pendente e o assistente volta na próxima entrada). */
    onExit?: () => void;
}

const primaryBtn = 'h-11 px-5 rounded-xl font-black text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 transition disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed';
const secondaryBtn = 'h-11 px-5 rounded-xl font-black text-slate-600 bg-slate-100 hover:bg-slate-200 active:scale-95 transition';

/**
 * Início da visita: o líder confirma/corrige a equipe (passo 1) e o transporte com
 * o km inicial (passo 2). Sem botão de fechar: só sai confirmando.
 */
export const VisitSetupWizard: React.FC<VisitSetupWizardProps> = ({ visit, currentUserId, onConfirmed, onExit }) => {
    const visitId = String(visit.id);
    const queryClient = useQueryClient();
    const [step, setStep] = useState<1 | 2>(1);
    const [noVehicle, setNoVehicle] = useState(false);
    const [confirming, setConfirming] = useState(false);

    // Mantém o voltar do Android dentro do assistente.
    useBackToClose(true, () => { if (step === 2) setStep(1); else onExit?.(); });

    const teamQuery = useQuery({
        queryKey: ['visit-setup-team', visitId],
        queryFn: () => dataService.getOrderVisitTeam(visitId),
    });
    const vehiclesQuery = useQuery({
        queryKey: ['visit-setup-vehicles', visitId],
        queryFn: () => dataService.getOrderVisitVehicles(visitId),
    });
    const team = teamQuery.data || [];
    // Só as linhas de Km contam: rateio/aluguel e ociosidade não têm km inicial nem se removem aqui.
    const vehicles = (vehiclesQuery.data || []).filter(v => !v.costType || v.costType === 'odometer');

    const handleRemove = async (userId: string) => {
        try {
            await dataService.removeTeamMember(visitId, userId);
            await queryClient.invalidateQueries({ queryKey: ['visit-setup-team', visitId] });
        } catch (e) {
            console.error(e);
            toast.error('Erro ao remover membro');
        }
    };

    const handleAdd = async (userId: string) => {
        try {
            await dataService.addTeamMember(visitId, userId);
            await queryClient.invalidateQueries({ queryKey: ['visit-setup-team', visitId] });
        } catch (e) {
            console.error(e);
            toast.error(e instanceof Error ? e.message : 'Erro ao adicionar membro');
        }
    };

    const { availableUsers, selectedUserId, setSelectedUserId, isAdding, handleAddClick } =
        useVisitTeamAdd(visit as OrderVisit, team, handleAdd);

    const transportOk = noVehicle || (vehicles.length > 0 && vehicles.every(v => v.recorderStart != null));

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

    return (
        <div className="space-y-4 p-4">
            <header>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Passo {step} de 2</p>
                <h1 className="text-lg font-black">{step === 1 ? 'Confirme a equipe' : 'Confirme o transporte'}</h1>
                <p className="text-sm text-slate-500">
                    {step === 1
                        ? 'Remova quem não está na visita e inclua quem foi com você.'
                        : 'Informe o veículo usado e o km inicial.'}
                </p>
            </header>

            {step === 1 && (
                <Card>
                    {teamQuery.isLoading ? <Loading /> : (
                        <div className="flex flex-wrap gap-3 mb-4 pt-1">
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
                        <button
                            type="button"
                            aria-label="Adicionar membro"
                            onClick={handleAddClick}
                            disabled={isAdding || !selectedUserId}
                            className={primaryBtn}
                        >
                            {isAdding ? <Loading size="xs" /> : <span className="material-symbols-outlined font-black">add</span>}
                        </button>
                    </div>
                </Card>
            )}

            {step === 2 && (
                <>
                    <label className="flex items-center gap-2 text-sm font-bold">
                        <input
                            type="checkbox"
                            checked={noVehicle}
                            disabled={vehicles.length > 0}
                            onChange={e => setNoVehicle(e.target.checked)}
                        />
                        Não usei veículo
                    </label>
                    {!noVehicle && (
                        <OrderVisitVehiclesList
                            visitId={visitId}
                            isEditable
                            companyId={visit.providerCompanyId}
                            onVisitRefresh={() => { vehiclesQuery.refetch(); }}
                        />
                    )}
                </>
            )}

            <footer className="flex justify-between gap-3 pt-2">
                {step === 2 ? (
                    <button type="button" className={secondaryBtn} onClick={() => setStep(1)}>Voltar</button>
                ) : (
                    onExit ? <button type="button" className={secondaryBtn} onClick={onExit}>Sair</button> : <span />
                )}
                {step === 1 ? (
                    <button type="button" className={primaryBtn} onClick={() => setStep(2)}>Próximo</button>
                ) : (
                    <button type="button" className={primaryBtn} disabled={!transportOk || confirming} onClick={handleConfirm}>
                        Confirmar e entrar
                    </button>
                )}
            </footer>
        </div>
    );
};
