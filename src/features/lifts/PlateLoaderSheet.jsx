import React from 'react';
import { Check, Minus, Plus, Users, X } from 'lucide-react';
import { BAR_WEIGHT, PLATE_SIZES, adjustPlate, pctOf1RM, platesForWeight, weightFromPct, weightFromPlates } from './plateMath';

// Visual Barbell Plate Loader modal for Lift Kiosk Mode (Shiloh Athletics theme).
// Syncs total weight (lbs) <-> % 1RM <-> tappable per-side plate counts (45, 25, 10, 5, 2.5)
// and displays a live SVG barbell plus optional Chains/Bands toggles and rack-partner % 1RM.
const PLATE_STYLE = {
  45: { h: 74, w: 14, fill: '#111c33', text: '#ffffff' },
  25: { h: 60, w: 13, fill: '#133b78', text: '#ffffff' },
  10: { h: 48, w: 11, fill: '#d9b866', text: '#111c33' },
  5: { h: 38, w: 10, fill: '#5b6b82', text: '#ffffff' },
  2.5: { h: 30, w: 9, fill: '#94a3b8', text: '#111c33' },
};

function BarbellSvg({ perSide, totalLbs }) {
  const sidePlates = [];
  for (const size of PLATE_SIZES) {
    const count = Math.min(8, parseInt(perSide?.[size], 10) || 0);
    for (let i = 0; i < count; i++) sidePlates.push(size);
  }
  const leftStart = 116;
  const rightStart = 284;
  return (
    <div data-testid="plate-barbell" className="w-full flex flex-col items-center py-2">
      <svg viewBox="0 0 400 100" className="w-full max-w-[440px] h-[96px]" role="img" aria-label={`Barbell loaded to ${totalLbs} lbs`}>
        {/* Bar shaft */}
        <rect x="14" y="47" width="372" height="6" rx="2" fill="#334155" />
        {/* Inner collars */}
        <rect x="116" y="38" width="9" height="24" rx="2" fill="#111c33" />
        <rect x="275" y="38" width="9" height="24" rx="2" fill="#111c33" />
        {/* Left side plates (heaviest closest to collar) */}
        {(() => {
          let x = leftStart - 2;
          return sidePlates.map((size, idx) => {
            const st = PLATE_STYLE[size];
            x -= st.w + 2;
            return (
              <rect
                key={`L-${idx}`}
                x={x}
                y={50 - st.h / 2}
                width={st.w}
                height={st.h}
                rx="2.5"
                fill={st.fill}
                stroke="#ffffff"
                strokeWidth="1"
              />
            );
          });
        })()}
        {/* Right side plates */}
        {(() => {
          let x = rightStart + 2;
          return sidePlates.map((size, idx) => {
            const st = PLATE_STYLE[size];
            const rect = (
              <rect
                key={`R-${idx}`}
                x={x}
                y={50 - st.h / 2}
                width={st.w}
                height={st.h}
                rx="2.5"
                fill={st.fill}
                stroke="#ffffff"
                strokeWidth="1"
              />
            );
            x += st.w + 2;
            return rect;
          });
        })()}
        {/* Center weight badge */}
        <rect x="160" y="33" width="80" height="34" rx="8" fill="#ffffff" stroke="#111c33" strokeWidth="1.5" />
        <text x="200" y="55" textAnchor="middle" fill="#111c33" fontSize="15" fontWeight="700" fontFamily="Oswald, sans-serif">
          {totalLbs} LBS
        </text>
      </svg>
      <div className="text-xs font-semibold text-[var(--sr-neutral-500)]">
        {BAR_WEIGHT} lb bar{sidePlates.length ? ` · per side: ${PLATE_SIZES.filter(p => perSide[p] > 0).map(p => `${perSide[p]}×${p}`).join(' + ')}` : ' · empty bar'}
      </div>
    </div>
  );
}

