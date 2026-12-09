// Run Card (v6.1.0): the weekly speed / conditioning card the football staff prints (4 cards to a
// US Letter page: one per training day). Stored as one shared value, `run_cards`, in shared_settings
// (no database change). Text lines carry a tiny markup so the printout matches the paper card:
//   **bold**   bold text      "~ " at the start of a line = gold line      "^ " = red line
const str = (v, n) => String(v ?? '').slice(0, n);
const rid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10));
const lines = (a, max = 12) => (Array.isArray(a) ? a : []).map(x => str(x, 160)).filter(x => x.trim()).slice(0, max);
const block = (b, i) => ({ id: str(b?.id, 24) || rid(), label: str(b?.label, 4) || `A${i + 1}`, name: lines(b?.name, 10), sets: str(b?.sets, 24), dist: str(b?.dist, 24), notes: lines(b?.notes, 6), head: b?.head === false ? false : true });
export const newCard = (o = {}) => ({
  id: rid(), title: 'SC FOOTBALL RUN CARD', type: '', date: '', wk: '', general: [], activation: [], specific: [], blocks: [], ...o,
});
export function cleanRunCards(v) {
  if (!v || !Array.isArray(v.cards)) return null;
  return { cards: v.cards.slice(0, 60).map(c => ({
    id: str(c?.id, 24) || rid(), title: str(c?.title, 60) || 'SC FOOTBALL RUN CARD', type: str(c?.type, 30), date: /^\d{4}-\d{2}-\d{2}$/.test(c?.date || '') ? c.date : '', wk: str(c?.wk, 10),
    general: lines(c?.general), activation: lines(c?.activation), specific: lines(c?.specific),
    blocks: (Array.isArray(c?.blocks) ? c.blocks : []).slice(0, 6).map(block),
  })) };
}
export const EMPTY_RUN_CARDS = { cards: [] };

