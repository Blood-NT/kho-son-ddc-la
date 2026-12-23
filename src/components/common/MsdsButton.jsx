import React from 'react';
import { useWarehouse } from '../../context/WarehouseContext';

export default function MsdsButton({ ma, ten, compact = false }) {
  const { msdsDict, openMsdsModal, t } = useWarehouse();
  const key = (ma || '').toString().trim().toUpperCase();
  const files = (key && msdsDict && msdsDict[key]) || [];

  if (files.length > 0) {
    const hasPartA = files.some((f) => f.part === 'PART A');
    const hasPartB = files.some((f) => f.part === 'PART B');
    const hasPartAB = hasPartA && hasPartB;
    const langs = [...new Set(files.map((f) => f.lang).filter(Boolean))].join('/');
    const tip = hasPartAB
      ? `Xem MSDS (${files.length} file: Part A & Part B${langs ? ` • ${langs}` : ''})`
      : `Xem MSDS (${files.length} file${langs ? ` • ${langs}` : ''})`;

    if (compact) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openMsdsModal(key, ten, 0);
          }}
          title={tip}
          className="bg-sky-500 hover:bg-sky-400 active:scale-95 text-slate-950 font-black px-2 py-0.5 rounded text-[11px] inline-flex items-center gap-1 shadow cursor-pointer flex-shrink-0 transition-all"
        >
          <i className="fa-solid fa-file-shield text-[10px]"></i>
          <span>MSDS ({files.length})</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => openMsdsModal(key, ten, 0)}
        title={tip}
        className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 active:scale-95 text-white font-bold px-2.5 py-1.5 rounded-xl text-xs inline-flex items-center justify-center gap-1.5 shadow-sm border border-blue-700/60 transition-all cursor-pointer whitespace-nowrap"
      >
        <i className="fa-solid fa-file-shield text-yellow-300"></i>
        <span>{t('Xem MSDS')}</span>
        {hasPartAB && (
          <span className="px-1.5 py-0.2 bg-indigo-900/70 text-yellow-200 border border-indigo-400/40 rounded text-[9px] font-black tracking-tight">
            A+B
          </span>
        )}
        {langs && (
          <span className="px-1.5 py-0.2 bg-white/15 text-white rounded text-[9px] font-extrabold">
            {langs}
          </span>
        )}
        {files.length > 1 && !hasPartAB && !langs && (
          <span className="px-1.5 py-0.2 bg-yellow-300 text-red-950 rounded-full text-[10px] font-black">
            {files.length}
          </span>
        )}
      </button>
    );
  }

  if (compact) return null;

  return (
    <button
      type="button"
      onClick={() => openMsdsModal(key, ten, 0)}
      title={`Mã ${key} hiện chưa có file MSDS riêng — Bấm để mở thư mục MSDS công khai`}
      className="bg-gray-100 hover:bg-gray-200 text-gray-400 border border-gray-200 font-semibold px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
    >
      <i className="fa-regular fa-file-lines"></i>
      <span>{t('Chưa có')}</span>
    </button>
  );
}
