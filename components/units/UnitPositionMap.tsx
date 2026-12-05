import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { toast } from 'sonner';
import { getCurrentPosition, CurrentPositionError, CURRENT_POSITION_MESSAGES } from '../../services/core/currentPositionService';
import { Coords, parseCoords, toCoords } from '../../utils/geo';

interface UnitPositionMapProps {
    value: Coords | null;
    /** Só centraliza o mapa quando não há ponto: nada é gravado a partir dele. */
    fallbackCenter: Coords | null;
    onChange: (value: Coords | null) => void;
    /** Endereço da posição (gravado com o setor); também serve de texto da busca. */
    address: string;
    onAddressChange: (address: string) => void;
}

const DEFAULT_CENTER: Coords = { latitude: -29.98, longitude: -51.18 };

const TILES = {
    streets: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
};

// Marcador próprio: o ícone padrão do Leaflet não resolve as imagens no build do Vite.
const pinIcon = () => L.divIcon({
    className: '',
    html: '<span class="material-symbols-outlined text-primary" style="font-size:40px;line-height:40px;font-variation-settings:\'FILL\' 1">location_on</span>',
    iconSize: [40, 40],
    iconAnchor: [20, 38],
});

/** Endereço de um ponto (OpenStreetMap), no formato "Rua, nº - bairro - cidade - UF - CEP". */
const reverseGeocode = async ({ latitude, longitude }: Coords): Promise<string> => {
    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const a = data?.address ?? {};
    const road = a.road || a.pedestrian || a.highway || a.path;
    const parts = [
        road && a.house_number ? `${road}, ${a.house_number}` : road,
        a.suburb || a.neighbourhood || a.city_district || a.village,
        a.city || a.town || a.municipality,
        a.state,
        a.postcode,
    ].filter(Boolean);
    return (parts.join(' - ') || data?.display_name || '').slice(0, 300);
};

