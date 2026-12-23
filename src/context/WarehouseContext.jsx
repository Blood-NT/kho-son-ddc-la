import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchAllWarehouseData,
  fetchMsdsCatalog,
  MSDS_DRIVE_FOLDER_URL,
} from '../services/dataService';
import { translate } from '../utils/translations';

const WarehouseContext = createContext(null);

export function WarehouseProvider({ children }) {
  const [store, setStore] = useState({
    inventory: [],
    logs: [],
    master: { ncc: [], xuong: [], kho: [], vitri: [], duan: {} },
    mvtDict: {},
    mvtList: [],
  });

  const [msdsDict, setMsdsDict] = useState({});
  const [msdsFolderUrl, setMsdsFolderUrl] = useState(MSDS_DRIVE_FOLDER_URL);
  const [msdsRestricted, setMsdsRestricted] = useState(false);
  const [msdsTarget, setMsdsTarget] = useState(null);

  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const [activeTab, setActiveTab] = useState('search');
  const [lang, setLang] = useState('vi');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Toast state
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  // Modal state
  const [modal, setModal] = useState(null);

  // Dọn dẹp dữ liệu phiên cũ trong trình duyệt (nếu có)
  useEffect(() => {
    try {
      localStorage.removeItem('ddc_la_google_session_v1');
      localStorage.removeItem('ddc_la_google_client_id_override');
      localStorage.removeItem('ddc_la_pending_mutations_v1');
      localStorage.removeItem('ddc_la_user_email');
    } catch {
      // ignore
    }
  }, []);

  const showToast = useCallback((msg, type = 'success') => {
    setToast({ msg, type, ts: Date.now() });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3800);
  }, []);

  const showModal = useCallback((message, type = 'info', title = '') => {
    setModal({ message, type, title });
  }, []);

  const closeModal = useCallback(() => setModal(null), []);

  const openMsdsModal = useCallback((ma, ten = '', initialIdx = 0) => {
    setMsdsTarget({ ma, ten, initialIdx });
  }, []);

  const closeMsdsModal = useCallback(() => {
    setMsdsTarget(null);
  }, []);

  const t = useCallback((key) => translate(key, lang), [lang]);

  const loadData = useCallback(
    async (showOverlay = true, forceMsds = true) => {
      if (showOverlay) setLoading(true);

      // Tải song song danh mục MSDS không chặn hiển thị bảng tồn kho CSV
      fetchMsdsCatalog(Boolean(forceMsds))
        .then((msdsRes) => {
          if (msdsRes) {
            setMsdsDict(msdsRes.msdsDict || {});
            if (msdsRes.folderUrl) setMsdsFolderUrl(msdsRes.folderUrl);
            setMsdsRestricted(Boolean(msdsRes.folderRestricted));
          }
        })
        .catch(() => {
          // ignore
        });

      try {
        const nextStore = await fetchAllWarehouseData();
        setStore(nextStore);
        setLastUpdated(new Date());
      } catch (err) {
        showModal(`Lỗi tải dữ liệu CSV từ Google Sheets:\n${err.message || err.toString()}`, 'error');
      } finally {
        if (showOverlay) setLoading(false);
      }
    },
    [showModal]
  );

  useEffect(() => {
    loadData(true, false);
  }, [loadData]);

  const value = useMemo(
    () => ({
      store,
      msdsDict,
      msdsFolderUrl,
      msdsRestricted,
      msdsTarget,
      openMsdsModal,
      closeMsdsModal,
      loading,
      lastUpdated,
      activeTab,
      setActiveTab,
      lang,
      setLang,
      t,
      sidebarOpen,
      setSidebarOpen,
      toast,
      showToast,
      modal,
      showModal,
      closeModal,
      loadData,
    }),
    [
      store,
      msdsDict,
      msdsFolderUrl,
      msdsRestricted,
      msdsTarget,
      openMsdsModal,
      closeMsdsModal,
      loading,
      lastUpdated,
      activeTab,
      lang,
      t,
      sidebarOpen,
      toast,
      showToast,
      modal,
      showModal,
      closeModal,
      loadData,
    ]
  );

  return <WarehouseContext.Provider value={value}>{children}</WarehouseContext.Provider>;
}

export function useWarehouse() {
  const ctx = useContext(WarehouseContext);
  if (!ctx) throw new Error('useWarehouse must be used within WarehouseProvider');
  return ctx;
}
