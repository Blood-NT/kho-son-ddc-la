import crypto from 'node:crypto';
import Papa from 'papaparse';

const DEDUP_TTL_MS = 5 * 60 * 1000;
const CACHE_TTL_MS = 30 * 1000;
const GEMINI_PLAN_TIMEOUT_MS = 4500;
const GEMINI_SUMMARY_TIMEOUT_MS = 3500;
const MAX_LOG_HISTORY = 100;

const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];

const seenEvents = new Map();
const logHistory = [];
let cachedStore = null;
let cachedAt = 0;

const WORKSHOP_ALIASES = {
    'TP2-LA5': 'TP2-LA5',
    'TP3-LA5': 'TP3-LA5',
};

const GREETINGS = new Set([
    'HI', 'HELLO', 'HEY', 'START', 'XIN CHAO', 'CHAO', 'ALO', 'HELP', '/HELP', '/START',
]);

const HELP_TEXT = [
    'Xin chào! Tôi là Bot AI tra cứu & phân tích kho sơn DDC.',
    'Bạn có thể hỏi tự nhiên (VD: "top 5 dự án xuất nhiều nhất tháng 12", "sơn tồn lâu trên 90 ngày", "tôi muốn xuất các mã này, lấy ở đâu...") hoặc dùng lệnh nhanh (ngày DD-MM-YYYY):',
    '- TON <mã VT> : Tồn kho theo mã',
    '- TONDA <mã DA> : Nhập/xuất/tồn theo dự án',
    '- BCX <xưởng> FROM <từ> TO <đến> : Báo cáo xưởng',
    '- BC ALL FROM <từ> TO <đến> : Báo cáo toàn bộ',
    '- TIM <từ khóa> | TRACUU <mã/tên> | KHU <vị trí/kho>',
    '- SYNC : Mốc đồng bộ gần nhất | HELP : Hướng dẫn',
].join('\n');

function formatNowVN() {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
    }).formatToParts(new Date());
    const get = (t) => parts.find((p) => p.type === t)?.value || '';
    return `${get('hour')}:${get('minute')}:${get('second')} ${get('day')}-${get('month')}-${get('year')}`;
}

function pushLog(level, step, meta = {}) {
    const entry = { time: formatNowVN(), level, step, ...meta };
    logHistory.push(entry);
    if (logHistory.length > MAX_LOG_HISTORY) logHistory.shift();
    const line = `[ZALO-BOT] [${entry.time}] [${level.toUpperCase()}] ${step} ${JSON.stringify(meta)}`;
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
    return entry;
}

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
    const key = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
    return WORKSHOP_ALIASES[key] || String(raw || '').trim();
}

function normalizeText(s = '') {
    return String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .trim();
}

function includesLoose(haystack = '', needle = '') {
    if (!needle) return true;
    return normalizeText(haystack).includes(normalizeText(needle));
}

function matchFieldLoose(value = '', filterVal = null) {
    if (!filterVal) return true;
    if (Array.isArray(filterVal)) {
        const list = filterVal.map((x) => String(x || '').trim()).filter(Boolean);
        return !list.length || list.some((item) => includesLoose(value, item));
    }
    const raw = String(filterVal).trim();
    if (!raw) return true;
    if (raw.includes(',') || raw.includes(';') || raw.includes('\n')) {
        const list = raw.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
        return !list.length || list.some((item) => includesLoose(value, item));
    }
    return includesLoose(value, raw);
}

function stripMarkdownForZalo(text = '') {
    return String(text || '')
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/__(.*?)__/g, '$1')
        .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?:;)]|$)/g, '$1$2')
        .replace(/^\s*#{1,6}\s+/gm, '')
        .replace(/^\s*\*\s+/gm, '- ')
        .trim();
}

function parseQuantityServer(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? Math.abs(val) : 0;
    if (val === null || val === undefined) return 0;
    let s = String(val).trim().replace(/\s+/g, '');
    if (!s) return 0;

    const hasDot = s.includes('.');
    const hasComma = s.includes(',');

    if (hasDot && hasComma) {
        if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
            s = s.replace(/\./g, '').replace(',', '.');
        } else {
            s = s.replace(/,/g, '');
        }
    } else if (hasComma) {
        const parts = s.split(',');
        s = parts.length === 2 && parts[1].length !== 3 ? s.replace(',', '.') : s.replace(/,/g, '');
    } else if (hasDot) {
        const parts = s.split('.');
        if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
            s = s.replace(/\./g, '');
        }
    }

    const n = Number(s.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? Math.abs(n) : 0;
}

