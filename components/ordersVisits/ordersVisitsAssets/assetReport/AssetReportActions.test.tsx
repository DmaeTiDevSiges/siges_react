import React from 'react';
import { render, screen } from '@testing-library/react';
import { AssetReportActions } from './AssetReportActions';

const props = (over: Record<string, unknown> = {}) => ({
    mode: 'primary' as const,
    localEditMode: 'review' as const,
    isUpdatingStatus: false,
    uploadingCount: 0,
    showReport: false, showRevertDraft: false, showReview: true, showSwap: false, showRemove: false,
    canDisapprove: true, canReview: true, canApprove: true,
    onReport: jest.fn(), onKeepDraft: jest.fn(), onRevertDraft: jest.fn(), onReject: jest.fn(),
    onStartReview: jest.fn(), onStartApproval: jest.fn(), onCancelEdit: jest.fn(), onConfirmEdit: jest.fn(),
    onSwap: jest.fn(), onRemove: jest.fn(),
    ...over,
});

describe('AssetReportActions — modo de revisão', () => {
    it('padrão: Cancelar e Confirmar Revisão habilitados', () => {
        render(<AssetReportActions {...props()} />);
        expect(screen.getByRole('button', { name: 'Cancelar' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Confirmar Revisão' })).toBeEnabled();
    });

    it('cancelDisabled: só o Cancelar fica desabilitado', () => {
        render(<AssetReportActions {...props({ cancelDisabled: true })} />);
        expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Confirmar Revisão' })).toBeEnabled();
    });

    it('pendingSync: Cancelar e Confirmar desabilitados com "Enviando alterações pendentes..."', () => {
        render(<AssetReportActions {...props({ pendingSync: true })} />);
        expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Enviando alterações pendentes...' })).toBeDisabled();
    });
});
