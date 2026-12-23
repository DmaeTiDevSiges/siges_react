import React from 'react';
import type { AssetOpenAlert } from '../../../types/assetsManagement';
import { formatDateInBrazil } from '../../../utils/formatters';
import { Modal } from '../../ui/Modal';

interface OpenAlertsModalProps {
    isOpen: boolean;
    alerts: AssetOpenAlert[];
    onClose: () => void;
    onOpenAsset: (assetId: string) => void;
}

/** Todos os alertas abertos, do mais antigo ao mais recente. */
export const OpenAlertsModal: React.FC<OpenAlertsModalProps> = ({ isOpen, alerts, onClose, onOpenAsset }) => (
    <Modal isOpen={isOpen} onClose={onClose} title="Alertas abertos" maxWidth="lg">
        {alerts.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">Nenhum alerta aberto.</p>
        ) : (
            <ul>
                {alerts.map(alert => (
                    <li key={alert.id} className="border-t border-slate-100 dark:border-slate-800">
                        <button type="button" onClick={() => onOpenAsset(alert.assetId)} className="w-full min-h-[52px] py-2 px-1 text-left text-xs text-slate-600 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <span className="block text-sm font-bold text-slate-800 dark:text-white break-words">{alert.assetName}</span>
                            <span className="block break-words">{[formatDateInBrazil(alert.createdAt, 'date'), alert.unitName, alert.description].filter(Boolean).join(' · ')}</span>
                        </button>
                    </li>
                ))}
            </ul>
        )}
    </Modal>
);
