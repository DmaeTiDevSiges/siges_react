import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { toast } from 'sonner';
import { getCurrentPosition, CurrentPositionError, CURRENT_POSITION_MESSAGES } from '../../services/core/currentPositionService';
import type { Coords } from '../../utils/geo';

interface UnitPositionMapProps {
    value: Coords | null;
    /** Só centraliza o mapa quando não há ponto: nada é gravado a partir dele. */
    fallbackCenter: Coords | null;
    onChange: (value: Coords | null) => void;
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

export const UnitPositionMap: React.FC<UnitPositionMapProps> = ({ value, fallbackCenter, onChange }) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<L.Map | null>(null);
    const markerRef = useRef<L.Marker | null>(null);
    const tileRef = useRef<L.TileLayer | null>(null);
    const [mapType, setMapType] = useState<keyof typeof TILES>('streets');
    const [ready, setReady] = useState(false);
    const [locating, setLocating] = useState(false);
    const valueRef = useRef(value);
    valueRef.current = value;
    const fallbackRef = useRef(fallbackCenter);
    fallbackRef.current = fallbackCenter;
    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    useEffect(() => {
        const timers: ReturnType<typeof setTimeout>[] = [];
        // Atraso: o mapa vive num modal e precisa do tamanho final do contêiner.
        timers.push(setTimeout(() => {
            if (!containerRef.current) return;
            const center = valueRef.current ?? fallbackRef.current ?? DEFAULT_CENTER;
            const map = L.map(containerRef.current, { zoomControl: false, attributionControl: false })
                .setView([center.latitude, center.longitude], valueRef.current ? 18 : 15);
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
        };
    }, []);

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

    const useMyLocation = async () => {
        setLocating(true);
        try {
            const { latitude, longitude } = await getCurrentPosition({ enableHighAccuracy: true, timeout: 20_000 });
            mapRef.current?.setView([latitude, longitude], 18);
            onChangeRef.current({ latitude, longitude });
        } catch (error) {
            console.error('Erro ao obter a localização:', error);
            toast.error(error instanceof CurrentPositionError ? error.message : CURRENT_POSITION_MESSAGES.unavailable);
        } finally {
            setLocating(false);
        }
    };

    const actionClass = 'flex-1 min-h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold active:scale-95 transition-all disabled:opacity-50';

    return (
        <div className="space-y-2">
            <label className="text-[10px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">Localização</label>
            <p className="text-xs text-slate-500 dark:text-slate-400">Toque no mapa ou arraste o marcador para ajustar</p>
            <div className="relative h-64 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800">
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
            <div className="text-[10px] text-slate-400 font-mono">
                {value ? `LAT: ${value.latitude.toFixed(6)}  LON: ${value.longitude.toFixed(6)}` : 'Sem localização'}
            </div>
            <div className="flex gap-2">
                <button type="button" onClick={useMyLocation} disabled={locating} className={`${actionClass} text-primary`}>
                    <span aria-hidden="true" className="material-symbols-outlined text-[18px]">my_location</span>
                    {locating ? 'Obtendo...' : 'Usar minha localização'}
                </button>
                {value && (
                    <button type="button" onClick={() => onChange(null)} className={`${actionClass} text-red-500`}>
                        <span aria-hidden="true" className="material-symbols-outlined text-[18px]">location_off</span>
                        Remover
                    </button>
                )}
            </div>
        </div>
    );
};
