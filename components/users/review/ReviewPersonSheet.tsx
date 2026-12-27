import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { dataService } from '../../../services/dataService';
import type { ReviewPerson, ReviewPersonInput, ReviewTeam } from '../../../services/users/usersReviewService';
import { useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { maskPhone } from '../../../utils/masks';
import { SHIFT_REFERENCE_REQUIRED_MESSAGE, shiftReferenceDateToSave } from '../../../utils/shiftSchedule';
import { leavesTeamWithoutLeader, leftOutText, missingText } from '../../../utils/usersReview';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { Modal } from '../../ui/Modal';
import { Select } from '../../ui/Select';
import { MobileVerification } from '../MobileVerification';
import { WorkRegimeFields } from '../WorkRegimeFields';

interface ReviewPersonSheetProps {
    person: ReviewPerson;
    /** Todas as pessoas da empresa: veículo repetido e equipe sem líder. */
    people: ReviewPerson[];
    teams: ReviewTeam[];
    companyId?: string;
    /** Equipe onde a pessoa inativa foi solta. */
    initialTeamId?: string;
    onClose: () => void;
    /** Algo foi gravado: recarregar o quadro. */
    onSaved: () => void;
}

const onlyDigits = (value: string) => value.replace(/\D/g, '');

/** Ficha da revisão: tudo o que o administrador confere de uma pessoa. */
export const ReviewPersonSheet: React.FC<ReviewPersonSheetProps> = ({ person, people, teams, companyId, initialTeamId, onClose, onSaved }) => {
    const { isConnected } = useNetworkStatus();
    // O rascunho nasce uma vez: recarregar o quadro não pode apagar o que foi digitado.
    const [initial] = useState(() => {
        const teamId = initialTeamId ?? person.teamId ?? '';
        return {
            teamId: teams.some(t => t.id === teamId) ? teamId : '',
            vehicleId: person.vehicleId,
            hasNoVehicle: person.hasNoVehicle && !person.vehicleId,
            hasNoMobile: person.hasNoMobile,
            workRegime: person.workRegime,
            referenceDate: person.shiftReferenceDate ?? '',
            shiftStart: person.shiftStart?.slice(0, 5) ?? '',
            shiftEnd: person.shiftEnd?.slice(0, 5) ?? '',
        };
    });
    const [draft, setDraft] = useState(initial);
    const [saved, setSaved] = useState(initial);
    /** De quando a ficha abriu: se outra tela mudou a pessoa, o banco recusa em vez de desfazer. */
    const [version, setVersion] = useState(person.version);
    const [savedMobile, setSavedMobile] = useState(person.mobile);
    const [mobile, setMobile] = useState(() => maskPhone(person.mobile));
    const [error, setError] = useState('');
    const [isDiscarding, setIsDiscarding] = useState(false);
    const change = (values: Partial<typeof draft>) => { setError(''); setDraft(d => ({ ...d, ...values })); };

    const { data: vehicles, isError: vehiclesFailed } = useQuery({
        queryKey: ['users-review-vehicles', companyId],
        queryFn: () => dataService.searchVehicles('', companyId, 1000),
        enabled: !!companyId && isConnected,
    });

    const isActive = person.statusId === 2;
    // Líder recebe os avisos pelo WhatsApp; quem já verificou o número tem celular.
    const canHaveNoMobile = !person.isTeamLeader && (draft.hasNoMobile || person.hasNoMobile || person.missing.includes('MOBILE'));
    const mobileChanged = !draft.hasNoMobile && onlyDigits(mobile) !== onlyDigits(savedMobile);
    const isDirty = mobileChanged || JSON.stringify(draft) !== JSON.stringify(saved);

    const save = useMutation({
        /** Devolve por que não foi confirmada; vazio = tudo certo. */
        mutationFn: async (confirm: boolean): Promise<string> => {
            const input: ReviewPersonInput = {
                teamId: draft.teamId,
                vehicleId: draft.vehicleId,
                hasNoVehicle: draft.hasNoVehicle,
                hasNoMobile: draft.hasNoMobile,
                workRegime: draft.workRegime,
                shiftReferenceDate: shiftReferenceDateToSave(draft.workRegime, draft.referenceDate),
                shiftStart: draft.shiftStart,
                shiftEnd: draft.shiftEnd,
            };
            setVersion(await dataService.saveUserReview(person.id, input, version));
            setSaved(draft);
            if (draft.hasNoMobile) { setSavedMobile(''); setMobile(''); }
            if (!confirm) return '';
            if (!isActive) {
                const missing = await dataService.activateUserReview(person.id);
                return missing.length ? leftOutText(missing) : '';
            }
            const [result] = await dataService.confirmUsersReview([person.id]);
            return result?.isConfirmed ? '' : leftOutText(result?.missing ?? []);
        },
        onMutate: () => setError(''),
        onSuccess: (reason, confirm) => {
            if (reason) {
                setError(`Dados salvos, mas não confirmados: ${reason}.`);
                return;
            }
            toast.success(confirm ? 'Cadastro confirmado' : 'Ficha salva');
            onClose();
        },
        onError: err => setError((err instanceof Error && err.message) || 'Não foi possível salvar. Tente de novo.'),
        // Mesmo com erro: a ficha pode ter sido gravada antes de a confirmação falhar.
        onSettled: onSaved,
    });

    const submit = (confirm: boolean) => {
        if (!draft.teamId) { setError('Escolha a equipe.'); return; }
        if (draft.workRegime === '12X36' && !draft.referenceDate) { setError(SHIFT_REFERENCE_REQUIRED_MESSAGE); return; }
        save.mutate(confirm);
    };
    const close = () => {
        if (save.isPending) return;
        if (isDirty) setIsDiscarding(true);
        else onClose();
    };

    const teamOptions = teams
        .filter(t => t.id === draft.teamId || t.id === person.teamId || (t.isAvailable && !person.inVisit))
        .map(t => ({ value: t.id, label: `${t.code}${t.isAvailable ? '' : ' (desativada)'}` }));
    const vehicleOptions = (vehicles ?? []).map(v => ({ value: v.id, label: `${v.plates} - ${v.description}` }));
    if (person.vehicleId && !vehicleOptions.some(v => v.value === person.vehicleId)) {
        vehicleOptions.unshift({ value: person.vehicleId, label: `${person.vehicleLabel || 'Veículo atual'}${vehicles ? ' (indisponível)' : ''}` });
    }
    const sharedWith = !draft.vehicleId ? []
        : draft.vehicleId === person.vehicleId && person.vehicleSharedWith.length ? person.vehicleSharedWith
            : people.filter(p => p.id !== person.id && p.vehicleId === draft.vehicleId).map(p => p.name);
    const leavesWithoutLeader = draft.teamId !== person.teamId && leavesTeamWithoutLeader({ teams, people }, person);
    const disabled = !isConnected || save.isPending;

    return (
        <>
            <Modal isOpen onClose={close} title={person.name} maxWidth="lg" closeOnBackdrop={false} compact>
                <div className="space-y-5">
                    {person.missing.length > 0 && <p className="text-label text-warning-strong">{`Falta: ${missingText(person.missing)}`}</p>}

                    <div className="space-y-1">
                        <Select
                            label="Equipe"
                            value={draft.teamId}
                            placeholder="Escolha a equipe"
                            options={teamOptions}
                            onChange={e => change({ teamId: e.target.value })}
                        />
                        {person.inVisit && <p className="text-caption text-fg-muted">Em visita: a equipe só pode mudar depois de encerrar.</p>}
                        {leavesWithoutLeader && (
                            <p className="text-caption text-warning-strong">{`${teams.find(t => t.id === person.teamId)?.code ?? 'A equipe atual'} ficará sem líder.`}</p>
                        )}
                    </div>

                    <div className="space-y-3">
                        {!draft.hasNoMobile && (
                            <>
                                <Input label="Celular" type="tel" inputMode="tel" value={mobile} onChange={e => setMobile(maskPhone(e.target.value))} />
                                {mobileChanged && <p className="text-caption text-fg-muted">O novo número só passa a valer depois de verificado.</p>}
                                <MobileVerification
                                    userId={person.id}
                                    mobile={mobile}
                                    savedMobile={savedMobile}
                                    onVerified={digits => {
                                        setSavedMobile(digits);
                                        setMobile(maskPhone(digits));
                                        // O banco desfaz a dispensa sozinho quando há número.
                                        setSaved(s => ({ ...s, hasNoMobile: false }));
                                        onSaved();
                                    }}
                                />
                            </>
                        )}
                        {canHaveNoMobile && (
                            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-label text-fg">
                                <input
                                    type="checkbox"
                                    className="h-5 w-5 rounded text-brand focus:ring-brand"
                                    checked={draft.hasNoMobile}
                                    onChange={e => { change({ hasNoMobile: e.target.checked }); setMobile(maskPhone(savedMobile)); }}
                                />
                                Não possui celular
                            </label>
                        )}
                        {draft.hasNoMobile && savedMobile && (
                            <p className="text-caption text-fg-muted">{`O número ${maskPhone(savedMobile)} sai do cadastro ao salvar.`}</p>
                        )}
                    </div>

                    <WorkRegimeFields
                        regime={draft.workRegime}
                        onRegimeChange={workRegime => change({ workRegime })}
                        referenceDate={draft.referenceDate}
                        onReferenceDateChange={referenceDate => change({ referenceDate })}
                    />

                    <div className="grid grid-cols-2 gap-3">
                        <Input label="Início do expediente" type="time" value={draft.shiftStart} onChange={e => change({ shiftStart: e.target.value })} />
                        <Input label="Fim do expediente" type="time" value={draft.shiftEnd} onChange={e => change({ shiftEnd: e.target.value })} />
                    </div>

                    <div className="space-y-2">
                        <Select
                            label="Veículo favorito"
                            value={draft.vehicleId ?? ''}
                            placeholder="Nenhum veículo"
                            options={[{ value: '', label: 'Nenhum veículo' }, ...vehicleOptions]}
                            onChange={e => change({ vehicleId: e.target.value || null, hasNoVehicle: e.target.value ? false : draft.hasNoVehicle })}
                        />
                        {vehiclesFailed && <p className="text-caption text-warning-strong">Não foi possível carregar os veículos.</p>}
                        {sharedWith.length > 0 && <p className="text-caption text-fg-muted">{`Também é o favorito de ${sharedWith.join(', ')}`}</p>}
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-label text-fg">
                            <input
                                type="checkbox"
                                className="h-5 w-5 rounded text-brand focus:ring-brand"
                                checked={draft.hasNoVehicle}
                                onChange={e => change(e.target.checked ? { hasNoVehicle: true, vehicleId: null } : { hasNoVehicle: false })}
                            />
                            Não usa veículo
                        </label>
                    </div>

                    {error && <p role="alert" className="text-label text-danger-strong">{error}</p>}
                    {!isConnected && <p className="text-label text-warning-strong">Sem internet. Conecte-se para salvar.</p>}

                    <div className="flex flex-col gap-3 sm:flex-row-reverse">
                        {!(person.isAdmin && isActive) && (
                            <Button type="button" className="sm:flex-1" disabled={disabled} onClick={() => submit(true)}>
                                {isActive ? 'Salvar e confirmar' : 'Ativar e confirmar'}
                            </Button>
                        )}
                        <Button type="button" variant="secondary" className="sm:flex-1" disabled={disabled} onClick={() => submit(false)}>Salvar</Button>
                    </div>
                </div>
            </Modal>
            {isDiscarding && (
                <Modal
                    isOpen
                    onClose={() => setIsDiscarding(false)}
                    title="Descartar alterações?"
                    type="warning"
                    message="O que você alterou não foi salvo."
                    confirmLabel="Descartar"
                    cancelLabel="Continuar editando"
                    onConfirm={onClose}
                />
            )}
        </>
    );
};
