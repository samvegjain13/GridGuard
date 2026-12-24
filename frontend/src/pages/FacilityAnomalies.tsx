import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Building2 } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { useChartTokens } from '../hooks/useChartTokens';

interface AnomalyEntry {
  timestamp: string;
  run_start: string;
  run_end: string;
  energy_kwh: number;
  anomaly_score: number;
  run_hours: number;
  kind?: string;
  vs_hour_norm_pct?: number | null;
}

interface BuildingAnomalies {
  building: string;
  meter_label: string;
  meter_id: string;
  status: string;
  entries: AnomalyEntry[];
}

/**
 * Enterprise Facility Anomalies — per-building-meter anomaly runs from the
 * multi-signal detector, scoped to the enterprise org's own meters. No
 * home-tier data can appear (the API is org-scoped and the page only queries
 * the enterprise catalog's meters).
 */
export default function FacilityAnomaliesPage() {
  const chartTokens = useChartTokens();
  const [reports, setReports] = useState<BuildingAnomalies[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [metersRes, treeRes] = await Promise.all([
          api.get('/meters'),
          api.get('/org/tree'),
        ]);
        const meters = Array.isArray(metersRes.data) ? metersRes.data : (metersRes.data.items || []);
        const buildings = (treeRes.data.buildings || []) as any[];

        // Building main meters + the metered equipment under them — all from
        // the shared enterprise catalog.
        const targets: { meter_id: string; building: string; label: string }[] = [];
        for (const b of buildings) {
          const buildingMeters = meters.filter(
            (m: any) => (b.meter_ids || []).includes(m.id) || m.building_label === b.name
          );
          const main = meters.find(
            (m: any) => m.meter_type === 'main' && m.building_id === b.id
          );
          if (main) {
            targets.push({ meter_id: main.id, building: b.name, label: main.label });
          }
          for (const fl of b.floors || []) {
            for (const rm of fl.rooms || []) {
              for (const ap of rm.appliances || []) {
                if (ap.meter_id) {
                  targets.push({
                    meter_id: ap.meter_id,
                    building: b.name,
                    label: ap.name,
                  });
                }
              }
            }
          }
          void buildingMeters;
        }

        const reports: BuildingAnomalies[] = [];
        const results = await Promise.allSettled(
          targets.map(async (t) => {
            const r = await api.get(`/forecast/anomalies?meter_id=${t.meter_id}&days=14`);
            return { t, data: r.data };
          })
        );
        for (const res of results) {
          if (res.status !== 'fulfilled') continue; // a meter with insufficient history is simply not reported
          const { t, data } = res.value;
          if (data.status === 'ready' && data.anomalies.length > 0) {
            reports.push({
              building: t.building,
              meter_label: t.label,
              meter_id: t.meter_id,
              status: 'ready',
              entries: data.anomalies,
            });
          }
        }
        setReports(reports);
        setLoading(false);
      } catch {
        setLoading(false);
      }
    };
    load();
  }, []);

  const totalRuns = reports.reduce((s, r) => s + r.entries.length, 0);
  const buildingsHit = new Set(reports.map((r) => r.building)).size;

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · anomalies"
        title="Facility Anomalies"
        description="Confirmed unusual-running periods per building and metered asset — detected by the multi-signal model over the last 14 days."
        accentIcon={<AlertTriangle size={14} />}
      />

      {/* Summary strip */}
      <motion.div variants={itemVariants} className="panel-inset" style={{ display: 'flex', gap: '2rem', padding: '0.9rem 1.2rem', marginBottom: '1.4rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <Building2 size={15} color="var(--brand-primary)" />
          <span className="mono-data" style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            {buildingsHit} building{buildingsHit === 1 ? '' : 's'} · {reports.length} meter{reports.length === 1 ? '' : 's'} flagged
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <AlertTriangle size={15} color="var(--accent-rose)" />
          <span className="mono-data" style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            {totalRuns} confirmed run{totalRuns === 1 ? '' : 's'}
          </span>
        </div>
        <span className="mono-data" style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)', alignSelf: 'center' }}>
          ENTERPRISE · ANOMALIES · DETECTED PER BUILDING METER
        </span>
      </motion.div>

      {loading && (
        <div className="panel" style={{ padding: '1.5rem', color: 'var(--text-tertiary)', fontSize: '0.78125rem' }}>
          Running the anomaly model over your building meters…
        </div>
      )}

      {!loading && totalRuns === 0 && (
        <div className="panel" style={{ padding: '1.5rem', display: 'flex', gap: '0.7rem', alignItems: 'flex-start' }}>
          <AlertTriangle size={16} color="var(--accent-emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
          <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
            No confirmed anomalies in the last 14 days across your portfolio — every
            metered building and asset is running within its learned pattern.
          </span>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4rem' }}>
        {reports.map((rep) => (
          <motion.div key={rep.meter_id} variants={itemVariants} className="panel" style={{ padding: '1.4rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Building2 size={14} color="var(--brand-primary)" />
                <h3 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
                  {rep.building}
                </h3>
                <span className="mono-data" style={{ fontSize: '0.625rem', color: 'var(--text-tertiary)', letterSpacing: '0.06em' }}>
                  {rep.meter_label.toUpperCase()}
                </span>
              </div>
              <span className="tag" style={{ background: 'var(--accent-rose-subtle)', color: 'var(--accent-rose)' }}>
                {rep.entries.length} run{rep.entries.length === 1 ? '' : 's'}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              {rep.entries.map((e, i) => (
                <div key={i} className="panel-inset" style={{ padding: '0.75rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                  <div>
                    <span className="mono-data" style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)', letterSpacing: '0.05em', display: 'block' }}>
                      {e.run_start.replace('T', ' ').slice(0, 16)} → {e.run_end.replace('T', ' ').slice(11, 16)} UTC
                      {e.run_hours > 1 ? ` · ${e.run_hours}h sustained` : ' · single hour'}
                    </span>
                    <span style={{ fontSize: '0.78125rem', color: 'var(--text-primary)' }}>
                      {e.kind === 'sustained_high_drift'
                        ? 'Sustained above-normal draw'
                        : e.kind === 'sustained_low_drift'
                        ? 'Sustained below-normal draw'
                        : 'Unusual draw for that time of day'}
                      {' — '}
                      {e.energy_kwh.toFixed(2)} kWh
                      {e.vs_hour_norm_pct != null ? ` (${e.vs_hour_norm_pct > 0 ? '+' : ''}${e.vs_hour_norm_pct}% vs typical)` : ''}
                    </span>
                  </div>
                  <span className="mono-data" style={{ fontSize: '0.6875rem', color: chartTokens.danger, fontWeight: 600 }}>
                    score {e.anomaly_score}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
// entity-sprint: keys by meter id
