import React, { useMemo, useState } from 'react';
import { useWarehouse } from '../../context/WarehouseContext';
import { formatNum, getInitialSortAsc, sortArrayByKey } from '../../utils/helpers';
import AgeBadge from '../common/AgeBadge';
import MsdsButton from '../common/MsdsButton';
import SortTh from '../common/SortTh';

export default function TabSearch() {
  const { store, t } = useWarehouse();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ key: '', asc: true });
  const [limit, setLimit] = useState(250);

  const handleSort = (key) => {
    setSort((prev) =>
      prev.key === key ? { key, asc: !prev.asc } : { key, asc: getInitialSortAsc(key) }
    );
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = (store.inventory || []).filter(
      (i) =>
        i.ton !== 0 &&
        (!q || (i.ma || '').toLowerCase().includes(q) || (i.ten || '').toLowerCase().includes(q))
    );
    return sort.key ? sortArrayByKey(filtered, sort.key, sort.asc) : filtered;
  }, [store.inventory, query, sort]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="relative mb-4 flex-shrink-0">
        <i className="fa-solid fa-magnifying-glass absolute left-4 top-3.5 text-red-600 text-lg"></i>
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(250);
          }}
          className="w-full pl-12 pr-4 py-3 bg-white border-2 border-red-200 rounded-xl focus:border-red-600 focus:ring-2 focus:ring-red-100 outline-none text-base font-bold text-gray-800 shadow-sm"
          placeholder="Nhập mã vật tư hoặc tên sơn cần tìm kiếm..."
        />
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
              <th className="py-3 text-center">{t('MSDS')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-8 text-gray-400 italic text-center font-bold">
                  Không tìm thấy dữ liệu sơn phù hợp
                </td>
              </tr>
            ) : (
              rows.slice(0, limit).map((i) => (
                <tr
                  key={`${i.ma}|${i.kho}|${i.vt}`}
                  className="hover:bg-red-50 border-b border-gray-200 transition-colors"
                >
                  <td className="font-bold text-gray-900">{i.ma}</td>
                  <td className="text-left font-medium text-gray-700">{i.ten}</td>
                  <td className="text-green-600 font-bold">{formatNum(i.nhap)}</td>
                  <td className="text-red-600 font-bold">{formatNum(i.xuat)}</td>
                  <td className="font-black text-lg text-red-700">{formatNum(i.ton)}</td>
                  <td>{i.kho}</td>
                  <td>
                    <span className="px-3 py-1.5 bg-yellow-100 text-red-800 border border-yellow-300 font-bold rounded shadow-sm uppercase text-xs tracking-wide">
                      {i.vt}
                    </span>
                  </td>
                  <td>
                    <AgeBadge ton={i.ton} ageDays={i.ageDays} ageStatus={i.ageStatus} />
                  </td>
                  <td className="text-center">
                    <MsdsButton ma={i.ma} ten={i.ten} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {rows.length > limit && (
          <div className="p-3 bg-red-50 border-t border-red-100 flex items-center justify-center gap-3 text-xs font-bold text-red-800">
            <span>
              Đang hiển thị {limit} / {formatNum(rows.length)} dòng
            </span>
            <button
              type="button"
              onClick={() => setLimit((v) => v + 300)}
              className="px-3 py-1 bg-white border border-red-300 rounded-lg hover:bg-red-100 transition-colors"
            >
              Xem thêm (+300)
            </button>
            <button
              type="button"
              onClick={() => setLimit(rows.length)}
              className="px-3 py-1 bg-red-700 text-yellow-300 rounded-lg hover:bg-red-800 transition-colors"
            >
              Hiện tất cả
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
