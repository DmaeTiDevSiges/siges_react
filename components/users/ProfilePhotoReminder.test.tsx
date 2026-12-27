import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

const mockGet = jest.fn();
const mockSet = jest.fn().mockResolvedValue(undefined);
const mockRemove = jest.fn().mockResolvedValue(undefined);
jest.mock('@capacitor/preferences', () => ({ Preferences: { get: (a: unknown) => mockGet(a), set: (a: unknown) => mockSet(a), remove: (a: unknown) => mockRemove(a) } }));
const mockNet = { online: true };
jest.mock('../../services/offline/offlineConfig', () => ({ isOnline: () => mockNet.online }));

import { ProfilePhotoReminder } from './ProfilePhotoReminder';

const DAY = 24 * 60 * 60 * 1000;
const KEY = 'profile_photo_reminder_7';
const noPhoto = { id: '7', nameFull: 'ANA SOUZA', hasPhoto: false };
const onTakePhoto = jest.fn();
const tree = (props: Partial<React.ComponentProps<typeof ProfilePhotoReminder>> = {}) =>
    <ProfilePhotoReminder user={noPhoto} blocked={false} onTakePhoto={onTakePhoto} {...props} />;
const settle = async (ms = 2000) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
const title = () => screen.queryByText('Oi, Ana! Que tal colocar um rosto no seu nome?');

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-27T12:00:00Z'));
    localStorage.clear();
    jest.clearAllMocks();
    mockGet.mockResolvedValue({ value: null });
    mockNet.online = true;
});
afterEach(() => jest.useRealTimers());

it('sem foto: aparece e "Tirar foto agora" leva à câmera', async () => {
    render(tree());
    await settle();
    expect(title()).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tirar foto agora' }));
    expect(onTakePhoto).toHaveBeenCalledTimes(1);
    await settle();
    expect(title()).toBeNull();
});

it('"Agora não" fecha; só volta 7 dias depois, com outro texto', async () => {
    const first = render(tree());
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Agora não' }));
    await settle();
    expect(title()).toBeNull();
    expect(onTakePhoto).not.toHaveBeenCalled();
    first.unmount();

    const second = render(tree());
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    second.unmount();

    jest.setSystemTime(Date.now() + 7 * DAY);
    render(tree());
    await settle();
    expect(screen.getByText('Sua equipe já te conhece, só falta a foto')).toBeInTheDocument();
});

it('com a foto em ordem não aparece e a contagem antiga é apagada', async () => {
    localStorage.setItem(KEY, JSON.stringify({ need: 'rejected', count: 3, lastAt: 1 }));
    render(tree({ user: { ...noPhoto, hasPhoto: true, imgFaceVerified: true } }));
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(mockRemove).toHaveBeenCalledWith({ key: KEY });
});

it('espera a vez: bloqueado, sem internet ou com outra janela aberta não aparece nem conta', async () => {
    const { rerender } = render(tree({ blocked: true }));
    await settle();
    expect(title()).toBeNull();

    mockNet.online = false;
    rerender(tree());
    await settle();
    expect(title()).toBeNull();

    mockNet.online = true;
    const other = document.body.appendChild(document.createElement('div'));
    other.setAttribute('role', 'dialog');
    await settle(5000);
    expect(title()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();

    other.remove();
    await settle(5000);
    expect(title()).toBeInTheDocument();
});

it('celular que perdeu o localStorage: vale o que está no Preferences', async () => {
    mockGet.mockResolvedValue({ value: JSON.stringify({ need: 'missing', count: 3, lastAt: 1 }) });
    render(tree());
    await settle(5000);
    expect(screen.queryByRole('dialog')).toBeNull();
});

it('outra pessoa no mesmo aparelho tem a própria contagem', async () => {
    localStorage.setItem(KEY, JSON.stringify({ need: 'missing', count: 3, lastAt: 1 }));
    render(tree({ user: { ...noPhoto, id: '8' } }));
    await settle();
    expect(title()).toBeInTheDocument();
});
