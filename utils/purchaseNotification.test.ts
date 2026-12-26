import { isPurchaseNotification } from './purchaseNotification';

describe('isPurchaseNotification', () => {
    it.each(['Compra a Autorizar', 'Compra Aprovada', 'Compra Cancelada', 'Compra Concluída'])('%s abre o material', type => {
        expect(isPurchaseNotification(type)).toBe(true);
    });
    it.each(['Orçamento Aprovado', '', undefined])('%s não é de compra', type => {
        expect(isPurchaseNotification(type)).toBe(false);
    });
});
