import React from 'react';
import { useWarehouse } from '../../context/WarehouseContext';

export default function Toast() {
  const { toast } = useWarehouse();
  if (!toast) return null;

  const styleMap = {
    success: {
      cls: 'bg-green-700 text-white border-green-500',
      icon: 'fa-solid fa-circle-check text-lg text-yellow-300',
    },
    error: {
      cls: 'bg-red-700 text-white border-red-500',
      icon: 'fa-solid fa-triangle-exclamation text-lg text-yellow-300',
    },
    info: {
      cls: 'bg-blue-700 text-white border-blue-500',
      icon: 'fa-solid fa-circle-info text-lg text-yellow-300',
    },
  };

  const cfg = styleMap[toast.type] || styleMap.info;

  return (
    <div
      id="appToast"
      className={`fixed bottom-6 right-6 z-[9999] px-5 py-3 rounded-xl shadow-2xl font-bold text-sm flex items-center gap-2.5 border transition-all duration-300 no-print ${cfg.cls}`}
    >
      <i className={cfg.icon}></i>
      <span>{toast.msg}</span>
    </div>
  );
}
