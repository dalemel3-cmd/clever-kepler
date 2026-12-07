import { CheckCircle, Flame, Check, RotateCcw, Eye } from 'lucide-react';

// Alerts is the live, operational "fire list" — today only, no filters, no export.
// It answers "who needs my attention right now", not "what happened this month"
// (that's Reports' job now — trend charts, date ranges, and rollups live there).
const STATUS_META = {
  open: { label: 'Not yet seen', color: '#ffb4ac' },
  acknowledged: { label: 'Seen, being handled', color: '#f0d28a' },
  resolved: { label: 'Resolved', color: 'var(--status-success)' }
};

function severityBadge(streak) {
  if (streak >= 3) return { label: `${streak} days in a row`, bg: '#3a1d22', color: '#ffb4ac' };
  if (streak === 2) return { label: '2nd day running', bg: '#3a3016', color: '#f0d28a' };
  return null;
}

// "DEHYDRATION RISK" -> "Dehydration risk": capitals are for page titles only.
const sentence = (t = '') => { const l = String(t).toLowerCase(); return l.charAt(0).toUpperCase() + l.slice(1); };
const initials = (n = '') => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const quiet = { height: '40px', padding: '0 16px', borderRadius: '10px', border: '1px solid #2c3b5c', background: 'transparent', color: '#e8ecf4', fontWeight: 600, fontSize: '14px', display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' };

export default function AlertsScreen({
  dehydrationThreshold,
  sleepThreshold,
  renderNegativeSweatDropCards,
  getDailyAlerts,
  alertStatusFor,
  acknowledgeAlert,
  resolveAlert,
  reopenAlert
}) {
  const allAlerts = getDailyAlerts();
  const openCount = allAlerts.filter(a => alertStatusFor(a.alert_key) !== 'resolved').length;
  const resolvedCount = allAlerts.length - openCount;
  const stat = { fontFamily: "'Oswald', sans-serif", fontSize: '34px', fontWeight: 500, lineHeight: 1.15 };

  return (
    <div className="animate-slide-up" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '16px' }}>
        <div style={{ flex: '1 1 280px' }}>
          <div style={{ fontSize: '14px', color: 'var(--color-text-muted)', marginBottom: '4px' }}>Today</div>
          <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 'clamp(28px, 6vw, 40px)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.01em', lineHeight: 1.1 }}>Alerts</h1>
          <div style={{ fontSize: '15px', color: 'var(--color-text-muted)', marginTop: '6px' }}>Athletes who lost more than {dehydrationThreshold} lb or slept under {sleepThreshold} hours. Most urgent first.</div>
        </div>
      </header>

      {allAlerts.length > 0 && (
        <section aria-label="Alerts at a glance" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', background: '#0d172b', borderRadius: '16px', padding: '22px 0' }}>
          <div style={{ padding: '0 24px', borderRight: '1px solid #1e2b47' }}>
            <div style={{ fontSize: '14px', color: 'var(--color-text-muted)' }}>Still open</div>
            <div style={{ ...stat, color: openCount ? '#ff8a80' : undefined }}>{openCount}</div>
          </div>
          <div style={{ padding: '0 24px' }}>
            <div style={{ fontSize: '14px', color: 'var(--color-text-muted)' }}>Resolved today</div>
            <div style={{ ...stat }}>{resolvedCount}</div>
          </div>
        </section>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {renderNegativeSweatDropCards()}
        {allAlerts.length === 0 ? (
          <div style={{ padding: '32px', borderRadius: '16px', background: '#0d172b', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', color: 'var(--color-text-muted)', textAlign: 'center' }}>
            <CheckCircle size={32} style={{ color: 'var(--status-success)' }} />
            <span style={{ fontSize: '16px', fontWeight: 600, color: '#e8ecf4' }}>No alerts today.</span>
            <span style={{ fontSize: '14px' }}>Nobody has lost too much weight or slept too little. New flags show up here as athletes check in.</span>
          </div>
        ) : (
          allAlerts.map(alert => {
            const status = alertStatusFor(alert.alert_key);
            const meta = STATUS_META[status];
            const badge = severityBadge(alert.streak);
            const isResolved = status === 'resolved';
            return (
              <div
                key={alert.id}
                className="animate-slide-up"
                style={{ padding: '14px 20px', borderRadius: '14px', background: '#0d172b', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap', opacity: isResolved ? 0.6 : 1 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flex: '1 1 320px', minWidth: 0 }}>
                  <div aria-hidden="true" style={{ width: '40px', height: '40px', borderRadius: '50%', background: `${alert.color}22`, color: alert.color, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {initials(alert.athlete_name) || alert.icon}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '16px', fontWeight: 600 }}>{alert.athlete_name}</span>
                      <span style={{ fontSize: '13px', background: `${alert.color}33`, color: alert.color, padding: '3px 10px', borderRadius: '999px', fontWeight: 600 }}>{sentence(alert.type)}</span>
                      {badge && (
                        <span style={{ fontSize: '13px', background: badge.bg, color: badge.color, padding: '3px 10px', borderRadius: '999px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Flame size={12} /> {badge.label}
                        </span>
                      )}
                      <span style={{ fontSize: '13px', color: meta.color, fontWeight: 600 }}>{meta.label}</span>
                    </div>
                    <span style={{ fontSize: '14px', color: '#c7cfdd' }}>{alert.message}</span>
                    {alert.action && <span style={{ fontSize: '13px', color: alert.type === 'DEHYDRATION RISK' ? 'var(--color-accent)' : 'var(--color-text-muted)', fontWeight: 600 }}>{sentence(alert.action)}</span>}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  {status === 'open' && (
                    <button type="button" onClick={() => acknowledgeAlert(alert.alert_key, alert)} style={quiet} title="Mark that you've seen and are handling this">
                      <Eye size={15} /> Acknowledge
                    </button>
                  )}
                  {status !== 'resolved' && (
                    <button type="button" onClick={() => resolveAlert(alert.alert_key, alert)} style={{ ...quiet, color: '#d9b866' }} title="Mark as handled: the athlete has been talked to or cleared">
                      <Check size={15} /> Resolve
                    </button>
                  )}
                  {status !== 'open' && (
                    <button type="button" onClick={() => reopenAlert(alert.alert_key, alert)} style={{ ...quiet, color: 'var(--color-text-muted)' }} title="Reopen this alert">
                      <RotateCcw size={15} /> Reopen
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