export default function PlateLoaderSheet({
  open,
  exerciseName,
  initialWeight,
  max1RM,
  initialChains = false,
  initialBands = false,
  rackPartners = [], // [{ id, name, initials, max1RM, isActive }]
  onApply,
  onApplyAll,
  onClose,
}) {
  const [weight, setWeight] = React.useState(() => Math.max(BAR_WEIGHT, Number(initialWeight) || BAR_WEIGHT));
  const [perSide, setPerSide] = React.useState(() => platesForWeight(initialWeight).perSide);
  const [chains, setChains] = React.useState(!!initialChains);
  const [bands, setBands] = React.useState(!!initialBands);

  React.useEffect(() => {
    if (!open) return;
    const w = Math.max(BAR_WEIGHT, Number(initialWeight) || BAR_WEIGHT);
    setWeight(w);
    setPerSide(platesForWeight(w).perSide);
    setChains(!!initialChains);
    setBands(!!initialBands);
  }, [open, initialWeight, initialChains, initialBands]);

  if (!open) return null;

  const pct = pctOf1RM(weight, max1RM);

  const handleWeightInput = (raw) => {
    const clean = raw.replace(/[^0-9.]/g, '');
    const n = parseFloat(clean);
    if (!Number.isFinite(n)) { setWeight(clean); return; }
    setWeight(n);
    setPerSide(platesForWeight(n).perSide);
  };

  const handlePctInput = (raw) => {
    const clean = raw.replace(/[^0-9]/g, '');
    const p = parseInt(clean, 10);
    if (!Number.isFinite(p) || !max1RM) return;
    const w = weightFromPct(p, max1RM);
    setWeight(w);
    setPerSide(platesForWeight(w).perSide);
  };

  const handlePlateDelta = (size, delta) => {
    const next = adjustPlate(perSide, size, delta);
    setPerSide(next);
    setWeight(weightFromPlates(next));
  };

  const finalWeight = Math.max(BAR_WEIGHT, Number(weight) || BAR_WEIGHT);

  return (
    <div
      data-testid="plate-loader-modal"
      className="safe-pop shiloh-rack fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      style={{ background: 'oklch(0.19 0.03 258 / 0.55)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[600px] max-h-[92vh] overflow-y-auto bg-white rounded-xl border border-[var(--sr-neutral-200)] shadow-[var(--sr-shadow-md)] p-4 sm:p-5 flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Row: Done / Exercise Name / All */}
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--sr-neutral-200)]">
          <button
            type="button"
            data-testid="plate-done"
            onClick={() => onApply({ weight: finalWeight, chains, bands })}
            className="sr-btn sr-btn-primary min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold"
          >
            <Check size={16} /> Done
          </button>

          <div className="sr-display text-xl font-bold uppercase text-[var(--sr-navy-900)] truncate text-center px-2">
            {exerciseName || 'Barbell Loader'}
          </div>

          <div className="flex items-center gap-1.5">
            {onApplyAll && rackPartners.length > 1 && (
              <button
                type="button"
                data-testid="plate-apply-all"
                onClick={() => onApplyAll({ weight: finalWeight, chains, bands })}
                className="sr-btn sr-btn-outline min-h-[44px] px-3 text-xs uppercase tracking-wider font-bold"
                title="Apply this bar weight to everyone on the rack"
              >
                <Users size={15} /> All
              </button>
            )}
            <button
              type="button"
              aria-label="Close plate loader"
              onClick={onClose}
              className="sr-btn sr-btn-subtle w-11 h-11 shrink-0"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Rack Partners live % 1RM strip */}
        {rackPartners.length > 0 && (
          <div className="flex items-center justify-center gap-4 flex-wrap">
            {rackPartners.map(p => {
              const pPct = pctOf1RM(finalWeight, p.max1RM);
              return (
                <div key={p.id} className="flex flex-col items-center gap-0.5">
                  <div
                    style={{ borderRadius: '9999px' }}
                    className={`w-10 h-10 sr-display text-sm font-bold flex items-center justify-center ${
                      p.isActive
                        ? 'bg-[var(--sr-navy-900)] text-white ring-2 ring-[var(--sr-gold-500)] ring-offset-1'
                        : 'bg-[var(--sr-navy-100)] text-[var(--sr-navy-900)]'
                    }`}
                  >
                    {p.initials}
                  </div>
                  <span className="text-[11px] font-bold text-[var(--sr-navy-900)]">{p.name.split(' ')[0]}</span>
                  <span data-testid="plate-partner-pct" className="text-[11px] font-semibold text-[var(--sr-gold-900)]">
                    {pPct > 0 ? `${pPct}%` : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Weight (lbs) <-> % 1RM synced inputs */}
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-[var(--sr-neutral-50)] border border-[var(--sr-neutral-200)] flex flex-col items-center gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">Total Weight</span>
            <div className="flex items-baseline gap-1.5">
              <input
                data-testid="plate-weight-input"
                type="text"
                inputMode="decimal"
                aria-label="Total barbell weight"
                value={weight}
                onChange={e => handleWeightInput(e.target.value)}
                className="sr-input sr-display w-24 h-11 text-2xl font-bold text-center"
              />
              <span className="text-sm font-bold text-[var(--sr-neutral-700)] uppercase">lbs</span>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[var(--sr-neutral-50)] border border-[var(--sr-neutral-200)] flex flex-col items-center gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--sr-neutral-500)]">
              {max1RM ? `% of 1RM (${max1RM})` : '% of 1RM'}
            </span>
            <div className="flex items-baseline gap-1.5">
              <input
                data-testid="plate-pct-input"
                type="text"
                inputMode="numeric"
                aria-label="Percent of 1RM"
                disabled={!max1RM}
                value={max1RM ? (pct || '') : ''}
                placeholder={max1RM ? '75' : '—'}
                onChange={e => handlePctInput(e.target.value)}
                className="sr-input sr-display w-20 h-11 text-2xl font-bold text-center disabled:opacity-50"
              />
              <span className="text-sm font-bold text-[var(--sr-neutral-700)]">%</span>
            </div>
          </div>
        </div>

        {/* Visual Barbell SVG */}
        <BarbellSvg perSide={perSide} totalLbs={finalWeight} />

        {/* Chains & Bands toggles */}
        <div className="flex items-center justify-center gap-6 py-1">
          <button
            type="button"
            data-testid="plate-chains"
            role="switch"
            aria-checked={chains}
            onClick={() => setChains(v => !v)}
            className={`sr-btn min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold ${
              chains ? 'bg-[var(--sr-navy-900)] text-white border border-[var(--sr-navy-900)]' : 'sr-btn-outline'
            }`}
          >
            Chains {chains ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            data-testid="plate-bands"
            role="switch"
            aria-checked={bands}
            onClick={() => setBands(v => !v)}
            className={`sr-btn min-h-[44px] px-4 text-xs uppercase tracking-wider font-bold ${
              bands ? 'bg-[var(--sr-navy-900)] text-white border border-[var(--sr-navy-900)]' : 'sr-btn-outline'
            }`}
          >
            Bands {bands ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Tappable Plate Buttons (per side) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {PLATE_SIZES.map(size => {
            const count = perSide[size] || 0;
            return (
              <div
                key={size}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--sr-neutral-50)] border border-[var(--sr-neutral-200)]"
              >
                <button
                  type="button"
                  data-testid={`plate-minus-${size}`}
                  aria-label={`Remove ${size} lb plates`}
                  disabled={count <= 0}
                  onClick={() => handlePlateDelta(size, -1)}
                  className="sr-btn sr-btn-primary w-11 h-11 shrink-0"
                  style={{ borderRadius: '9999px' }}
                >
                  <Minus size={18} />
                </button>

                <div className="flex flex-col items-center">
                  <div
                    style={{ borderRadius: '9999px', background: PLATE_STYLE[size].fill, color: PLATE_STYLE[size].text }}
                    className="w-12 h-12 sr-display text-lg font-bold flex items-center justify-center border-2 border-white shadow-[var(--sr-shadow-xs)]"
                  >
                    {size}
                  </div>
                  <span className="text-[11px] font-bold text-[var(--sr-neutral-700)] mt-0.5">
                    {count} / side
                  </span>
                </div>

                <button
                  type="button"
                  data-testid={`plate-plus-${size}`}
                  aria-label={`Add ${size} lb plates`}
                  onClick={() => handlePlateDelta(size, 1)}
                  className="sr-btn sr-btn-primary w-11 h-11 shrink-0"
                  style={{ borderRadius: '9999px' }}
                >
                  <Plus size={18} />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
