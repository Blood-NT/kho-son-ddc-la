import crypto from 'node:crypto';
import Papa from 'papaparse';

const DEDUP_TTL_MS = 5 * 60 * 1000;
const CACHE_TTL_MS = 30 * 1000;
const seenEvents = new Map();
let cachedStore = null;
let cachedAt = 0;

const WORKSHOP_ALIASES = {
    TH2: 'TỔ HÀN 2 LA4',
    TH3: 'TỔ HÀN 3 LA4',
    TP2: 'TỔ HÀN 2 LA4',
    TP3: 'TỔ HÀN 3 LA4',
};

const GREETINGS = new Set([
    'HI', 'HELLO', 'HEY', 'START', 'XIN CHAO', 'CHAO', 'ALO', 'HELP', '/HELP', '/START',
]);

const HELP_TEXT = [
    'Xin chào! Tôi là Bot tra cứu kho sơn DDC.',
    'Gửi lệnh để xem nhanh số liệu:',
    '- TON <mã VT> : Tồn kho theo mã (VD: TON 11000307)',
    '- TONDA <mã DA> : Tồn/nhập-xuất theo dự án (VD: TONDA LA4)',
    '- BCT <tháng> <xưởng> : Báo cáo tháng (VD: BCT 12 TH2)',
    '- BC ALL FROM <từ> TO <đến> : Báo cáo toàn bộ',
    '- BC XUONG <xưởng> FROM <từ> TO <đến> : Báo cáo theo xưởng',
    '- TIM <từ khóa> : Tìm mã/tên sơn',
    '- TRACUU <mã/tên> : Quy cách & đóng gói sơn (VD: TRACUU 11000307)',
    '- KHU <vị trí> : Xem hàng theo vị trí/kho (VD: KHU A1)',
    '- SYNC : Mốc đồng bộ dữ liệu gần nhất',
    '- HELP : Xem lại hướng dẫn này',
].join('\n');

function timingSafeEqualStr(a = '', b = '') {
    const bufA = Buffer.from(String(a));
    const bufB = Buffer.from(String(b));
    if (bufA.length !== bufB.length || bufA.length === 0) return false;
    return crypto.timingSafeEqual(bufA, bufB);
}

function isDuplicateEvent(eventId) {
    if (!eventId) return false;
    const now = Date.now();
    for (const [k, exp] of seenEvents.entries()) {
        if (exp <= now) seenEvents.delete(k);
    }
    if (seenEvents.has(eventId)) return true;
    seenEvents.set(eventId, now + DEDUP_TTL_MS);
    return false;
}

function normalizeWorkshop(raw = '') {
    const key = raw.trim().toUpperCase().replace(/\s+/g, ' ');
    return WORKSHOP_ALIASES[key] || raw.trim();
}

