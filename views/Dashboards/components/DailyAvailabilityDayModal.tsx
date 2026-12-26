import React from 'react';
import { Modal } from '../../../components/ui/Modal';
import type { DailyAvailabilityAsset } from '../../../types';
import { getUnavailableAssets } from '../../../utils/dailyAvailability';
import { formatDateInBrazil } from '../../../utils/formatters';

const SINCE_FORMAT: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' };

interface DailyAvailabilityDayModalProps {
    /** "2026-12-03"; null = fechado. */
    day: string | null;
    assets: DailyAvailabilityAsset[];
    unitId?: string;
    onClose: () => void;
}

/** Ativos parados no fim do dia, com início e motivo. */
export const DailyAvailabilityDayModal: React.FC<DailyAvailabilityDayModalProps> = ({ day, assets, unitId, onClose }) => {
    if (!day) return null;
    const unavailable = getUnavailableAssets(assets, day, unitId);
    const hasData = assets.some(a => (!unitId || a.unitId === unitId)
        && a.days.some(d => d.day === day && d.isCountable && d.isAvailable !== null));

    return (
        <Modal isOpen onClose={onClose} title={`Disponibilidade em ${formatDateInBrazil(day, 'date')}`} maxWidth="md" compact>
            <div data-testid="daily-availability-day" className="max-h-[60vh] overflow-y-auto">
                {unavailable.length === 0 ? (
                    <p className="py-6 text-center text-sm text-fg-muted">
                        {hasData ? 'Nenhum ativo indisponível neste dia' : 'Sem informes até este dia'}
                    </p>
                ) : (
                    <ul className="flex flex-col divide-y divide-line">
                        {unavailable.map(({ asset, info }) => (
                            <li key={asset.id} className="flex flex-col gap-1 py-3 text-sm text-fg">
                                <span className="font-semibold">{asset.unitDescription} · {asset.subDescription || 'Ativo'}</span>
                                {info.since && (
                                    <span className="text-fg-muted">
                                        Indisponível desde {formatDateInBrazil(info.since, 'dateTime', 'pt-BR', SINCE_FORMAT)}
                                    </span>
                                )}
                                <span className="text-fg-muted">Motivo: {info.reason || 'não informado'}</span>
                                {info.comments && <span className="text-fg-muted">{info.comments}</span>}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </Modal>
    );
};
