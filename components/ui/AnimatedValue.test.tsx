import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { AnimatedCount, AnimatedValue } from './AnimatedValue';
import { clearAnimatedNumberMemory } from '../../hooks/useAnimatedNumber';

const fmt = (n: number) => `${Math.round(n)} Km`;

describe('AnimatedValue', () => {
    it('primeira renderização mostra o valor direto, sem animar', () => {
        render(<AnimatedValue value={100} format={fmt} animate />);
        const el = screen.getByText('100 Km');
        expect(el.className).not.toMatch(/animate-value-grow/);
    });

    it('valor que sobe rola até o novo e cresce e volta', async () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} animate />);
        rerender(<AnimatedValue value={200} format={fmt} animate />);
        const el = await screen.findByText('200 Km');
        expect(el.className).toMatch(/animate-value-grow/);
    });

    it('valor que desce também cresce e volta', async () => {
        const { rerender } = render(<AnimatedValue value={200} format={fmt} animate />);
        rerender(<AnimatedValue value={150} format={fmt} animate />);
        const el = await screen.findByText('150 Km');
        expect(el.className).toMatch(/animate-value-grow/);
    });

    it('mesmo valor não anima', () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} animate />);
        rerender(<AnimatedValue value={100} format={fmt} animate />);
        expect(screen.getByText('100 Km').className).not.toMatch(/animate-value-grow/);
    });

    it('troca de contexto (resetKey) entra direto, sem animar', () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} resetKey="2026-11" animate />);
        rerender(<AnimatedValue value={300} format={fmt} resetKey="2026-10" animate />);
        const el = screen.getByText('300 Km');
        expect(el.className).not.toMatch(/animate-value-grow/);
    });

    it('sem animate explícito, anima para todos', async () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} />);
        rerender(<AnimatedValue value={300} format={fmt} />);
        expect((await screen.findByText('300 Km')).className).toMatch(/animate-value-grow/);
    });

    it('desligado troca direto, sem animar', () => {
        const { rerender } = render(<AnimatedValue value={100} format={fmt} animate={false} />);
        rerender(<AnimatedValue value={300} format={fmt} animate={false} />);
        expect(screen.getByText('300 Km').className).not.toMatch(/animate-value-grow/);
    });
});

describe('AnimatedValue — ao voltar para a tela (memoryKey)', () => {
    beforeEach(() => clearAnimatedNumberMemory());

    it('conta do valor que estava na tela até o novo', async () => {
        const primeira = render(<AnimatedValue memoryKey="custos:1:aluguel" value={100} format={fmt} />);
        primeira.unmount(); // saiu da tela

        render(<AnimatedValue memoryKey="custos:1:aluguel" value={300} format={fmt} />);
        // Começa no valor anterior, não no novo
        expect(screen.getByText('100 Km').className).toMatch(/animate-value-grow/);
        expect(await screen.findByText('300 Km')).toBeTruthy();
    });

    it('valor igual ao lembrado entra parado', () => {
        render(<AnimatedValue memoryKey="custos:1:km" value={100} format={fmt} />).unmount();
        render(<AnimatedValue memoryKey="custos:1:km" value={100} format={fmt} />);
        expect(screen.getByText('100 Km').className).not.toMatch(/animate-value-grow/);
    });

    it('sem memoryKey, ao voltar mostra o novo valor direto', () => {
        render(<AnimatedValue value={100} format={fmt} />).unmount();
        render(<AnimatedValue value={300} format={fmt} />);
        expect(screen.getByText('300 Km').className).not.toMatch(/animate-value-grow/);
    });
});

describe('AnimatedCount', () => {
    it('mesmo efeito dos valores: rola e cresce só quando o número muda', async () => {
        const { rerender } = render(<AnimatedCount value={6} className="badge" />);
        expect(screen.getByText('6').className).not.toMatch(/animate-value-grow/);
        rerender(<AnimatedCount value={7} className="badge" />);
        const el = await screen.findByText('7');
        expect(el.className).toMatch(/animate-value-grow/);
        expect(el.parentElement?.className).toBe('badge');
    });
});
