import React from 'react';
import Header from './components/Header';
import CustomModal from './components/modals/CustomModal';
import MsdsModal from './components/modals/MsdsModal';
import Toast from './components/modals/Toast';
import Sidebar from './components/Sidebar';
import TabLayout from './components/tabs/TabLayout';
import TabLookup from './components/tabs/TabLookup';
import TabMsds from './components/tabs/TabMsds';
import TabOverview from './components/tabs/TabOverview';
import TabReport from './components/tabs/TabReport';
import TabSearch from './components/tabs/TabSearch';
import { useWarehouse, WarehouseProvider } from './context/WarehouseContext';

function WarehouseShell() {
  const { loading, activeTab } = useWarehouse();

  return (
    <div
      id="appShellRoot"
      className="bg-gray-50 flex h-screen overflow-hidden text-gray-800 font-sans relative"
    >
      <Sidebar />

      <main className="flex-1 flex flex-col h-full overflow-hidden pt-16 md:pt-0">
        <Header />

        {/* Loading Indicator (hiện lần đầu tải CSV hoặc khi bấm TẢI LẠI) */}
        {loading && (
          <div
            id="loading"
            className="fixed inset-0 bg-red-900 bg-opacity-30 z-[999] flex flex-col items-center justify-center backdrop-blur-sm"
          >
            <div className="animate-spin rounded-full h-16 w-16 border-t-4 border-b-4 border-yellow-400 mb-4"></div>
            <span className="text-white font-black text-lg bg-red-800 px-6 py-2 rounded-full shadow-lg border border-red-600">
              ĐANG ĐỒNG BỘ DỮ LIỆU...
            </span>
          </div>
        )}

        <div className="flex-1 p-4 md:p-6 overflow-hidden flex flex-col bg-[#fcfcfc]">
          {activeTab === 'search' && <TabSearch />}
          {activeTab === 'lookup' && <TabLookup />}
          {activeTab === 'msds' && <TabMsds />}
          {activeTab === 'overview' && <TabOverview />}
          {activeTab === 'report' && <TabReport />}
          {activeTab === 'layout' && <TabLayout />}
        </div>
      </main>

      <MsdsModal />
      <CustomModal />
      <Toast />
    </div>
  );
}

export default function App() {
  return (
    <WarehouseProvider>
      <WarehouseShell />
    </WarehouseProvider>
  );
}
