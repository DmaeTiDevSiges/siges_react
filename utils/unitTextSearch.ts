const plain = (v: unknown) => String(v ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

interface SearchableUnit {
    descriptionFull?: string;
    description_full?: string;
    description?: string;
    code?: string;
    clientName?: string;
    client_name?: string;
}

/** Todos os termos, em qualquer ordem, na descrição, no código ou no cliente (sem acento). */
export const filterUnitsByText = <T extends SearchableUnit>(units: T[], search: string): T[] => {
    const terms = plain(search).split(/\s+/).filter(Boolean);
    if (!terms.length) return units;
    return units.filter(u => {
        const fields = [u.descriptionFull || u.description_full || u.description, u.code, u.clientName || u.client_name].map(plain);
        return terms.every(term => fields.some(field => field.includes(term)));
    });
};
