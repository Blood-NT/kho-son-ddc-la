export const LINK_HDSD_USER =
  'https://docs.google.com/presentation/d/1kItnmwheZ2sShKf141FC6esl8g3G5vSR/edit?usp=sharing&ouid=117162747641177401228&rtpof=true&sd=true';

export const getTodayISO = () => new Date().toISOString().split('T')[0];

export const formatNum = (val) =>
  typeof val === 'number'
    ? (Math.round(val * 1000) / 1000).toLocaleString('en-US')
    : val || 0;

export const escapeHTML = (str) =>
  (str || '')
    .toString()
    .replace(/[&<>'"]/g, (tag) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag));

export const parseNumeric = (val) => {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  let str = val.toString().trim();
  if (str.includes(',') && str.includes('.')) {
    if (str.indexOf('.') < str.indexOf(',')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }
  str = str.replace(/[^0-9.-]/g, '');
  const parsed = parseFloat(str);
  return isNaN(parsed) ? 0 : parsed;
};

export function parseQuantity(qtyStr) {
  if (qtyStr === null || qtyStr === undefined || qtyStr === '') return 0;
  if (typeof qtyStr === 'number') return Math.abs(qtyStr);

  let s = qtyStr.toString().trim();
  s = s.replace(/-$/, '').replace(/^-/, '').trim();
  if (!s) return 0;

  if (s.includes('.') && s.includes(',')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',')) {
    s = s.replace(/,/g, '.');
  } else if ((s.match(/\./g) || []).length > 1) {
    s = s.replace(/\./g, '');
  } else if (s.includes('.')) {
    const parts = s.split('.');
    if (parts[0] !== '0' && parts[0] !== '' && parts[1].length === 3) {
      s = parts[0] + parts[1];
    }
  }

  const num = parseFloat(s);
  return isNaN(num) ? 0 : Math.abs(num);
}

export function parseDateToTimestamp(val) {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  const str = val.toString().trim();
  if (!str) return 0;

  const iso = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) {
    return new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10)).getTime();
  }

  const dmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (dmy) {
    let yr = parseInt(dmy[3], 10);
    if (yr < 100) yr += 2000;
    return new Date(yr, parseInt(dmy[2], 10) - 1, parseInt(dmy[1], 10)).getTime();
  }

  const dmyPrefix = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmyPrefix) {
    return new Date(parseInt(dmyPrefix[3], 10), parseInt(dmyPrefix[2], 10) - 1, parseInt(dmyPrefix[1], 10)).getTime();
  }

  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

export function formatToInputDate(dateStr) {
  if (!dateStr) return '';
  const str = dateStr.toString().trim();

  const iso = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }

  const dmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }

  return str;
}

export function formatToSheetDate(dateVal) {
  if (!dateVal) return '';
  if (dateVal.includes('-')) {
    const parts = dateVal.split('-');
    if (parts.length === 3 && parts[0].length === 4) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
  }
  return dateVal;
}

export function formatTimestampDDMMYYYY(ts) {
  if (!ts) return 'N/A';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return 'N/A';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function isTransferLog(l) {
  if (!l) return false;
  if (l.isTransfer !== undefined) return Boolean(l.isTransfer);
  const p = (l.p || '').toUpperCase();
  const da = (l.da || '').toUpperCase();
  const tenda = (l.tenda || '').toLowerCase();
  const nccX = (l.ncc_xuong || '').toLowerCase();
  const note = (l.note || '').toLowerCase();
  return (
    p.startsWith('DC') ||
    da === 'CHUYENKHO' ||
    da === 'DIEUCHUYEN' ||
    tenda.includes('điều chuyển') ||
    nccX.includes('điều chuyển') ||
    note.includes('chuyển từ')
  );
}

export function getGroupedProject(daRaw, tendaRaw) {
  const da = (daRaw || '').trim().toUpperCase();
  const tenda = (tendaRaw || '').trim();
  if (da.length >= 6) {
    const suffix = da.slice(-6);
    const commonTenda = tenda
      .replace(/\b(DGRP|D2)\b/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/^[-/_\s]+|[-/_\s]+$/g, '')
      .trim();
    return { da: suffix, tenda: commonTenda };
  }
  return { da: da || 'CHƯA RÕ', tenda };
}

export function generateTransferPhieu() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  return `DC-${y}${m}${d}-${h}${min}${s}`;
}

