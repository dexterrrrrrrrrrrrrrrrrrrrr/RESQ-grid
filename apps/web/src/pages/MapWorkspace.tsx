import { useState } from 'react';
import { LocationPicker } from '../components/LocationPicker';
import type { LocationPoint } from '../lib/location';
export function MapWorkspace() {
  const [point, setPoint] = useState<LocationPoint | null>(null);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">LOCATION & NAVIGATION</span>
          <h1>Find your location.</h1>
          <p>
            Use your device GPS, search an address, or select a point on
            OpenStreetMap.
          </p>
        </div>
      </div>
      <section className="workspace-card operations-content">
        <LocationPicker value={point} onChange={setPoint} />
        <p className="input-note">
          This selection stays on this page. Crew tracking starts only when you
          choose Share live crew location in your response workspace.
        </p>
      </section>
    </>
  );
}
