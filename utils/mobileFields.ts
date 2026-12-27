export interface MobileFields {
    mobile_full: string;
    mobile_mask: string;
    mobile_whatsapp: string;
}

/**
 * Campos de users derivados do celular. O endereço do WhatsApp é uma estimativa (sem o 9
 * depois do DDD); o certo vem da verificação por código, e o banco o mantém depois dela.
 * Sem 10 ou 11 dígitos → null.
 */
export const buildMobileFields = (mobile: string, mask?: string): MobileFields | null => {
    const digits = (mobile || '').replace(/\D/g, '');
    if (digits.length !== 10 && digits.length !== 11) return null;
    const local = digits.length === 11 ? digits.slice(0, 2) + digits.slice(3) : digits;
    return {
        mobile_full: `55${digits}`,
        mobile_mask: mask || mobile,
        mobile_whatsapp: `55${local}@s.whatsapp.net`,
    };
};
