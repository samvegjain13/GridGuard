import { AlertTriangle } from 'lucide-react';

export default function SimulatedBadge() {
  return (
    <span className="badge-simulated-tag" title="Data originates from the built-in grid simulator — no physical meters attached">
      <AlertTriangle size={11} strokeWidth={2.5} />
      <span>DEMO DATA</span>
    </span>
  );
}
