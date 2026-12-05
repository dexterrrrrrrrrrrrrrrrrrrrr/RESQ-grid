import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
export interface MapPoint {
  id: string;
  title: string;
  latitude: number;
  longitude: number;
  tone?: 'crew' | 'hospital' | 'request';
  accuracy?: number;
}
export interface MapProps {
  points: MapPoint[];
  route?: [number, number][];
  onSelect?: (point: { latitude: number; longitude: number }) => void;
}
export default function ResponseMap({ points, route, onSelect }: MapProps) {
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layers = useRef<L.LayerGroup | null>(null);
  const selection = useRef(onSelect);
  const fitKey = useRef('');
  const [error, setError] = useState('');
  useEffect(() => {
    selection.current = onSelect;
  }, [onSelect]);
  useEffect(() => {
    if (!node.current) return;
    const instance = L.map(node.current, { scrollWheelZoom: false }).setView(
      [20, 0],
      2,
    );
    map.current = instance;
    const tiles = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
    ).addTo(instance);
    tiles.on('tileerror', () =>
      setError('Map tiles could not load. Check your internet connection.'),
    );
    tiles.on('tileload', () => setError(''));
    layers.current = L.layerGroup().addTo(instance);
    instance.on('click', (e: L.LeafletMouseEvent) =>
      selection.current?.({ latitude: e.latlng.lat, longitude: e.latlng.lng }),
    );
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(node.current);
    return () => {
      observer.disconnect();
      instance.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const layer = layers.current;
    const instance = map.current;
    if (!layer || !instance) return;
    layer.clearLayers();
    const valid = points.filter(
      (p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude),
    );
    for (const p of valid) {
      const color =
        p.tone === 'crew'
          ? '#2764b5'
          : p.tone === 'hospital'
            ? '#8b55ab'
            : '#d94c43';
      const label = document.createElement('span');
      label.textContent = p.title;
      L.circleMarker([p.latitude, p.longitude], {
        radius: 9,
        color: 'white',
        weight: 3,
        fillColor: color,
        fillOpacity: 1,
      })
        .bindPopup(label)
        .addTo(layer);
      if (p.accuracy)
        L.circle([p.latitude, p.longitude], {
          radius: Math.min(p.accuracy, 5000),
          weight: 1,
          color,
          fillOpacity: 0.08,
        }).addTo(layer);
    }
    if (route?.length)
      L.polyline(
        route.map(([lng, lat]) => [lat, lng] as [number, number]),
        { color: '#246e68', weight: 5, opacity: 0.85 },
      ).addTo(layer);
    const key =
      valid.map((p) => p.id).join(',') +
      (onSelect
        ? valid.map((p) => `${p.latitude},${p.longitude}`).join('')
        : '');
    if (key && key !== fitKey.current) {
      instance.fitBounds(
        L.latLngBounds(
          valid.map((p) => [p.latitude, p.longitude] as [number, number]),
        ),
        { padding: [35, 35], maxZoom: 15 },
      );
      fitKey.current = key;
    }
  }, [points, route, onSelect]);
  return (
    <div className="map-frame">
      <div
        ref={node}
        className="response-map"
        role="region"
        aria-label={
          onSelect
            ? 'Select location on OpenStreetMap'
            : 'Emergency response map'
        }
      />
      {onSelect && (
        <p className="map-caption">
          Select a point on the map to set the location. Use the coordinate
          fields for keyboard entry.
        </p>
      )}
      {error && (
        <p role="status" className="map-caption">
          {error}
        </p>
      )}
    </div>
  );
}
