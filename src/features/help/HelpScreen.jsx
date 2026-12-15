import React from 'react';
import { ChevronRight, ChevronLeft, Search, X, Download, HelpCircle } from 'lucide-react';
import { PageTitle } from '../../components/PageTitle';
import { HELP_GROUPS, visibleGuides, searchGuides } from './helpGuides';
import SHOTS from './helpShots.json';
import './help.css';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const POPULAR = ['weigh-in', 'rack-workout', 'program-upload'];

// One picture with its rings. The rings are drawn here from percentages, so the screenshot file itself
// stays plain and can be redone without redrawing anything (design: docs/design/UI-BACKLOG.md).
function Shot({ shot, boxes, num, alt }) {
  // Dim everything outside the rings: one even-odd path, so several rings never dim twice.
  const dim = `M0 0H100V100H0Z ${boxes.map(b => `M${b.x} ${b.y}h${b.w}v${b.h}h${-b.w}Z`).join(' ')}`;
  return (
    <>
      <img src={`/help/${shot}.jpg`} alt={alt} loading="lazy" decoding="async" width="1280" height="800" />
      {boxes.length > 0 && (
        <>
          <svg className="hp-dim" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={dim} fillRule="evenodd" /></svg>
          {boxes.map((b, i) => (
            <span key={i} className="hp-ring" aria-hidden="true" style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%` }}>
              <span className="hp-dot">{num}</span>
            </span>
          ))}
          <span className="hp-chip" aria-hidden="true">{boxes[0].label}</span>
        </>
      )}
    </>
  );
}

// The small picture opens bigger on a tap, because a whole screen at 340 px is hard to read.
function StepPicture({ shot, spots = [], num, alt }) {
  const [zoom, setZoom] = React.useState(false);
  const boxes = spots.map(s => ({ ...(SHOTS[shot]?.spots?.[s.key] || null), label: s.label })).filter(b => b.w);
  React.useEffect(() => {
    if (!zoom) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setZoom(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom]);
  return (
    <>
      <button type="button" className="hp-pic" data-testid="help-pic" aria-label="Enlarge picture" onClick={() => setZoom(true)}>
        <Shot shot={shot} boxes={boxes} num={num} alt={alt} />
      </button>
      {zoom && (
        <div className="hp-zoom" role="dialog" aria-modal="true" aria-label="Picture" data-testid="help-zoom" onClick={() => setZoom(false)}>
          <div className="hp-zoom-in"><div className="hp-pic hp-pic-big"><Shot shot={shot} boxes={boxes} num={num} alt={alt} /></div></div>
          <button type="button" className="hp-zoom-x" aria-label="Close picture" onClick={() => setZoom(false)}><X size={22} /></button>
        </div>
      )}
    </>
  );
}

function GuideRow({ guide, tag, onOpen }) {
  return (
    <button type="button" className="hp-row" data-testid="help-row" onClick={() => onOpen(guide.id)}>
      <span className="hp-row-main">
        <span className="hp-row-title">{guide.title}</span>
        <span className="hp-row-sub">{tag ? `${guide.group} · ` : ''}{plural(guide.steps.length, 'step')}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true" />
    </button>
  );
}

export default function HelpScreen({ settings, onInstall }) {
  const guides = React.useMemo(() => visibleGuides(settings), [settings]);
  const [query, setQuery] = React.useState('');
  const [group, setGroup] = React.useState('All');
  const [openId, setOpenId] = React.useState(null);

  const open = (id) => {
    setOpenId(id);
    // The page scrolls inside <main>, not the window.
    requestAnimationFrame(() => document.querySelector('[data-scroll-root]')?.scrollTo?.({ top: 0 }));
  };
  const groups = HELP_GROUPS.filter(g => guides.some(x => x.group === g));
  const idx = guides.findIndex(g => g.id === openId);
  const guide = idx >= 0 ? guides[idx] : null;

  if (guide) {
    const prev = guides[idx - 1]; const next = guides[idx + 1];
    return (
      <div className="hp animate-slide-up" data-testid="help-guide">
        <button type="button" className="hp-crumb" data-testid="help-back" onClick={() => setOpenId(null)}>
          <ChevronLeft size={20} aria-hidden="true" /> Help <span className="hp-crumb-dim">/ {guide.group}</span>
        </button>
        <div className="page-head"><PageTitle eyebrow="Help" sub={guide.time}>{guide.title}</PageTitle></div>
        <div className="hp-bar" aria-hidden="true">{guide.steps.map((_, i) => <span key={i} />)}</div>
        <ol className="hp-steps">
          {guide.steps.map((s, i) => (
            <li key={i} className="hp-step card-glass" data-testid="help-step">
              <div className="hp-step-text">
                <div className="hp-step-head"><span className="hp-num">{i + 1}</span><h2>{s.title}</h2></div>
                <p>{s.text}</p>
                {s.tip && <div className="hp-tip">{s.tip}</div>}
              </div>
              {s.shot && <StepPicture shot={s.shot} spots={s.spots} num={i + 1} alt={`Screenshot of ${s.title}. ${s.spots?.map(p => `Tap: ${p.label}.`).join(' ') || ''}`} />}
            </li>
          ))}
        </ol>
        <div className="hp-nav">
          {prev ? <button type="button" className="hp-btn" onClick={() => open(prev.id)}><small>Back</small>{prev.title}</button> : <span />}
          {next
            ? <button type="button" className="hp-btn hp-btn-gold" onClick={() => open(next.id)}><small>Next guide</small>{next.title}</button>
            : <button type="button" className="hp-btn hp-btn-gold" onClick={() => setOpenId(null)}><small>Done</small>All guides</button>}
        </div>
      </div>
    );
  }

  const q = query.trim();
  const found = searchGuides(guides, q);
  const shown = group === 'All' ? found : found.filter(g => g.group === group);

  return (
    <div className="hp animate-slide-up" data-testid="help-home">
      <div className="page-head"><PageTitle eyebrow="Settings" sub="Short picture guides for the things coaches do every day.">Help</PageTitle></div>
      <div className="hp-search">
        <Search size={20} aria-hidden="true" />
        <input type="search" data-testid="help-search" aria-label="Search guides" placeholder={'Search: "weigh-in", "upload", "TV"…'} value={query} onChange={e => setQuery(e.target.value)} />
        {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}><X size={18} /></button>}
      </div>
      {!q && (
        <div className="hp-chips" role="group" aria-label="Guide groups">
          {['All', ...groups].map(g => <button key={g} type="button" className={`hp-pill${group === g ? ' on' : ''}`} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>)}
        </div>
      )}

      {q && shown.length === 0 && (
        <div className="hp-empty" data-testid="help-empty">
          <div className="hp-empty-mark"><HelpCircle size={30} aria-hidden="true" /></div>
          <h2>No guide matches {'“'}{q}{'”'}</h2>
          <p>Try a shorter word, or pick a group.</p>
          <button type="button" className="hp-btn" onClick={() => setQuery('')}>Clear search</button>
          <div className="hp-popular">Popular</div>
          <div className="hp-card">{POPULAR.map(id => guides.find(g => g.id === id)).filter(Boolean).map(g => <GuideRow key={g.id} guide={g} tag onOpen={open} />)}</div>
        </div>
      )}

      {q && shown.length > 0 && <div className="hp-card" data-testid="help-results">{shown.map(g => <GuideRow key={g.id} guide={g} tag onOpen={open} />)}</div>}

      {!q && (
        <div className="hp-groups">
          {groups.filter(g => group === 'All' || g === group).map(g => {
            const list = shown.filter(x => x.group === g);
            return (
              <section key={g} className="hp-card" data-testid="help-group">
                <header><span>{g}</span><span>{plural(list.length, 'guide')}</span></header>
                {list.map(x => <GuideRow key={x.id} guide={x} onOpen={open} />)}
              </section>
            );
          })}
        </div>
      )}

      {!q && (
        <div className="hp-install">
          <button type="button" data-testid="help-install" onClick={onInstall}><Download size={20} aria-hidden="true" /> Install the app on this device</button>
        </div>
      )}
    </div>
  );
}
