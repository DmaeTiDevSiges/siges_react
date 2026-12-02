import { fireEvent, render, screen } from '@testing-library/react';
import { NotificationArrivalToast } from './NotificationArrivalToast';
import type { ArrivalShow } from '../../hooks/useNotificationArrival';

const base: ArrivalShow = { key: 'k1', avatarUrl: null, senderName: 'Maria Souza', title: 'Chat', message: 'Oi, tudo bem?' };

describe('NotificationArrivalToast', () => {
    it('não renderiza nada sem chegada', () => {
        const { container } = render(<NotificationArrivalToast arrival={null} />);
        expect(container).toBeEmptyDOMElement();
    });

    it('mostra remetente e trecho da mensagem', () => {
        render(<NotificationArrivalToast arrival={base} />);
        expect(screen.getByText('Maria Souza')).toBeInTheDocument();
        expect(screen.getByText('Oi, tudo bem?')).toBeInTheDocument();
    });

    it('sem remetente (sistema) mostra título, corpo e o logo', () => {
        render(<NotificationArrivalToast arrival={{ ...base, senderName: null, title: 'OS Autorizada' }} />);
        expect(screen.getByText('OS Autorizada')).toBeInTheDocument();
        expect(screen.getByRole('status').querySelector('img')).toHaveAttribute('src', '/siges_logo.png');
    });

    it('remetente sem foto mostra iniciais', () => {
        render(<NotificationArrivalToast arrival={base} />);
        expect(screen.getByText('MS')).toBeInTheDocument();
    });

    it('remetente com foto mostra a imagem', () => {
        render(<NotificationArrivalToast arrival={{ ...base, avatarUrl: 'https://x/a.png' }} />);
        expect(screen.getByRole('status').querySelector('img')).toHaveAttribute('src', 'https://x/a.png');
    });

    it('mensagem vazia não quebra', () => {
        render(<NotificationArrivalToast arrival={{ ...base, message: '' }} />);
        expect(screen.getByText('Maria Souza')).toBeInTheDocument();
    });

    it('clique chama onClick', () => {
        const onClick = jest.fn();
        render(<NotificationArrivalToast arrival={base} onClick={onClick} />);
        fireEvent.click(screen.getByRole('button'));
        expect(onClick).toHaveBeenCalledTimes(1);
    });
});
