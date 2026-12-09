import React from 'react';
import { longDate, parseLine } from './runCardData';

// One run card, drawn to match the paper card (navy title bar, gold section tabs, dotted
// Sets/Reps and Distance cells). Fixed size so four fit a US Letter page.
export const RUN_CARD_CSS = `
.rc-card { box-sizing: border-box; width: 3.85in; height: 5.0in; border: 1.4px solid #111; background: #fff; color: #111; font-family: "Times New Roman", Times, serif; display: flex; flex-direction: column; overflow: hidden; }
.rc-title { background: #0b2447; color: #c8a64a; text-align: center; font-size: 21px; letter-spacing: .01em; padding: 9px 4px 8px; flex: none; }
.rc-info { display: grid; grid-template-columns: 1.05fr 2fr .55fr; border-bottom: 1px solid #111; font-size: 11.5px; flex: none; }
.rc-info > div { padding: 2px 4px; text-align: center; border-left: 1px solid #111; white-space: nowrap; overflow: hidden; }
.rc-info > div:first-child { border-left: 0; text-align: left; color: #0b2447; }
.rc-info > div:nth-child(2) { color: #0b2447; }
.rc-sec { display: flex; border-bottom: 1px solid #111; min-height: 0; }
.rc-tab { flex: none; width: .2in; background: #b59a4a; color: #fff; display: flex; align-items: center; justify-content: center; border-right: 1px solid #111; }
.rc-tab span { writing-mode: vertical-rl; transform: rotate(180deg); font-size: 10.5px; white-space: nowrap; }
.rc-body { flex: 1 1 auto; display: flex; flex-direction: column; justify-content: center; text-align: center; padding: 3px 6px; font-size: 9.2px; line-height: 1.32; min-width: 0; }
.rc-body .gold { color: #b49a55; } .rc-body .red { color: #d01818; } .rc-body b { font-weight: 700; }
.rc-gen { flex: 1.15 1 0; } .rc-act { flex: 1.1 1 0; } .rc-spec { flex: 1 1 0; }
.rc-gen .rc-body, .rc-spec .rc-body { font-size: 9.8px; } .rc-act .rc-body { font-size: 11.2px; }
.rc-blocks { flex: 1.6 1 0; display: flex; flex-direction: column; min-height: 0; }
.rc-blk { flex: 1 1 0; display: flex; border-bottom: 1px solid #111; min-height: 0; }
.rc-blk:last-child { border-bottom: 0; }
.rc-blk .rc-name { flex: 1 1 0; display: flex; flex-direction: column; justify-content: center; text-align: center; padding: 3px 5px; font-size: 9.8px; line-height: 1.3; border-right: 1px solid #111; min-width: 0; }
.rc-blk .rc-name .big { font-size: 11.5px; }
.rc-right { flex: none; width: 1.55in; display: flex; flex-direction: column; font-size: 10px; }
.rc-hd { display: grid; grid-template-columns: 1fr 1fr; border-bottom: 1px dotted #111; text-align: center; font-size: 9.5px; }
.rc-hd div + div, .rc-vals div + div { border-left: 1px dotted #111; }
.rc-vals { display: grid; grid-template-columns: 1fr 1fr; flex: 1 1 0; text-align: center; font-size: 11px; }
.rc-vals div { display: flex; align-items: center; justify-content: center; padding: 0 2px; }
.rc-notes { border-top: 1px dotted #111; flex: 1 1 0; display: flex; flex-direction: column; justify-content: center; text-align: center; font-size: 9.5px; font-style: italic; }
.rc-notes .nh { font-weight: 700; text-decoration: underline; }
.rc-notes .red { color: #d01818; font-style: italic; }
`;

const Line = ({ raw, big }) => {
  const { tone, parts } = parseLine(raw);
  return <div className={`${tone}${big ? ' big' : ''}`}>{parts.map((p, i) => (p.bold ? <b key={i}>{p.text}</b> : <React.Fragment key={i}>{p.text}</React.Fragment>))}</div>;
};

const Section = ({ cls, label, items }) => (
  <div className={`rc-sec ${cls}`}>
    <div className="rc-tab"><span>{label}</span></div>
    <div className="rc-body">{items.map((t, i) => <Line key={i} raw={t} />)}</div>
  </div>
);

export default function RunCardSheet({ card }) {
  return (
    <div className="rc-card" data-testid="rc-card">
      <div className="rc-title">{card.title}</div>
      <div className="rc-info"><div>{card.type}</div><div>{longDate(card.date)}</div><div>{card.wk}</div></div>
      <Section cls="rc-gen" label="General" items={card.general} />
      <Section cls="rc-act" label="Activation" items={card.activation} />
      <Section cls="rc-spec" label="Specific" items={card.specific} />
      <div className="rc-blocks">
        {card.blocks.map(b => (
          <div key={b.id} className="rc-blk" data-testid="rc-block">
            <div className="rc-tab"><span>{b.label}</span></div>
            <div className="rc-name">{b.name.map((t, i) => <Line key={i} raw={t} big={i === 0 && b.name.length < 3} />)}</div>
            {(b.sets || b.dist || b.notes.length > 0) && (
              <div className="rc-right">
                <div className="rc-hd"><div>Sets/Reps</div><div>Distance</div></div>
                <div className="rc-vals"><div>{b.sets}</div><div>{b.dist}</div></div>
                {b.notes.length > 0 && <div className="rc-notes"><div className="nh">Notes:</div>{b.notes.map((t, i) => <Line key={i} raw={t} />)}</div>}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