function parseQuantityServer(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? Math.abs(val) : 0;
    if (val === null || val === undefined) return 0;
    const s = String(val).trim();
    if (!s) return 0;
    const norm = s.includes(',') && !s.includes('.') ? s.replace(',', '.') : s.replace(/,/g, '');
    const n = Number(norm.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? Math.abs(n) : 0;
}

function parseDateFlexible(raw = '') {
    const s = String(raw || '').trim();
    let y, m, d;
    let match = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (match) {
        d = Number(match[1]);
        m = Number(match[2]);
        y = Number(match[3]);
    } else if ((match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
        y = Number(match[1]);
        m = Number(match[2]);
        d = Number(match[3]);
    } else {
        return null;
    }
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
        return null;
    }
    return {
        startMs: new Date(y, m - 1, d, 0, 0, 0, 0).getTime(),
        endMs: new Date(y, m - 1, d, 23, 59, 59, 999).getTime(),
        label: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
    };
}

function formatTsDDMMYYYY(ts) {
    if (!ts) return 'N/A';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return 'N/A';
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

export function parseCommand(rawText = '') {
    const text = String(rawText || '').trim().replace(/\s+/g, ' ');
    if (!text) return { type: 'GREETING' };

    const upper = text.toUpperCase();
    if (GREETINGS.has(upper)) return { type: 'GREETING' };
    if (upper === 'SYNC') return { type: 'SYNC' };

    let m = text.match(/^TON\s+(\S+)$/i);
    if (m) return { type: 'TON', code: String(m[1]).trim().toUpperCase() };

    m = text.match(/^TONDA\s+(.+)$/i);
    if (m) return { type: 'TONDA', project: m[1].trim() };

    m = text.match(/^TIM\s+(.+)$/i);
    if (m) return { type: 'TIM', keyword: m[1].trim() };

    m = text.match(/^TRACUU\s+(.+)$/i);
    if (m) return { type: 'TRACUU', query: m[1].trim().toUpperCase() };

    m = text.match(/^KHU\s+(.+)$/i);
    if (m) return { type: 'KHU', zone: m[1].trim().toUpperCase() };

    m = text.match(/^BCT\s+(\d{1,2}(?:\/\d{4})?)\s+(.+)$/i);
    if (m) return { type: 'BCT', monthRaw: m[1], workshop: normalizeWorkshop(m[2]) };

    m = text.match(/^BC\s+ALL\s+FROM\s+(\S+)\s+TO\s+(\S+)$/i);
    if (m) {
        const from = parseDateFlexible(m[1]);
        const to = parseDateFlexible(m[2]);
        if (!from || !to || from.startMs > to.endMs) {
            return { type: 'INVALID', reason: 'Khoảng ngày không hợp lệ (dùng DD/MM/YYYY hoặc YYYY-MM-DD, từ <= đến).' };
        }
        return { type: 'BC_ALL', from, to };
    }

    m = text.match(/^BC\s+XUONG\s+(.+?)\s+FROM\s+(\S+)\s+TO\s+(\S+)$/i);
    if (m) {
        const from = parseDateFlexible(m[2]);
        const to = parseDateFlexible(m[3]);
        if (!from || !to || from.startMs > to.endMs) {
            return { type: 'INVALID', reason: 'Khoảng ngày không hợp lệ (dùng DD/MM/YYYY hoặc YYYY-MM-DD, từ <= đến).' };
        }
        return { type: 'BC_XUONG', workshop: normalizeWorkshop(m[1]), from, to };
    }

    return { type: 'UNKNOWN', rawText: text };
}

async function fetchCsvRows(url) {
    if (!url) return [];
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`CSV fetch failed (${res.status})`);
    const parsed = Papa.parse(await res.text(), { skipEmptyLines: false });
    return parsed.data || [];
}

function buildStoreFromSheets({ nhapRows, xuatRows, dataRows, mvtRows }) {
    const masterDuAn = {};
    if (dataRows.length > 1) {
        for (const r of dataRows.slice(1)) {
            if (r && r[0] && String(r[0]).trim()) {
                masterDuAn[String(r[0]).trim().toUpperCase()] = r[1] ? String(r[1]).trim() : '';
            }
        }
    }

    const mvtDict = {};
    const mvtList = [];
    if (mvtRows.length > 1) {
        for (const r of mvtRows.slice(1)) {
            if (!r || !r[0] || !String(r[0]).trim()) continue;
            const ma = String(r[0]).trim().toUpperCase();
            const ten = r[1] ? String(r[1]).trim() : '';
            const dvt1 = r[2] ? String(r[2]).trim() : '';
            const slqdRaw = r[3] ? String(r[3]).trim() : '';
            const slqdNorm = slqdRaw.includes(',') && !slqdRaw.includes('.') ? slqdRaw.replace(',', '.') : slqdRaw;
            const slqd = slqdNorm.replace(/[^0-9.]/g, '') || slqdRaw;
            const dvt2 = r[4] ? String(r[4]).trim() : '';

            const obj = {
                ma,
                ten,
                dvt1,
                slqd,
                dvt2,
                quycach: `${dvt1} (${slqd} ${dvt2})`,
                dvt: dvt2,
            };
            if (!mvtDict[ma]) mvtList.push(obj);
            mvtDict[ma] = obj;
        }
    }

    const txList = [];
    const pushTx = (rows, type) => {
        rows.slice(1).forEach((d, idx) => {
            if (!d) return;
            const ma = String(d[4] || '').trim().toUpperCase();
            if (!ma) return;
            const dateStr = String(d[2] || '').trim();
            const parsedDate = parseDateFlexible(dateStr);
            const p = String(d[3] || '').trim();
            const maDa = String(d[8] || '').trim();
            const tenDa = String(d[9] || '').trim() || masterDuAn[maDa.toUpperCase()] || '';
            const ncc_xuong = String(d[10] || '').trim();
            const kho = String(d[11] || 'Chưa rõ').trim().toUpperCase() || 'CHƯA RÕ';
            const note = String(d[12] || '').trim();
            const vt = String(d[13] || 'N/A').trim().toUpperCase() || 'N/A';
            const isTransfer =
                p.toUpperCase().startsWith('DC') ||
                maDa.toUpperCase() === 'CHUYENKHO' ||
                maDa.toUpperCase() === 'DIEUCHUYEN' ||
                tenDa.toLowerCase().includes('điều chuyển') ||
                ncc_xuong.toLowerCase().includes('điều chuyển') ||
                note.toLowerCase().includes('chuyển từ');

            txList.push({
                type,
                order: idx,
                ts: parsedDate?.startMs || 0,
                dateStr,
                p,
                ma,
                ten: String(d[5] || '').trim() || mvtDict[ma]?.ten || '',
                dvt: String(d[6] || '').trim() || mvtDict[ma]?.dvt || '',
                sl: parseQuantityServer(d[7]),
                da: maDa,
                tenda: tenDa,
                ncc_xuong,
                kho,
                vt,
                isTransfer,
            });
        });
    };

    pushTx(nhapRows, 'NHẬP');
    pushTx(xuatRows, 'XUẤT');
    txList.sort((a, b) => (a.ts !== b.ts ? a.ts - b.ts : a.order - b.order));

    const invMap = new Map();
    const batchesMap = new Map();
    const logs = [];

    for (const tx of txList) {
        logs.push(tx);
        const key = `${tx.ma}|${tx.kho}|${tx.vt}`;
        if (!invMap.has(key)) {
            invMap.set(key, {
                ma: tx.ma, ten: tx.ten, dvt: tx.dvt, kho: tx.kho, vt: tx.vt, nhap: 0, xuat: 0, ton: 0,
            });
            batchesMap.set(key, []);
        }
        const row = invMap.get(key);
        if (!row.ten && tx.ten) row.ten = tx.ten;
        if (!row.dvt && tx.dvt) row.dvt = tx.dvt;

        const batches = batchesMap.get(key);
        if (tx.type === 'NHẬP') {
            row.nhap += tx.sl;
            batches.push({ dateNum: tx.ts, dateStr: tx.dateStr, sl: tx.sl });
        } else {
            row.xuat += tx.sl;
            let left = tx.sl;
            while (batches.length > 0 && left > 0) {
                if (batches[0].sl <= left) {
                    left -= batches[0].sl;
                    batches.shift();
                } else {
                    batches[0].sl -= left;
                    left = 0;
                }
            }
        }
    }

    const nowTime = Date.now();
    const inventory = Array.from(invMap.values()).map((i) => {
        i.ton = Math.round((i.nhap - i.xuat) * 1000) / 1000;
        const batches = (batchesMap.get(`${i.ma}|${i.kho}|${i.vt}`) || []).sort((a, b) => a.dateNum - b.dateNum);
        const oldest = i.ton > 0 && batches[0] ? batches[0] : null;
        const ageDays = oldest && oldest.dateNum > 0
            ? Math.max(0, Math.floor((nowTime - oldest.dateNum) / 86400000))
            : 0;
        return { ...i, ageDays, oldestDate: oldest?.dateStr || formatTsDDMMYYYY(oldest?.dateNum) };
    });

    return {
        inventory,
        mvtList,
        logs,
        updatedAt: new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    };
}

async function fetchWarehouseStore(force = false) {
    const now = Date.now();
    if (!force && cachedStore && now - cachedAt < CACHE_TTL_MS) return cachedStore;

    const urlNhap = (process.env.NHAP || process.env.VITE_NHAP || '').trim();
    const urlXuat = (process.env.XUAT || process.env.VITE_XUAT || '').trim();
    const urlData = (process.env.DATA || process.env.VITE_DATA || '').trim();
    const urlMvt = (process.env.MVT_MOI || process.env.VITE_MVT_MOI || '').trim();

    const [nhapRows, xuatRows, dataRows, mvtRows] = await Promise.all([
        fetchCsvRows(urlNhap),
        fetchCsvRows(urlXuat),
        fetchCsvRows(urlData),
        fetchCsvRows(urlMvt),
    ]);

    cachedStore = buildStoreFromSheets({ nhapRows, xuatRows, dataRows, mvtRows });
    cachedAt = now;
    return cachedStore;
}

function groupByUnit(rows, valueKey = 'ton') {
    const map = new Map();
    for (const r of rows) {
        const unit = (r.dvt || 'CHƯA RÕ ĐVT').trim() || 'CHƯA RÕ ĐVT';
        map.set(unit, (map.get(unit) || 0) + (Number(r[valueKey]) || 0));
    }
    return Array.from(map.entries()).map(([unit, total]) => ({
        unit,
        total: Math.round(total * 1000) / 1000,
    }));
}

function formatUnitTotals(totals) {
    if (!totals.length) return '0';
    return totals.map((t) => `${t.total.toLocaleString('vi-VN')} ${t.unit}`).join(' | ');
}

function truncateLines(lines, maxChars = 1800) {
    const out = [];
    let len = 0;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (len + line.length + 1 > maxChars) {
            out.push(`... còn ${lines.length - i} dòng (xem chi tiết trên web).`);
            break;
        }
        out.push(line);
        len += line.length + 1;
    }
    return out.join('\n');
}

