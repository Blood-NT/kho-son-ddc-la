import Papa from 'papaparse';
import {
  formatTimestampDDMMYYYY,
  parseDateToTimestamp,
  parseQuantity,
} from '../utils/helpers';

const ENV = import.meta.env;

export const DEFAULT_MSDS_FOLDER_ID = '1EVcrmQgQkKokpSr71Toqr8WCikkQM2FW';

export const CONFIG_URLS = {
  NHAP: (ENV.VITE_NHAP || ENV.NHAP || '').trim(),
  XUAT: (ENV.VITE_XUAT || ENV.XUAT || '').trim(),
  DATA: (ENV.VITE_DATA || ENV.DATA || '').trim(),
  MVT_MOI: (ENV.VITE_MVT_MOI || ENV.MVT_MOI || '').trim(),
  API_APPSCRIPT: (ENV.VITE_API_APPSCRIPT || ENV.API_APPSCRIPT || '').trim(),
  MSDS_FOLDER_ID: (ENV.VITE_MSDS_FOLDER_ID || ENV.MSDS_FOLDER_ID || DEFAULT_MSDS_FOLDER_ID).trim(),
};

export const MSDS_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${CONFIG_URLS.MSDS_FOLDER_ID}`;

async function fetchCsvRows(url) {
  if (!url) return [];
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Không thể tải dữ liệu CSV (${res.status})`);
  }
  const text = await res.text();
  const parsed = Papa.parse(text, { skipEmptyLines: false });
  return parsed.data || [];
}

/**
 * Xây dựng Store tồn kho, nhật ký, danh mục, tuổi tồn FIFO từ dữ liệu thô CSV (Chế độ chỉ đọc cho Người xem)
 */
