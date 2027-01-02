import React from 'react';
import { usePublishedPosts } from '../../hooks/usePublishedPosts';

interface Props {
    /** Relatório do ativo (orders_visits_assets). */
    ovaId: string;
    onClick: () => void;
    className?: string;
}

/** Botão que abre o post de divulgação; muda o texto quando o serviço já foi divulgado. */
export const PromoteButton: React.FC<Props> = ({ ovaId, onClick, className }) => (
    <button type="button" onClick={onClick} className={className}>
        {usePublishedPosts(ovaId).length ? 'Divulgar Novamente' : 'Divulgar'}
    </button>
);
