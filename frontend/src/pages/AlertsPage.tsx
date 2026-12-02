import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Bell, AlertTriangle, AlertCircle, Info, Check } from 'lucide-react';
import api from '../api/client';
import PageHeader from '../components/ui/PageHeader';
import { itemVariants } from '../components/ui/PageTransition';

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    api.get('/alerts')
      .then((r) => {
        setAlerts(r.data.items || []);
        setUnread(r.data.unread_count || 0);
      })
      .catch(() => {});
  }, []);

  const markRead = async (id: string) => {
    await api.put(`/alerts/${id}/read`);
    setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, is_read: true } : a)));
    setUnread((u) => Math.max(0, u - 1));
  };

  const alertTypeLabel: Record<string, string> = {
    wastage: 'Ghost power',
    bill_spike: 'Bill spike',
    anomaly_rule: 'Usage alert',
    anomaly_ml: 'AI anomaly',
    occupancy: 'Presence',
    forecast_breach: 'Forecast alert',
  };

  const getSeverityStyle = (severity: string) => {
    switch (severity) {
      case 'critical':
        return { color: 'var(--accent-rose)', bg: 'var(--accent-rose-subtle)', icon: <AlertCircle size={15} /> };
      case 'high':
        return { color: 'var(--accent-amber)', bg: 'var(--accent-amber-subtle)', icon: <AlertTriangle size={15} /> };
      default:
        return { color: 'var(--signal)', bg: 'var(--signal-subtle)', icon: <Info size={15} /> };
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="My alerts"
        title="Alerts"
        description="What GridGuard noticed about your power use — and what to do about it."
        accentIcon={<Bell size={14} />}
        actions={
          <>
            <span
              className="tag"
              style={{
                background: unread > 0 ? 'var(--accent-rose-subtle)' : 'var(--accent-emerald-subtle)',
                color: unread > 0 ? 'var(--accent-rose)' : 'var(--accent-emerald)',
                padding: '0.25rem 0.65rem',
                borderRadius: 'var(--radius-full)',
              }}
            >
              {unread} Unread
            </span>
          </>
        }
      />

      {/* Alert Feed */}
      <motion.div variants={itemVariants} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        {alerts.map((a) => {
          const style = getSeverityStyle(a.severity);

          return (
            <div
              key={a.id}
              className="panel"
              style={{
                padding: '1.25rem',
                borderLeft: `3px solid ${style.color}`,
                opacity: a.is_read ? 0.6 : 1,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '1rem',
              }}
            >
              <div style={{ display: 'flex', gap: '0.875rem' }}>
                <div style={{ color: style.color, marginTop: 2 }}>{style.icon}</div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span className="display-title" style={{ fontSize: '0.95rem' }}>
                      {a.title}
                    </span>
                    <span className="tag" style={{ background: style.bg, color: style.color }}>
                      {a.severity}
                    </span>
                  </div>

                  <p style={{ margin: '0.35rem 0 0.5rem 0', fontSize: '0.8125rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    {a.message}
                  </p>

                  <span className="mono-data" style={{ fontSize: '0.6875rem', color: 'var(--text-tertiary)' }}>
                    Type: {alertTypeLabel[a.alert_type] || a.alert_type} • Timestamp: {new Date(a.created_at).toLocaleString()}
                  </span>
                </div>
              </div>

              {!a.is_read && (
                <button
                  type="button"
                  onClick={() => markRead(a.id)}
                  className="btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem', flexShrink: 0 }}
                >
                  <Check size={13} /> Mark read
                </button>
              )}
            </div>
          );
        })}

        {alerts.length === 0 && (
          <div className="panel-inset corner-ticks" style={{ padding: '3rem', textAlign: 'center' }}>
            <div className="micro-label" style={{ marginBottom: '0.4rem' }}>Feed status</div>
            <span style={{ fontSize: '0.8125rem', color: 'var(--text-tertiary)' }}>
              No incident alerts detected. All feeds operating within normal bounds.
            </span>
          </div>
        )}
      </motion.div>
    </div>
  );
}
