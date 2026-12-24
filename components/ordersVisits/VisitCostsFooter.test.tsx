import React from 'react';
import { render, screen } from '@testing-library/react';
import { VisitCostsFooter } from './VisitCostsFooter';

describe('VisitCostsFooter - motivo da rejeição', () => {
    it('total rejeitado mostra o motivo ao passar o mouse', () => {
        const { container } = render(
            <VisitCostsFooter totalValue={10} processingId={5} costsStatus="rejected" rejectionReason="valor errado" />
        );
        expect(container.querySelector('[title="Motivo: valor errado"]')).not.toBeNull();
    });

    it('sem motivo não mostra tooltip vazio', () => {
        const { container } = render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="rejected" />);
        expect(container.querySelector('[title^="Motivo:"]')).toBeNull();
    });

    it('custos aprovados não mostram motivo antigo', () => {
        const { container } = render(
            <VisitCostsFooter totalValue={10} processingId={5} costsStatus="approved" rejectionReason="antigo" />
        );
        expect(container.querySelector('[title^="Motivo:"]')).toBeNull();
    });
});

describe('VisitCostsFooter - destaque e ação do total', () => {
    it('total rejeitado em vermelho', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="rejected" />);
        expect(screen.getByTestId('visit-costs-total').className).toMatch(/red/);
        expect(screen.getByTestId('visit-costs-total').className).not.toMatch(/emerald/);
    });

    it('demais situações continuam em verde', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="approved" />);
        expect(screen.getByTestId('visit-costs-total').className).toMatch(/emerald/);
    });

    it('ícone do total pode ser substituído por uma ação, à esquerda do valor', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="approved" totalIcon={<button>Estornar aprovação</button>} />);
        const action = screen.getByRole('button', { name: 'Estornar aprovação' });
        expect(screen.getByTestId('visit-costs-total')).toContainElement(action);
        expect(action.nextElementSibling).toBe(screen.getByTestId('visit-costs-total-value'));
        expect(screen.queryByTestId('visit-costs-total-icon')).toBeNull();
    });
});

describe('VisitCostsFooter - alinhamento', () => {
    it('total em linha própria, em toda a largura, abaixo das outras caixas', () => {
        render(<VisitCostsFooter servicesValue={1} totalValue={1} processingId={5} costsStatus="approved" />);
        const total = screen.getByTestId('visit-costs-total');
        expect(total).toHaveClass('basis-full');
        expect(screen.getByTestId('visit-costs-footer').lastElementChild).toBe(total);
    });

    it('caixas de valores com a mesma altura (esticam até a mais alta)', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="rejected" rejectionReason="x" />);
        const footer = screen.getByTestId('visit-costs-footer');
        expect(footer.className).toMatch(/\bitems-stretch\b/);
        expect(footer.className).not.toMatch(/\bitems-(center|end)\b/);
        expect(screen.getByTestId('visit-costs-total').className).toMatch(/\bjustify-between\b/);
    });
});

describe('VisitCostsFooter - ícone da situação financeira', () => {
    const icon = () => screen.queryByTestId('visit-costs-total-icon');

    it.each([
        ['pending', 'receipt_long'],
        ['waiting', 'hourglass_top'],
        ['approved', 'check_circle'],
        ['rejected', 'info'],
    ])('%s mostra %s', (status, name) => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus={status as any} rejectionReason="motivo" />);
        expect(icon()).toHaveTextContent(name);
    });

    it('fica à esquerda do valor', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="approved" />);
        expect(icon()?.nextElementSibling).toBe(screen.getByTestId('visit-costs-total-value'));
    });

    it('sem situação definida conta como a enviar', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} />);
        expect(icon()).toHaveTextContent('receipt_long');
    });

    it('fora da etapa financeira não mostra ícone', () => {
        render(<VisitCostsFooter totalValue={10} processingId={2} costsStatus="approved" />);
        expect(icon()).toBeNull();
    });
});

