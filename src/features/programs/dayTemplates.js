// Day templates (v5.21.0, docs/HANDOFF.md §179): a saved day any coach can drop into a
// week. Kept for every device in shared_settings under `day_templates` (no new table).
// A template is a copy: changing the day afterwards never changes the template.
import { newDay } from './programData';

const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `t_${Date.now()}_${Math.random().toString(36).slice(2)}`);
const lines = (a) => (Array.isArray(a) ? a.map(x => String(x ?? '').slice(0, 200)).filter(Boolean).slice(0, 40) : []);
const str = (v, n) => String(v ?? '').slice(0, n);

function cleanBlock(b) {
  return {
    id: uid(), code: str(b?.code || '1a', 6), name: str(b?.name, 80), note: str(b?.note, 300), maxKey: str(b?.maxKey, 8), rx: str(b?.rx, 120),
    sets: (Array.isArray(b?.sets) ? b.sets : []).slice(0, 20).map(s => ({ reps: str(s?.reps, 12), pct: str(s?.pct, 8), lb: str(s?.lb, 8), tempo: str(s?.tempo, 12) })),
    velocity: str(b?.velocity, 20),
  };
}
export function cleanTemplateDay(d) {
  return { focus: str(d?.focus, 80), warmTitle: str(d?.warmTitle, 80), warm: lines(d?.warm), finTitle: str(d?.finTitle, 80), fin: lines(d?.fin), blocks: (Array.isArray(d?.blocks) ? d.blocks : []).slice(0, 30).map(cleanBlock) };
}
export const EMPTY_TEMPLATES = { items: [] };
// { items: [{ id, name, edited, archived?, day }] }, at most 200 templates.
export function cleanDayTemplates(v) {
  if (!v || !Array.isArray(v.items)) return null;
  const items = [];
  const seen = new Set();
  for (const it of v.items) {
    const name = str(it?.name, 80).trim();
    const id = str(it?.id, 60) || uid();
    if (!name || seen.has(id)) continue;
    seen.add(id);
    items.push({ id, name, edited: str(it?.edited, 10), ...(it?.archived ? { archived: true } : {}), day: cleanTemplateDay(it?.day) });
    if (items.length >= 200) break;
  }
  return { items };
}
// A fresh day (new ids, no date) from a template.
export const dayFromTemplate = (t, date = '') => ({ ...newDay(date, t.day.focus), warmTitle: t.day.warmTitle || 'Warm-Up (2 Rounds)', warm: [...t.day.warm], finTitle: t.day.finTitle || 'Core', fin: [...t.day.fin], blocks: t.day.blocks.length ? t.day.blocks.map(cleanBlock) : newDay().blocks });
export const templateSummary = (t) => {
  const n = t.day.blocks.length;
  const groups = new Set(t.day.blocks.map(b => String(b.code).replace(/\D/g, ''))).size;
  return { blocks: `${groups} block${groups === 1 ? '' : 's'} · ${n} exercise${n === 1 ? '' : 's'}`, what: t.day.blocks.slice(0, 3).map(b => b.name).filter(Boolean).join(', ') || t.day.focus || 'Empty day' };
};
export const makeTemplate = (name, day, today) => ({ id: uid(), name: str(name, 80).trim(), edited: today, day: cleanTemplateDay(day) });