export const UnitPositionMap: React.FC<UnitPositionMapProps> = ({ value, fallbackCenter, onChange, address, onAddressChange }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const markerRef = useRef<L.Marker | null>(null);
    const tileRef = useRef<L.TileLayer | null>(null);
    const [mapType, setMapType] = useState<keyof typeof TILES>('streets');
    const [ready, setReady] = useState(false);
    const [locating, setLocating] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const [searching, setSearching] = useState(false);
    /** Invalida respostas de endereço que chegam depois de outra leitura ou de "Limpar". */
    const addressRequestRef = useRef(0);
    /** Falha ou ressalva da última leitura: fica na tela (o toast passa rápido). */
    const [notice, setNotice] = useState<string | null>(null);
    const valueRef = useRef(value);
    valueRef.current = value;
    const fallbackRef = useRef(fallbackCenter);
    fallbackRef.current = fallbackCenter;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    useEffect(() => {
        if (!expanded) return;
        const timers: ReturnType<typeof setTimeout>[] = [];
        // Atraso: o mapa vive num modal e precisa do tamanho final do contêiner.
        timers.push(setTimeout(() => {
            if (!containerRef.current) return;
            const center = valueRef.current ?? fallbackRef.current ?? DEFAULT_CENTER;
            const map = L.map(containerRef.current, { zoomControl: false, attributionControl: false })
                .setView([center.latitude, center.longitude], valueRef.current ? 18 : 15);
            L.control.zoom({ position: 'bottomright' }).addTo(map);
            map.on('click', (e: L.LeafletMouseEvent) => onChangeRef.current({ latitude: e.latlng.lat, longitude: e.latlng.lng }));
            mapRef.current = map;
            setReady(true);
            [200, 700, 1500].forEach(ms => timers.push(setTimeout(() => mapRef.current?.invalidateSize(), ms)));
        }, 300));

        return () => {
            timers.forEach(clearTimeout);
            mapRef.current?.remove();
            mapRef.current = null;
            markerRef.current = null;
            tileRef.current = null;
            setReady(false);
        };
    }, [expanded]);

    useEffect(() => {
        const map = mapRef.current;
        if (!ready || !map) return;
        if (tileRef.current) map.removeLayer(tileRef.current);
        tileRef.current = L.tileLayer(TILES[mapType], { maxZoom: 20, maxNativeZoom: 19 });
        tileRef.current.addTo(map);
    }, [ready, mapType]);

    useEffect(() => {
        const map = mapRef.current;
        if (!ready || !map) return;
        if (!value) {
            markerRef.current?.remove();
            markerRef.current = null;
            return;
        }
        const position: [number, number] = [value.latitude, value.longitude];
        if (markerRef.current) {
            markerRef.current.setLatLng(position);
            return;
        }
        const marker = L.marker(position, { draggable: true, icon: pinIcon() }).addTo(map);
        marker.on('dragend', () => {
            const { lat, lng } = marker.getLatLng();
            onChangeRef.current({ latitude: lat, longitude: lng });
        });
        markerRef.current = marker;
    }, [ready, value?.latitude, value?.longitude]);

    const readPosition = async () => {
        try {
            return { ...await getCurrentPosition({ enableHighAccuracy: true, timeout: 20_000 }), approximate: false };
        } catch (error) {
            const code = error instanceof CurrentPositionError ? error.code : null;
            if (code !== 'timeout' && code !== 'unavailable') throw error;
            // Computador ou local sem GPS: a posição por rede ainda serve de ponto de partida.
            return { ...await getCurrentPosition({ enableHighAccuracy: false, timeout: 20_000, maximumAge: 60_000 }), approximate: true };
        }
    };

    // Complemento: sem o endereço, a localização continua valendo.
    const fillAddress = async (point: Coords) => {
        const request = ++addressRequestRef.current;
        try {
            const found = await reverseGeocode(point);
            if (found && request === addressRequestRef.current) onAddressChange(found);
        } catch (error) {
            console.warn('Endereço da localização indisponível:', error);
        }
    };

    const useMyLocation = async () => {
        setLocating(true);
        setNotice(null);
        try {
            const { latitude, longitude, accuracy, approximate } = await readPosition();
            mapRef.current?.setView([latitude, longitude], 18);
            onChangeRef.current({ latitude, longitude });
            fillAddress({ latitude, longitude });
            if (approximate) {
                setNotice(`Localização aproximada${accuracy ? ` (±${Math.round(accuracy)} m)` : ''}: confira e ajuste o marcador.`);
            }
        } catch (error) {
            console.error('Erro ao obter a localização:', error);
            const message = error instanceof CurrentPositionError ? error.message : CURRENT_POSITION_MESSAGES.unavailable;
            setNotice(message);
            toast.error(message);
        } finally {
            setLocating(false);
        }
    };

    const searchAddress = async () => {
        const query = address.trim();
        if (!query || searching) return;
        setNotice(null);
        const typed = parseCoords(query);
        if (typed) {
            // Coordenadas não precisam de busca: marcam o ponto mesmo sem internet.
            mapRef.current?.setView([typed.latitude, typed.longitude], 18);
            onChangeRef.current(typed);
            fillAddress(typed);
            return;
        }
        setSearching(true);
        try {
            const near = valueRef.current ?? fallbackRef.current;
            // viewbox só prioriza resultados perto da unidade; não restringe a busca.
            const bias = near ? `&viewbox=${near.longitude - 0.5},${near.latitude + 0.5},${near.longitude + 0.5},${near.latitude - 0.5}` : '';
            const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}${bias}`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const [result] = await response.json();
            const found = result ? toCoords(result.lat, result.lon) : null;
            if (!found) {
                setNotice('Endereço não encontrado. Tente incluir número e cidade.');
                return;
            }
            mapRef.current?.setView([found.latitude, found.longitude], 18);
            onChangeRef.current(found);
            setNotice(`Encontrado: ${result.display_name}. Confira e ajuste o marcador.`);
        } catch (error) {
            console.error('Erro ao buscar o endereço:', error);
            setNotice('Não foi possível buscar o endereço. Verifique a conexão.');
        } finally {
            setSearching(false);
        }
    };

    const clear = () => {
        addressRequestRef.current++;
        onAddressChange('');
        setNotice(null);
        onChange(null);
    };

    const actionClass = 'flex-1 min-h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold active:scale-95 transition-all disabled:opacity-50';

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
                <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">Localização</label>
                <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)} className="min-h-8 inline-flex items-center gap-1 px-2 rounded-lg text-xs font-bold text-primary active:scale-95 transition-all">
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{expanded ? 'expand_less' : 'map'}</span>
                    {expanded ? 'Recolher mapa' : value ? 'Ver no mapa' : 'Marcar no mapa'}
                </button>
            </div>
            {expanded && (
                <>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Toque no mapa ou arraste o marcador para ajustar</p>
                    <div className="relative h-72 sm:h-96 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
                        <div ref={containerRef} className="w-full h-full" />
                        <button
                            type="button"
                            title={mapType === 'streets' ? 'Satélite' : 'Mapa'}
                            onClick={() => setMapType(mapType === 'streets' ? 'satellite' : 'streets')}
                            className="absolute top-3 right-3 z-[1000] h-10 w-10 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 shadow-lg flex items-center justify-center"
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary">{mapType === 'streets' ? 'satellite' : 'map'}</span>
                        </button>
                    </div>
                    <div className="flex gap-2">
                        <input
                            type="text"
                            aria-label="Endereço"
                            maxLength={300}
                            placeholder="Endereço ou coordenadas (lat, long)"
                            value={address}
                            onChange={(e) => {
                                addressRequestRef.current++; // o que a pessoa digita prevalece
                                onAddressChange(e.target.value);
                            }}
                            onKeyDown={(e) => {
                                if (e.key !== 'Enter') return;
                                e.preventDefault(); // o campo vive dentro do formulário do setor
                                searchAddress();
                            }}
                            className="flex-1 min-w-0 min-h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent text-sm text-slate-700 dark:text-slate-200"
                        />
                        <button
                            type="button"
                            aria-label="Buscar endereço ou coordenadas"
                            title="Buscar endereço ou coordenadas"
                            onClick={searchAddress}
                            disabled={searching}
                            className="min-h-10 w-11 shrink-0 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-primary active:scale-95 transition-all disabled:opacity-50"
                        >
                            <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{searching ? 'hourglass_empty' : 'search'}</span>
                        </button>
                    </div>
                </>
            )}
            {!expanded && value && address && (
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300 wrap-break-word">{address}</p>
            )}
            <div className="text-[10px] text-slate-400 font-mono">
                {value ? `LAT: ${value.latitude.toFixed(6)}  LON: ${value.longitude.toFixed(6)}` : 'Sem localização'}
            </div>
            {notice && <p role="alert" className="text-xs font-medium text-amber-600 dark:text-amber-400">{notice}</p>}
            <div className="flex gap-2">
                {expanded && (
                    <button type="button" onClick={useMyLocation} disabled={locating} className={`${actionClass} text-primary`}>
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">my_location</span>
                        {locating ? 'Obtendo...' : 'Usar minha localização'}
                    </button>
                )}
                {expanded && (value || address || notice) && (
                    <button type="button" onClick={clear} className={`${actionClass} text-red-500`}>
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">location_off</span>
                        Limpar
                    </button>
                )}
            </div>
        </div>
    );
};
