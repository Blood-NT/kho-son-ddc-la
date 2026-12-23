import React, { useMemo, useState } from 'react';
import { useWarehouse } from '../../context/WarehouseContext';
import { MSDS_DRIVE_FOLDER_URL } from '../../services/dataService';
import { formatNum } from '../../utils/helpers';

export default function TabMsds() {
  const { store, msdsDict, msdsFolderUrl, openMsdsModal } = useWarehouse();
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'in_stock' | 'two_part' | 'vi' | 'en'

  // Tổng hợp tồn kho theo từng Mã VT
  const stockByMa = useMemo(() => {
    const map = {};
    (store.inventory || []).forEach((i) => {
      if (i.ton > 0) {
        const k = (i.ma || '').trim().toUpperCase();
        map[k] = Math.round(((map[k] || 0) + i.ton) * 1000) / 1000;
      }
    });
    return map;
  }, [store.inventory]);

  const { catalogList, stats } = useMemo(() => {
    const dict = msdsDict || {};
    const keys = Object.keys(dict).sort();
    let totalFiles = 0;
    let twoPartCount = 0;
    let bilingualCount = 0;

    const list = keys.map((ma) => {
      const files = dict[ma] || [];
      totalFiles += files.length;
      const mvt = store.mvtDict?.[ma] || null;
      const fallbackInv = (store.inventory || []).find((x) => (x.ma || '').toUpperCase() === ma);
      const ten = mvt?.ten || fallbackInv?.ten || '';
      const quycach = mvt?.quycach || '';
      const dvt = mvt?.dvt2 || fallbackInv?.dvt || '';
      const ton = stockByMa[ma] || 0;

      const hasPartA = files.some((f) => f.part === 'PART A');
      const hasPartB = files.some((f) => f.part === 'PART B');
      const isTwoPart = hasPartA && hasPartB;
      const hasVi = files.some((f) => f.lang === 'VI');
      const hasEn = files.some((f) => f.lang === 'EN');

      if (isTwoPart) twoPartCount++;
      if (hasVi && hasEn) bilingualCount++;

      return {
        ma,
        ten,
        quycach,
        dvt,
        ton,
        files,
        isTwoPart,
        hasVi,
        hasEn,
      };
    });

    return {
      catalogList: list,
      stats: {
        totalItems: keys.length,
        totalFiles,
        twoPartCount,
        bilingualCount,
      },
    };
  }, [msdsDict, store.mvtDict, store.inventory, stockByMa]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogList.filter((item) => {
      if (q && !item.ma.toLowerCase().includes(q) && !(item.ten || '').toLowerCase().includes(q)) {
        return false;
      }
      if (filterMode === 'in_stock' && item.ton <= 0) return false;
      if (filterMode === 'two_part' && !item.isTwoPart) return false;
      if (filterMode === 'vi' && !item.hasVi) return false;
      if (filterMode === 'en' && !item.hasEn) return false;
      return true;
    });
  }, [catalogList, query, filterMode]);

  const folderHref = msdsFolderUrl || MSDS_DRIVE_FOLDER_URL;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Thẻ KPI Thư viện MSDS Công khai */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5 flex-shrink-0">
        <div className="bg-blue-50 border-2 border-blue-200 p-3 rounded-xl flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[10px] font-black uppercase text-blue-700 block">
              Mã sơn có MSDS
            </span>
            <span className="text-xl font-black text-blue-950">{formatNum(stats.totalItems)} mã</span>
          </div>
          <i className="fa-solid fa-file-shield text-2xl text-blue-500"></i>
        </div>

        <div className="bg-red-50 border-2 border-red-200 p-3 rounded-xl flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[10px] font-black uppercase text-red-700 block">
              Tổng tài liệu PDF
            </span>
            <span className="text-xl font-black text-red-900">{formatNum(stats.totalFiles)} file</span>
          </div>
          <i className="fa-solid fa-file-pdf text-2xl text-red-500"></i>
        </div>

        <div className="bg-indigo-50 border-2 border-indigo-200 p-3 rounded-xl flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[10px] font-black uppercase text-indigo-700 block">
              Sơn 2 Thành phần (A + B)
            </span>
            <span className="text-xl font-black text-indigo-950">{formatNum(stats.twoPartCount)} bộ</span>
          </div>
          <i className="fa-solid fa-flask-vial text-2xl text-indigo-500"></i>
        </div>

        <div className="bg-emerald-50 border-2 border-emerald-200 p-3 rounded-xl flex items-center justify-between shadow-2xs">
          <div>
            <span className="text-[10px] font-black uppercase text-emerald-700 block">
              Song ngữ Việt - Anh
            </span>
            <span className="text-xl font-black text-emerald-950">{formatNum(stats.bilingualCount)} mã</span>
          </div>
          <i className="fa-solid fa-language text-2xl text-emerald-500"></i>
        </div>
      </div>

      {/* Thanh tìm kiếm & Bộ lọc nhanh */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-2.5 mb-3.5 flex-shrink-0">
        <div className="relative flex-1">
          <i className="fa-solid fa-magnifying-glass absolute left-3.5 top-3 text-red-600"></i>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập mã vật tư hoặc tên sơn để xem nhanh MSDS (Part A/B, Tiếng Việt/Anh)..."
            className="w-full pl-10 pr-4 py-2.5 bg-white border-2 border-red-200 rounded-xl focus:border-red-600 outline-none text-sm font-bold text-gray-800 shadow-2xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: 'Tất cả' },
            { id: 'in_stock', label: 'Đang có tồn' },
            { id: 'two_part', label: 'Part A + B' },
            { id: 'vi', label: '🇻🇳 Tiếng Việt' },
            { id: 'en', label: '🇬🇧 Tiếng Anh' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`px-3 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border ${
                filterMode === f.id
                  ? 'bg-red-700 text-yellow-300 border-red-800 shadow-xs'
                  : 'bg-white text-gray-700 border-red-200 hover:bg-red-50'
              }`}
            >
              {f.label}
            </button>
          ))}

          <a
            href={folderHref}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-2 rounded-xl text-xs font-black bg-slate-800 hover:bg-slate-900 text-yellow-300 border border-slate-900 inline-flex items-center gap-1.5 shadow-xs transition-colors"
            title="Mở thư mục Google Drive MSDS công khai"
          >
            <i className="fa-brands fa-google-drive"></i>
            <span className="hidden sm:inline">Drive MSDS</span>
          </a>
        </div>
      </div>

      {/* Bảng Thư viện MSDS — Click trực tiếp vào từng chip Part A/B - VI/EN để mở ngay */}
      <div className="bg-white border-2 border-red-100 rounded-xl shadow-sm table-container flex-1 overflow-auto relative">
        <table className="w-full text-sm">
          <thead className="bg-red-700 text-yellow-300 sticky top-0 z-10 shadow select-none">
            <tr>
              <th className="py-3 px-3 text-center">Mã VT</th>
              <th className="py-3 px-3 text-left">Tên sơn / Vật tư</th>
              <th className="py-3 px-3 text-center hidden md:table-cell">Quy cách</th>
              <th className="py-3 px-3 text-center hidden sm:table-cell">Tồn hiện tại</th>
              <th className="py-3 px-3 text-left">Tài liệu MSDS (Bấm chọn để xem ngay)</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-10 text-gray-400 italic text-center font-bold">
                  {stats.totalItems === 0
                    ? 'Đang đồng bộ danh mục MSDS công khai từ Google Drive...'
                    : 'Không tìm thấy tài liệu MSDS phù hợp với bộ lọc'}
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => (
                <tr
                  key={row.ma}
                  className="hover:bg-red-50/70 border-b border-gray-200 transition-colors"
                >
                  <td className="font-black text-gray-900 text-center whitespace-nowrap px-3">
                    {row.ma}
                  </td>
                  <td className="text-left font-semibold text-gray-800 px-3">
                    <div>{row.ten || <span className="text-gray-400 italic">Mã ngoài danh mục MVT</span>}</div>
                  </td>
                  <td className="text-center text-xs font-bold text-gray-600 hidden md:table-cell whitespace-nowrap px-3">
                    {row.quycach || '-'}
                  </td>
                  <td className="text-center hidden sm:table-cell whitespace-nowrap px-3">
                    {row.ton > 0 ? (
                      <span className="px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg font-black text-xs">
                        {formatNum(row.ton)} {row.dvt}
                      </span>
                    ) : (
                      <span className="text-xs text-gray-400 font-semibold">0</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {row.files.map((f, idx) => {
                        const pShort =
                          f.part === 'PART A'
                            ? 'Part A'
                            : f.part === 'PART B'
                            ? 'Part B'
                            : f.part === 'PART C'
                            ? 'Part C'
                            : '';
                        const lShort = f.lang === 'VI' ? '🇻🇳 VI' : f.lang === 'EN' ? '🇬🇧 EN' : '';
                        const chipCls =
                          f.part === 'PART A'
                            ? 'bg-indigo-50 hover:bg-indigo-600 text-indigo-800 hover:text-white border-indigo-300'
                            : f.part === 'PART B'
                            ? 'bg-amber-50 hover:bg-amber-500 text-amber-950 hover:text-slate-950 border-amber-300'
                            : 'bg-blue-50 hover:bg-blue-600 text-blue-800 hover:text-white border-blue-300';

                        return (
                          <button
                            key={`${f.id || f.name}_${idx}`}
                            type="button"
                            onClick={() => openMsdsModal(row.ma, row.ten, idx)}
                            title={`Xem ngay: ${f.name}`}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-extrabold inline-flex items-center gap-1 transition-all cursor-pointer shadow-2xs active:scale-95 ${chipCls}`}
                          >
                            <i className="fa-solid fa-file-pdf text-red-600 group-hover:text-current text-[11px]"></i>
                            {pShort && <span>{pShort}</span>}
                            {pShort && lShort && <span className="opacity-50">•</span>}
                            {lShort && <span>{lShort}</span>}
                            {!pShort && !lShort && <span>Xem PDF</span>}
                          </button>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
