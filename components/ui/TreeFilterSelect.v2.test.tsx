import { fireEvent, render, screen } from '@testing-library/react';

jest.mock('../../contexts/UiVersionContext', () => ({ useUiVersion: () => ({ isV2: true, hideValues: false }) }));

import { TreeFilterSelect } from './TreeFilterSelect';

const options = [{ value: '1', label: 'Equipe A' }, { value: '2', label: 'Equipe B' }];

it('estilo Novo: pílula que abre a lista e limpa a seleção', () => {
    const onClear = jest.fn();
    render(<TreeFilterSelect label="Equipe" value={['1']} options={options} onChange={jest.fn()} onClear={onClear} />);
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtro Equipe' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Equipe B')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Equipe:\s*1 item$/ }));
    expect(screen.getByText('Equipe B')).toBeInTheDocument();
});

it('estilo Novo: desabilitado não abre', () => {
    render(<TreeFilterSelect label="Equipe" value={[]} options={options} onChange={jest.fn()} onClear={jest.fn()} disabled />);
    expect(screen.getByRole('button', { name: /^Equipe:\s*Todos$/ })).toBeDisabled();
});
