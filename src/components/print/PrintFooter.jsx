import React from 'react';

// The one footer every printout ends with (v6.4.19): who it is from, what it is, when it was printed.
export function PrintFooter({ name, right, style }) {
  const printed = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return (
    <div data-testid="print-footer" style={{ display: 'flex', justifyContent: 'space-between', gap: 16, paddingTop: 8, marginTop: 10, borderTop: '1px solid #dfe3ea', fontFamily: "'Manrope', system-ui, sans-serif", fontSize: 10, color: '#566074', ...style }}>
      <span>Shiloh Christian Human Performance · {name} · Printed {printed}</span>
      {right && <span>{right}</span>}
    </div>
  );
}
