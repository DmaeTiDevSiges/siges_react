const mockOnline = jest.fn();
const mockFrom = jest.fn();
jest.mock('../core/supabase', () => ({ supabase: { from: (...a: unknown[]) => mockFrom(...a) } }));
jest.mock('../offline/offlineConfig', () => ({ isOnline: () => mockOnline() }));

import { marketingPostsService as service, type MarketingPostInput } from './marketingPostsService';

const ROW = {
    id: 3, ova_id: 9, channel: 'linkedin', status: 'draft', body: 'Texto', result: 'ok', duration: '3 dias',
    before_photo_url: 'a', after_photo_url: null, allow_client_name: true, client_authorized: true, team_authorized: false,
    ppe_ok: true, photos_safe: false, published_url: null, published_at: null, created_at: '2027-01-01T10:00:00',
};
const INPUT: MarketingPostInput = {
    ovaId: '9', channel: 'linkedin', body: 'Texto', result: 'ok', duration: '3 dias', beforePhotoUrl: 'a', afterPhotoUrl: null,
    allowClientName: true, checks: { clientAuthorized: true, teamAuthorized: false, ppeOk: true, photosSafe: false },
};
const POST = { ...INPUT, id: '3', status: 'draft', publishedUrl: null, publishedAt: null, createdAt: '2027-01-01T10:00:00' };

let query: Record<string, jest.Mock>;
const respond = (result: unknown) => {
    query = {};
    ['select', 'insert', 'update', 'eq', 'order', 'single', 'maybeSingle'].forEach(m => { query[m] = jest.fn(() => query); });
    (query as any).then = (resolve: (v: unknown) => void) => resolve(result);
    mockFrom.mockReturnValue(query);
};

beforeEach(() => {
    mockFrom.mockReset();
    mockOnline.mockReset().mockReturnValue(true);
    respond({ data: ROW, error: null });
});

it('lista sem os excluídos, mais recentes primeiro', async () => {
    respond({ data: [ROW], error: null });
    await expect(service.getMarketingPosts()).resolves.toEqual([POST]);
    expect(query.eq).toHaveBeenCalledWith('is_deleted', false);
    expect(query.order).toHaveBeenCalledWith('created_at', { ascending: false });
});

it('lista só as de um relatório', async () => {
    respond({ data: [ROW], error: null });
    await expect(service.getMarketingPosts('9')).resolves.toEqual([POST]);
    expect(query.eq).toHaveBeenCalledWith('ova_id', 9);
});

it('cria com os nomes do banco', async () => {
    await expect(service.saveMarketingPost(INPUT)).resolves.toEqual(POST);
    expect(query.insert).toHaveBeenCalledWith({
        ova_id: 9, channel: 'linkedin', body: 'Texto', result: 'ok', duration: '3 dias', before_photo_url: 'a', after_photo_url: null,
        allow_client_name: true, client_authorized: true, team_authorized: false, ppe_ok: true, photos_safe: false,
    });
});

it('com id, atualiza só o rascunho daquele id', async () => {
    await service.saveMarketingPost(INPUT, '3');
    expect(query.insert).not.toHaveBeenCalled();
    expect(query.eq).toHaveBeenCalledWith('id', 3);
    expect(query.eq).toHaveBeenCalledWith('status', 'draft');
});

it('sem internet não grava', async () => {
    mockOnline.mockReturnValue(false);
    const message = 'Sem conexão. Conecte-se à internet para salvar a divulgação.';
    await expect(service.saveMarketingPost(INPUT)).rejects.toThrow(message);
    await expect(service.publishMarketingPost('3', 'https://x.com/p')).rejects.toThrow(message);
    await expect(service.deleteMarketingPost('3')).rejects.toThrow(message);
    expect(mockFrom).not.toHaveBeenCalled();
});

it.each(['', 'http://x.com/p', 'linkedin.com/p', 'https://'])('recusa o link "%s"', async url => {
    await expect(service.publishMarketingPost('3', url)).rejects.toThrow('https://');
    expect(mockFrom).not.toHaveBeenCalled();
});

it('publica com o link', async () => {
    await service.publishMarketingPost('3', ' https://linkedin.com/p/1 ');
    expect(query.update).toHaveBeenCalledWith({ status: 'published', published_url: 'https://linkedin.com/p/1' });
    expect(query.eq).toHaveBeenCalledWith('id', 3);
});

it('só publica rascunho: link de post publicado não é trocado', async () => {
    await service.publishMarketingPost('3', 'https://linkedin.com/p/1');
    expect(query.eq).toHaveBeenCalledWith('status', 'draft');
    expect(query.eq).toHaveBeenCalledWith('is_deleted', false);
});

it('rascunho publicado ou excluído em outro lugar: explica', async () => {
    respond({ data: null, error: null });
    const message = 'Este rascunho já foi publicado ou excluído. Atualize a tela Divulgações.';
    await expect(service.saveMarketingPost(INPUT, '3')).rejects.toThrow(message);
    await expect(service.publishMarketingPost('3', 'https://x.com/p')).rejects.toThrow(message);
});

it('exclui de forma lógica', async () => {
    await service.deleteMarketingPost('3');
    expect(query.update).toHaveBeenCalledWith({ is_deleted: true });
});

it('repassa o erro do banco', async () => {
    respond({ data: null, error: { message: 'negado' } });
    await expect(service.getMarketingPosts()).rejects.toThrow('negado');
    await expect(service.deleteMarketingPost('3')).rejects.toThrow('negado');
});

it('post da Comunidade é registrado com o caminho dentro do app', async () => {
    await service.publishMarketingPost('3', '/community/post/55');
    expect(query.update).toHaveBeenCalledWith({ status: 'published', published_url: '/community/post/55' });
    await expect(service.publishMarketingPost('3', '/community/post/x')).rejects.toThrow('https://');
});
