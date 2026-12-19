import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { AnimatedCount, AnimatedValue } from './AnimatedValue';

const fmt = (n: number) => `${Math.round(n)} Km`;

describe('AnimatedValue', () => {
    it('primeira renderização mostra o valor direto, sem realce', () => {
        render(<AnimatedValue value={100} format={fmt} animate />);
        const el = screen.getByText('100 Km');
        expect(el.className).not.toMatch(/animate-value-flash/);
    });

    it('valor que sobe rola até o novo e pisca em verde', async () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} animate />);
        rerender(<AnimatedValue value={200} format={fmt} animate />);
        const el = await screen.findByText('200 Km');
        expect(el.className).toMatch(/animate-value-flash-up/);
    });

    it('valor que desce pisca em âmbar', async () => {
        const { rerender } = render(<AnimatedValue value={200} format={fmt} animate />);
        rerender(<AnimatedValue value={150} format={fmt} animate />);
        const el = await screen.findByText('150 Km');
        expect(el.className).toMatch(/animate-value-flash-down/);
    });

    it('mesmo valor não anima', () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} animate />);
        rerender(<AnimatedValue value={100} format={fmt} animate />);
        expect(screen.getByText('100 Km').className).not.toMatch(/animate-value-flash/);
    });

    it('troca de contexto (resetKey) entra direto, sem realce', () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} resetKey="2026-11" animate />);
        rerender(<AnimatedValue value={300} format={fmt} resetKey="2026-10" animate />);
        const el = screen.getByText('300 Km');
        expect(el.className).not.toMatch(/animate-value-flash/);
    });

    it('sem animate explícito, anima para todos', async () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} />);
        rerender(<AnimatedValue value={300} format={fmt} />);
        expect((await screen.findByText('300 Km')).className).toMatch(/animate-value-flash-up/);
    });

    it('desligado troca direto, sem realce', () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} animate={false} />);
        rerender(<AnimatedValue value={300} format={fmt} animate={false} />);
        expect(screen.getByText('300 Km').className).not.toMatch(/animate-value-flash/);
    });
});

describe('AnimatedCount', () => {
    it('mesmo efeito dos valores: rola e pisca só quando o número muda', async () => {
        const { rerender } = render(<AnimatedCount value={6} className="badge" />);
        expect(screen.getByText('6').className).not.toMatch(/animate-value-flash/);
        rerender(<AnimatedCount value={7} className="badge" />);
        const el = await screen.findByText('7');
        expect(el.className).toMatch(/animate-value-flash-up/);
        expect(el.parentElement?.className).toBe('badge');
    });
});
