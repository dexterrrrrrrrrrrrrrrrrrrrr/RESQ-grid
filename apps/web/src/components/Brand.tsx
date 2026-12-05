import { Link } from 'react-router';
import { Activity } from 'lucide-react';
export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link
      to="/"
      className={`brand ${light ? 'brand-light' : ''}`}
      aria-label="RESQ Grid home"
    >
      <span className="brand-mark">
        <Activity size={24} strokeWidth={2.5} />
      </span>
      <span>
        RESQ<span className="brand-grid">GRID</span>
        <small>CONNECTED CARE</small>
      </span>
    </Link>
  );
}