function parseDateFlexible(raw = '') {
    const s = String(raw || '').trim();
    let y, m, d;
    let match = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (match) {
        d = Number(match[1]);
        m = Number(match[2]);
        y = Number(match[3]);
    } else if ((match = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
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
        label: `${String(d).padStart(2, '0')}-${String(m).padStart(2, '0')}-${y}`,
    };
}

function formatTsDDMMYYYY(ts) {
    if (!ts) return 'N/A';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return 'N/A';
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

function round3(n) {
    return Math.round((Number(n) || 0) * 1000) / 1000;
}

function fmtNum(n) {
    return round3(n).toLocaleString('vi-VN', { maximumFractionDigits: 3 });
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

    m = text.match(/^BC\s+ALL\s+FROM\s+(\S+)\s+TO\s+(\S+)$/i);
    if (m) {
        const from = parseDateFlexible(m[1]);
        const to = parseDateFlexible(m[2]);
        if (!from || !to || from.startMs > to.endMs) {
            return { type: 'INVALID', reason: 'Khoảng ngày không hợp lệ (dùng DD-MM-YYYY, từ <= đến).' };
        }
        return { type: 'BC_ALL', from, to };
    }

    m = text.match(/^BCX\s+(.+?)\s+FROM\s+(\S+)\s+TO\s+(\S+)$/i);
    if (m) {
        const from = parseDateFlexible(m[2]);
        const to = parseDateFlexible(m[3]);
        if (!from || !to || from.startMs > to.endMs) {
            return { type: 'INVALID', reason: 'Khoảng ngày không hợp lệ (dùng DD-MM-YYYY, từ <= đến).' };
        }
        return { type: 'BCX', workshop: normalizeWorkshop(m[1]), from, to };
    }

    return { type: 'UNKNOWN', rawText: text };
}

function getGeminiModelCandidates() {
    const primary = (process.env.GEMINI_MODEL || GEMINI_DEFAULT_MODEL).trim();
    return Array.from(new Set([primary, ...GEMINI_FALLBACK_MODELS].filter(Boolean)));
}

async function callGeminiRaw(promptText, { jsonMode = false, timeoutMs = GEMINI_PLAN_TIMEOUT_MS, temperature = 0 } = {}) {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const candidates = getGeminiModelCandidates();
    const primaryModel = candidates[0] || GEMINI_DEFAULT_MODEL;

    if (!apiKey) {
        pushLog('warn', 'GEMINI_SKIP', { reason: 'missing_GEMINI_API_KEY', model: primaryModel });
        return { ok: false, status: 'missing_key', model: primaryModel, text: '', error: 'Missing GEMINI_API_KEY' };
    }

    for (let i = 0; i < candidates.length; i++) {
        const model = candidates[i];
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const t0 = Date.now();
        try {
            const generationConfig = { temperature };
            if (jsonMode) generationConfig.responseMimeType = 'application/json';

            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: AbortSignal.timeout(timeoutMs),
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: [{ text: promptText }] }],
                    generationConfig,
                }),
            });
            const elapsedMs = Date.now() - t0;
            const bodyText = await res.text();

            if (!res.ok) {
                pushLog('error', 'GEMINI_HTTP_ERR', { model, status: res.status, elapsedMs, err: bodyText.slice(0, 220) });
                if (res.status === 404 && i < candidates.length - 1) {
                    pushLog('warn', 'GEMINI_RETRY_404', { from: model, to: candidates[i + 1] });
                    continue;
                }
                return { ok: false, status: `http_${res.status}`, model, text: '', error: bodyText.slice(0, 180) };
            }

            const data = JSON.parse(bodyText);
            const outText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            pushLog('info', 'GEMINI_OK', { model, elapsedMs, jsonMode, len: outText.length });
            return { ok: true, status: 'ok', model, text: outText.trim(), error: null };
        } catch (err) {
            const msg = err?.message || String(err);
            pushLog('error', 'GEMINI_EXC', { model, elapsedMs: Date.now() - t0, err: msg });
            return { ok: false, status: 'exception', model, text: '', error: msg };
        }
    }

    return { ok: false, status: 'http_404', model: primaryModel, text: '', error: 'All models returned 404' };
}

async function planWithGemini(rawText) {
    const todayVN = formatNowVN().split(' ')[1];
    const prompt = [
        'Bạn là AI điều phối truy vấn cho hệ thống quản lý kho sơn DDC.',
        `Ngày hiện tại (VN): ${todayVN} (luôn dùng định dạng ngày DD-MM-YYYY).`,
        'Alias xưởng: TP2-LA5 => "THÀNH PHẨM 2 LA5", TP3-LA5 => "THÀNH PHẨM 3 - LA5".',
        'Hãy trả về DUY NHẤT JSON hợp lệ theo 1 trong 3 dạng sau:',
        '1) Nếu là lệnh chuẩn đơn giản cho 1 đối tượng:',
        '   {"mode":"command","command":"TON 11000315"}',
        '2) Nếu cần lọc, gom nhóm, xếp hạng, tra nhiều mã cùng lúc hoặc so sánh (tối đa 5 truy vấn trong mảng queries):',
        '   {',
        '     "mode": "analytics",',
        '     "queries": [{',
        '       "label": "Tên ngắn gọn của truy vấn",',
        '       "dataset": "inventory" | "logs" | "mvt",',
        '       "filters": {',
        '         "ma": string | string[] | null,',
        '         "ten": string | string[] | null,',
        '         "kho": string | string[] | null,',
        '         "vt": string | string[] | null,',
        '         "project": string | string[] | null,',
        '         "workshop": string | string[] | null,',
        '         "txType": "NHẬP" | "XUẤT" | "ALL",',
        '         "fromDate": "DD-MM-YYYY"|null,',
        '         "toDate": "DD-MM-YYYY"|null,',
        '         "minAgeDays": number|null,',
        '         "maxAgeDays": number|null,',
        '         "minQty": number|null,',
        '         "maxQty": number|null,',
        '         "includeTransfer": boolean',
        '       },',
        '       "groupBy": "none" | "ma" | "kho" | "vt" | "project" | "workshop" | "month" | "dvt",',
        '       "sortBy": "ton_desc" | "ton_asc" | "nhap_desc" | "xuat_desc" | "age_desc" | "date_desc",',
        '       "limit": number (1..30)',
        '     }]',
        '   }',
        '3) Nếu là câu hỏi xã giao / hỏi trạng thái bot không cần truy vấn dữ liệu kho:',
        '   {"mode":"chat","reply":"Câu trả lời ngắn gọn, thân thiện bằng tiếng Việt, không dùng Markdown"}',
        '',
        'Quy tắc bắt buộc:',
        '- "inventory": tồn kho hiện tại, vị trí kho/kệ, tuổi tồn (ageDays).',
        '- "logs": lịch sử nhập/xuất theo ngày, tháng, dự án, xưởng/NCC, so sánh xuất/nhập.',
        '- "mvt": quy cách đóng gói, ĐVT, tìm mã/tên sơn trong danh mục.',
        '- Khi người dùng đưa danh sách NHIỀU mã sơn (VD: 11000496, 11000609, 11000066), truyền TẤT CẢ các mã đó vào mảng filters.ma: ["11000496","11000609","11000066"] trong 1 truy vấn duy nhất.',
        '- Khi người dùng hỏi vị trí lấy hàng / cần lấy ở đâu để xuất, BẮT BUỘC đặt dataset: "inventory", groupBy: "none", sortBy: "age_desc" (ưu tiên lô cũ nhất theo FIFO) và limit: 25 để giữ đầy đủ vị trí kho/vt.',
        '- Không tự bịa số liệu. Với "tháng 12" nếu không nói năm thì dùng năm của ngày hiện tại.',
        '',
        `Tin nhắn người dùng: ${rawText}`,
    ].join('\n');

    const res = await callGeminiRaw(prompt, {
        jsonMode: true,
        timeoutMs: GEMINI_PLAN_TIMEOUT_MS,
        temperature: 0,
    });
    if (!res.ok || !res.text) return { ok: false, gemini: res, plan: null };

    try {
        const plan = JSON.parse(res.text);
        return { ok: true, gemini: res, plan };
    } catch {
        pushLog('warn', 'GEMINI_PLAN_PARSE_ERR', { preview: res.text.slice(0, 200) });
        return { ok: false, gemini: { ...res, status: 'json_parse_error' }, plan: null };
    }
}

