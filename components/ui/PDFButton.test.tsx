import { render, screen } from '@testing-library/react';
import { PDFButton } from './PDFButton';

it('com texto: "PDF" e a quantidade', () => {
    render(<PDFButton onClick={jest.fn()} count={44} />);
    expect(screen.getByRole('button')).toHaveTextContent('PDF (44)');
});

it('só o ícone: sem texto, com nome para o leitor de tela e tamanho ajustável', () => {
    render(<PDFButton onClick={jest.fn()} iconOnly title="Exportar relatório" className="min-h-11 min-w-11" />);
    const button = screen.getByRole('button', { name: 'Exportar relatório' });
    expect(button).toHaveTextContent('');
    expect(button).toHaveClass('min-h-11', 'min-w-11');
});
