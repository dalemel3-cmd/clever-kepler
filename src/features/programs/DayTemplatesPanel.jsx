import React from 'react';
import { Search } from 'lucide-react';
import { templateSummary } from './dayTemplates';

// Templates tab (v5.21.0, docs/HANDOFF.md §179): saved days. Open one and it opens in the week
// builder as a single day; "+ From template" in a week copies a template's blocks in.
const inp = { height: '40px', padding: '0 10px', fontSize: '14px', borderRadius: '10px', minWidth: 0, width: '100%' };
const btn = (primary) => ({ height: '36px', padding: '0 14px', borderRadius: '10px', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', border: primary ? 'none' : '1px solid rgba(255,255,255,0.18)', background: primary ? 'var(--color-accent)' : 'transparent', color: primary ? '#030a14' : 'var(--color-text)' });
const fmt = (ymd) => { const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${Number(m[2])}/${Number(m[3])}/${m[1].slice(2)}` : ''; };

export default function DayTemplatesPanel({ templates, onOpen, onArchive, onNew }) {
  const [q, setQ] = React.useState('');
  const [showArchived, setShowArchived] = React.useState(false);
  const all = templates?.items || [];
  const needle = q.trim().toLowerCase();
  const rows = all.filter(t => !!t.archived === showArchived && (!needle || t.name.toLowerCase().includes(needle)));
  const archivedCount = all.filter(t => t.archived).length;
  const cols = 'minmax(0,2fr) minmax(0,2fr) 150px 90px 170px';
  const th = { padding: '10px 8px', fontSize: '12px', color: 'var(--color-text-muted)', fontWeight: 700 };
  return (
    <div data-testid="tpl" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '380px' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', top: '13px', color: 'var(--color-text-muted)' }} />
          <input type="search" data-testid="tpl-search" className="input-glass" placeholder="Search templates" aria-label="Search templates" value={q} onChange={e => setQ(e.target.value)} style={{ ...inp, paddingLeft: '32px' }} />
        </div>
        {(archivedCount > 0 || showArchived) && <button type="button" style={{ background: 'none', border: 'none', color: 'var(--color-accent)', fontWeight: 700, cursor: 'pointer', fontSize: '12px' }} onClick={() => setShowArchived(v => !v)}>{showArchived ? 'Back to the list' : `Archived (${archivedCount})`}</button>}
        <button type="button" data-testid="tpl-new" style={{ ...btn(true), height: '40px', marginLeft: 'auto' }} onClick={onNew}>+ New template</button>
      </div>
      <div className="card-glass" style={{ borderRadius: '14px', overflow: 'hidden' }}>
        <div style={{ display: 'grid', gridTemplateColumns: cols, borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
          <span style={{ ...th, paddingLeft: '16px' }}>Name</span><span style={th}>What is in it</span><span style={th}>Blocks</span><span style={th}>Edited</span><span />
        </div>
        {rows.length === 0 && <div style={{ padding: '18px', fontSize: '13px', color: 'var(--color-text-muted)' }}>{needle ? `No templates match "${q}".` : showArchived ? 'Nothing archived.' : 'None yet. Choose "Save as template" on a day in a week, or start a new one.'}</div>}
        {rows.map(t => { const s = templateSummary(t); return (
          <div key={t.id} data-testid="tpl-row" style={{ display: 'grid', gridTemplateColumns: cols, alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.06)', minHeight: '56px' }}>
            <span style={{ padding: '8px 8px 8px 16px', fontWeight: 700, overflowWrap: 'anywhere' }}>{t.name}</span>
            <span style={{ padding: '8px', fontSize: '13px', color: 'var(--color-text-muted)' }}>{s.what}</span>
            <span style={{ padding: '8px', fontSize: '13px' }}>{s.blocks}</span>
            <span style={{ padding: '8px', fontSize: '13px', color: 'var(--color-text-muted)' }}>{fmt(t.edited)}</span>
            <span style={{ padding: '8px 12px', display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
              <button type="button" data-testid="tpl-open" style={btn(false)} onClick={() => onOpen(t)}>Open</button>
              <button type="button" data-testid="tpl-archive" style={btn(false)} onClick={() => onArchive(t)}>{t.archived ? 'Restore' : 'Archive'}</button>
            </span>
          </div>
        ); })}
      </div>
      <p style={{ margin: 0, fontSize: '13px', color: 'var(--color-text-muted)', maxWidth: '860px' }}>Open a template and it opens in the week builder as a single day. In a week, a day's "+ From template" copies the exercises in; changing the day afterwards does not change the template.</p>
    </div>
  );
}
