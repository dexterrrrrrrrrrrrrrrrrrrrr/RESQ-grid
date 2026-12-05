import { useState } from 'react';
import { PlaceSchema } from '@resq/shared';
import { z } from 'zod';
import { api } from '../lib/api';
import { getLocation, type LocationPoint } from '../lib/location';
import { Button } from './ui/button';
import { MapPanel } from './MapPanel';
export function LocationPicker({
  value,
  onChange,
}: {
  value: LocationPoint | null;
  onChange: (p: LocationPoint) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LocationPoint[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  async function locate() {
    setBusy('gps');
    setError('');
    try {
      onChange(await getLocation());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  async function search() {
    setBusy('search');
    setError('');
    try {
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
                  onChange({ ...p, name: p.name.slice(0, 160) });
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
          onChange({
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
          value={value?.name ?? ''}
          onChange={(e) =>
            onChange({
              latitude: value?.latitude ?? 0,
              longitude: value?.longitude ?? 0,
              name: e.target.value,
            })
          }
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
            value={value?.latitude ?? ''}
            onChange={(e) =>
              onChange({
                name: value?.name ?? 'Selected location',
                latitude: Number(e.target.value),
                longitude: value?.longitude ?? 0,
              })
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
            value={value?.longitude ?? ''}
            onChange={(e) =>
              onChange({
                name: value?.name ?? 'Selected location',
                longitude: Number(e.target.value),
                latitude: value?.latitude ?? 0,
              })
            }
          />
        </label>
      </div>
    </div>
  );
}
