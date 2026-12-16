import React from 'react';
import { useCoachNames } from '../../utils/useCoachNames';
import { getCoachName, setCoachName, getDeviceName, setDeviceName, cleanWho } from '../../utils/coachIdentity';

// Settings > Coaches and this device (v6.4.11): the names the change history can show, which one this
// device is using, and what to call this device ("Rack iPad 2").
export default function CoachNamesCard() {
  const [data, save] = useCoachNames();
  const [typed, setTyped] = React.useState('');
  const [me, setMe] = React.useState(() => getCoachName());
  const [device, setDevice] = React.useState(() => getDeviceName());
  const add = async () => { const n = cleanWho(typed); if (!n) return; await save(cur => ({ names: [...new Set([...cur.names, n])] })); setTyped(''); };
  const remove = async (n) => { await save(cur => ({ names: cur.names.filter(x => x !== n) })); if (me === n) { setCoachName(''); setMe(''); } };
  return (
    <div className="card-glass" data-testid="coach-names-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <h2 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>Coaches and this device</h2>
        <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Changes to jump and sprint results are saved with a coach name and a device name, so you can see who changed what. Everyone shares one sign-in, so each device says who is using it.</div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {data.names.length === 0 && <span style={{ color: 'var(--color-text-muted)', fontSize: 14 }}>No names yet.</span>}
        {data.names.map(n => (
          <span key={n} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: '1px solid var(--color-border)', borderRadius: 999, padding: '0 6px 0 14px', minHeight: 40 }}>
            {n}<button type="button" aria-label={`Remove ${n}`} onClick={() => remove(n)} className="btn-quiet" style={{ minHeight: 32, minWidth: 32, padding: 0, borderRadius: 999 }}>×</button>
          </span>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input className="input-glass" aria-label="Add a coach name" placeholder="Add a coach name" value={typed} maxLength={40} onChange={e => setTyped(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} style={{ height: 44, padding: '0 14px', borderRadius: 10, minWidth: 220 }} />
        <button type="button" className="btn-primary" onClick={add} disabled={!cleanWho(typed)} style={{ minHeight: 44, padding: '0 18px', borderRadius: 12 }}>Add</button>
      </div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--color-text-muted)' }}>On this device I am
          <select className="input-glass" aria-label="Coach on this device" value={me} onChange={e => { setCoachName(e.target.value); setMe(e.target.value); }} style={{ height: 44, padding: '0 12px', borderRadius: 10, minWidth: 200 }}>
            <option value="">(not set)</option>
            {data.names.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: 'var(--color-text-muted)' }}>This device is called
          <input className="input-glass" aria-label="Device name" value={device} maxLength={40} onChange={e => setDevice(e.target.value)} onBlur={() => { setDeviceName(device); setDevice(getDeviceName()); }} style={{ height: 44, padding: '0 12px', borderRadius: 10, minWidth: 200 }} />
        </label>
      </div>
    </div>
  );
}
