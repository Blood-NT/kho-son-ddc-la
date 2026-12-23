import React, { useEffect, useMemo, useState } from 'react';
import { useWarehouse } from '../../context/WarehouseContext';
import { MSDS_DRIVE_FOLDER_URL } from '../../services/dataService';

function getFileId(fileObj) {
  if (!fileObj) return '';
  if (fileObj.id) return fileObj.id;
  const m = (fileObj.url || '').match(/\/d\/([a-zA-Z0-9_-]+)/);
  return (m && m[1]) || '';
}

function getPreviewUrl(fileObj) {
  if (!fileObj) return '';
  if (fileObj.previewUrl) return fileObj.previewUrl;
  const id = getFileId(fileObj);
  if (id) return `https://drive.google.com/file/d/${id}/preview`;
  return fileObj.url || '';
}

function getDownloadUrl(fileObj) {
  if (!fileObj) return '';
  if (fileObj.downloadUrl) return fileObj.downloadUrl;
  const id = getFileId(fileObj);
  if (id) return `https://drive.google.com/uc?export=download&id=${id}`;
  return fileObj.url || '';
}

function formatVariantLabel(f, idx) {
  const l = f.lang === 'VI' ? 'Tiếng Việt (VI)' : f.lang === 'EN' ? 'Tiếng Anh (EN)' : '';
  if (f.part && l) return `${f.part} • ${l}`;
  if (f.part) return f.part;
  if (l) return `MSDS • ${l}`;
  return f.name || `Tài liệu #${idx + 1}`;
}

