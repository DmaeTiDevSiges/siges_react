import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ArrowScrollArea } from './ArrowScrollArea';

const mockHeights = (scrollHeight: number, clientHeight: number) => {
    jest.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(scrollHeight);
    jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(clientHeight);
};

// jsdom define as duas em Element; o spy precisa delas em HTMLElement.
beforeAll(() => {
    for (const name of ['scrollHeight', 'clientHeight']) {
        Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: () => 0 });
    }
});
afterEach(() => jest.restoreAllMocks());

describe('ArrowScrollArea', () => {
    it('não mostra setas quando o conteúdo cabe', () => {
        mockHeights(100, 100);
        render(<ArrowScrollArea>itens</ArrowScrollArea>);
        expect(screen.queryByRole('button')).toBeNull();
    });

    it('rola ao clicar e só mostra a seta do lado que ainda tem itens', () => {
        mockHeights(500, 100);
        render(<ArrowScrollArea>itens</ArrowScrollArea>);
        const area = screen.getByText('itens');
        const scrollBy = jest.fn();
        area.scrollBy = scrollBy;
        expect(screen.queryByLabelText('Rolar para cima')).toBeNull();

        fireEvent.click(screen.getByLabelText('Rolar para baixo'));
        expect(scrollBy).toHaveBeenCalledWith({ top: 80, behavior: 'smooth' });

        area.scrollTop = 400;
        fireEvent.scroll(area);
        expect(screen.getByLabelText('Rolar para cima')).toBeTruthy();
        expect(screen.queryByLabelText('Rolar para baixo')).toBeNull();
    });
});
