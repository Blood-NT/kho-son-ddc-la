import React from 'react';

export default function AgeBadge({ ton, ageDays, ageStatus }) {
  if (ton <= 0) return null;
  const cls =
    ageStatus === 'warning'
      ? 'bg-red-100 text-red-800 border border-red-300'
      : ageStatus === 'medium'
      ? 'bg-amber-100 text-amber-900 border border-amber-300'
      : 'bg-emerald-100 text-emerald-800 border border-emerald-300';

  return (
    <span className={`px-2 py-0.5 rounded text-xs font-bold inline-flex items-center gap-1 ${cls}`}>
      <i className="fa-solid fa-clock-rotate-left text-[10px]"></i> ⏳ {ageDays || 0}d
    </span>
  );
}
