import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useWarehouse } from '../../context/WarehouseContext';
import { formatNum, getInitialSortAsc, sortArrayByKey } from '../../utils/helpers';
import AgeBadge from '../common/AgeBadge';
import MsdsButton from '../common/MsdsButton';
import SortTh from '../common/SortTh';

const Warehouse3DView = lazy(() => import('../three/Warehouse3DView'));

export default function TabLayout() {
  const { store } = useWarehouse();
  const [layoutKho, setLayoutKho] = useState('lanh');
  const [viewDimension, setViewDimension] = useState('2d'); // '2d' (mặc định giữ nguyên) | '3d' (tùy chọn mô hình 3D)
  const [sort, setSort] = useState({ key: '', asc: true });

  // Tooltip state
  const [activeVt, setActiveVt] = useState(null);
  const [pinned, setPinned] = useState(false);
  const [tooltipPos, setTooltipPos] = useState({ left: 0, top: 0 });
  const hideTimerRef = useRef(null);
  const tooltipRef = useRef(null);

  const matchWarehouse = (khoStr) => {
    const k = (khoStr || '').toLowerCase();
    return layoutKho === 'lanh' ? k.includes('lạnh') || k.includes('lanh') : k.includes('x6');
  };

  const itemsByVt = useMemo(() => {
    const map = {};
    (store.inventory || []).forEach((i) => {
      if (matchWarehouse(i.kho) && i.ton > 0) {
        const vtKey = (i.vt || '').toUpperCase();
        if (!map[vtKey]) map[vtKey] = [];
        map[vtKey].push(i);
      }
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.inventory, layoutKho]);

  const layoutRows = useMemo(() => {
    const filtered = (store.inventory || []).filter(
      (i) => matchWarehouse(i.kho) && i.ton > 0
    );
    return sort.key ? sortArrayByKey(filtered, sort.key, sort.asc) : filtered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.inventory, layoutKho, sort]);

  const handleSort = (key) => {
    setSort((prev) =>
      prev.key === key ? { key, asc: !prev.asc } : { key, asc: getInitialSortAsc(key) }
    );
  };

  useEffect(() => {
    setActiveVt(null);
    setPinned(false);
  }, [layoutKho, viewDimension]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (!e.target.closest('#customTooltip') && !e.target.closest('.box-vt')) {
        setActiveVt(null);
        setPinned(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const calcPos = (e) => {
    if (window.innerWidth < 768) return;
    let leftPos = e.clientX;
    let topPos = e.clientY + 15;
    const tWidth = tooltipRef.current?.offsetWidth || 320;
    const tHeight = tooltipRef.current?.offsetHeight || 160;

    if (leftPos + tWidth > window.innerWidth) leftPos = window.innerWidth - tWidth - 15;
    if (leftPos < 10) leftPos = 15;
    if (topPos + tHeight > window.innerHeight) topPos = Math.max(15, e.clientY - tHeight - 15);

    setTooltipPos({ left: leftPos, top: topPos });
  };

  const renderVtBox = (vt, extraCls = '') => {
    const hasStock = Boolean(itemsByVt[vt] && itemsByVt[vt].length > 0);
    return (
      <div
        key={vt}
        data-vt={vt}
        className={`box-vt ${hasStock ? 'has-stock' : ''} ${extraCls}`}
        onMouseEnter={(e) => {
          if (window.innerWidth < 768) return;
          if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
          if (pinned) return;
          setActiveVt(vt);
          calcPos(e);
        }}
        onMouseMove={(e) => {
          if (window.innerWidth < 768 || pinned) return;
          calcPos(e);
        }}
        onMouseLeave={() => {
          if (window.innerWidth < 768 || pinned) return;
          hideTimerRef.current = setTimeout(() => {
            setActiveVt(null);
          }, 220);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
          setPinned(true);
          setActiveVt(vt);
          calcPos(e);
        }}
      >
        {vt}
      </div>
    );
  };

  const activeItems = activeVt ? itemsByVt[activeVt.toUpperCase()] || [] : [];

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-4 gap-3 flex-shrink-0">
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="flex gap-2 flex-1 sm:flex-none">
            <button
              type="button"
              onClick={() => setLayoutKho('x6')}
              className={`px-4 md:px-6 py-2 font-bold rounded-lg uppercase text-xs md:text-sm flex-1 sm:flex-none transition-colors ${
                layoutKho === 'x6'
                  ? 'bg-red-700 text-yellow-300 shadow-sm border border-red-800'
                  : 'bg-white border-2 border-red-200 text-red-700 hover:bg-red-50'
              }`}
            >
              LAYOUT KHO X6
            </button>
            <button
              type="button"
              onClick={() => setLayoutKho('lanh')}
              className={`px-4 md:px-6 py-2 font-bold rounded-lg uppercase text-xs md:text-sm flex-1 sm:flex-none transition-colors ${
                layoutKho === 'lanh'
                  ? 'bg-red-700 text-yellow-300 shadow-sm border border-red-800'
                  : 'bg-white border-2 border-red-200 text-red-700 hover:bg-red-50'
              }`}
            >
              LAYOUT KHO LẠNH
            </button>
          </div>

          {/* Tùy chọn chuyển đổi Sơ đồ 2D (mặc định) và Mô hình 3D thực tế */}
          <div className="inline-flex bg-red-50 p-1 rounded-xl border-2 border-red-200 shadow-2xs">
            <button
              type="button"
              onClick={() => setViewDimension('2d')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all cursor-pointer ${
                viewDimension === '2d'
                  ? 'bg-red-700 text-yellow-300 shadow-xs'
                  : 'text-red-800 hover:bg-red-100'
              }`}
            >
              <i className="fa-solid fa-table-cells-large"></i>
              <span>Sơ đồ 2D</span>
            </button>
            <button
              type="button"
              onClick={() => setViewDimension('3d')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black uppercase flex items-center gap-1.5 transition-all cursor-pointer ${
                viewDimension === '3d'
                  ? 'bg-slate-900 text-yellow-300 shadow-xs'
                  : 'text-red-800 hover:bg-red-100'
              }`}
            >
              <i className="fa-solid fa-cubes"></i>
              <span>Mô hình 3D</span>
            </button>
          </div>
        </div>

        <div className="text-xs font-bold text-red-800 bg-yellow-50 px-3 md:px-4 py-2 rounded-lg shadow-sm border border-yellow-200 w-full lg:w-auto text-center flex items-center justify-center gap-1.5">
          <i className="fa-solid fa-hand-pointer text-red-600 animate-pulse text-xs"></i>
          <span>
            {viewDimension === '2d'
              ? 'Chạm vào ô để xem tồn kho • Vuốt ngang để xem trọn vẹn sơ đồ'
              : 'Kéo chuột để xoay 3D • Thùng sơn hiển thị theo ĐVT quy đổi (Bộ, Phuy, Thùng...)'}
          </span>
        </div>
      </div>

      {/* Khu vực vẽ sơ đồ: Giữ nguyên 100% 2D khi ở chế độ 2D, hiển thị mô hình STL + thùng sơn thực tế khi chọn 3D */}
      {viewDimension === '3d' ? (
        <Suspense
          fallback={
            <div className="bg-slate-900 h-[480px] md:h-[560px] rounded-xl border-2 border-red-200 mb-4 flex flex-col items-center justify-center text-yellow-300 font-black text-sm flex-shrink-0">
              <div className="animate-spin rounded-full h-12 w-12 border-t-4 border-b-4 border-yellow-400 mb-3"></div>
              ĐANG KHỞI TẠO KHÔNG GIAN 3D...
            </div>
          }
        >
          <Warehouse3DView
            layoutKho={layoutKho}
            itemsByVt={itemsByVt}
            mvtDict={store.mvtDict}
          />
        </Suspense>
      ) : (
        <div className="bg-white p-4 md:p-8 border-2 border-red-100 rounded-xl shadow-sm flex-shrink-0 overflow-auto mb-4">
          {layoutKho === 'x6' ? (
            <div className="map-scroll-container overflow-x-auto p-2 w-full flex justify-start md:justify-center custom-scrollbar">
              <div
                className="grid min-w-[860px] max-w-[1100px] w-full gap-2.5 md:gap-3.5 relative select-none"
                style={{ gridTemplateColumns: 'repeat(10, 1fr)' }}
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) =>
                  renderVtBox(`A${i}`, 'h-16 md:h-20 text-sm md:text-lg shadow-sm')
                )}
                <div className="bg-[#8A1414] text-[#FACC15] col-span-10 h-14 md:h-20 my-1 md:my-2 flex items-center justify-center font-black tracking-widest text-sm md:text-xl rounded-xl shadow-md border-2 border-yellow-500">
                  <i className="fa-solid fa-road mr-2 md:mr-3"></i> ĐƯỜNG ĐI CHÍNH KHO X6
                </div>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) =>
                  renderVtBox(`B${i}`, 'h-16 md:h-20 text-sm md:text-lg shadow-sm')
                )}
              </div>
            </div>
          ) : (
            <div className="map-scroll-container overflow-x-auto p-2 w-full flex justify-start md:justify-center custom-scrollbar">
              <div
                className="grid min-w-[780px] max-w-[940px] w-full h-[260px] md:h-[280px] gap-2 md:gap-2.5 relative select-none"
                style={{
                  gridTemplateColumns: '19% 3.5% repeat(5, 1fr)',
                  gridTemplateRows: '1fr 1.1fr 1.1fr 1fr',
                }}
              >
                {renderVtBox('A3', 'col-start-1 col-end-2 row-start-1 row-end-2')}
                {renderVtBox('A2', 'col-start-1 col-end-2 row-start-2 row-end-3')}
                {renderVtBox('A1', 'col-start-1 col-end-2 row-start-3 row-end-4')}

                <div className="bg-[#8A1414] col-start-1 col-end-4 row-start-4 row-end-5 rounded-bl-lg -mt-2.5 md:-mt-3 z-0"></div>
                <div className="bg-[#8A1414] col-start-2 col-end-3 row-start-1 row-end-5 rounded-tl-lg -mr-2.5 md:-mr-3 z-0"></div>

                <div className="bg-[#8A1414] col-start-2 col-end-8 row-start-2 row-end-4 flex items-center justify-center text-[#FACC15] font-black tracking-widest text-sm md:text-lg rounded-r-lg shadow-inner z-0 -mb-2.5 md:-mb-3">
                  ĐƯỜNG ĐI CHÍNH KHO LẠNH
                </div>

                {renderVtBox('B1', 'col-start-3 col-end-4 row-start-1 row-end-2')}
                {renderVtBox('B2', 'col-start-4 col-end-5 row-start-1 row-end-2')}
                {renderVtBox('B3', 'col-start-5 col-end-6 row-start-1 row-end-2')}
                {renderVtBox('B4', 'col-start-6 col-end-7 row-start-1 row-end-2')}
                {renderVtBox('B5', 'col-start-7 col-end-8 row-start-1 row-end-2')}

                {renderVtBox('C1', 'col-start-4 col-end-5 row-start-4 row-end-5')}
                {renderVtBox('C2', 'col-start-5 col-end-6 row-start-4 row-end-5')}
                {renderVtBox('C3', 'col-start-6 col-end-7 row-start-4 row-end-5')}
                {renderVtBox('C4', 'col-start-7 col-end-8 row-start-4 row-end-5')}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bảng danh sách tồn kho bên dưới */}
      <div className="bg-white border-2 border-red-100 rounded-xl shadow-sm table-container flex-1 overflow-auto relative">
        <div className="flex justify-between items-center p-3 md:p-4 bg-red-50 border-b border-red-200 sticky top-0 z-20">
          <h3 className="font-black text-red-800 uppercase text-sm md:text-base tracking-wide">
            DANH SÁCH TỒN KHO - {layoutKho === 'x6' ? 'KHO X6' : 'KHO LẠNH'}
          </h3>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-red-700 text-yellow-300 sticky top-[48px] md:top-[56px] z-10 shadow select-none">
            <tr>
              <SortTh label="Mã VT" sortKey="ma" currentSort={sort} onSort={handleSort} />
              <SortTh
                label="Tên sơn"
                sortKey="ten"
                currentSort={sort}
                onSort={handleSort}
                className="py-3 text-left"
              />
              <SortTh
                label="Tồn"
                sortKey="ton"
                currentSort={sort}
                onSort={handleSort}
                className="py-3 bg-red-800 text-white font-black"
              />
              <SortTh label="Vị trí" sortKey="vt" currentSort={sort} onSort={handleSort} />
              <SortTh label="Tuổi tồn" sortKey="ageDays" currentSort={sort} onSort={handleSort} />
            </tr>
          </thead>
          <tbody>
            {layoutRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-gray-400 italic text-center">
                  Không có hàng tồn trong kho này
                </td>
              </tr>
            ) : (
              layoutRows.map((i) => (
                <tr
                  key={`${i.ma}|${i.kho}|${i.vt}`}
                  className="hover:bg-red-50 border-b transition-colors border-red-100"
                >
                  <td className="font-bold text-gray-900">{i.ma}</td>
                  <td className="text-left font-medium text-gray-700">{i.ten}</td>
                  <td className="font-black text-red-700 text-lg">{formatNum(i.ton)}</td>
                  <td>
                    <span className="px-3 py-1.5 bg-yellow-100 text-red-800 border border-yellow-300 font-bold rounded shadow-sm text-xs uppercase tracking-wide">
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

      {/* Tooltip cho Layout Kho */}
      {activeVt && (
        <div
          id="customTooltip"
          ref={tooltipRef}
          className="no-print"
          style={
            window.innerWidth >= 768
              ? { display: 'block', left: `${tooltipPos.left}px`, top: `${tooltipPos.top}px` }
              : { display: 'block' }
          }
          onMouseEnter={() => {
            if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
          }}
          onMouseLeave={() => {
            if (!pinned && window.innerWidth >= 768) {
              setActiveVt(null);
            }
          }}
        >
          <div className="flex justify-between items-center border-b border-yellow-400/50 pb-2 mb-3">
            <h4 className="font-black text-yellow-300 tracking-wider uppercase flex items-center gap-2 text-xs md:text-sm">
              <i className="fa-solid fa-location-dot"></i> VỊ TRÍ: {activeVt} (
              {layoutKho === 'x6' ? 'KHO X6' : 'KHO LẠNH'})
            </h4>
            {(pinned || window.innerWidth < 768) && (
              <button
                type="button"
                className="text-red-300 hover:text-white"
                onClick={() => {
                  setActiveVt(null);
                  setPinned(false);
                }}
              >
                <i className="fa-solid fa-xmark text-xl px-2"></i>
              </button>
            )}
          </div>

          {activeItems.length === 0 ? (
            <p className="italic text-red-200 text-center py-2 text-xs">Trống (Không có tồn kho)</p>
          ) : (
            <ul className="space-y-2.5 max-h-[45vh] overflow-y-auto custom-scrollbar pr-1">
              {activeItems.map((item) => {
                const colorCls =
                  item.ageStatus === 'warning'
                    ? 'bg-red-600 text-white'
                    : item.ageStatus === 'medium'
                    ? 'bg-amber-400 text-gray-950 font-bold'
                    : 'bg-emerald-600 text-white';

                return (
                  <li
                    key={`${item.ma}|${item.kho}|${item.vt}`}
                    className="bg-red-800 p-2.5 rounded-lg border border-red-600 shadow-sm transition-all hover:border-yellow-400"
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div className="font-bold text-yellow-100 text-sm tracking-wide">{item.ma}</div>
                      <MsdsButton ma={item.ma} ten={item.ten} compact />
                    </div>
                    <div className="text-xs text-red-200 mt-1 line-clamp-2 leading-tight">{item.ten}</div>
                    <div className="text-yellow-400 font-black mt-2 text-sm border-t border-red-700/80 pt-1.5 flex justify-between items-center">
                      <span>Tồn kho:</span>
                      <span>
                        {formatNum(item.ton)}{' '}
                        <span className="text-xs font-semibold text-yellow-200">{item.dvt || ''}</span>
                      </span>
                    </div>
                    {item.ageDays > 0 && (
                      <div className="mt-1.5 flex items-center justify-between text-[11px] pt-1 border-t border-red-700/50">
                        <span className="text-red-200">Tuổi tồn kho:</span>
                        <span
                          className={`px-2 py-0.5 rounded ${colorCls} text-[10px] font-black inline-flex items-center gap-1 shadow-sm`}
                        >
                          <i className="fa-solid fa-clock-rotate-left text-[9px]"></i> ⏳ {item.ageDays} ngày
                          (Nhập: {item.oldestDate || 'N/A'})
                        </span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