function handleCommand(cmd, store) {
    const { inventory = [], mvtList = [], logs = [], updatedAt = 'Chưa rõ' } = store;

    if (cmd.type === 'GREETING') return HELP_TEXT;
    if (cmd.type === 'SYNC') return `Mốc đồng bộ gần nhất: ${updatedAt}`;
    if (cmd.type === 'INVALID') return `${cmd.reason}\n\n${HELP_TEXT}`;
    if (cmd.type === 'UNKNOWN') return `Chưa hiểu lệnh "${cmd.rawText}".\n\n${HELP_TEXT}`;

    if (cmd.type === 'TON') {
        const rows = inventory.filter((i) => i.ma === cmd.code && Number(i.ton) > 0);
        if (!rows.length) return `Không có tồn kho cho mã VT ${cmd.code} (cập nhật: ${updatedAt}).`;
        return truncateLines([
            `TON ${cmd.code} — ${rows[0].ten || ''}`,
            `Tổng theo ĐVT: ${formatUnitTotals(groupByUnit(rows, 'ton'))}`,
            ...rows.map((r) => `- ${r.kho} | VT: ${r.vt} | ${Number(r.ton).toLocaleString('vi-VN')} ${r.dvt || ''} | ${r.ageDays}d`),
            `Cập nhật: ${updatedAt}`,
        ]);
    }

    if (cmd.type === 'TONDA') {
        const q = cmd.project.toLowerCase();
        const rows = logs.filter((l) => (l.da || '').toLowerCase().includes(q) || (l.tenda || '').toLowerCase().includes(q));
        if (!rows.length) return `Không tìm thấy giao dịch cho dự án "${cmd.project}".`;
        return [
            `TONDA ${cmd.project} (${rows.length} dòng)`,
            `Nhập theo ĐVT: ${formatUnitTotals(groupByUnit(rows.filter((l) => l.type === 'NHẬP'), 'sl'))}`,
            `Xuất theo ĐVT: ${formatUnitTotals(groupByUnit(rows.filter((l) => l.type !== 'NHẬP'), 'sl'))}`,
            `Cập nhật: ${updatedAt}`,
        ].join('\n');
    }

    if (cmd.type === 'KHU') {
        const rows = inventory.filter((i) => Number(i.ton) > 0 && (i.vt === cmd.zone || i.kho.includes(cmd.zone)));
        if (!rows.length) return `Khu/vị trí ${cmd.zone} hiện không có tồn kho.`;
        return truncateLines([
            `KHU ${cmd.zone} (${rows.length} dòng)`,
            `Tổng theo ĐVT: ${formatUnitTotals(groupByUnit(rows, 'ton'))}`,
            ...rows.map((r) => `- ${r.ma} | ${r.kho} | ${Number(r.ton).toLocaleString('vi-VN')} ${r.dvt || ''}`),
            `Cập nhật: ${updatedAt}`,
        ]);
    }

    if (cmd.type === 'TIM') {
        const q = cmd.keyword.toLowerCase();
        const matches = mvtList.filter((m) => m.ma.toLowerCase().includes(q) || m.ten.toLowerCase().includes(q));
        if (!matches.length) return `Không tìm thấy danh mục VT khớp "${cmd.keyword}".`;
        return truncateLines([
            `TIM "${cmd.keyword}" (${matches.length} kết quả):`,
            ...matches.slice(0, 15).map((m) => `- ${m.ma} | ${m.ten} (${m.dvt1} / ${m.slqd} / ${m.dvt2})`),
        ]);
    }

    if (cmd.type === 'TRACUU') {
        const q = cmd.query.toLowerCase();
        const matches = mvtList
            .filter((m) => m.ma.toLowerCase().includes(q) || m.ten.toLowerCase().includes(q))
            .sort((a, b) => {
                const aExact = a.ma === cmd.query ? 0 : 1;
                const bExact = b.ma === cmd.query ? 0 : 1;
                return aExact - bExact;
            });

        if (!matches.length) {
            return `Không tìm thấy quy cách đóng gói cho "${cmd.query}" (cập nhật: ${updatedAt}).`;
        }

        const lines = matches.slice(0, 15).map((m) => {
            const dvt1 = m.dvt1 || 'N/A';
            const slqd = m.slqd || 'N/A';
            const dvt2 = m.dvt2 || 'N/A';
            return `- ${m.ma} | ${m.ten}\n  Quy cách: ${dvt1} (${slqd} ${dvt2}) | ĐVT chuẩn: ${dvt2}`;
        });

        return truncateLines([
            `TRACUU "${cmd.query}" (${matches.length} kết quả):`,
            ...lines,
            `Cập nhật: ${updatedAt}`,
        ]);
    }

    if (cmd.type === 'BC_ALL' || cmd.type === 'BC_XUONG') {
        const rows = logs.filter((l) => {
            if (l.ts < cmd.from.startMs || l.ts > cmd.to.endMs) return false;
            if (cmd.type === 'BC_XUONG' && !l.ncc_xuong.toLowerCase().includes(cmd.workshop.toLowerCase())) return false;
            return true;
        });
        const title = cmd.type === 'BC_ALL'
            ? `BC ALL (${cmd.from.label} - ${cmd.to.label})`
            : `BC XUONG ${cmd.workshop} (${cmd.from.label} - ${cmd.to.label})`;
        return [
            title,
            `Số dòng: ${rows.length}`,
            `Tổng nhập theo ĐVT: ${formatUnitTotals(groupByUnit(rows.filter((l) => l.type === 'NHẬP'), 'sl'))}`,
            `Tổng xuất theo ĐVT: ${formatUnitTotals(groupByUnit(rows.filter((l) => l.type !== 'NHẬP'), 'sl'))}`,
            `Cập nhật: ${updatedAt}`,
        ].join('\n');
    }

    if (cmd.type === 'BCT') {
        const [mPart, yPart] = cmd.monthRaw.split('/');
        const monthNum = Number(mPart);
        const yearNum = yPart ? Number(yPart) : new Date().getFullYear();
        const rows = logs.filter((l) => {
            if (!l.ts) return false;
            const d = new Date(l.ts);
            return d.getMonth() + 1 === monthNum && d.getFullYear() === yearNum &&
                l.ncc_xuong.toLowerCase().includes(cmd.workshop.toLowerCase());
        });
        return [
            `BCT ${monthNum}/${yearNum} — ${cmd.workshop}`,
            `Nhập theo ĐVT: ${formatUnitTotals(groupByUnit(rows.filter((l) => l.type === 'NHẬP'), 'sl'))}`,
            `Xuất theo ĐVT: ${formatUnitTotals(groupByUnit(rows.filter((l) => l.type !== 'NHẬP'), 'sl'))}`,
            `Cập nhật: ${updatedAt}`,
        ].join('\n');
    }

    return HELP_TEXT;
}