export default function MsdsModal() {
  const { msdsTarget, closeMsdsModal, msdsDict, msdsFolderUrl, store } = useWarehouse();
  const [selectedIdx, setSelectedIdx] = useState(0);

  const cleanMa = (msdsTarget?.ma || '').toString().trim().toUpperCase();
  const files = useMemo(
    () => (cleanMa && msdsDict && msdsDict[cleanMa]) || [],
    [cleanMa, msdsDict]
  );

  useEffect(() => {
    const initIdx = Number(msdsTarget?.initialIdx || 0);
    setSelectedIdx(initIdx >= 0 && initIdx < files.length ? initIdx : 0);
  }, [cleanMa, msdsTarget?.initialIdx, files.length]);

  useEffect(() => {
    if (!msdsTarget) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closeMsdsModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [msdsTarget, closeMsdsModal]);

  // Nhóm các file theo Thành phần (Đơn TP / PART A / PART B) để hiển thị rõ ràng
  const groupedVariants = useMemo(() => {
    const groups = [];
    const map = new Map();
    files.forEach((f, idx) => {
      const gKey = f.part || 'CHUNG';
      if (!map.has(gKey)) {
        const entry = { partKey: gKey, items: [] };
        map.set(gKey, entry);
        groups.push(entry);
      }
      map.get(gKey).items.push({ file: f, idx });
    });
    return groups;
  }, [files]);

  if (!msdsTarget) return null;

  const paintName =
    msdsTarget.ten ||
    store?.mvtDict?.[cleanMa]?.ten ||
    'Tài liệu An toàn Hóa chất (Material Safety Data Sheet)';
  const quycach = store?.mvtDict?.[cleanMa]?.quycach || '';
  const folderHref = msdsFolderUrl || MSDS_DRIVE_FOLDER_URL;
  const activeFile = files[selectedIdx] || files[0] || null;
  const previewUrl = getPreviewUrl(activeFile);
  const downloadUrl = getDownloadUrl(activeFile);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) closeMsdsModal();
      }}
      className="fixed inset-0 bg-slate-950/75 z-[150] flex items-center justify-center p-2 sm:p-4 backdrop-blur-sm"
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full h-[93vh] flex flex-col overflow-hidden border-2 border-red-600">
        {/* Header Modal */}
        <div className="bg-gradient-to-r from-red-800 via-red-700 to-red-900 text-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 border-b-2 border-yellow-400 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-red-950 border border-yellow-400/70 flex items-center justify-center text-yellow-300 shadow-inner flex-shrink-0">
              <i className="fa-solid fa-file-shield text-lg"></i>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-black text-sm sm:text-base text-yellow-300 uppercase tracking-wide">
                  TÀI LIỆU AN TOÀN HÓA CHẤT (MSDS)
                </h3>
                <span className="px-2.5 py-0.5 bg-yellow-300 text-red-950 font-black text-xs rounded-md shadow-xs">
                  {cleanMa}
                </span>
                {quycach && (
                  <span className="px-2 py-0.5 bg-red-950/70 text-yellow-200 border border-red-500/60 font-bold text-[11px] rounded-md">
                    {quycach}
                  </span>
                )}
              </div>
              <p className="text-xs text-red-100 font-semibold truncate max-w-[260px] sm:max-w-[650px] mt-0.5">
                {paintName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={folderHref}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-red-950/80 hover:bg-red-950 text-yellow-200 border border-red-500 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-colors"
              title="Mở toàn bộ thư mục Google Drive MSDS công khai"
            >
              <i className="fa-brands fa-google-drive text-yellow-300"></i>
              <span className="hidden sm:inline">Thư mục Drive</span>
            </a>
            <button
              type="button"
              onClick={closeMsdsModal}
              className="bg-red-950/80 hover:bg-red-950 text-white w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-xmark text-lg"></i>
            </button>
          </div>
        </div>

        {/* Thanh chọn phiên bản Part A / Part B & Tiếng Việt / Tiếng Anh */}
        <div className="bg-gradient-to-b from-red-50/90 to-white border-b border-red-100 px-3 sm:px-4 py-2.5 flex-shrink-0">
          {files.length === 0 ? (
            <div className="text-xs font-bold text-gray-600 flex items-center gap-2">
              <i className="fa-solid fa-circle-info text-amber-600"></i>
              <span>
                Mã vật tư <b className="text-red-700">{cleanMa}</b> hiện chưa có file MSDS riêng trong thư mục.
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                {groupedVariants.map((grp) => (
                  <div
                    key={grp.partKey}
                    className="inline-flex flex-wrap items-center gap-1.5 bg-white px-2.5 py-1.5 rounded-xl border border-red-200 shadow-2xs"
                  >
                    <span
                      className={`text-[11px] font-black uppercase px-2 py-0.5 rounded-md ${
                        grp.partKey === 'PART A'
                          ? 'bg-indigo-600 text-white'
                          : grp.partKey === 'PART B'
                          ? 'bg-amber-500 text-slate-950'
                          : grp.partKey === 'PART C'
                          ? 'bg-purple-600 text-white'
                          : 'bg-slate-700 text-white'
                      }`}
                    >
                      {grp.partKey === 'CHUNG' ? 'ĐƠN TP / CHUNG' : grp.partKey}
                    </span>

                    {grp.items.map(({ file, idx }) => {
                      const isActive = idx === selectedIdx;
                      const langText =
                        file.lang === 'VI'
                          ? '🇻🇳 Tiếng Việt'
                          : file.lang === 'EN'
                          ? '🇬🇧 Tiếng Anh'
                          : file.name;
                      return (
                        <button
                          key={`${file.id || file.url || file.name}_${idx}`}
                          type="button"
                          onClick={() => setSelectedIdx(idx)}
                          title={file.name}
                          className={`px-3 py-1 rounded-lg text-xs font-extrabold flex items-center gap-1.5 border transition-all cursor-pointer ${
                            isActive
                              ? 'bg-red-700 text-yellow-300 border-red-800 shadow-sm ring-2 ring-yellow-300'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-red-50 hover:border-red-300'
                          }`}
                        >
                          <i
                            className={`fa-solid fa-file-pdf text-[11px] ${
                              isActive ? 'text-yellow-300' : 'text-red-600'
                            }`}
                          ></i>
                          <span>{langText}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>

              {activeFile && (
                <div className="flex items-center gap-2">
                  <a
                    href={downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-xl text-xs inline-flex items-center gap-1.5 shadow-xs transition-colors"
                    title="Tải trực tiếp file PDF MSDS về máy"
                  >
                    <i className="fa-solid fa-download"></i>
                    <span>Tải PDF</span>
                  </a>
                  <a
                    href={activeFile.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-1.5 rounded-xl text-xs inline-flex items-center gap-1.5 shadow-xs transition-colors"
                    title="Mở tài liệu trên tab Google Drive mới"
                  >
                    <i className="fa-solid fa-up-right-from-square"></i>
                    <span className="hidden sm:inline">Mở tab mới</span>
                  </a>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Khu vực hiển thị PDF trực tiếp (ai cũng xem được không cần đăng nhập) */}
        <div className="flex-1 bg-slate-100 flex flex-col overflow-hidden p-2 sm:p-3">
          {!activeFile ? (
            <div className="flex-1 bg-white rounded-xl border-2 border-dashed border-red-200 flex flex-col items-center justify-center p-6 text-center">
              <div className="w-16 h-16 rounded-full bg-red-50 text-red-600 flex items-center justify-center text-3xl mb-3 border border-red-200">
                <i className="fa-regular fa-folder-open"></i>
              </div>
              <h4 className="font-black text-gray-800 text-base uppercase mb-1">
                Chưa có file MSDS cho mã {cleanMa}
              </h4>
              <p className="text-xs text-gray-500 max-w-md mb-4 leading-relaxed">
                Khi bổ sung file mới vào thư mục Google Drive theo cấu trúc{' '}
                <b className="text-red-700">{cleanMa}-A-VI.pdf</b>,{' '}
                <b className="text-red-700">{cleanMa}-B-EN.pdf</b> hoặc{' '}
                <b className="text-red-700">{cleanMa}-VI.pdf</b>, chỉ cần bấm <b>TẢI LẠI</b> để cập nhật ngay.
              </p>
              <a
                href={folderHref}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-red-700 hover:bg-red-800 text-yellow-300 font-black px-5 py-2.5 rounded-xl text-xs inline-flex items-center gap-2 shadow-sm transition-all"
              >
                <i className="fa-brands fa-google-drive text-sm"></i>
                <span>XEM THƯ MỤC MSDS CÔNG KHAI</span>
              </a>
            </div>
          ) : (
            <>
              <div className="text-[11px] font-bold text-slate-600 mb-1.5 px-1 flex items-center justify-between gap-2">
                <span className="truncate">
                  <i className="fa-solid fa-circle-check text-emerald-600 mr-1.5"></i>
                  Đang xem công khai: <b className="text-slate-900">{activeFile.name}</b> —{' '}
                  <span className="text-red-700 font-extrabold">
                    {formatVariantLabel(activeFile, selectedIdx)}
                  </span>
                </span>
                <span className="text-[10px] text-slate-500 hidden md:inline">
                  Xem tự do • Không cần đăng nhập
                </span>
              </div>
              <iframe
                key={previewUrl}
                src={previewUrl}
                title={activeFile.name}
                className="w-full flex-1 bg-white rounded-xl border border-slate-300 shadow-inner"
                allow="autoplay"
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