export function buildWarehouseStore({ nhapRows, xuatRows, dataRows, mvtRows }) {
  const vNhap = nhapRows || [];
  const vXuat = xuatRows || [];
  const vData = dataRows || [];
  const vMvt = mvtRows || [];

  // --- 1. MASTER DATA ---
  const masterData = { ncc: [], xuong: [], kho: [], vitri: [], duan: {} };
  if (vData.length > 1) {
    vData.slice(1).forEach((r) => {
      if (!r) return;
      if (r[0] && r[0].toString().trim()) {
        masterData.duan[r[0].toString().trim().toUpperCase()] = r[1] ? r[1].toString().trim() : '';
      }
      if (r[7] && r[7].toString().trim()) masterData.ncc.push(r[7].toString().trim());
      if (r[8] && r[8].toString().trim()) masterData.xuong.push(r[8].toString().trim());
      if (r[9] && r[9].toString().trim()) masterData.kho.push(r[9].toString().trim());
      if (r[10] && r[10].toString().trim()) masterData.vitri.push(r[10].toString().trim());
    });
  }
  masterData.ncc = [...new Set(masterData.ncc)].filter(Boolean);
  masterData.xuong = [...new Set(masterData.xuong)].filter(Boolean);
  masterData.kho = [...new Set(masterData.kho)].filter(Boolean);
  masterData.vitri = [...new Set(masterData.vitri)].filter(Boolean);

  // --- 2. MVT MỚI ---
  const mvtDict = {};
  const mvtOrder = [];
  if (vMvt.length > 1) {
    vMvt.slice(1).forEach((r) => {
      if (!r || !r[0] || !r[0].toString().trim()) return;
      const ma = r[0].toString().trim().toUpperCase();
      const ten = r[1] ? r[1].toString().trim() : '';
      const dvt1 = r[2] ? r[2].toString().trim() : '';
      const slqdRaw = r[3] ? r[3].toString().trim() : '';
      const slqdNorm =
        slqdRaw.includes(',') && !slqdRaw.includes('.') ? slqdRaw.replace(',', '.') : slqdRaw;
      const slqd = slqdNorm.replace(/[^0-9.]/g, '');
      const dvt2 = r[4] ? r[4].toString().trim() : '';

      const obj = {
        ma,
        ten,
        dvt1,
        slqd: slqd || slqdRaw,
        dvt2,
        quycach: `${dvt1} (${slqd || slqdRaw} ${dvt2})`,
        dvt: dvt2,
      };
      if (!mvtDict[ma]) mvtOrder.push(ma);
      mvtDict[ma] = obj;
    });
  }
  const mvtList = mvtOrder.map((ma) => mvtDict[ma]);

  // --- 3. XỬ LÝ NHẬP - XUẤT & TÍNH TUỔI TỒN KHO THEO FIFO ---
  const duanUpper = {};
  const duanByTenUpper = {};
  for (const k in masterData.duan) {
    const uK = k.toUpperCase().trim();
    const uV = (masterData.duan[k] || '').toUpperCase().trim();
    duanUpper[uK] = masterData.duan[k];
    if (uV) duanByTenUpper[uV] = k;
  }

  const numCache = {};
  const getNum = (val) => {
    if (typeof val === 'number') return Math.abs(val);
    if (!val && val !== 0) return 0;
    const str = val.toString().trim();
    if (!str) return 0;
    if (numCache[str] !== undefined) return numCache[str];
    const parsed = parseQuantity(str);
    numCache[str] = parsed;
    return parsed;
  };

  const tsCache = {};
  const getTs = (val) => {
    const str = (val || '').toString().trim();
    if (!str) return 0;
    if (tsCache[str] !== undefined) return tsCache[str];
    const parsed = parseDateToTimestamp(str);
    tsCache[str] = parsed;
    return parsed;
  };

  const allTransactions = [];
  const EPS = 1e-6;

  const collectTx = (rows, type) => {
    rows.slice(1).forEach((d, idx) => {
      if (!d) return;
      const ma = (d[4] || '').toString().trim().toUpperCase();
      if (!ma) return;
      const sl = getNum(d[7]);
      const kho = (d[11] || 'Chưa rõ').toString().trim().toUpperCase() || 'CHƯA RÕ';
      const vt = (d[13] || 'N/A').toString().trim().toUpperCase() || 'N/A';
      const ncc_xuong = (d[10] || '').toString().trim();
      const p = (d[3] || '').toString().trim();
      let maDa = (d[8] || '').toString().trim();
      let tenDa = (d[9] || '').toString().trim();
      const note = (d[12] || '').toString().trim();
      const dateStr = (d[2] || '').toString().trim();
      const ts = getTs(dateStr);

      const uMa = maDa.toUpperCase();
      const uTen = tenDa.toUpperCase();
      if (!tenDa && uMa && duanUpper[uMa]) {
        tenDa = duanUpper[uMa];
      } else if (!maDa && uTen && duanByTenUpper[uTen]) {
        maDa = duanByTenUpper[uTen];
      } else if (uMa && !duanUpper[uMa] && duanByTenUpper[uMa]) {
        if (!tenDa) tenDa = maDa;
        maDa = duanByTenUpper[uMa];
      }

      const isTransfer =
        p.toUpperCase().startsWith('DC') ||
        maDa.toUpperCase() === 'CHUYENKHO' ||
        maDa.toUpperCase() === 'DIEUCHUYEN' ||
        tenDa.toLowerCase().includes('điều chuyển') ||
        ncc_xuong.toLowerCase().includes('điều chuyển') ||
        note.toLowerCase().includes('chuyển từ');

      const tenRaw = (d[5] || '').toString().trim();
      const dvtRaw = (d[6] || '').toString().trim();

      allTransactions.push({
        type,
        order: idx,
        ts,
        dateStr,
        p,
        ma,
        ten: tenRaw || mvtDict[ma]?.ten || '',
        dvt: dvtRaw || mvtDict[ma]?.dvt || '',
        sl,
        da: maDa,
        tenda: tenDa,
        ncc_xuong,
        kho,
        vt,
        note,
        isTransfer,
      });
    });
  };

  collectTx(vNhap, 'NHẬP');
  collectTx(vXuat, 'XUẤT');

  // Thứ tự chuẩn khi giao dịch cùng ngày:
  // 1. NHẬP thường -> 2. XUẤT chuyển kho -> 3. NHẬP chuyển kho -> 4. XUẤT thường
  const getTxPriority = (tx) => {
    if (tx.type === 'NHẬP' && !tx.isTransfer) return 1;
    if (tx.type === 'XUẤT' && tx.isTransfer) return 2;
    if (tx.type === 'NHẬP' && tx.isTransfer) return 3;
    return 4;
  };

  allTransactions.sort((a, b) => {
    if (a.ts !== b.ts) return a.ts - b.ts;
    const pA = getTxPriority(a);
    const pB = getTxPriority(b);
    if (pA !== pB) return pA - pB;
    return a.order - b.order;
  });

  const inventory = {};
  const logs = [];
  const locationBatches = {};
  const locationDeficit = {};
  const transferPool = {};

  const buildTransferKey = (ma, p, ts) => {
    const pClean = (p || '').toString().trim().toUpperCase();
    if (!pClean || pClean === '-') return `${ma}|NO_P_${ts}`;
    return `${ma}|${pClean}`;
  };

  const pushBatchWithDeficit = (key, batch) => {
    if (!batch || batch.sl <= EPS) return;
    const def = locationDeficit[key] || 0;
    if (def > EPS) {
      if (batch.sl <= def + EPS) {
        locationDeficit[key] = Math.max(0, def - batch.sl);
        return;
      }
      batch = { dateNum: batch.dateNum, dateStr: batch.dateStr, sl: batch.sl - def };
      locationDeficit[key] = 0;
    }
    locationBatches[key].push(batch);
  };

  allTransactions.forEach((tx) => {
    const key = `${tx.ma}|${tx.kho}|${tx.vt}`;
    if (!inventory[key]) {
      inventory[key] = {
        ma: tx.ma,
        ten: tx.ten || mvtDict[tx.ma]?.ten || '',
        dvt: tx.dvt || mvtDict[tx.ma]?.dvt || '',
        nhap: 0,
        xuat: 0,
        ton: 0,
        kho: tx.kho,
        vt: tx.vt,
      };
    } else {
      if (!inventory[key].ten && tx.ten) inventory[key].ten = tx.ten;
      if (!inventory[key].dvt && tx.dvt) inventory[key].dvt = tx.dvt;
    }
    if (!locationBatches[key]) locationBatches[key] = [];

    logs.push({
      type: tx.type,
      dateNum: tx.ts,
      date: tx.dateStr,
      p: tx.p,
      ma: tx.ma,
      ten: tx.ten,
      dvt: tx.dvt,
      da: tx.da,
      tenda: tx.tenda,
      ncc_xuong: tx.ncc_xuong,
      sl: tx.sl,
      kho: tx.kho,
      vt: tx.vt,
      note: tx.note,
      isTransfer: tx.isTransfer,
    });

    if (tx.type === 'NHẬP') {
      inventory[key].nhap += tx.sl;
      if (tx.isTransfer) {
        const transferKey = buildTransferKey(tx.ma, tx.p, tx.ts);
        const pool = transferPool[transferKey];
        if (pool && pool.length > 0 && tx.ts > 0) {
          while (pool.length > 0 && pool[0].exportTs > 0 && tx.ts - pool[0].exportTs > 14 * 86400000) {
            pool.shift();
          }
        }
        let needed = tx.sl;

        if (pool && pool.length > 0) {
          while (pool.length > 0 && needed > EPS) {
            const slice = pool[0];
            if (slice.sl <= needed + EPS) {
              pushBatchWithDeficit(key, { dateNum: slice.dateNum, dateStr: slice.dateStr, sl: slice.sl });
              needed = Math.max(0, needed - slice.sl);
              pool.shift();
            } else {
              pushBatchWithDeficit(key, { dateNum: slice.dateNum, dateStr: slice.dateStr, sl: needed });
              slice.sl -= needed;
              needed = 0;
            }
          }
        }
        if (needed > EPS) {
          // Không fallback về ngày nhập đầu tiên (01/01/2026), sử dụng đúng ngày giao dịch chuyển kho
          pushBatchWithDeficit(key, { dateNum: tx.ts, dateStr: tx.dateStr, sl: needed });
        }
      } else if (tx.sl > EPS) {
        pushBatchWithDeficit(key, { dateNum: tx.ts, dateStr: tx.dateStr, sl: tx.sl });
      }
    } else {
      inventory[key].xuat += tx.sl;
      let deductLeft = tx.sl;
      const transferredSlices = [];

      if (
        locationBatches[key].length > 1 &&
        locationBatches[key][0].dateNum > locationBatches[key][locationBatches[key].length - 1].dateNum
      ) {
        locationBatches[key].sort((a, b) => a.dateNum - b.dateNum);
      }

      while (locationBatches[key].length > 0 && deductLeft > EPS) {
        const b = locationBatches[key][0];
        if (b.sl <= deductLeft + EPS) {
          transferredSlices.push({ dateNum: b.dateNum, dateStr: b.dateStr, sl: b.sl });
          deductLeft = Math.max(0, deductLeft - b.sl);
          locationBatches[key].shift();
        } else {
          transferredSlices.push({ dateNum: b.dateNum, dateStr: b.dateStr, sl: deductLeft });
          b.sl -= deductLeft;
          deductLeft = 0;
        }
      }

      if (deductLeft > EPS) {
        locationDeficit[key] = (locationDeficit[key] || 0) + deductLeft;
        transferredSlices.push({ dateNum: tx.ts, dateStr: tx.dateStr, sl: deductLeft });
      }

      if (tx.isTransfer) {
        const transferKey = buildTransferKey(tx.ma, tx.p, tx.ts);
        if (!transferPool[transferKey]) transferPool[transferKey] = [];
        transferredSlices.forEach((s) => {
          transferPool[transferKey].push({
            dateNum: s.dateNum,
            dateStr: s.dateStr,
            sl: s.sl,
            exportTs: tx.ts,
          });
        });
      }
    }
  });

  const nowTime = Date.now();
  const invArray = Object.values(inventory).map((i) => {
    i.ton = Math.round((i.nhap - i.xuat) * 1000) / 1000;
    i.nhap = Math.round(i.nhap * 1000) / 1000;
    i.xuat = Math.round(i.xuat * 1000) / 1000;

    const key = `${i.ma}|${i.kho}|${i.vt}`;
    const rawBatches = (locationBatches[key] || [])
      .filter((b) => b.sl > EPS)
      .map((b) => ({ dateNum: b.dateNum, dateStr: b.dateStr, sl: b.sl }));
    rawBatches.sort((a, b) => a.dateNum - b.dateNum);

    if (i.ton > EPS && rawBatches.length > 0) {
      const batchSum = rawBatches.reduce((acc, b) => acc + b.sl, 0);
      let excess = batchSum - i.ton;
      while (excess > EPS && rawBatches.length > 0) {
        if (rawBatches[0].sl <= excess + EPS) {
          excess -= rawBatches[0].sl;
          rawBatches.shift();
        } else {
          rawBatches[0].sl -= excess;
          excess = 0;
        }
      }
    }

    const datedBatches = rawBatches.filter((b) => b.dateNum > 0);
    const batches = datedBatches.length > 0 ? datedBatches : rawBatches;

    if (batches.length > 0 && i.ton > 0) {
      const oldest = batches[0];
      i.oldestDate = oldest.dateStr || formatTimestampDDMMYYYY(oldest.dateNum);
      i.oldestDateNum = oldest.dateNum;
      i.ageDays = oldest.dateNum > 0 ? Math.max(0, Math.floor((nowTime - oldest.dateNum) / (1000 * 60 * 60 * 24))) : 0;
    } else {
      i.oldestDate = 'N/A';
      i.oldestDateNum = 0;
      i.ageDays = 0;
    }

    if (i.ageDays < 60) {
      i.ageStatus = 'safe';
    } else if (i.ageDays <= 180) {
      i.ageStatus = 'medium';
    } else {
      i.ageStatus = 'warning';
    }

    return i;
  });

  return {
    inventory: invArray,
    logs,
    master: masterData,
    mvtDict,
    mvtList,
  };
}

