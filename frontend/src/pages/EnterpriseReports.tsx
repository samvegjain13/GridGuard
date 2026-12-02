import { motion } from 'motion/react';
import { FileText, Download, CheckCircle } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';

const statusTones: Record<string, { color: string; bg: string }> = {
  'Audited & Signed': { color: 'var(--accent-emerald)', bg: 'var(--accent-emerald-subtle)' },
  'Action Plan Active': { color: 'var(--brand-primary)', bg: 'var(--brand-primary-subtle)' },
  'Needs review': { color: 'var(--signal)', bg: 'var(--signal-subtle)' },
};

export default function EnterpriseReports() {
  const reports = [
    {
      title: 'October 2026 Executive ESG & Scope 2 Emissions Summary',
      code: 'ESG-2026-10-HQ',
      period: '01 Oct 2026 – 31 Oct 2026',
      totalEnergy: '142,500 kWh',
      emissions: '116.85 MT CO₂e',
      euiPerformance: '138 kWh/m² (Top Quartile Benchmark)',
      status: 'Audited & Signed',
    },
    {
      title: 'Multi-Facility Tariff Peak Demand Surcharge Audit',
      code: 'TRF-AUD-26-Q3',
      period: 'Q3 Financial Review',
      totalEnergy: '418,200 kWh',
      emissions: '342.92 MT CO₂e',
      euiPerformance: 'Identified ₹84,000 avoidable maximum demand penalty',
      status: 'Action Plan Active',
    },
    {
      title: 'HVAC & Chiller Plant Co-Efficient of Performance (COP) Report',
      code: 'COP-CHILL-NOV',
      period: '01 Nov 2026 – 28 Nov 2026',
      totalEnergy: '68,400 kWh',
      emissions: '56.08 MT CO₂e',
      euiPerformance: 'Average COP 4.2 across Screw Chillers 1 & 2',
      status: 'Needs review',
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · reporting"
        title="Organizational ESG & Energy Performance Reports"
        description="Enterprise Edition — Executive board compliance packets, GHG Scope 2 disclosures and facility billing audits."
        accentIcon={<FileText size={14} />}
      />

      {/* Reports Roster */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {reports.map((rep, idx) => {
          const tone = statusTones[rep.status] || { color: 'var(--text-secondary)', bg: 'var(--bg-surface-hover)' };
          return (
            <motion.div key={idx} variants={itemVariants} className="panel-interactive" style={{ padding: '1.5rem' }}>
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
                  onClick={() => alert(`Downloaded simulated report document for ${rep.code}.`)}
                >
                  <Download size={13} /> Export PDF / CSV
                </button>
              </div>

              <div className="panel-inset" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', padding: '0.85rem 1rem', margin: '0.75rem 0' }}>
                <div>
                  <span className="metric-label">Total Verified Energy</span>
                  <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--brand-primary)', marginTop: 4 }}>{rep.totalEnergy}</div>
                </div>
                <div>
                  <span className="metric-label">Carbon Impact</span>
                  <div className="mono-data" style={{ fontSize: '1.15rem', fontWeight: 600, color: 'var(--signal)', marginTop: 4 }}>{rep.emissions}</div>
                </div>
                <div>
                  <span className="metric-label">Performance Metric</span>
                  <div style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: 6 }}>{rep.euiPerformance}</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
                <span className="tag" style={{ background: tone.bg, color: tone.color }}>
                  <CheckCircle size={11} /> {rep.status}
                </span>
                <span className="micro-label" style={{ fontSize: '0.5625rem' }}>
                  Compliant with ISO 50001 Energy Management Standard Specification
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
