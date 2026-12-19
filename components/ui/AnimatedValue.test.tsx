import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { AnimatedCount, AnimatedValue } from './AnimatedValue';

const fmt = (n: number) => `${Math.round(n)} Km`;

describe('AnimatedValue', () => {
    it('primeira renderização mostra o valor direto, sem realce', () => {
        render(<AnimatedValue value={100} format={fmt} />);
        const el = screen.getByText('100 Km');
        expect(el.className).not.toMatch(/animate-value-flash/);
    });

    it('valor que sobe rola até o novo e pisca em verde', async () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} />);
        rerender(<AnimatedValue value={200} format={fmt} />);
        const el = await screen.findByText('200 Km');
        expect(el.className).toMatch(/animate-value-flash-up/);
    });

    it('valor que desce pisca em âmbar', async () => {
        const { rerender } = render(<AnimatedValue value={200} format={fmt} />);
        rerender(<AnimatedValue value={150} format={fmt} />);
        const el = await screen.findByText('150 Km');
        expect(el.className).toMatch(/animate-value-flash-down/);
    });

    it('mesmo valor não anima', () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} />);
        rerender(<AnimatedValue value={100} format={fmt} />);
        expect(screen.getByText('100 Km').className).not.toMatch(/animate-value-flash/);
    });

    it('troca de contexto (resetKey) entra direto, sem realce', () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} resetKey="2026-11" />);
        rerender(<AnimatedValue value={300} format={fmt} resetKey="2026-10" />);
        const el = screen.getByText('300 Km');
        expect(el.className).not.toMatch(/animate-value-flash/);
    });

    it('desligado troca direto, sem realce', () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} animate={false} />);
        rerender(<AnimatedValue value={300} format={fmt} animate={false} />);
        expect(screen.getByText('300 Km').className).not.toMatch(/animate-value-flash/);
    });
});

describe('AnimatedCount', () => {
    it('pulsa só quando o número muda', () => {
        const { rerender } = render(<AnimatedCount value={6} />);
        expect(screen.getByText('6').className).not.toMatch(/animate-badge-pop/);
        rerender(<AnimatedCount value={7} />);
        expect(screen.getByText('7').className).toMatch(/animate-badge-pop/);
    });
});