export function getConversionInfo(mvtDict, ma, ton) {
  const dict = (mvtDict && mvtDict[ma]) || {};
  const dvt1 = (dict.dvt1 || '').trim();
  const slqd = parseNumeric(dict.slqd);
  const dvt2 = (dict.dvt2 || dict.dvt || 'LÍT').trim();

  let slChuaQuyDoiNum = ton;
  let slChuaQuyDoiText = '';
  let slChuaQuyDoiDetail = '';

  if (slqd > 0) {
    const epsilon = 0.0001;
    const absTon = Math.abs(ton);
    const absRawUnits = absTon / slqd;
    const nearestWhole = Math.round(absRawUnits);

    let wholeUnits = 0;
    let remainder = 0;

    if (Math.abs(absRawUnits - nearestWhole) < epsilon) {
      wholeUnits = nearestWhole * (ton < 0 ? -1 : 1);
      remainder = 0;
    } else {
      wholeUnits = Math.floor(absRawUnits) * (ton < 0 ? -1 : 1);
      remainder = Math.round((absTon - Math.abs(wholeUnits) * slqd) * 1000) / 1000;

      if (remainder >= slqd - epsilon) {
        wholeUnits += ton < 0 ? -1 : 1;
        remainder = 0;
      } else if (remainder <= epsilon) {
        remainder = 0;
      }
    }

    slChuaQuyDoiNum = Math.round((ton / slqd) * 1000) / 1000;

    if (remainder === 0) {
      slChuaQuyDoiText = `${formatNum(wholeUnits)} ${dvt1 || 'ĐV'}`;
      slChuaQuyDoiDetail = slChuaQuyDoiText;
    } else {
      if (Math.abs(wholeUnits) > 0) {
        slChuaQuyDoiText = `${wholeUnits} ${dvt1} + ${formatNum(remainder)} ${dvt2}`;
        slChuaQuyDoiDetail = `${formatNum(slChuaQuyDoiNum)} ${dvt1 || 'ĐV'}`;
      } else {
        slChuaQuyDoiText = `${formatNum(remainder)} ${dvt2}`;
        slChuaQuyDoiDetail = `${formatNum(slChuaQuyDoiNum)} ${dvt1 || 'ĐV'}`;
      }
    }
  } else {
    slChuaQuyDoiNum = ton;
    slChuaQuyDoiText = `${formatNum(ton)} ${dvt1 || dvt2}`;
    slChuaQuyDoiDetail = slChuaQuyDoiText;
  }

  return {
    dvt1: dvt1 || '-',
    slqd,
    dvt2,
    quycach: dict.quycach || (slqd > 0 ? `${dvt1} (${slqd} ${dvt2})` : dvt2),
    slChuaQuyDoiNum,
    slChuaQuyDoiText,
    slChuaQuyDoiDetail,
    slDaQuyDoiNum: ton,
    slDaQuyDoiText: `${formatNum(ton)} ${dvt2}`,
  };
}

const NUMERIC_SORT_KEYS = new Set([
  'sl',
  'ton',
  'nhap',
  'xuat',
  'ageDays',
  'slqd',
  'slChuaQuyDoiNum',
  'intTon',
  'sTon',
  'diff',
  'tonDauKy',
]);

export function getInitialSortAsc(key) {
  if (key === 'date' || NUMERIC_SORT_KEYS.has(key)) return false;
  return true;
}

export function sortArrayByKey(arr, key, asc) {
  if (!key) return arr;
  return [...arr].sort((a, b) => {
    let valA;
    let valB;

    if (key === 'date') {
      valA = a.dateNum && a.dateNum > 0 ? a.dateNum : parseDateToTimestamp(a.date);
      valB = b.dateNum && b.dateNum > 0 ? b.dateNum : parseDateToTimestamp(b.date);
    } else if (NUMERIC_SORT_KEYS.has(key)) {
      valA = parseFloat(a[key]) || 0;
      valB = parseFloat(b[key]) || 0;
    } else {
      valA = a[key] !== undefined && a[key] !== null ? a[key].toString().trim().toLowerCase() : '';
      valB = b[key] !== undefined && b[key] !== null ? b[key].toString().trim().toLowerCase() : '';
    }

    if (valA < valB) return asc ? -1 : 1;
    if (valA > valB) return asc ? 1 : -1;
    return 0;
  });
}

export function makeTableColumnsResizable(table) {
  if (!table) return;
  const thead = table.querySelector('thead');
  if (!thead) return;
  const ths = thead.querySelectorAll('th');
  if (!ths || ths.length === 0) return;

  ths.forEach((th) => {
    if (th.querySelector('.col-resizer')) return;
    th.style.position = 'relative';
    const resizer = document.createElement('div');
    resizer.className = 'col-resizer no-print';
    th.appendChild(resizer);

    let startX = 0;
    let startWidth = 0;

    const onMouseDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      startX = e.pageX;
      startWidth = th.offsetWidth;
      resizer.classList.add('resizing');
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onMouseMove = (moveEv) => {
        const diff = moveEv.pageX - startX;
        const newWidth = Math.max(28, startWidth + diff);
        th.style.width = `${newWidth}px`;
        th.style.minWidth = `${newWidth}px`;
        th.style.maxWidth = `${newWidth}px`;
      };

      const onMouseUp = () => {
        resizer.classList.remove('resizing');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
      };

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    };

    resizer.addEventListener('mousedown', onMouseDown);
  });
}