describe('VisitCostsFooter - caixas de serviços e transporte clicáveis', () => {
    it('com detalhe disponível e valor, viram botões que avisam o clique', () => {
        const onToggleDetails = jest.fn();
        render(<VisitCostsFooter servicesValue={10} vehiclesValue={5} onToggleDetails={onToggleDetails} openDetails="services" />);
        const services = screen.getByRole('button', { name: /serviços/i });
        const vehicles = screen.getByRole('button', { name: /transporte/i });
        expect(services).toHaveAttribute('aria-expanded', 'true');
        expect(vehicles).toHaveAttribute('aria-expanded', 'false');
        services.click();
        vehicles.click();
        expect(onToggleDetails.mock.calls).toEqual([['services'], ['vehicles']]);
    });

    it('materiais com valor também abrem a lista', () => {
        const onToggleDetails = jest.fn();
        render(<VisitCostsFooter materialsValue={10} onToggleDetails={onToggleDetails} openDetails="materials" />);
        const materials = screen.getByRole('button', { name: /materiais/i });
        expect(materials).toHaveAttribute('aria-expanded', 'true');
        materials.click();
        expect(onToggleDetails).toHaveBeenCalledWith('materials');
    });

    it('valor zero: setinha presente, caixa desabilitada e clique sem efeito', () => {
        const onToggleDetails = jest.fn();
        const parentClick = jest.fn();
        render(
            <div onClick={parentClick}>
                <VisitCostsFooter servicesValue={0} materialsValue={0} vehiclesValue={0} onToggleDetails={onToggleDetails} />
            </div>
        );
        for (const name of [/serviços/i, /materiais/i, /transporte/i]) {
            const box = screen.getByRole('button', { name });
            expect(box).toHaveAttribute('aria-disabled', 'true');
            expect(box).toHaveTextContent('expand_more');
            box.click();
        }
        expect(onToggleDetails).not.toHaveBeenCalled();
        expect(parentClick).not.toHaveBeenCalled();
    });

    it('com valor a caixa fica habilitada', () => {
        render(<VisitCostsFooter servicesValue={10} vehiclesValue={0} onToggleDetails={jest.fn()} />);
        expect(screen.getByRole('button', { name: /serviços/i })).not.toHaveAttribute('aria-disabled', 'true');
        expect(screen.getByRole('button', { name: /transporte/i })).toHaveAttribute('aria-disabled', 'true');
    });

    it('sem detalhe disponível, nada é clicável', () => {
        render(<VisitCostsFooter servicesValue={10} vehiclesValue={5} />);
        expect(screen.queryByRole('button')).toBeNull();
    });
});

describe('VisitCostsFooter - espaçamento', () => {
    it('todas as caixas de valores com o mesmo padding', () => {
        render(<VisitCostsFooter servicesValue={1} materialsValue={0} vehiclesValue={1} totalValue={2} processingId={5} costsStatus="approved" onToggleDetails={jest.fn()} />);
        const boxes = Array.from(screen.getByTestId('visit-costs-footer').children) as HTMLElement[];
        expect(boxes).toHaveLength(4);
        const paddings = boxes.map(b => (b.className.match(/\b(px|py)-[^\s]+/g) || []).sort().join(' '));
        expect(new Set(paddings)).toEqual(new Set(['px-2.5 py-1.5']));
    });
});

describe('VisitCostsFooter - largura das caixas de valores', () => {
    it.each([['com detalhe', jest.fn()], ['sem detalhe', undefined]])('as três dividem a linha por igual e não cortam o valor: %s', (_label, onToggle) => {
        render(<VisitCostsFooter servicesValue={125080.32} materialsValue={10} vehiclesValue={0} totalValue={1} onToggleDetails={onToggle} />);
        const boxes = Array.from(screen.getByTestId('visit-costs-footer').children).slice(0, 3) as HTMLElement[];
        boxes.forEach(b => {
            expect(b.className).toContain('flex-[1_1_84px]');
            expect(b.className).toContain('min-w-max');
        });
    });
});

describe('VisitCostsFooter - motivo da rejeição abaixo dos valores', () => {
    it('custos rejeitados mostram o motivo em toda a largura', () => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus="rejected" rejectionReason="  material lançado em dobro  " />);
        const reason = screen.getByTestId('visit-costs-rejection-reason');
        expect(reason.textContent).toBe('material lançado em dobro');
        expect(reason.className).toMatch(/\bbasis-full\b/);
        expect(reason.querySelector('.material-symbols-outlined')).toBeNull();
        expect(screen.getByTestId('visit-costs-footer')).toContainElement(reason);
    });

    it.each([
        ['sem motivo', 'rejected', undefined],
        ['motivo em branco', 'rejected', '   '],
        ['custos aprovados', 'approved', 'antigo'],
    ])('não aparece: %s', (_label, status, reason) => {
        render(<VisitCostsFooter totalValue={10} processingId={5} costsStatus={status as any} rejectionReason={reason} />);
        expect(screen.queryByTestId('visit-costs-rejection-reason')).toBeNull();
    });
});

