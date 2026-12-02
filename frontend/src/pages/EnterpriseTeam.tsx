import { motion } from 'motion/react';
import { Users, Plus } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';

const accessTones: Record<string, { color: string; bg: string }> = {
  'Full Command Admin': { color: 'var(--accent-rose)', bg: 'var(--accent-rose-subtle)' },
  'Can edit data': { color: 'var(--signal)', bg: 'var(--signal-subtle)' },
  'Reports & Export Only': { color: 'var(--accent-blue)', bg: 'var(--accent-blue-subtle)' },
  'Site Operator': { color: 'var(--accent-emerald)', bg: 'var(--accent-emerald-subtle)' },
};

export default function EnterpriseTeam() {
  const members = [
    { name: 'Dr. Aris Thorne', email: 'enterprise@demo.gridguard', role: 'Enterprise Facility Director', scope: 'All Regional Buildings', access: 'Full Command Admin' },
    { name: 'Meera Nambiar', email: 'meera.ops@gridguard.corp', role: 'Head of Mechanical HVAC', scope: 'HQ Tower A & Chiller Plant', access: 'Can edit data' },
    { name: 'Vikram Sethi', email: 'vikram.sethi@gridguard.corp', role: 'Senior Sustainability Auditor', scope: 'ESG & Scope 2 Compliance', access: 'Reports & Export Only' },
    { name: 'Kavita Das', email: 'kavita.facility@gridguard.corp', role: 'Innovation Hub Site Lead', scope: 'Innovation Hub Labs', access: 'Site Operator' },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Enterprise · access control"
        title="Team Roles & Facility Access Control"
        description="Enterprise Edition — Multi-tenant organization permissions, site-level scoping and security audit logs."
        accentIcon={<Users size={14} />}
      />

      {/* Team Roster Panel */}
      <motion.div variants={itemVariants} className="panel" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', marginBottom: '1.25rem' }}>
          <div>
            <div className="micro-label" style={{ marginBottom: 4 }}>Access Control</div>
            <h2 className="display-title" style={{ fontSize: '0.95rem', margin: 0 }}>
              Active Organization Administrators & Engineers
            </h2>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
              Governed by RBAC JWT session policies
            </span>
          </div>
          <button
            type="button"
            className="btn-primary"
            style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem', flexShrink: 0 }}
            onClick={() => alert('Invited member modal triggered (Demo).')}
          >
            <Plus size={13} /> Invite Member
          </button>
        </div>

        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <th className="micro-label" style={{ textAlign: 'left', padding: '0 0.75rem 0.6rem 0' }}>Member</th>
              <th className="micro-label" style={{ textAlign: 'left', padding: '0 0.75rem 0.6rem 0' }}>Role</th>
              <th className="micro-label" style={{ textAlign: 'left', padding: '0 0.75rem 0.6rem 0' }}>Scope</th>
              <th className="micro-label" style={{ textAlign: 'left', padding: '0 0.75rem 0.6rem 0' }}>Access</th>
              <th className="micro-label" style={{ textAlign: 'right', padding: '0 0 0.6rem 0' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m, idx) => {
              const tone = accessTones[m.access] || { color: 'var(--text-secondary)', bg: 'var(--bg-surface-hover)' };
              return (
                <tr
                  key={idx}
                  style={{ borderBottom: idx === members.length - 1 ? 'none' : '1px solid var(--border-subtle)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-surface-hover)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                >
                  <td style={{ padding: '0.85rem 0.75rem 0.85rem 0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div
                        className="mono-data"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: '50%',
                          background: 'var(--brand-primary-subtle)',
                          color: 'var(--brand-primary)',
                          border: '1px solid var(--border-subtle)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          flexShrink: 0,
                        }}
                      >
                        {m.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                      </div>
                      <div>
                        <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--text-primary)' }}>{m.name}</div>
                        <div className="mono-data" style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>{m.email}</div>
                      </div>
                    </div>
                  </td>
                  <td style={{ padding: '0.85rem 0.75rem 0.85rem 0', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>{m.role}</td>
                  <td style={{ padding: '0.85rem 0.75rem 0.85rem 0', fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>{m.scope}</td>
                  <td style={{ padding: '0.85rem 0.75rem 0.85rem 0' }}>
                    <span className="tag" style={{ background: tone.bg, color: tone.color }}>{m.access}</span>
                  </td>
                  <td style={{ padding: '0.85rem 0', textAlign: 'right' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span className="live-dot live-dot--amber live-dot--static" />
                      <span className="tag" style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}>Active</span>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </motion.div>
    </div>
  );
}
