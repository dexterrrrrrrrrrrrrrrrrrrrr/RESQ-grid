import { lazy, Suspense } from 'react';
import type { MapProps } from './ResponseMap';
const Map = lazy(() => import('./ResponseMap'));
export function MapPanel(props: MapProps) {
  return (
    <Suspense
      fallback={
        <div className="map-loading" role="status">
          Loading map…
        </div>
      }
    >
      <Map {...props} />
    </Suspense>
  );
}
