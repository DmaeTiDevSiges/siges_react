import { formatDateInBrazil } from './formatters';

interface AuthorizationInfo {
  wasAuthorized: boolean;
  authorizedAt: string | null;
  statusId: number;
  visitsCount: number;
}

/** Cronograma: concluídas (8), suspensas (6) e qualquer OS autorizada ainda sem visita aprovada. */
export const hasAuthorizationMarker = (os: AuthorizationInfo): boolean =>
  os.wasAuthorized && !!os.authorizedAt && (os.statusId === 6 || os.statusId === 8 || os.visitsCount === 0);

/** OS ainda Autorizada (3) e sem visita: a grade mostra só o selo, sem cápsula. */
export const isStampOnly = (os: AuthorizationInfo): boolean =>
  hasAuthorizationMarker(os) && os.statusId === 3 && os.visitsCount === 0;

/** "dd/mm hh:mm" em São Paulo, para caber no selo da grade. */
export const formatAuthorizationStamp = (authorizedAt: string): string =>
  formatDateInBrazil(authorizedAt, 'dateTime', 'pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).replace(/\/\d{4},?/, '');
