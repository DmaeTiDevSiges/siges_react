import React from 'react';
import { render, screen } from '@testing-library/react';
import { Textarea } from './Textarea';

describe('Textarea autoGrow', () => {
    let height = 60;
    beforeEach(() => {
        jest.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => height);
    });
    afterEach(() => jest.restoreAllMocks());

    it('acompanha o texto e mantém a ref de quem usa', () => {
        const ref = React.createRef<HTMLTextAreaElement>();
        const { rerender } = render(<Textarea ref={ref} autoGrow value="a" onChange={() => {}} />);
        const el = screen.getByRole('textbox');
        expect(ref.current).toBe(el);
        expect(el.style.height).toBe('60px');
        height = 140;
        rerender(<Textarea ref={ref} autoGrow value="texto longo" onChange={() => {}} />);
        expect(el.style.height).toBe('140px');
    });

    it('sem autoGrow não mexe na altura', () => {
        render(<Textarea value="a" onChange={() => {}} />);
        expect(screen.getByRole('textbox').style.height).toBe('');
    });
});