async function sendZaloMessage(chatId, text) {
    const token = process.env.ZALO_BOT_TOKEN;
    if (!token) throw new Error('Missing ZALO_BOT_TOKEN');
    // Kiểm tra lại endpoint/payload nếu tài liệu Zalo Bot Platform dùng tên trường khác
    const res = await fetch(`https://bot-api.zaloplatforms.com/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
    });
    if (!res.ok) throw new Error(`Zalo sendMessage failed (${res.status}): ${await res.text()}`);
}

export default async function handler(req, res) {
    if (req.method === 'GET') return res.status(200).json({ ok: true, service: 'zalo-warehouse-bot' });
    if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

    const secretEnv = process.env.ZALO_WEBHOOK_SECRET || '';
    const headerSecret = req.headers['x-bot-api-secret-token'] || req.headers['x-zalo-bot-secret-token'] || '';
    if (secretEnv && !timingSafeEqualStr(headerSecret, secretEnv)) {
        return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }

    const payload = req.body || {};
    const message = payload.message || payload.result?.message || payload;
    const chatId = message?.chat?.id ?? payload?.chat_id ?? payload?.sender?.id;
    const rawText = message?.text ?? payload?.text ?? '';
    const eventId = message?.message_id ?? payload?.event_id ?? payload?.update_id ?? '';

    if (isDuplicateEvent(String(eventId))) return res.status(200).json({ ok: true, deduped: true });

    try {
        const cmd = parseCommand(rawText);
        const store = ['GREETING', 'INVALID', 'UNKNOWN'].includes(cmd.type)
            ? { inventory: [], mvtList: [], logs: [], updatedAt: null }
            : await fetchWarehouseStore(cmd.type === 'SYNC');

        const reply = handleCommand(cmd, store);
        if (chatId) await sendZaloMessage(chatId, reply);
        return res.status(200).json({ ok: true });
    } catch (err) {
        console.error('Zalo webhook error:', err);
        if (chatId) {
            try {
                await sendZaloMessage(chatId, 'Hệ thống đang bận truy xuất dữ liệu kho, vui lòng thử lại.');
            } catch {
                // ignore
            }
        }
        return res.status(200).json({ ok: false });
    }
}