// One line -> [{ text, bold }] plus its colour.
export function parseLine(raw) {
  let s = String(raw ?? ''); let tone = '';
  if (s.startsWith('~ ')) { tone = 'gold'; s = s.slice(2); } else if (s.startsWith('^ ')) { tone = 'red'; s = s.slice(2); }
  const parts = [];
  s.split('**').forEach((t, i) => { if (t) parts.push({ text: t, bold: i % 2 === 1 }); });
  return { tone, parts };
}
export const longDate = (ymd) => (ymd ? new Date(`${ymd}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : '');
export const addDaysYmd = (ymd, n) => { if (!ymd) return ''; const d = new Date(`${ymd}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
export const nextWeek = (c) => ({ ...c, id: rid(), date: addDaysYmd(c.date, 7), wk: /\d+/.test(c.wk) ? c.wk.replace(/\d+/, n => String(Number(n) + 1)) : c.wk });
export const pagesOf = (cards, n = 4) => { const out = []; for (let i = 0; i < cards.length; i += n) out.push(cards.slice(i, i + n)); return out; };

// The July week from the paper run card, so the screen opens with a real example to copy from.
const G = ['Fwd/Bck/Lateral w/ Arm Swing **x 20 Yards**', '~ Knee To Chest **x 10 Yards** / Quad Pull **x 10 Yards**', '~ RDL **x 10 Yards** / Figure 4 **x 10 Yards**', '~ Lateral Lunge + Pivot **x 10 Yards** / Worlds Greatest **x 10 Yards**'];
const ACT = ['Lateral Leg Lifts (Fire Hydrant)/ Hip CARs (In and Out)/ Glute Kicks/ Groin Rockers **x 5  ea.**', 'Hamstring Floss (Quad Pumps) **x 4 (Slow) + 4 (Fast)**', 'Supine Kicks **x 4 (Slow) + 4 (Fast)**'];
const SPEC = ['Pogo Seriers (Fwd/Bck/Lat) x 5 Yards', 'A- March **x 10 Yards**', 'A- Skip **x 10 Yards**'];
const LC = ['15s Line Hops Fwd/Back - 20 Yard Easy Stride', '~ Scoops **x 10 Yards** / Reverse Lunge w/ Twist **x 10 Yards**', '15s Line Hops Lateral - 20 Yard Easy Stride', '~ Curtsy Lunge **x 10 Yards + 10 Yards**'];
const LA = ['3 Way Hip Ankle Rockers (Fwd/45/90) **x 5 ea**', 'Hip 90/90 **x 5 - 8 ea**', 'Cat/ Camel **x 8**', 'Thread The Needle **x 5 ea**'];
const RAW_SAMPLE = [
  newCard({ id: 'sample1', type: 'Acceleration', date: '2026-07-20', wk: 'WK 3', general: G, activation: [...ACT, 'Glute Bridge **x 10**'], specific: [...SPEC, '~ Speed Skips (Distance Focus) **x 20 Yards**'],
    blocks: [
      { label: 'A1', name: ['**Set // Ready // Whistle**', '**3 Braod Jump + Stick**', '(wait on break call)'], sets: '2x 3-4', dist: 'Max' },
      { label: 'B1', name: ['**Sled Sprint**'], sets: '3x 1', dist: '10' },
      { label: 'B2', name: ['**Linear 1/2 Kneeling x2**', '**Lateral 1/2 Kneeling Starts x2**', '**Push Up Start x1**'], sets: '5x 1', dist: '15' },
    ] }),
  newCard({ id: 'sample2', type: 'Condo. Long', date: '2026-07-21', wk: 'WK 3', general: LC, activation: LA, specific: ['SL Pogo Seriers (L,R: Fwd/ L,R: Lat) x 5 Yards', '~ Dribble Seriers: Ankle/ Shin/ Knee x 10 Yards', '~ Dribble Bleed: Ankle/Shin/Knee x 15 Yards (Build every 5)'],
    blocks: [{ label: 'A1', name: ['**Extensive Tempos -**', 'Skill // Big Skill: 100 Yards EMOM', '', 'Bigs: Big Man Circuit', '1. DB Farmers March x 25y', '2. Sled Push x 25y', '3. Sled Pull x 25y', 'Active Rest: Pushup Pos.', 'Plank x:30s'], sets: '2x 8', dist: '1,600', notes: ['**16s Work + 44s Rest (SH)**', '**20s Work + 40s Rest (JH)**'] }] }),
  newCard({ id: 'sample3', type: 'Max Velocity', date: '2026-07-22', wk: 'WK 3', general: ['^ **7th GRADE Team Camp**', ...G], activation: [...ACT, 'Single Leg Glute Bridge **x 5 ea**'], specific: ['Pogo Seriers (Fwd/Bck/Lat) x 5 Yards', 'A- March **x 10 Yards**', 'A- Skip **x 10 Yards**', '~ Power Skips (Height Focus) **x 20 Yards**'],
    blocks: [
      { label: 'A1', name: ['**Vertical Jump**'], sets: '3x', dist: '' },
      { label: 'B1', name: ['**Chain Spirnts**'], sets: '3x 1', dist: '20' },
      { label: 'B2', name: ['**Skill// BSK: Build 20 + Fly 10**', '**Bigs: B.A.M.**'], sets: '3x 1', dist: '75-100' },
    ] }),
  newCard({ id: 'sample4', type: 'Condo. Repeat', date: '2026-07-23', wk: 'WK 3', general: LC, activation: LA, specific: ['Pogo Series (Fwd/Bck/Lat)  x 5 Yards', '~ Dribble Seriers: Ankle/ Shin/ Knee x 10 Yards', '~ Dribble Bleed: Ankle/Shin/Knee x 15 Yards (Build every 5)'],
    blocks: [{ label: 'A1', name: ['**Intensive Tempos**', 'All Groups: 10x10 RSA'], sets: '2x 10 // 2x 8', dist: '1,440', notes: ['^ **8th Grade Team Camp**'] }] }),
];
export const SAMPLE_CARDS = cleanRunCards({ cards: RAW_SAMPLE }).cards;
