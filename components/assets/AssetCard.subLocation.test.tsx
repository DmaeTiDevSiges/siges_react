import { render, screen } from '@testing-library/react';

jest.mock('../../services/dataService', () => ({ dataService: { getPublicImageUrl: () => '' } }));

import { AssetCard } from './AssetCard';

const base = { id: '1', code: 'MTR-01', description: 'Motor', tagName: 'BOMBEAMENTO', tagSubName: 'GMB 01' };

describe('AssetCard — localização', () => {
    it('mostra o código depois da posição', () => {
        render(<AssetCard asset={{ ...base, tagSubLocationCode: 'SUC' }} />);
        expect(screen.getByText('BOMBEAMENTO > GMB 01 > SUC')).toBeTruthy();
    });

    it('sem localização fica como antes', () => {
        render(<AssetCard asset={base} />);
        expect(screen.getByText('BOMBEAMENTO > GMB 01')).toBeTruthy();
    });

    it('o texto livre do ativo aparece como "Complemento"', () => {
        render(<AssetCard asset={{ ...base, location: 'Sala 104' }} />);
        expect(screen.getByText('Complemento')).toBeTruthy();
        expect(screen.queryByText('Localização')).toBeNull();
    });

    it('o título do campo cita os três níveis', () => {
        render(<AssetCard asset={{ ...base, tagSubLocationCode: 'SUC' }} />);
        expect(screen.getByText('Setor > Posição > Localização')).toBeTruthy();
    });
});
