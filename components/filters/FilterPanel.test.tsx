import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { FilterPanel } from './FilterPanel';
import { buildFilterFields, type FilterValues } from './filterFields';

let mockDesktop = false;
jest.mock('../../hooks/useMediaQuery', () => ({ useMediaQuery: () => mockDesktop }));

const opt = (id: string, description: string) => ({ id, description });
const fieldsFor = (values: FilterValues, hiddenFilters: string[] = []) => buildFilterFields({
    filterSelectOptions: { contracts: [opt('1', 'A'), opt('2', 'B')], units: [opt('1', 'EBAT 1'), opt('2', 'EBAT 2'), opt('3', 'EBAT 3')], orderTypes: [opt('10', 'Corretiva'), opt('11', 'Preventiva')] },
    unitSubTypes: [], assetTagSubOptions: [], orderSubTypes: [], responsibleTeamOptions: [], hiddenFilters,
}, values);

const setup = (values: FilterValues = {}, over: Partial<React.ComponentProps<typeof FilterPanel>> = {}) => {
    const actions = { onClose: jest.fn(), onEdit: jest.fn(), onClear: jest.fn(), onApply: jest.fn() };
    render(<FilterPanel isOpen fields={fieldsFor(values)} values={values} {...actions} {...over} />);
    return actions;
};

describe.each([['celular', false], ['computador', true]])('FilterPanel no %s', (_name, desktop) => {
    beforeEach(() => { mockDesktop = desktop; });

    it('diálogo "Filtros" com os três grupos', () => {
        setup();
        const dialog = screen.getByRole('dialog', { name: 'Filtros' });
        ['Contrato e equipe', 'Local', 'Ordem de serviço'].forEach(name => expect(within(dialog).getByRole('region', { name })).toBeInTheDocument());
    });

    it('grupo sem filtros na tela não aparece', () => {
        const onlyOrder = fieldsFor({}).filter(f => f.group === 'order');
        setup({}, { fields: onlyOrder });
        expect(screen.getAllByRole('region')).toHaveLength(1);
    });

    it('cada linha mostra "Todos", o nome ou a quantidade', () => {
        setup({ orderTypeId: ['10'], unitId: ['1', '2'], contractId: ['1', '2'] });
        expect(screen.getByRole('button', { name: 'Tipo OS: Corretiva' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Unidades: 2 itens' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Setores: Todos' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Contrato: Todos' })).toBeInTheDocument();
    });

    it('item sem nome conhecido mostra "1 item"', () => {
        setup({ orderTypeId: ['999'] });
        expect(screen.getByRole('button', { name: 'Tipo OS: 1 item' })).toBeInTheDocument();
    });

    it('tocar na linha pede a edição do campo', () => {
        const { onEdit } = setup();
        fireEvent.click(screen.getByRole('button', { name: 'Tipo OS: Todos' }));
        expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ key: 'orderTypeId' }));
    });

    it('Limpar, Aplicar filtros, Fechar e Esc', () => {
        const { onClear, onApply, onClose } = setup({ orderTypeId: ['10'] });
        fireEvent.click(screen.getByRole('button', { name: 'Limpar' }));
        fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
        fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClear).toHaveBeenCalledTimes(1);
        expect(onApply).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it('sem filtro em uso, Limpar fica desabilitado', () => {
        setup();
        expect(screen.getByRole('button', { name: 'Limpar' })).toBeDisabled();
    });

    it('aplicando: botão desabilitado', () => {
        setup({}, { isApplying: true });
        expect(screen.getByRole('button', { name: 'Aplicar filtros' })).toBeDisabled();
    });

    it('fechado não aparece', () => {
        setup({}, { isOpen: false });
        expect(screen.queryByRole('dialog')).toBeNull();
    });
});
