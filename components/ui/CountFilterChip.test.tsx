import { fireEvent, render, screen } from '@testing-library/react';
import { CountFilterChip } from './CountFilterChip';

const setup = (props: Partial<React.ComponentProps<typeof CountFilterChip>> = {}) => {
    const onClick = jest.fn();
    render(<CountFilterChip label="Ontem" count={3} isSelected={false} onClick={onClick} memoryKey="chip-test" {...props} />);
    return { onClick, chip: screen.getByRole('button') };
};

it('mostra a quantidade no badge e responde ao toque', () => {
    const { chip, onClick } = setup();
    expect(chip).toHaveAccessibleName('Ontem: 3');
    expect(screen.getByText('3')).toBeInTheDocument();
    fireEvent.click(chip);
    expect(onClick).toHaveBeenCalledTimes(1);
});

it('zero: sem badge e sem destaque, mas o nome informa a quantidade', () => {
    const { chip } = setup({ count: 0, highlight: 'danger' });
    expect(chip).toHaveAccessibleName('Ontem: 0');
    expect(chip).toHaveTextContent(/^Ontem$/);
    expect(chip).not.toHaveClass('animate-pulse');
});

it('escolhida: aria-pressed e sem pulsar', () => {
    const { chip } = setup({ isSelected: true, highlight: 'danger' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(chip).not.toHaveClass('animate-pulse');
});
