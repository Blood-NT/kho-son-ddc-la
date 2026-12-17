import React from 'react';
import { useWarehouse } from '../../context/WarehouseContext';

export default function CustomModal() {
  const { modal, closeModal } = useWarehouse();
  if (!modal) return null;

  let iconClass = 'fa-solid fa-circle-info text-blue-500';
  let defaultTitle = 'THÔNG BÁO';
  let titleColor = 'text-blue-600';

  if (modal.type === 'success') {
    iconClass = 'fa-solid fa-circle-check text-green-500';
    defaultTitle = 'THÀNH CÔNG';
    titleColor = 'text-green-600';
  } else if (modal.type === 'error') {
    iconClass = 'fa-solid fa-circle-xmark text-red-500';
    defaultTitle = 'LỖI';
    titleColor = 'text-red-600';
  } else if (modal.type === 'warning') {
    iconClass = 'fa-solid fa-triangle-exclamation text-yellow-500';
    defaultTitle = 'CẢNH BÁO';
    titleColor = 'text-yellow-600';
  }

  return (
    <div
      id="customModal"
      onClick={closeModal}
      className="fixed inset-0 bg-red-900 bg-opacity-50 z-[130] flex items-center justify-center transition-opacity backdrop-blur-sm no-print"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl shadow-2xl max-w-sm w-full mx-4 transform transition-all scale-100 p-8 flex flex-col items-center border-t-8 border-red-600"
      >
        <div className="text-5xl mb-4">
          <i className={iconClass}></i>
        </div>
        <h3 className={`text-xl font-black mb-2 text-center uppercase ${titleColor}`}>
          {modal.title || defaultTitle}
        </h3>
        <p className="text-gray-600 text-center font-medium mb-8 whitespace-pre-line max-h-[50vh] overflow-y-auto w-full">
          {modal.message}
        </p>
        <button
          type="button"
          onClick={closeModal}
          className="bg-red-700 text-yellow-300 px-8 py-3 rounded-lg font-black hover:bg-red-800 w-full transition-colors shadow-sm"
        >
          ĐÓNG
        </button>
      </div>
    </div>
  );
}
