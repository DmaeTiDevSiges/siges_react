import { render, screen } from '@testing-library/react';
import { ExcelButton } from './ExcelButton';
import { PDFButton } from './PDFButton';
import { WhatsAppButton } from './WhatsAppButton';

it('com quantidade: badge com o número, que também entra no nome do botão', () => {
    render(<PDFButton onClick={jest.fn()} count={44} title="Exportar lista" />);
    expect(screen.getByRole('button', { name: 'Exportar lista (44)' })).toHaveTextContent(/^44$/);
});

it('acima de 999 o badge abrevia e o nome mantém o número exato', () => {
    render(<PDFButton onClick={jest.fn()} count={1234} title="Exportar lista" />);
    expect(screen.getByRole('button', { name: 'Exportar lista (1234)' })).toHaveTextContent('999+');
});

it.each([undefined, 0])('sem quantidade (%s): só o ícone', count => {
    render(<PDFButton onClick={jest.fn()} count={count} title="Exportar relatório" />);
    expect(screen.getByRole('button', { name: 'Exportar relatório' })).toHaveTextContent('');
});

it('circular e com tamanho ajustável', () => {
    render(<PDFButton onClick={jest.fn()} iconOnly className="min-h-11 min-w-11" />);
    expect(screen.getByRole('button')).toHaveClass('rounded-full', 'min-h-11', 'min-w-11');
});

it('Excel segue o mesmo padrão do PDF', () => {
    const onClick = jest.fn();
    render(<ExcelButton onClick={onClick} count={7} title="Exportar planilha" />);
    const button = screen.getByRole('button', { name: 'Exportar planilha (7)' });
    expect(button).toHaveClass('rounded-full');
    expect(button).toHaveTextContent(/^7$/);
    button.click();
    expect(onClick).toHaveBeenCalledTimes(1);
});

it('WhatsApp segue o mesmo padrão, com nome próprio', () => {
    const onClick = jest.fn();
    render(<WhatsAppButton onClick={onClick} />);
    const button = screen.getByRole('button', { name: 'Mensagem para o WhatsApp' });
    expect(button).toHaveClass('rounded-full');
    button.click();
    expect(onClick).toHaveBeenCalledTimes(1);
});