/**
 * Tải song song 4 link CSV từ Google Sheets và tính toán dữ liệu tồn kho
 */
export async function fetchAllWarehouseData() {
  const [nhapRows, xuatRows, dataRows, mvtRows] = await Promise.all([
    fetchCsvRows(CONFIG_URLS.NHAP),
    fetchCsvRows(CONFIG_URLS.XUAT),
    fetchCsvRows(CONFIG_URLS.DATA),
    fetchCsvRows(CONFIG_URLS.MVT_MOI),
  ]);

  return buildWarehouseStore({ nhapRows, xuatRows, dataRows, mvtRows });
}

/**
 * Tải danh mục file MSDS (MVT-PARTA/B-VI/EN) từ API /api/msds hoặc trực tiếp từ Apps Script getMsds
 */
export async function fetchMsdsCatalog(force = false) {
  try {
    const res = await fetch(`/api/msds${force ? '?force=true' : ''}`, { cache: 'no-store' });
    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = await res.json();
        if (data && data.msdsDict && Object.keys(data.msdsDict).length > 0) {
          return {
            msdsDict: data.msdsDict,
            folderUrl: data.folderUrl || MSDS_DRIVE_FOLDER_URL,
            folderRestricted: Boolean(data.folderRestricted),
          };
        }
        if (data && data.folderRestricted && !CONFIG_URLS.API_APPSCRIPT) {
          return {
            msdsDict: {},
            folderUrl: data.folderUrl || MSDS_DRIVE_FOLDER_URL,
            folderRestricted: true,
          };
        }
      }
    }
  } catch {
    // Fallback xuống gọi trực tiếp Apps Script nếu chạy static
  }

  if (CONFIG_URLS.API_APPSCRIPT) {
    try {
      const sep = CONFIG_URLS.API_APPSCRIPT.includes('?') ? '&' : '?';
      const url = `${CONFIG_URLS.API_APPSCRIPT}${sep}action=getMsds${force ? '&force=true' : ''}`;
      const res = await fetch(url, { redirect: 'follow' });
      if (res.ok) {
        const text = await res.text();
        if (text.trim().startsWith('{')) {
          const json = JSON.parse(text);
          if (json && json.status === 'success' && json.msdsDict) {
            return {
              msdsDict: json.msdsDict,
              folderUrl: json.folderUrl || MSDS_DRIVE_FOLDER_URL,
              folderRestricted: false,
            };
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return {
    msdsDict: {},
    folderUrl: MSDS_DRIVE_FOLDER_URL,
    folderRestricted: false,
  };
}
