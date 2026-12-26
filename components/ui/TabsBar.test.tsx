import { fireEvent, render, screen } from '@testing-library/react';
import { TabsBar } from './TabsBar';

const onTabChange = jest.fn();
beforeEach(() => jest.clearAllMocks());

it('anuncia a aba ativa e troca no clique', () => {
    render(<TabsBar tabs={['SS', 'Visitas']} activeTab="SS" onTabChange={onTabChange} />);
    expect(screen.getByRole('tab', { name: 'SS' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Visitas' })).toHaveAttribute('aria-selected', 'false');
    fireEvent.click(screen.getByRole('tab', { name: 'Visitas' }));
    expect(onTabChange).toHaveBeenCalledWith('Visitas');
});

it('mostra a contagem, menos quando é zero', () => {
    render(<TabsBar activeTab="a" onTabChange={onTabChange} tabs={[
        { id: 'a', label: 'Visitas', count: 3 }, { id: 'b', label: 'Orçamentos', count: 1, countLabel: 'em análise' }, { id: 'c', label: 'Alertas', count: 0 },
    ]} />);
    expect(screen.getByRole('tab', { name: 'Visitas (3)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Orçamentos (1 em análise)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Alertas' })).toBeInTheDocument();
});

it('setas, Home e End trocam de aba, dando a volta nas pontas', () => {
    render(<TabsBar tabs={['A', 'B', 'C']} activeTab="A" onTabChange={onTabChange} />);
    const first = screen.getByRole('tab', { name: 'A' });
    for (const [key, target] of [['ArrowRight', 'B'], ['ArrowLeft', 'C'], ['End', 'C'], ['Home', 'A']]) {
        fireEvent.keyDown(first, { key });
        expect(onTabChange).toHaveBeenLastCalledWith(target);
        expect(screen.getByRole('tab', { name: target })).toHaveFocus();
    }
    expect(screen.getAllByRole('tab').map(t => t.tabIndex)).toEqual([0, -1, -1]);
});
