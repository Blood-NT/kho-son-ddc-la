import React from 'react';
import { useWarehouse } from '../context/WarehouseContext';
import { LINK_HDSD_USER } from '../utils/helpers';
import { MENU_TITLES } from './Sidebar';

export default function Header() {
  const { activeTab, lastUpdated, loadData, t } = useWarehouse();

  const pageTitle = t(MENU_TITLES[activeTab] || 'TÌM KIẾM SƠN');

  const openUserManual = () => {
    if (LINK_HDSD_USER) {
      window.open(LINK_HDSD_USER, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <header className="bg-white border-b-2 border-red-100 p-4 flex justify-between items-center shadow-sm flex-shrink-0">
      <div className="flex items-center gap-3 flex-wrap">
        <h1 className="text-lg md:text-xl font-black text-red-700 tracking-wide uppercase">{pageTitle}</h1>

        <div className="hidden md:flex items-center gap-1 text-[11px] font-bold text-gray-500 bg-gray-100 px-3 py-1 rounded-full border border-gray-200">
          <i className="fa-solid fa-rotate text-gray-400 text-[10px]"></i>
          <span>
            {lastUpdated
              ? `Cập nhật lúc: ${lastUpdated.toLocaleTimeString('vi-VN')} (${lastUpdated.toLocaleDateString('vi-VN')})`
              : 'Đang tải dữ liệu CSV...'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 md:gap-3">
        <button
          type="button"
          onClick={openUserManual}
          className="bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-sm border border-blue-700 transition-all cursor-pointer"
          title="Xem Hướng dẫn sử dụng tra cứu Kho Sơn DDC-LA"
        >
          <i className="fa-solid fa-book-open"></i>
          <span className="hidden sm:inline">{t('HƯỚNG DẪN')}</span>
        </button>

        <button
          type="button"
          onClick={() => loadData(true)}
          className="bg-red-700 hover:bg-red-800 text-yellow-300 font-black px-4 py-2 rounded-xl text-xs flex items-center gap-2 shadow-sm border border-red-800 transition-all active:scale-95 cursor-pointer"
        >
          <i className="fa-solid fa-arrows-rotate"></i>
          <span>{t('TẢI LẠI')}</span>
        </button>
      </div>
    </header>
  );
}
