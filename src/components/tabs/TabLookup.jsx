import React, { useMemo, useState } from 'react';
import { useWarehouse } from '../../context/WarehouseContext';
import { getInitialSortAsc, sortArrayByKey } from '../../utils/helpers';
import MsdsButton from '../common/MsdsButton';
import SortTh from '../common/SortTh';

export default function TabLookup() {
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
    const filtered = (store.mvtList || []).filter(
      (i) => !q || (i.ma || '').toLowerCase().includes(q) || (i.ten || '').toLowerCase().includes(q)
    );
    return sort.key ? sortArrayByKey(filtered, sort.key, sort.asc) : filtered;
  }, [store.mvtList, query, sort]);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="relative mb-4 flex-shrink-0">
        <i className="fa-solid fa-search absolute left-4 top-3.5 text-red-600 text-lg"></i>
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(250);
          }}
          className="w-full pl-12 pr-4 py-3 bg-white border-2 border-red-200 rounded-xl focus:border-red-600 focus:ring-2 focus:ring-red-100 outline-none text-base font-bold text-gray-800 shadow-sm"
          placeholder="Nhập mã hoặc tên sơn để tra cứu quy cách & chuyển đổi..."
        />
      </div>

      <div className="bg-white border-2 border-red-100 rounded-xl shadow-sm table-container flex-1 overflow-auto relative">
        <table className="w-full text-sm">
          <thead className="bg-red-700 text-yellow-300 sticky top-0 z-10 shadow select-none">
            <tr>
              <SortTh label={t('Mã VT')} sortKey="ma" currentSort={sort} onSort={handleSort} />
              <SortTh
                label={t('Tên vật tư')}
                sortKey="ten"
                currentSort={sort}
                onSort={handleSort}
                className="py-3 text-left"
              />
              <SortTh
                label={t('ĐVT 1 (Quy cách)')}
                sortKey="dvt1"
                currentSort={sort}
                onSort={handleSort}
              />
              <SortTh
                label={t('Hệ số quy đổi')}
                sortKey="slqd"
                currentSort={sort}
                onSort={handleSort}
              />
              <SortTh
                label={t('ĐVT 2 (Tiêu chuẩn)')}
                sortKey="dvt2"
                currentSort={sort}
                onSort={handleSort}
              />
              <th className="py-3 text-center">{t('MSDS')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-gray-400 italic text-center font-bold">
                  Không tìm thấy danh mục vật tư phù hợp
                </td>
              </tr>
            ) : (
              rows.slice(0, limit).map((i) => (
                <tr key={i.ma} className="hover:bg-red-50 border-b border-gray-200 transition-colors">
                  <td className="font-bold text-gray-900">{i.ma}</td>
                  <td className="text-left font-medium text-gray-700">{i.ten}</td>
                  <td className="font-bold text-red-700">{i.dvt1}</td>
                  <td className="font-black text-base text-gray-800">{i.slqd}</td>
                  <td className="font-bold text-gray-700">{i.dvt2}</td>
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
              Đang hiển thị {limit} / { rows.length } vật tư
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
