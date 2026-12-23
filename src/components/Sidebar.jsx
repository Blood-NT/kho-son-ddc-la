import React from 'react';
import { useWarehouse } from '../context/WarehouseContext';
import { formatNum } from '../utils/helpers';

export const MENU_TITLES = {
  search: 'TÌM KIẾM SƠN',
  lookup: 'TRA CỨU SƠN',
  msds: 'TÀI LIỆU MSDS',
  overview: 'TỔNG QUAN KHO',
  report: 'BÁO CÁO',
  layout: 'LAYOUT KHO',
};

export default function Sidebar() {
  const {
    store,
    activeTab,
    setActiveTab,
    lang,
    setLang,
    t,
    sidebarOpen,
    setSidebarOpen,
    showModal,
  } = useWarehouse();

  const handleNav = (id) => {
    setActiveTab(id);
    if (window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  };

  const checkNegativeStock = () => {
    const negs = (store.inventory || []).filter((i) => i.ton < 0);
    if (negs.length === 0) {
      showModal('Tuyệt vời! Không phát hiện trường hợp nào bị âm tồn trong kho.', 'success', 'KIỂM TRA ÂM TỒN');
    } else {
      let msg = `CẢNH BÁO: Phát hiện ${negs.length} vị trí bị ÂM TỒN:\n\n`;
      negs.forEach((i, idx) => {
        msg += `${idx + 1}. [${i.ma}] ${i.ten} (${i.kho} - ${i.vt}): ${formatNum(i.ton)} ${i.dvt || ''}\n`;
      });
      showModal(msg, 'error', 'PHÁT HIỆN ÂM TỒN KHO');
    }
  };

  const showContactModal = () => {
    showModal(
      `HỆ THỐNG TRA CỨU KHO SƠN DDC-LA\n\n• Phụ trách kho & dữ liệu: sonnt@daidung.vn\n• Đơn vị: Công ty Cổ phần Cơ khí Xây dựng Thương mại Đại Dũng (DDC-LA)\n• Hỗ trợ kỹ thuật & Đối chiếu số liệu\n\nNếu cần hỗ trợ về số liệu tồn kho, vui lòng liên hệ qua email trên!`,
      'info',
      'LIÊN HỆ HỖ TRỢ'
    );
  };

  const itemCls = (id, extra = '') =>
    `menu-item p-4 cursor-pointer flex items-center gap-3 transition-colors ${
      activeTab === id ? 'active-menu' : ''
    } ${extra}`;

  return (
    <>
      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between bg-red-700 text-yellow-300 px-4 py-2 z-40 fixed top-0 w-full h-16 shadow-md border-b-2 border-yellow-400">
        <div className="flex items-center gap-2 font-black text-base tracking-wide">
          <i className="fa-solid fa-snowflake"></i> DDC-LA KHO SƠN
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          className="text-yellow-300 hover:text-white text-2xl focus:outline-none"
        >
          <i className="fa-solid fa-bars"></i>
        </button>
      </div>

      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          id="overlay"
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-red-900 bg-opacity-50 z-40 md:hidden transition-opacity backdrop-blur-sm"
        />
      )}

      {/* SIDEBAR */}
      <aside
        id="sidebar"
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r-2 border-red-100 flex flex-col transform ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } md:translate-x-0 transition-transform duration-300 ease-in-out md:static md:h-full shadow-lg md:shadow-none`}
      >
        <div className="md:hidden flex justify-between items-center p-4 border-b bg-red-50">
          <span className="text-xs font-black text-red-800 uppercase tracking-wider">
            KHO SƠN DDC-LA
          </span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="text-red-700 hover:text-red-900 text-2xl"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        <div className="p-3.5 border-b-4 border-yellow-400 justify-center bg-red-700 h-[88px] items-center hidden md:flex flex-col text-white">
          <span className="font-black text-xl text-yellow-300 tracking-wide leading-tight">DDC-LA</span>
          <span className="text-[11px] text-red-100 font-bold mt-1 bg-red-800 px-3 py-0.5 rounded-full border border-red-600 tracking-wide">
            TRA CỨU KHO SƠN
          </span>
        </div>

        <nav className="flex-1 mt-2 flex flex-col overflow-y-auto custom-scrollbar">
          <div onClick={() => handleNav('search')} className={itemCls('search')}>
            <i className="fa-solid fa-magnifying-glass w-5"></i>
            <span>{t('TÌM KIẾM SƠN')}</span>
          </div>

          <div onClick={() => handleNav('lookup')} className={itemCls('lookup')}>
            <i className="fa-solid fa-book w-5"></i>
            <span>{t('TRA CỨU SƠN')}</span>
          </div>

          <div onClick={() => handleNav('msds')} className={itemCls('msds')}>
            <i className="fa-solid fa-file-shield w-5 text-blue-600"></i>
            <span>{t('TÀI LIỆU MSDS')}</span>
          </div>

          <div onClick={() => handleNav('overview')} className={itemCls('overview')}>
            <i className="fa-solid fa-warehouse w-5"></i>
            <span>{t('TỔNG QUAN KHO')}</span>
          </div>

          <div onClick={() => handleNav('report')} className={itemCls('report')}>
            <i className="fa-solid fa-file-invoice w-5"></i>
            <span>{t('BÁO CÁO')}</span>
          </div>

          <div onClick={() => handleNav('layout')} className={itemCls('layout')}>
            <i className="fa-solid fa-map-location-dot w-5"></i>
            <span>{t('LAYOUT KHO')}</span>
          </div>

          <div className="mt-auto border-t-2 border-red-100">
            <div
              onClick={checkNegativeStock}
              className="p-4 cursor-pointer hover:bg-red-100 flex items-center gap-3 text-red-600 font-bold border-b border-red-100 transition-colors"
            >
              <i className="fa-solid fa-triangle-exclamation w-5"></i>
              <span>{t('CHECK ÂM TỒN')}</span>
            </div>

            <div className="p-4 flex items-center gap-3 font-bold transition-colors bg-gray-50 border-b border-red-100">
              <i className="fa-solid fa-globe w-5 text-gray-500"></i>
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                className="bg-transparent font-bold text-gray-700 outline-none cursor-pointer flex-1 text-sm"
              >
                <option value="vi">Tiếng Việt</option>
                <option value="en">English</option>
                <option value="ja">日本語</option>
              </select>
            </div>

            <div
              onClick={showContactModal}
              className="p-3.5 cursor-pointer hover:bg-red-50 flex items-center gap-3 text-gray-600 font-bold text-xs transition-colors"
            >
              <i className="fa-solid fa-headset w-5 text-red-600"></i>
              <span>{t('LIÊN HỆ HỖ TRỢ')}</span>
            </div>
          </div>
        </nav>
      </aside>
    </>
  );
}
