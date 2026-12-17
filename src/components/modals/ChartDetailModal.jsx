import React from 'react';

export default function ChartDetailModal({ detail, onClose }) {
  if (!detail) return null;

  return (
    <div
      id="chartDetailModal"
      onClick={onClose}
      className="fixed inset-0 bg-red-900 bg-opacity-50 z-[140] flex items-center justify-center transition-opacity backdrop-blur-sm no-print"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl shadow-2xl max-w-4xl w-full mx-4 transform transition-all scale-100 flex flex-col h-[80vh] border-t-8 border-red-600"
      >
        <div className="flex justify-between items-center p-4 border-b border-red-100 bg-red-50 rounded-t-lg shrink-0">
          <h3 className="text-base md:text-xl font-black text-red-800 uppercase">{detail.title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-red-600 transition-colors"
          >
            <i className="fa-solid fa-xmark text-2xl"></i>
          </button>
        </div>
        <div className="p-4 flex-1 overflow-auto bg-gray-50 custom-scrollbar">
          <table className="w-full text-xs bg-white rounded shadow-sm">
            <thead className="bg-red-700 text-yellow-300 sticky top-0 shadow">
              <tr>
                {detail.headers.map((h, i) => (
                  <th key={i} className="py-2 px-3 text-left">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {detail.rows && detail.rows.length > 0 ? (
                detail.rows.map((r, rIdx) => (
                  <tr key={rIdx} className="border-b border-gray-200 hover:bg-red-50">
                    {r.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2 px-3 text-left">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={detail.headers.length} className="p-4 text-center text-gray-500">
                    Không có dữ liệu
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