async function fetchCsvRows(url, label) {
    if (!url) {
        pushLog('warn', 'CSV_MISSING_URL', { label });
        return [];
    }
    const t0 = Date.now();
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
        pushLog('error', 'CSV_ERR', { label, status: res.status, elapsedMs: Date.now() - t0 });
        throw new Error(`CSV fetch failed for ${label} (${res.status})`);
    }
    const parsed = Papa.parse(await res.text(), { skipEmptyLines: false });
    const rows = parsed.data || [];
    pushLog('info', 'CSV_OK', { label, rows: rows.length, elapsedMs: Date.now() - t0 });
    return rows;
}

function buildStoreFromSheets({ nhapRows, xuatRows, dataRows, mvtRows }) {
    const duanUpper = {};
    const duanByTenUpper = {};
    if (dataRows.length > 1) {
        for (const r of dataRows.slice(1)) {
            if (!r || !r[0] || !String(r[0]).trim()) continue;
            const maDa = String(r[0]).trim();
            const tenDa = r[1] ? String(r[1]).trim() : '';
            duanUpper[maDa.toUpperCase()] = tenDa;
            if (tenDa) duanByTenUpper[tenDa.toUpperCase()] = maDa;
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

            const obj = { ma, ten, dvt1, slqd, dvt2, quycach: `${dvt1} (${slqd} ${dvt2})`, dvt: dvt2 };
            if (!mvtDict[ma]) mvtList.push(obj);
            mvtDict[ma] = obj;
        }
    }

    const txList = [];
    const EPS = 1e-6;

    const pushTx = (rows, type) => {
        rows.slice(1).forEach((d, idx) => {
            if (!d) return;
            const ma = String(d[4] || '').trim().toUpperCase();
            if (!ma) return;
            const sl = parseQuantityServer(d[7]);
            const dateStr = String(d[2] || '').trim();
            const parsedDate = parseDateFlexible(dateStr);
            const ts = parsedDate?.startMs || 0;
            const normalizedDateStr = parsedDate?.label || dateStr;
            const p = String(d[3] || '').trim();
            let maDa = String(d[8] || '').trim();
            let tenDa = String(d[9] || '').trim();
            const ncc_xuong = String(d[10] || '').trim();
            const kho = String(d[11] || 'Chưa rõ').trim().toUpperCase() || 'CHƯA RÕ';
            const note = String(d[12] || '').trim();
            const vt = String(d[13] || 'N/A').trim().toUpperCase() || 'N/A';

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

            txList.push({
                type, order: idx, ts, dateStr: normalizedDateStr, p, ma,
                ten: String(d[5] || '').trim() || mvtDict[ma]?.ten || '',
                dvt: String(d[6] || '').trim() || mvtDict[ma]?.dvt || '',
                sl, da: maDa, tenda: tenDa, ncc_xuong, kho, vt, note, isTransfer,
            });
        });
    };

    pushTx(nhapRows, 'NHẬP');
    pushTx(xuatRows, 'XUẤT');

    const getTxPriority = (tx) => {
        if (tx.type === 'NHẬP' && !tx.isTransfer) return 1;
        if (tx.type === 'XUẤT' && tx.isTransfer) return 2;
        if (tx.type === 'NHẬP' && tx.isTransfer) return 3;
        return 4;
    };

    txList.sort((a, b) => {
        if (a.ts !== b.ts) return a.ts - b.ts;
        const pA = getTxPriority(a);
        const pB = getTxPriority(b);
        if (pA !== pB) return pA - pB;
        return a.order - b.order;
    });

    const invMap = new Map();
    const batchesMap = new Map();
    const locationDeficit = {};
    const transferPool = {};
    const logs = [];

    const buildTransferKey = (ma, p, ts) => {
        const pClean = String(p || '').trim().toUpperCase();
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
        batchesMap.get(key).push(batch);
    };

    for (const tx of txList) {
        logs.push(tx);
        const key = `${tx.ma}|${tx.kho}|${tx.vt}`;
        if (!invMap.has(key)) {
            invMap.set(key, { ma: tx.ma, ten: tx.ten, dvt: tx.dvt, kho: tx.kho, vt: tx.vt, nhap: 0, xuat: 0, ton: 0 });
            batchesMap.set(key, []);
        }
        const row = invMap.get(key);
        if (!row.ten && tx.ten) row.ten = tx.ten;
        if (!row.dvt && tx.dvt) row.dvt = tx.dvt;

        const batches = batchesMap.get(key);
        if (tx.type === 'NHẬP') {
            row.nhap += tx.sl;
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
                    pushBatchWithDeficit(key, { dateNum: tx.ts, dateStr: tx.dateStr, sl: needed });
                }
            } else if (tx.sl > EPS) {
                pushBatchWithDeficit(key, { dateNum: tx.ts, dateStr: tx.dateStr, sl: tx.sl });
            }
        } else {
            row.xuat += tx.sl;
            let deductLeft = tx.sl;
            const transferredSlices = [];
            if (batches.length > 1 && batches[0].dateNum > batches[batches.length - 1].dateNum) {
                batches.sort((a, b) => a.dateNum - b.dateNum);
            }
            while (batches.length > 0 && deductLeft > EPS) {
                const b = batches[0];
                if (b.sl <= deductLeft + EPS) {
                    transferredSlices.push({ dateNum: b.dateNum, dateStr: b.dateStr, sl: b.sl });
                    deductLeft = Math.max(0, deductLeft - b.sl);
                    batches.shift();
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
    }

    const nowTime = Date.now();
    const inventory = Array.from(invMap.values()).map((i) => {
        i.nhap = round3(i.nhap);
        i.xuat = round3(i.xuat);
        i.ton = round3(i.nhap - i.xuat);
        const rawBatches = (batchesMap.get(`${i.ma}|${i.kho}|${i.vt}`) || [])
            .filter((b) => b.sl > EPS)
            .map((b) => ({ dateNum: b.dateNum, dateStr: b.dateStr, sl: b.sl }))
            .sort((a, b) => a.dateNum - b.dateNum);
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
        const oldest = i.ton > 0 && batches[0] ? batches[0] : null;
        const ageDays = oldest && oldest.dateNum > 0
            ? Math.max(0, Math.floor((nowTime - oldest.dateNum) / 86400000))
            : 0;
        return { ...i, ageDays, oldestDate: oldest?.dateStr || formatTsDDMMYYYY(oldest?.dateNum) };
    });

    return { inventory, mvtList, logs, updatedAt: formatNowVN() };
}

async function fetchWarehouseStore(force = false) {
    const now = Date.now();
    if (!force && cachedStore && now - cachedAt < CACHE_TTL_MS) {
        pushLog('info', 'STORE_CACHE', { ageMs: now - cachedAt });
        return cachedStore;
    }

    const urlNhap = (process.env.NHAP || process.env.VITE_NHAP || '').trim();
    const urlXuat = (process.env.XUAT || process.env.VITE_XUAT || '').trim();
    const urlData = (process.env.DATA || process.env.VITE_DATA || '').trim();
    const urlMvt = (process.env.MVT_MOI || process.env.VITE_MVT_MOI || '').trim();

    const [nhapRows, xuatRows, dataRows, mvtRows] = await Promise.all([
        fetchCsvRows(urlNhap, 'NHAP'),
        fetchCsvRows(urlXuat, 'XUAT'),
        fetchCsvRows(urlData, 'DATA'),
        fetchCsvRows(urlMvt, 'MVT_MOI'),
    ]);

    cachedStore = buildStoreFromSheets({ nhapRows, xuatRows, dataRows, mvtRows });
    cachedAt = now;
    pushLog('info', 'STORE_READY', { inv: cachedStore.inventory.length, logs: cachedStore.logs.length });
    return cachedStore;
}

function groupByUnit(rows, valueKey = 'ton') {
    const map = new Map();
    for (const r of rows) {
        const rawUnit = String(r.dvt || 'CHƯA RÕ ĐVT').trim() || 'CHƯA RÕ ĐVT';
        const key = rawUnit.toUpperCase();
        const prev = map.get(key) || { label: rawUnit, total: 0 };
        prev.total += Number(r[valueKey]) || 0;
        map.set(key, prev);
    }
    return Array.from(map.values()).map((v) => ({ unit: v.label, total: round3(v.total) }));
}

function groupBalanceByUnit(nhapRows, xuatRows) {
    const map = new Map();
    const addRows = (rows, sign) => {
        for (const r of rows) {
            const rawUnit = String(r.dvt || 'CHƯA RÕ ĐVT').trim() || 'CHƯA RÕ ĐVT';
            const key = rawUnit.toUpperCase();
            const prev = map.get(key) || { label: rawUnit, total: 0 };
            prev.total += sign * (Number(r.sl) || 0);
            map.set(key, prev);
        }
    };
    addRows(nhapRows, 1);
    addRows(xuatRows, -1);
    return Array.from(map.values()).map((v) => ({ unit: v.label, total: round3(v.total) }));
}

function formatTotalsList(totals) {
    if (!totals.length) return '0';
    const sumAll = round3(totals.reduce((acc, item) => acc + (Number(item.total) || 0), 0));
    const breakdown = totals.map((t) => `${fmtNum(t.total)} ${t.unit}`).join(', ');
    return `${fmtNum(sumAll)} (trong đó ${breakdown})`;
}

function formatUnitTotals(totals) {
    if (!totals.length) return '0';
    return totals.map((t) => `${fmtNum(t.total)} ${t.unit}`).join(' | ');
}

function formatSummaryWithBreakdown(rows, valueKey = 'sl') {
    return formatTotalsList(groupByUnit(rows, valueKey));
}

function formatBalanceWithBreakdown(nhapRows, xuatRows) {
    return formatTotalsList(groupBalanceByUnit(nhapRows, xuatRows));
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

function normalizeFilterWorkshop(val) {
    if (!val) return null;
    if (Array.isArray(val)) return val.map((v) => normalizeWorkshop(v));
    return normalizeWorkshop(val);
}

// ===== BỘ TÍNH TOÁN & LỌC CHUYÊN SÂU CHO AI =====
function executeAnalyticsQuery(q, store) {
    const { inventory = [], logs = [], mvtList = [] } = store;
    const f = q?.filters || {};
    const dataset = q?.dataset || 'inventory';
    const groupBy = q?.groupBy || 'none';
    const sortBy = q?.sortBy || (dataset === 'inventory' ? 'ton_desc' : 'xuat_desc');
    const limit = Math.min(Math.max(Number(q?.limit) || 15, 1), 30);
    const label = q?.label || dataset.toUpperCase();

    if (dataset === 'mvt') {
        const rows = mvtList.filter((m) => {
            if (f.ma && !matchFieldLoose(m.ma, f.ma)) return false;
            if (f.ten && !matchFieldLoose(m.ten, f.ten)) return false;
            return true;
        });
        return {
            label,
            dataset: 'mvt',
            matchedCount: rows.length,
            items: rows.slice(0, limit).map((m) => ({
                ma: m.ma, ten: m.ten, quycach: m.quycach, dvt: m.dvt,
            })),
        };
    }

    if (dataset === 'inventory') {
        const rows = inventory.filter((i) => {
            if (Number(i.ton) <= 0) return false;
            if (f.ma && !matchFieldLoose(i.ma, f.ma)) return false;
            if (f.ten && !matchFieldLoose(i.ten, f.ten)) return false;
            if (f.kho && !matchFieldLoose(i.kho, f.kho)) return false;
            if (f.vt && !matchFieldLoose(i.vt, f.vt)) return false;
            if (typeof f.minAgeDays === 'number' && i.ageDays < f.minAgeDays) return false;
            if (typeof f.maxAgeDays === 'number' && i.ageDays > f.maxAgeDays) return false;
            if (typeof f.minQty === 'number' && i.ton < f.minQty) return false;
            if (typeof f.maxQty === 'number' && i.ton > f.maxQty) return false;
            return true;
        });

        const summaryTon = formatTotalsList(groupByUnit(rows, 'ton'));

        if (groupBy !== 'none') {
            const gMap = new Map();
            for (const r of rows) {
                const key = groupBy === 'ma' ? r.ma
                    : groupBy === 'kho' ? r.kho
                        : groupBy === 'vt' ? `${r.kho} | ${r.vt}`
                            : groupBy === 'dvt' ? (r.dvt || 'CHƯA RÕ ĐVT')
                                : r.ma;
                if (!gMap.has(key)) gMap.set(key, { key, name: groupBy === 'ma' ? r.ten : '', rows: [], maxAge: 0, tonSum: 0 });
                const g = gMap.get(key);
                g.rows.push(r);
                g.tonSum += r.ton;
                if (r.ageDays > g.maxAge) g.maxAge = r.ageDays;
            }
            const grouped = Array.from(gMap.values()).map((g) => {
                const locs = [...g.rows]
                    .sort((a, b) => b.ageDays - a.ageDays)
                    .slice(0, 6)
                    .map((r) => `${r.kho} | VT: ${r.vt} (${fmtNum(r.ton)} ${r.dvt || ''}, nhập: ${r.oldestDate})`);
                return {
                    key: g.key,
                    name: g.name,
                    count: g.rows.length,
                    tonSum: round3(g.tonSum),
                    tonText: formatTotalsList(groupByUnit(g.rows, 'ton')),
                    maxAgeDays: g.maxAge,
                    locations: locs,
                };
            });
            grouped.sort((a, b) => {
                if (sortBy === 'age_desc') return b.maxAgeDays - a.maxAgeDays;
                if (sortBy === 'ton_asc') return a.tonSum - b.tonSum;
                return b.tonSum - a.tonSum;
            });
            return {
                label,
                dataset: 'inventory',
                matchedCount: rows.length,
                totalTon: summaryTon,
                groupBy,
                items: grouped.slice(0, limit),
            };
        }

        const sorted = [...rows].sort((a, b) => {
            if (sortBy === 'age_desc') return b.ageDays - a.ageDays;
            if (sortBy === 'ton_asc') return a.ton - b.ton;
            return b.ton - a.ton;
        });
        return {
            label,
            dataset: 'inventory',
            matchedCount: rows.length,
            totalTon: summaryTon,
            items: sorted.slice(0, limit).map((r) => ({
                ma: r.ma, ten: r.ten, kho: r.kho, vt: r.vt,
                ton: `${fmtNum(r.ton)} ${r.dvt || ''}`.trim(),
                ageDays: r.ageDays, oldestDate: r.oldestDate,
            })),
        };
    }

    // dataset === 'logs'
    const fromObj = f.fromDate ? parseDateFlexible(f.fromDate) : null;
    const toObj = f.toDate ? parseDateFlexible(f.toDate) : null;
    const workshopNorm = normalizeFilterWorkshop(f.workshop);
    const includeTransfer = Boolean(f.includeTransfer);
    const txType = String(f.txType || 'ALL').toUpperCase();

    const rows = logs.filter((l) => {
        if (!includeTransfer && l.isTransfer) return false;
        if (txType === 'NHẬP' && l.type !== 'NHẬP') return false;
        if (txType === 'XUẤT' && l.type === 'NHẬP') return false;
        if (fromObj && (!l.ts || l.ts < fromObj.startMs)) return false;
        if (toObj && (!l.ts || l.ts > toObj.endMs)) return false;
        if (f.ma && !matchFieldLoose(l.ma, f.ma)) return false;
        if (f.ten && !matchFieldLoose(l.ten, f.ten)) return false;
        if (f.kho && !matchFieldLoose(l.kho, f.kho)) return false;
        if (f.vt && !matchFieldLoose(l.vt, f.vt)) return false;
        if (f.project && !matchFieldLoose(`${l.da} ${l.tenda}`, f.project)) return false;
        if (workshopNorm && !matchFieldLoose(l.ncc_xuong, workshopNorm)) return false;
        return true;
    });

    const nhapRows = rows.filter((l) => l.type === 'NHẬP');
    const xuatRows = rows.filter((l) => l.type !== 'NHẬP');

    const base = {
        label,
        dataset: 'logs',
        period: fromObj || toObj ? `${fromObj?.label || '...'} đến ${toObj?.label || '...'}` : 'Toàn thời gian',
        includeTransfer,
        matchedCount: rows.length,
        totalNhap: formatSummaryWithBreakdown(nhapRows, 'sl'),
        totalXuat: formatSummaryWithBreakdown(xuatRows, 'sl'),
        totalTon: formatBalanceWithBreakdown(nhapRows, xuatRows),
    };

    if (groupBy !== 'none') {
        const gMap = new Map();
        for (const l of rows) {
            let key = 'KHÁC';
            if (groupBy === 'project') key = (l.tenda || l.da || 'CHƯA RÕ DỰ ÁN').trim();
            else if (groupBy === 'workshop') key = (l.ncc_xuong || 'CHƯA RÕ XƯỞNG/NCC').trim();
            else if (groupBy === 'ma') key = `${l.ma}${l.ten ? ` - ${l.ten}` : ''}`;
            else if (groupBy === 'kho') key = l.kho;
            else if (groupBy === 'dvt') key = l.dvt || 'CHƯA RÕ ĐVT';
            else if (groupBy === 'month') {
                const d = l.ts ? new Date(l.ts) : null;
                key = d ? `${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}` : 'KHÔNG RÕ';
            }
            if (!gMap.has(key)) gMap.set(key, { key, nhap: [], xuat: [], nhapSum: 0, xuatSum: 0 });
            const g = gMap.get(key);
            if (l.type === 'NHẬP') {
                g.nhap.push(l);
                g.nhapSum += l.sl;
            } else {
                g.xuat.push(l);
                g.xuatSum += l.sl;
            }
        }
        const grouped = Array.from(gMap.values()).map((g) => ({
            key: g.key,
            nhapSum: round3(g.nhapSum),
            xuatSum: round3(g.xuatSum),
            tonSum: round3(g.nhapSum - g.xuatSum),
            nhapText: formatSummaryWithBreakdown(g.nhap, 'sl'),
            xuatText: formatSummaryWithBreakdown(g.xuat, 'sl'),
            tonText: formatBalanceWithBreakdown(g.nhap, g.xuat),
        }));
        grouped.sort((a, b) => {
            if (sortBy === 'nhap_desc') return b.nhapSum - a.nhapSum;
            if (sortBy === 'ton_desc') return b.tonSum - a.tonSum;
            if (sortBy === 'ton_asc') return a.tonSum - b.tonSum;
            return b.xuatSum - a.xuatSum;
        });
        return { ...base, groupBy, items: grouped.slice(0, limit) };
    }

    return base;
}

function formatAnalyticsFallback(results, updatedAt) {
    const lines = [];
    for (const r of results) {
        lines.push(`${r.label} (${r.matchedCount} dòng)`);
        if (r.dataset === 'inventory') {
            lines.push(`Tổng tồn: ${r.totalTon}`);
            for (const it of r.items || []) {
                if (r.groupBy) {
                    lines.push(`- ${it.key}${it.name ? ` (${it.name})` : ''}: ${it.tonText} | tồn lâu nhất ${it.maxAgeDays}d`);
                    for (const loc of it.locations || []) lines.push(`  + ${loc}`);
                } else {
                    lines.push(`- ${it.ma} | ${it.kho} | VT: ${it.vt} | ${it.ton} | ${it.ageDays}d (nhập: ${it.oldestDate})`);
                }
            }
        } else if (r.dataset === 'logs') {
            lines.push(`Kỳ: ${r.period} (${r.includeTransfer ? 'gồm chuyển kho' : 'ẩn chuyển kho'})`);
            lines.push(`Tổng nhập: ${r.totalNhap}`);
            lines.push(`Tổng xuất: ${r.totalXuat}`);
            lines.push(`Tổng tồn: ${r.totalTon}`);
            for (const it of r.items || []) {
                lines.push(`- ${it.key}: Nhập ${it.nhapText} | Xuất ${it.xuatText} | Tồn ${it.tonText}`);
            }
        } else if (r.dataset === 'mvt') {
            for (const it of r.items || []) {
                lines.push(`- ${it.ma} | ${it.ten} | QC: ${it.quycach}`);
            }
        }
        lines.push('');
    }
    lines.push(`Cập nhật: ${updatedAt}`);
    return truncateLines(lines);
}

async function summarizeAnalyticsWithGemini(rawText, results, updatedAt) {
    const prompt = [
        'Bạn là trợ lý kho sơn DDC trên Zalo. Hãy trả lời câu hỏi của người dùng dựa 100% trên dữ liệu JSON đã được tính toán chính xác dưới đây.',
        'Yêu cầu bắt buộc:',
        '- Tuyệt đối KHÔNG thay đổi, làm tròn lại hay tự bịa thêm số liệu.',
        '- Nếu là câu hỏi vị trí lấy hàng để xuất, liệt kê rõ từng mã, kho, vị trí (VT), số lượng tồn, ngày nhập và ưu tiên gợi ý lấy lô nhập cũ nhất trước (FIFO). Nếu mã nào không có trong JSON thì báo rõ chưa có tồn kho.',
        '- Giữ đúng định dạng ngày DD-MM-YYYY và tách rõ đơn vị tính (Lít, Kg...).',
        '- KHÔNG dùng bất kỳ ký tự Markdown nào (không dùng **, *, #, bảng Markdown). Chỉ dùng văn bản thuần và gạch đầu dòng "- ". Tối đa 1600 ký tự.',
        `- Luôn chốt cuối bằng dòng: "Cập nhật: ${updatedAt}".`,
        '',
        `Câu hỏi: ${rawText}`,
        `Dữ liệu đã tính:\n${JSON.stringify(results)}`,
    ].join('\n');

    const res = await callGeminiRaw(prompt, {
        jsonMode: false,
        timeoutMs: GEMINI_SUMMARY_TIMEOUT_MS,
        temperature: 0.2,
    });
    if (res.ok && res.text) {
        const cleanText = stripMarkdownForZalo(res.text);
        return truncateLines(cleanText.split('\n'));
    }
    return formatAnalyticsFallback(results, updatedAt);
}

function handleCommand(cmd, store, geminiInfo = null) {
    const { inventory = [], mvtList = [], logs = [], updatedAt = 'Chưa rõ' } = store;
    const nonTransferLogs = logs.filter((l) => !l.isTransfer);

    if (cmd.type === 'GREETING') return HELP_TEXT;
    if (cmd.type === 'SYNC') return `Mốc đồng bộ gần nhất: ${updatedAt}`;
    if (cmd.type === 'INVALID') return `${cmd.reason}\n\n${HELP_TEXT}`;
    if (cmd.type === 'UNKNOWN') {
        const hint = geminiInfo && geminiInfo.status !== 'ok'
            ? `\n[Trạng thái Gemini: ${geminiInfo.model}/${geminiInfo.status}${geminiInfo.error ? ` - ${geminiInfo.error}` : ''}]`
            : '';
        return `Chưa hiểu "${cmd.rawText}".${hint}\n\n${HELP_TEXT}`;
    }

    if (cmd.type === 'TON') {
        const rows = inventory.filter((i) => i.ma === cmd.code && Number(i.ton) > 0);
        if (!rows.length) return `Không có tồn kho cho mã VT ${cmd.code} (cập nhật: ${updatedAt}).`;
        return truncateLines([
            `TON ${cmd.code} — ${rows[0].ten || ''}`,
            `Tổng theo ĐVT: ${formatUnitTotals(groupByUnit(rows, 'ton'))}`,
            ...rows.map((r) => `- ${r.kho} | VT: ${r.vt} | ${fmtNum(r.ton)} ${r.dvt || ''} | ${r.ageDays}d (nhập: ${r.oldestDate})`),
            `Cập nhật: ${updatedAt}`,
        ]);
    }

    if (cmd.type === 'TONDA') {
        const q = cmd.project;
        const rows = nonTransferLogs.filter((l) => includesLoose(`${l.da} ${l.tenda}`, q));
        if (!rows.length) return `Không tìm thấy giao dịch cho dự án "${cmd.project}".`;
        const nhapRows = rows.filter((l) => l.type === 'NHẬP');
        const xuatRows = rows.filter((l) => l.type !== 'NHẬP');
        return [
            `TONDA ${cmd.project} (${rows.length} dòng, ẩn chuyển kho)`,
            `Tổng nhập: ${formatSummaryWithBreakdown(nhapRows, 'sl')}`,
            `Tổng xuất: ${formatSummaryWithBreakdown(xuatRows, 'sl')}`,
            `Tổng tồn: ${formatBalanceWithBreakdown(nhapRows, xuatRows)}`,
            `Cập nhật: ${updatedAt}`,
        ].join('\n');
    }

    if (cmd.type === 'KHU') {
        const isExactVt = inventory.some((i) => Number(i.ton) > 0 && i.vt === cmd.zone);
        const rows = inventory.filter((i) =>
            Number(i.ton) > 0 && (isExactVt ? i.vt === cmd.zone : i.kho.includes(cmd.zone))
        );
        if (!rows.length) return `Khu/vị trí ${cmd.zone} hiện không có tồn kho.`;
        return truncateLines([
            `KHU ${cmd.zone} (${rows.length} dòng)`,
            `Tổng theo ĐVT: ${formatUnitTotals(groupByUnit(rows, 'ton'))}`,
            ...rows.map((r) => `- ${r.ma} | ${r.kho} | VT: ${r.vt} | ${fmtNum(r.ton)} ${r.dvt || ''}`),
            `Cập nhật: ${updatedAt}`,
        ]);
    }

    if (cmd.type === 'TIM') {
        const matches = mvtList.filter((m) => includesLoose(`${m.ma} ${m.ten}`, cmd.keyword));
        if (!matches.length) return `Không tìm thấy danh mục VT khớp "${cmd.keyword}".`;
        return truncateLines([
            `TIM "${cmd.keyword}" (${matches.length} kết quả):`,
            ...matches.slice(0, 15).map((m) => `- ${m.ma} | ${m.ten} (${m.dvt1} / ${m.slqd} / ${m.dvt2})`),
        ]);
    }

    if (cmd.type === 'TRACUU') {
        const matches = mvtList
            .filter((m) => includesLoose(`${m.ma} ${m.ten}`, cmd.query))
            .sort((a, b) => (a.ma === cmd.query ? 0 : 1) - (b.ma === cmd.query ? 0 : 1));
        if (!matches.length) return `Không tìm thấy quy cách đóng gói cho "${cmd.query}" (cập nhật: ${updatedAt}).`;
        const lines = matches.slice(0, 15).map((m) =>
            `- ${m.ma} | ${m.ten}\n  Quy cách: ${m.dvt1 || 'N/A'} (${m.slqd || 'N/A'} ${m.dvt2 || 'N/A'}) | ĐVT chuẩn: ${m.dvt2 || 'N/A'}`
        );
        return truncateLines([`TRACUU "${cmd.query}" (${matches.length} kết quả):`, ...lines, `Cập nhật: ${updatedAt}`]);
    }

    if (cmd.type === 'BC_ALL' || cmd.type === 'BCX') {
        const rows = nonTransferLogs.filter((l) => {
            if (!l.ts || l.ts < cmd.from.startMs || l.ts > cmd.to.endMs) return false;
            if (cmd.type === 'BCX' && !includesLoose(l.ncc_xuong, cmd.workshop)) return false;
            return true;
        });
        const title = cmd.type === 'BC_ALL'
            ? `BC ALL (${cmd.from.label} đến ${cmd.to.label})`
            : `BCX ${cmd.workshop} (${cmd.from.label} đến ${cmd.to.label})`;
        const nhapRows = rows.filter((l) => l.type === 'NHẬP');
        const xuatRows = rows.filter((l) => l.type !== 'NHẬP');
        return [
            title,
            `Số dòng: ${rows.length} (ẩn chuyển kho)`,
            `Tổng nhập: ${formatSummaryWithBreakdown(nhapRows, 'sl')}`,
            `Tổng xuất: ${formatSummaryWithBreakdown(xuatRows, 'sl')}`,
            `Tổng tồn: ${formatBalanceWithBreakdown(nhapRows, xuatRows)}`,
            `Cập nhật: ${updatedAt}`,
        ].join('\n');
    }

    return HELP_TEXT;
}

async function sendZaloMessage(chatId, text) {
    const token = process.env.ZALO_BOT_TOKEN;
    if (!token) {
        pushLog('error', 'ZALO_NO_TOKEN');
        throw new Error('Missing ZALO_BOT_TOKEN');
    }
    const res = await fetch(`https://bot-api.zaloplatforms.com/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text }),
    });
    if (!res.ok) {
        const errText = await res.text();
        pushLog('error', 'ZALO_SEND_ERR', { status: res.status, err: errText.slice(0, 200) });
        throw new Error(`Zalo sendMessage failed (${res.status}): ${errText}`);
    }
    pushLog('info', 'ZALO_SENT', { chatId: String(chatId), len: text.length });
}

export default async function handler(req, res) {
    const secretEnv = process.env.ZALO_WEBHOOK_SECRET || '';

    if (req.method === 'GET') {
        if (req.query?.logs === '1') {
            const qSecret = String(req.query?.secret || '');
            if (secretEnv && !timingSafeEqualStr(qSecret, secretEnv)) {
                return res.status(401).json({ ok: false, error: 'Unauthorized' });
            }
            return res.status(200).json({
                ok: true,
                count: logHistory.length,
                hasGeminiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
                geminiModels: getGeminiModelCandidates(),
                logs: logHistory,
            });
        }
        pushLog('info', 'HEALTH');
        return res.status(200).json({ ok: true, service: 'zalo-warehouse-bot' });
    }

    if (req.method !== 'POST') {
        pushLog('warn', 'METHOD_ERR', { method: req.method });
        return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }

    const headerSecret = req.headers['x-bot-api-secret-token'] || req.headers['x-zalo-bot-secret-token'] || '';
    if (secretEnv && !timingSafeEqualStr(headerSecret, secretEnv)) {
        pushLog('warn', 'AUTH_ERR');
        return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }

    const payload = req.body || {};
    const message = payload.message || payload.result?.message || payload;
    const chatId = message?.chat?.id ?? payload?.chat_id ?? payload?.sender?.id;
    const rawText = message?.text ?? payload?.text ?? '';
    const eventId = message?.message_id ?? payload?.event_id ?? payload?.update_id ?? '';

    pushLog('info', 'IN_MSG', {
        eventId: String(eventId || ''),
        chatId: chatId ? String(chatId) : null,
        text: String(rawText),
    });

    if (isDuplicateEvent(String(eventId))) {
        pushLog('info', 'DEDUP', { eventId: String(eventId) });
        return res.status(200).json({ ok: true, deduped: true });
    }

    try {
        let cmd = parseCommand(rawText);
        let reply = '';
        let geminiInfo = null;

        if (cmd.type === 'UNKNOWN') {
            const planned = await planWithGemini(rawText);
            geminiInfo = planned.gemini;

            if (planned.ok && planned.plan) {
                const { mode } = planned.plan;
                pushLog('info', 'AI_PLAN', { mode, queries: planned.plan.queries?.length || 0 });

                if (mode === 'chat' && planned.plan.reply) {
                    reply = stripMarkdownForZalo(planned.plan.reply);
                } else if (mode === 'command' && planned.plan.command) {
                    const mapped = parseCommand(planned.plan.command);
                    if (mapped.type !== 'UNKNOWN') {
                        cmd = mapped;
                        const store = ['GREETING', 'INVALID'].includes(cmd.type)
                            ? { inventory: [], mvtList: [], logs: [], updatedAt: null }
                            : await fetchWarehouseStore(cmd.type === 'SYNC');
                        reply = handleCommand(cmd, store, geminiInfo);
                    }
                } else if (mode === 'analytics' && Array.isArray(planned.plan.queries) && planned.plan.queries.length) {
                    const store = await fetchWarehouseStore(false);
                    const results = planned.plan.queries.slice(0, 5).map((q) => executeAnalyticsQuery(q, store));
                    reply = await summarizeAnalyticsWithGemini(rawText, results, store.updatedAt);
                    cmd = { type: 'AI_ANALYTICS' };
                }
            }
        }

        if (!reply) {
            const store = ['GREETING', 'INVALID', 'UNKNOWN'].includes(cmd.type)
                ? { inventory: [], mvtList: [], logs: [], updatedAt: null }
                : await fetchWarehouseStore(cmd.type === 'SYNC');
            reply = handleCommand(cmd, store, geminiInfo);
        }

        pushLog('info', 'CMD_DONE', { type: cmd.type, geminiStatus: geminiInfo?.status || null });
        if (chatId) await sendZaloMessage(chatId, reply);
        return res.status(200).json({ ok: true, cmdType: cmd.type, gemini: geminiInfo });
    } catch (err) {
        const msg = err?.message || String(err);
        pushLog('error', 'FATAL', { err: msg });
        if (chatId) {
            try {
                await sendZaloMessage(chatId, `Hệ thống đang bận truy xuất dữ liệu kho (${msg}).`);
            } catch {
                // ignore
            }
        }
        return res.status(200).json({ ok: false, error: msg });
    }
}