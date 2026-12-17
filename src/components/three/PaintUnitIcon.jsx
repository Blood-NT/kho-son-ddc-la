import React from 'react';

/**
 * Biểu tượng SVG minh họa thùng sơn thực tế theo ĐVT quy đổi (Phuy, Bộ 2TP, Thùng, CAN, Lon)
 */
export default function PaintUnitIcon({ type = 'thung', size = 22, className = '' }) {
  if (type === 'phuy') {
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" className={className} fill="none">
        <ellipse cx="14" cy="4.5" rx="8.5" ry="2.5" fill="#94a3b8" stroke="#334155" strokeWidth="1.2" />
        <path
          d="M5.5 4.5V23.5C5.5 24.9 9.3 26 14 26C18.7 26 22.5 24.9 22.5 23.5V4.5"
          fill="#1d4ed8"
          stroke="#1e3a8a"
          strokeWidth="1.3"
        />
        <rect x="5.8" y="11" width="16.4" height="5.8" fill="#f8fafc" />
        <path d="M5.2 9.5C9.5 11 18.5 11 22.8 9.5" stroke="#cbd5e1" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M5.2 18.5C9.5 20 18.5 20 22.8 18.5" stroke="#cbd5e1" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="17.5" cy="4.3" r="1.2" fill="#dc2626" />
        <circle cx="10.5" cy="4.5" r="0.8" fill="#334155" />
      </svg>
    );
  }

  if (type === 'bo') {
    // Bộ sơn 2 thành phần: Thùng lớn Part A + Lon đóng rắn Part B
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" className={className} fill="none">
        {/* Quai xách thùng A */}
        <path d="M4 10C4 5.5 16 5.5 16 10" stroke="#64748b" strokeWidth="1.3" fill="none" />
        {/* Thùng chính A */}
        <path d="M3.5 9.5H16.5L15.3 24.5H4.7L3.5 9.5Z" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="1.2" />
        <rect x="4.2" y="14" width="11.6" height="5" fill="#fef08a" />
        <ellipse cx="10" cy="9.5" rx="6.8" ry="1.8" fill="#e2e8f0" stroke="#475569" strokeWidth="1.1" />
        {/* Lon đóng rắn B bên cạnh */}
        <rect x="17.2" y="14.5" width="7.6" height="10.2" rx="1.2" fill="#f59e0b" stroke="#92400e" strokeWidth="1.2" />
        <rect x="17.6" y="18" width="6.8" height="3.5" fill="#fffbeb" />
        <ellipse cx="21" cy="14.5" rx="3.8" ry="1.2" fill="#cbd5e1" stroke="#475569" strokeWidth="1" />
      </svg>
    );
  }

  if (type === 'can') {
    // Can vuông hóa chất / Dung môi
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" className={className} fill="none">
        <rect x="16.5" y="3" width="4" height="2.8" rx="0.7" fill="#dc2626" />
        <path
          d="M6 8.5C6 6.8 7.4 5.5 9 5.5H19C20.6 5.5 22 6.8 22 8.5V23.5C22 24.6 21.1 25.5 20 25.5H8C6.9 25.5 6 24.6 6 23.5V8.5Z"
          fill="#0284c7"
          stroke="#0c4a6e"
          strokeWidth="1.3"
        />
        <rect x="8.5" y="7.5" width="5.5" height="2.6" rx="1" fill="#f8fafc" stroke="#0c4a6e" strokeWidth="1" />
        <rect x="6.6" y="13.5" width="14.8" height="6" fill="#fef9c3" />
      </svg>
    );
  }

  if (type === 'lon') {
    // Lon sơn kim loại nhỏ
    return (
      <svg width={size} height={size} viewBox="0 0 28 28" className={className} fill="none">
        <rect x="7" y="7.5" width="14" height="16.5" rx="1.5" fill="#0f766e" stroke="#134e4a" strokeWidth="1.3" />
        <rect x="7.5" y="12.5" width="13" height="6" fill="#f8fafc" />
        <ellipse cx="14" cy="7.5" rx="7.2" ry="2" fill="#e2e8f0" stroke="#475569" strokeWidth="1.2" />
        <path d="M7 24C7 25.1 10.1 26 14 26C17.9 26 21 25.1 21 24" stroke="#cbd5e1" strokeWidth="1.5" />
      </svg>
    );
  }

  // Mặc định: Thùng sơn tròn hình côn 18-20L có quai xách
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" className={className} fill="none">
      <path d="M5.5 10C5.5 4.2 22.5 4.2 22.5 10" stroke="#64748b" strokeWidth="1.4" fill="none" />
      <path d="M5.5 8.5H22.5L20.6 25H7.4L5.5 8.5Z" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="1.3" />
      <rect x="6.5" y="13.5" width="15" height="5.8" fill="#fef08a" />
      <ellipse cx="14" cy="8.5" rx="8.8" ry="2.2" fill="#e2e8f0" stroke="#475569" strokeWidth="1.2" />
    </svg>
  );
}
