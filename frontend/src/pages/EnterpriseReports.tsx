import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { FileText, Download, CheckCircle, Clock } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';
import { formatIN } from '../utils/format';

interface OrgReport {
  code: string;
  title: string;
  period: string;
  metrics: [string, string][];
  findings: string[];
  status: string;
}

interface ReportsData {
  period: string;
  org: { buildings: number; meters: number; total_kwh_30d: number; co2e_tonnes: number; avg_eui: number } | null;
  reports: OrgReport[];
  generated_at: string;
  disclaimer: string | null;
}

function statusTone(status: string) {
  if (status === 'Ready') return { color: 'var(--accent-emerald)', bg: 'var(--accent-emerald-subtle)' };
  if (status === 'Needs review') return { color: 'var(--accent-amber)', bg: 'var(--accent-amber-subtle)' };
  return { color: 'var(--signal)', bg: 'var(--signal-subtle)' };
}

function downloadCsv(report: OrgReport) {
  const rows: string[][] = [
    ['GridGuard Report', report.code],
    ['Title', report.title],
    ['Period', report.period],
    ['Generated', new Date().toISOString()],
    [],
    ['Metric', 'Value'],
    ...report.metrics.map((m) => [m[0], m[1]]),
    [],
    ['Finding'],
    ...report.findings.map((f) => [f]),
  ];
  const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `GridGuard_${report.code}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function EnterpriseReports() {
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/reports/organization')
      .then((r) => setData(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · reporting"
        title="Organizational Reports"
        description="Generated from the last 30 days of your metered data — energy, emissions, benchmarks and anomaly audits. Export any report as CSV."
        accentIcon={<FileText size={14} />}
      />

      {loading && (
        <div className="panel" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '0.8125rem' }}>
          Generating reports from your meter data…
        </div>
      )}

      {!loading && data && (
        <>
          {/* Org summary strip */}
          {data.org && (
            <motion.div variants={itemVariants} className="panel-elevated corner-ticks" style={{ padding: '1.2rem 1.4rem', marginBottom: '1.3rem', display: 'flex', gap: '1.6rem', flexWrap: 'wrap' }}>
              <div>
                <span className="micro-label">Portfolio energy · 30d</span>
                <div className="mono-data" style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--brand-primary)', marginTop: 3 }}>
                  {formatIN(data.org.total_kwh_30d)} kWh
                </div>
              </div>
              <div className="divider-v" />
              <div>
                <span className="micro-label">Scope 2 emissions</span>
                <div className="mono-data" style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--signal)', marginTop: 3 }}>
                  {data.org.co2e_tonnes} tCO₂e
                </div>
              </div>
              <div className="divider-v" />
              <div>
                <span className="micro-label">Average EUI</span>
                <div className="mono-data" style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 3 }}>
                  {data.org.avg_eui} kWh/m²
                </div>
              </div>
              <div className="divider-v" />
              <div>
                <span className="micro-label">Coverage</span>
                <div className="mono-data" style={{ fontSize: '1.3rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 3 }}>
                  {data.org.buildings} buildings · {data.org.meters} meters
                </div>
              </div>
            </motion.div>
          )}

          {/* Report cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {data.reports.map((rep) => {
              const tone = statusTone(rep.status) || { color: 'var(--text-secondary)', bg: 'var(--bg-surface-hover)' };
              return (
                <motion.div key={rep.code} variants={itemVariants} className="panel-interactive" style={{ padding: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '0.75rem' }}>
                    <div>
                      <span className="micro-label">{rep.code} • {rep.period}</span>
                      <h2 className="display-title" style={{ fontSize: '1.05rem', margin: '0.4rem 0 0' }}>
                        {rep.title}
                      </h2>
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      style={{ padding: '0.45rem 0.85rem', fontSize: '0.75rem', flexShrink: 0 }}
                      onClick={() => downloadCsv(rep)}
                    >
                      <Download size={13} /> Export CSV
                    </button>
                  </div>

                  <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', padding: '0.85rem 1rem', margin: '0.75rem 0' }}>
                    {rep.metrics.map(([label, value]) => (
                      <div key={label}>
                        <span className="metric-label">{label}</span>
                        <div className="mono-data" style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--brand-primary)', marginTop: 4 }}>
                          {value}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', marginBottom: '0.85rem' }}>
                    {rep.findings.map((f) => (
                      <div key={f} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem', fontSize: '0.78125rem', color: 'var(--text-secondary)' }}>
                        <CheckCircle size={12} color="var(--accent-emerald)" style={{ flexShrink: 0, marginTop: 3 }} />
                        {f}
                      </div>
                    ))}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                    <span className="tag" style={{ background: tone.bg, color: tone.color }}>
                      {rep.status === 'Ready' ? <CheckCircle size={11} /> : <Clock size={11} />} {rep.status}
                    </span>
                    <span className="micro-label" style={{ fontSize: '0.5625rem' }}>
                      Generated {new Date(data.generated_at).toLocaleString()}
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {data.disclaimer && (
            <div className="mono-data" style={{ marginTop: '1.3rem', fontSize: '0.5625rem', color: 'var(--text-tertiary)', letterSpacing: '0.1em', textAlign: 'center' }}>
              {data.disclaimer.toUpperCase()}
            </div>
          )}
        </>
      )}
    </div>
  );
}
