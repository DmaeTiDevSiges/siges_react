import { clearLocalStorageKeepingDevicePrefs } from './devicePreferences';

beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('app_theme', 'dark');
    localStorage.setItem('app_ui_version', 'v2');
    localStorage.setItem('app_ui_notice', 'seen');
    localStorage.setItem('last_company_id', '7');
    localStorage.setItem('sessao', 'x');
});

it('mantém tema e estilo escolhidos e apaga o resto', () => {
    clearLocalStorageKeepingDevicePrefs();
    expect({ ...localStorage }).toEqual({ app_theme: 'dark', app_ui_version: 'v2', app_ui_notice: 'seen' });
});

it('mantém também as chaves pedidas por quem chama', () => {
    clearLocalStorageKeepingDevicePrefs(key => key === 'last_company_id');
    expect({ ...localStorage }).toEqual({ app_theme: 'dark', app_ui_version: 'v2', app_ui_notice: 'seen', last_company_id: '7' });
});

it('sem preferências guardadas, não cria nenhuma', () => {
    localStorage.clear();
    localStorage.setItem('sessao', 'x');
    clearLocalStorageKeepingDevicePrefs();
    expect(localStorage.length).toBe(0);
});
