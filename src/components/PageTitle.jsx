import React from 'react';

// The top of every screen (v6.5.0): group or date, title, one supporting line, always in the
// same place and size. Put it first inside a `.page-head` (styles.css), actions second.
export function PageTitle({ eyebrow, sub, children, ...h1 }) {
  return (
    <div className="page-title">
      {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
      <h1 {...h1}>{children}</h1>
      {sub && <div className="page-sub">{sub}</div>}
    </div>
  );
}
