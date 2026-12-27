import { buildMobileFields } from './mobileFields';

describe('buildMobileFields', () => {
    it('celular com 9: o endereço do WhatsApp sai sem o 9', () => {
        expect(buildMobileFields('51999998888', '(51) 99999-8888')).toEqual({
            mobile_full: '5551999998888',
            mobile_mask: '(51) 99999-8888',
            mobile_whatsapp: '555199998888@s.whatsapp.net',
        });
    });

    it('10 dígitos: não perde nenhum número', () => {
        expect(buildMobileFields('(51) 3333-4444')).toEqual({
            mobile_full: '555133334444',
            mobile_mask: '(51) 3333-4444',
            mobile_whatsapp: '555133334444@s.whatsapp.net',
        });
    });

    it.each(['519999988', '519999988881', ''])('"%s" não tem 10 nem 11 dígitos: null', value => {
        expect(buildMobileFields(value)).toBeNull();
    });
});
