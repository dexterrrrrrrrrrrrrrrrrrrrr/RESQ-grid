import { useEffect, useRef, useState } from 'react';
import { PlaceSchema } from '@resq/shared';
import { z } from 'zod';
import { api } from '../lib/api';
import { getLocation, type LocationPoint } from '../lib/location';
import { Button } from './ui/button';
import { MapPanel } from './MapPanel';
export function LocationPicker({
  value,
  onChange,
  prepareSearch,
}: {
  value: LocationPoint | null;
  onChange: (p: LocationPoint | null) => void;
  prepareSearch?: () => Promise<unknown>;
}) {
  const [nameDraft, setNameDraft] = useState('');
  const [latitudeDraft, setLatitudeDraft] = useState('');
  const [longitudeDraft, setLongitudeDraft] = useState('');
  function coordinates(latitude: string, longitude: string) {
    stopGps();
    setLatitudeDraft(latitude);
    setLongitudeDraft(longitude);
    const lat = Number(latitude),
      lng = Number(longitude);
    if (
      latitude.trim() &&
      longitude.trim() &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    )
      onChange({
        name: value?.name || nameDraft || 'Selected location',
        latitude: lat,
        longitude: lng,
      });
    else onChange(null);
  }
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocationPoint[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState('');
  const gps = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      gps.current?.abort();
      gps.current = null;
    },
    [],
  );
  function stopGps() {
    gps.current?.abort();
    gps.current = null;
    setProgress('');
    setBusy('');
  }
  function selectPoint(point: LocationPoint | null) {
    stopGps();
    onChange(point);
  }
  async function locate() {
    gps.current?.abort();
    const controller = new AbortController();
    gps.current = controller;
    setBusy('gps');
    setError('');
    setProgress('Asking your device for its location…');
    try {
      const point = await getLocation({
        signal: controller.signal,
        onRetry: () =>
          setProgress('Still locating… You can select a map point instead.'),
      });
      if (!controller.signal.aborted) {
        onChange(point);
        setProgress('');
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError((e as Error).message);
        setProgress('');
      }
    } finally {
      if (gps.current === controller) {
        gps.current = null;
        setBusy('');
      }
    }
  }
  async function search() {
    setBusy('search');
    setError('');
    try {
      await prepareSearch?.();
      const data = z
        .array(PlaceSchema)
        .parse(await api(`/maps/search?q=${encodeURIComponent(query)}`));
      setResults(data);
      if (!data.length)
        setError(
          'No places found. Try a nearby landmark or select a map point.',
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  return (
    <div className="location-picker">
      <Button
        type="button"
        variant="outline"
        onClick={() => void locate()}
        disabled={!!busy}
      >
        {busy === 'gps' ? 'Finding your location…' : 'Use my current location'}
      </Button>
      {progress && <p role="status">{progress}</p>}
      {busy === 'gps' && (
        <Button type="button" variant="outline" onClick={stopGps}>
          Stop locating and choose manually
        </Button>
      )}
      <div className="address-search">
        <input
          aria-label="Search address or landmark"
          placeholder="Search address or landmark"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={160}
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => void search()}
          disabled={!!busy || query.trim().length < 3}
        >
          {busy === 'search' ? 'Searching…' : 'Search'}
        </Button>
      </div>
      <small>
        Address search: OpenStreetMap Nominatim. Map selection and GPS work
        independently.
      </small>
      {results.length > 0 && (
        <ul className="place-results">
          {results.map((p, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => {
                  selectPoint({ ...p, name: p.name.slice(0, 160) });
                  setResults([]);
                }}
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <MapPanel
        points={value ? [{ id: 'selected', title: value.name, ...value }] : []}
        onSelect={(p) =>
          selectPoint({
            ...p,
            name: `Selected location (${p.latitude.toFixed(5)}, ${p.longitude.toFixed(5)})`,
          })
        }
      />
      {value?.accuracy !== undefined && (
        <p className="input-note">
          GPS accuracy ±{Math.round(value.accuracy)} m ·{' '}
          {value.timestamp
            ? new Date(value.timestamp).toLocaleTimeString()
            : ''}
        </p>
      )}
      <label>
        Address or landmark
        <input
          value={value?.name ?? nameDraft}
          onChange={(e) => {
            stopGps();
            setNameDraft(e.target.value);
            if (value) onChange({ ...value, name: e.target.value });
          }}
          required
          maxLength={160}
        />
      </label>
      <div className="coordinate-fields">
        <label>
          Latitude
          <input
            aria-label="Latitude"
            type="number"
            min={-90}
            max={90}
            step="any"
            required
            value={value?.latitude ?? latitudeDraft}
            onChange={(e) =>
              coordinates(
                e.target.value,
                value ? String(value.longitude) : longitudeDraft,
              )
            }
          />
        </label>
        <label>
          Longitude
          <input
            aria-label="Longitude"
            type="number"
            min={-180}
            max={180}
            step="any"
            required
            value={value?.longitude ?? longitudeDraft}
            onChange={(e) =>
              coordinates(
                value ? String(value.latitude) : latitudeDraft,
                e.target.value,
              )
            }
          />
        </label>
      </div>
    </div>
  );
}
