import { formatAuthorizationStamp, hasAuthorizationMarker, isStampOnly } from './grantAuthorization';

describe('hasAuthorizationMarker', () => {
  const base = { wasAuthorized: true, authorizedAt: '2026-12-04 14:30:00', statusId: 3, visitsCount: 0 };

  it('marca OS autorizada sem visita', () => {
    expect(hasAuthorizationMarker(base)).toBe(true);
  });

  it('mantém a marca em concluída e suspensa com visitas', () => {
    expect(hasAuthorizationMarker({ ...base, statusId: 8, visitsCount: 2 })).toBe(true);
    expect(hasAuthorizationMarker({ ...base, statusId: 6, visitsCount: 1 })).toBe(true);
  });

  it('não marca outros status com visita, nem OS sem autorização ou sem data', () => {
    expect(hasAuthorizationMarker({ ...base, visitsCount: 1 })).toBe(false);
    expect(hasAuthorizationMarker({ ...base, wasAuthorized: false })).toBe(false);
    expect(hasAuthorizationMarker({ ...base, authorizedAt: null })).toBe(false);
  });
});

describe('isStampOnly', () => {
  const base = { wasAuthorized: true, authorizedAt: '2026-12-04 09:39:00', statusId: 3, visitsCount: 0 };

  it('só o selo para OS autorizada sem visita', () => {
    expect(isStampOnly(base)).toBe(true);
  });

  it('mantém a cápsula quando há visita, outro status ou não há data de autorização', () => {
    expect(isStampOnly({ ...base, visitsCount: 1 })).toBe(false);
    expect(isStampOnly({ ...base, statusId: 8 })).toBe(false);
    expect(isStampOnly({ ...base, authorizedAt: null })).toBe(false);
  });
});

describe('formatAuthorizationStamp', () => {
  it('mostra dia, mês e hora sem o ano', () => {
    expect(formatAuthorizationStamp('2026-12-04 14:30:00')).toBe('04/12 14:30');
  });
});
