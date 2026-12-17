import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { useWarehouse } from '../../context/WarehouseContext';
import { formatNum, getInitialSortAsc, getTodayISO, sortArrayByKey } from '../../utils/helpers';
import AgeBadge from '../common/AgeBadge';
import SortTh from '../common/SortTh';

export default function TabOverview() {
  const { store, t, showToast } = useWarehouse();
  const [khoTab, setKhoTab] = useState('lanh');
  const [sort, setSort] = useState({ key: '', asc: true });

  const handleSort = (key) => {
    setSort((prev) =>
      prev.key === key ? { key, asc: !prev.asc } : { key, asc: getInitialSortAsc(key) }
    );
  };

  const agingStats = useMemo(() => {
    let safe = 0;
    let medium = 0;
    let warning = 0;
    (store.inventory || []).forEach((i) => {
      if (i.ton > 0) {
        if (i.ageStatus === 'warning') warning += i.ton;
        else if (i.ageStatus === 'medium') medium += i.ton;
        else safe += i.ton;
      }
    });
    return { safe, medium, warning };
  }, [store.inventory]);

  const rows = useMemo(() => {
    const isLanh = khoTab === 'lanh';
    const filtered = (store.inventory || []).filter((i) => {
      if (i.ton === 0) return false;
      const k = (i.kho || '').toLowerCase().trim();
      const vt = (i.vt || '').toLowerCase().trim();
      if (isLanh) {
        return (
          k.includes('lạnh') ||
          k.includes('lanh') ||
          vt.includes('lạnh') ||
          vt.includes('lanh') ||
          k === '' ||
          k === 'chưa rõ' ||
          (!k.includes('x6') && !vt.includes('x6'))
        );
      }
      return k.includes('x6') || vt.includes('x6');
    });
    return sort.key ? sortArrayByKey(filtered, sort.key, sort.asc) : filtered;
  }, [store.inventory, khoTab, sort]);

  const handleExportExcel = () => {
    const excelData = rows.map((i, idx) => ({
      STT: idx + 1,
      'Mã VT': i.ma,
      'Tên sơn': i.ten,
      Nhập: i.nhap,
      Xuất: i.xuat,
      Tồn: i.ton,
      Kho: i.kho,
      'Vị trí': i.vt,
      'Tuổi tồn (ngày)': i.ageDays || 0,
    }));
    const ws = XLSX.utils.json_to_sheet(excelData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'TongQuanKho');
    XLSX.writeFile(wb, `Tong-Quan-Kho-${khoTab.toUpperCase()}_${getTodayISO()}.xlsx`);
    showToast('Đã xuất Excel Tổng quan kho!', 'success');
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Thống kê tuổi tồn kho */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4 flex-shrink-0">
        <div className="bg-emerald-50 border-2 border-emerald-200 p-3 rounded-xl flex items-center justify-between shadow-sm">
          <div>
            <span className="text-[10px] font-black uppercase text-emerald-700 block">
              🟢 Mới nhập (&lt; 60 ngày)
            </span>
            <span className="text-xl font-black text-emerald-900">{formatNum(agingStats.safe)} Lít</span>
          </div>
          <i className="fa-solid fa-shield-halved text-2xl text-emerald-400"></i>
        </div>

        <div className="bg-amber-50 border-2 border-amber-200 p-3 rounded-xl flex items-center justify-between shadow-sm">
          <div>
            <span className="text-[10px] font-black uppercase text-amber-800 block">
              🟡 Tồn trung hạn (60 - 180 ngày)
            </span>
            <span className="text-xl font-black text-amber-900">{formatNum(agingStats.medium)} Lít</span>
          </div>
          <i className="fa-solid fa-hourglass-half text-2xl text-amber-400"></i>
        </div>

        <div className="bg-red-50 border-2 border-red-200 p-3 rounded-xl flex items-center justify-between shadow-sm">
          <div>
            <span className="text-[10px] font-black uppercase text-red-700 block">
              🔴 Tồn lâu ngày (&gt; 180 ngày)
            </span>
            <span className="text-xl font-black text-red-900">{formatNum(agingStats.warning)} Lít</span>
          </div>
          <i className="fa-solid fa-triangle-exclamation text-2xl text-red-400 animate-pulse"></i>
        </div>
      </div>

      {/* Nút chọn kho & Xuất Excel */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 gap-4 flex-shrink-0">
        <div className="flex gap-2 w-full md:w-auto">
          <button
            type="button"
            onClick={() => setKhoTab('lanh')}
            className={`px-6 py-2 font-bold rounded-lg transition-colors flex-1 md:flex-none uppercase ${
              khoTab === 'lanh'
                ? 'bg-red-700 text-yellow-300 shadow border border-red-800'
                : 'bg-white border-2 border-red-200 text-red-700 hover:bg-red-50'
            }`}
          >
            KHO LẠNH
          </button>
          <button
            type="button"
            onClick={() => setKhoTab('x6')}
            className={`px-6 py-2 font-bold rounded-lg transition-colors flex-1 md:flex-none uppercase ${
              khoTab === 'x6'
                ? 'bg-red-700 text-yellow-300 shadow border border-red-800'
                : 'bg-white border-2 border-red-200 text-red-700 hover:bg-red-50'
            }`}
          >
            KHO X6
          </button>
        </div>

        <button
          type="button"
          onClick={handleExportExcel}
          className="bg-red-600 text-yellow-300 px-8 py-2 rounded-lg font-black uppercase shadow hover:bg-red-700 transition-colors w-full md:w-auto border border-red-800"
        >
          <i className="fa-solid fa-file-excel mr-2 text-xl"></i>
          <span>{t('Xuất Excel')}</span>
        </button>
      </div>

      <div className="bg-white border-2 border-red-100 rounded-xl shadow-sm table-container flex-1 overflow-auto relative">
        <table className="w-full text-sm">
          <thead className="bg-red-700 text-yellow-300 sticky top-0 z-10 shadow select-none">
            <tr>
              <SortTh label={t('Mã VT')} sortKey="ma" currentSort={sort} onSort={handleSort} />
              <SortTh
                label={t('Tên sơn')}
                sortKey="ten"
                currentSort={sort}
                onSort={handleSort}
                className="py-3 text-left"
              />
              <SortTh label={t('Nhập')} sortKey="nhap" currentSort={sort} onSort={handleSort} />
              <SortTh label={t('Xuất')} sortKey="xuat" currentSort={sort} onSort={handleSort} />
              <SortTh
                label={t('Tồn')}
                sortKey="ton"
                currentSort={sort}
                onSort={handleSort}
                className="bg-red-800 text-white py-3 font-black"
              />
              <SortTh label={t('Kho')} sortKey="kho" currentSort={sort} onSort={handleSort} />
              <SortTh label={t('Vị trí')} sortKey="vt" currentSort={sort} onSort={handleSort} />
              <SortTh label={t('Tuổi tồn')} sortKey="ageDays" currentSort={sort} onSort={handleSort} />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-gray-400 italic text-center font-bold">
                  Không có hàng tồn trong {khoTab === 'lanh' ? 'Kho Lạnh' : 'Kho X6'}
                </td>
              </tr>
            ) : (
              rows.map((i) => (
                <tr key={`${i.ma}|${i.kho}|${i.vt}`} className="hover:bg-red-50 border-b transition-colors">
                  <td className="font-bold">{i.ma}</td>
                  <td className="text-left font-medium text-gray-800">{i.ten}</td>
                  <td className="text-green-600 font-bold">{formatNum(i.nhap)}</td>
                  <td className="text-red-600 font-bold">{formatNum(i.xuat)}</td>
                  <td className="font-black text-lg text-red-700">{formatNum(i.ton)}</td>
                  <td>{i.kho}</td>
                  <td>
                    <span className="px-2 py-1 bg-yellow-100 text-red-800 border border-yellow-300 font-bold rounded text-xs tracking-wide uppercase">
                      {i.vt}
                    </span>
                  </td>
                  <td>
                    <AgeBadge ton={i.ton} ageDays={i.ageDays} ageStatus={i.ageStatus} />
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
