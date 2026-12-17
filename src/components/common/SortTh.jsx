import React from 'react';

export default function SortTh({ label, sortKey, currentSort, onSort, className = 'py-3', children }) {
  const isActive = currentSort?.key === sortKey;
  const iconClass = isActive
    ? currentSort.asc
      ? 'fa-solid fa-arrow-down-short-wide ml-1 text-yellow-300 opacity-100 sort-icon'
      : 'fa-solid fa-arrow-up-wide-short ml-1 text-yellow-300 opacity-100 sort-icon'
    : 'fa-solid fa-sort ml-1 opacity-50 sort-icon';

  return (
    <th
      onClick={() => onSort(sortKey)}
      className={`sortable-th transition-colors ${className}`}
    >
      {children ? (
        children(iconClass)
      ) : (
        <>
          <span>{label}</span>
          <i className={iconClass}></i>
        </>
      )}
    </th>
  );
}
