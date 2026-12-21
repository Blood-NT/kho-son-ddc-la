import crypto from 'node:crypto';
import Papa from 'papaparse';

const DEDUP_TTL_MS = 5 * 60 * 1000;
const CACHE_TTL_MS = 30 * 1000;
const GEMINI_TIMEOUT_MS = 6000;
const MAX_LOG_HISTORY = 100;

const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash-lite'];

const seenEvents = new Map();
const logHistory = [];
let cachedStore = null;
let cachedAt = 0;

const WORKSHOP_ALIASES = {
    'TP2-LA5': 'THÀNH PHẨM 2 LA5',
    'TP3-LA5': 'THÀNH PHẨM 3 - LA5',
};

const GREETINGS = new Set([
    'HI', 'HELLO', 'HEY', 'START', 'XIN CHAO', 'CHAO', 'ALO', 'HELP', '/HELP', '/START',
]);

const HELP_TEXT = [
    'Xin chào! Tôi là Bot tra cứu kho sơn DDC.',
    'Gửi lệnh hoặc hỏi tự nhiên (ngày dạng DD-MM-YYYY):',
    '- TON <mã VT> : Tồn kho theo mã (VD: TON 11000307)',
    '- TONDA <mã DA> : Nhập/xuất/tồn theo dự án (VD: TONDA HUNG VUONG)',
    '- BCX <xưởng> FROM <từ> TO <đến> : Báo cáo xưởng theo ngày (VD: BCX TP2-LA5 FROM 01-12-2026 TO 21-12-2026)',
    '- BC ALL FROM <từ> TO <đến> : Báo cáo toàn bộ (VD: BC ALL FROM 01-12-2026 TO 31-12-2026)',
    '- TIM <từ khóa> : Tìm mã/tên sơn',
    '- TRACUU <mã/tên> : Quy cách & đóng gói sơn (VD: TRACUU 11000307)',
    '- KHU <vị trí/kho> : Xem hàng theo vị trí hoặc kho (VD: KHU A1)',
    '- SYNC : Mốc đồng bộ dữ liệu gần nhất',
    '- HELP : Xem lại hướng dẫn này',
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
    const entry = {
        time: formatNowVN(),
        level,
        step,
        ...meta,
    };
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
    const key = raw.trim().toUpperCase().replace(/\s+/g, ' ');
    return WORKSHOP_ALIASES[key] || raw.trim();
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
    const list = [primary, ...GEMINI_FALLBACK_MODELS].filter(Boolean);
    return Array.from(new Set(list));
}

async function callGeminiModel(model, apiKey, promptText) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const t0 = Date.now();

    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
        body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: promptText }] }],
            generationConfig: { temperature: 0, responseMimeType: 'application/json' },
        }),
    });

    const elapsedMs = Date.now() - t0;
    const bodyText = await res.text();

    if (!res.ok) {
        pushLog('error', 'GEMINI_HTTP_ERR', {
            model,
            status: res.status,
            elapsedMs,
            err: bodyText.slice(0, 250),
        });
        return {
            ok: false,
            statusCode: res.status,
            status: `http_${res.status}`,
            model,
            elapsedMs,
            error: bodyText.slice(0, 200),
        };
    }

    const data = JSON.parse(bodyText);
    const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawJson || '{}');
    const cmdText = typeof parsed?.command === 'string' ? parsed.command.trim() : '';

    if (!cmdText) {
        pushLog('warn', 'GEMINI_NULL_CMD', { model, elapsedMs });
        return { ok: true, mapped: null, status: 'null_command', model, elapsedMs, error: null };
    }

    const mapped = parseCommand(cmdText);
    if (mapped.type === 'UNKNOWN') {
        pushLog('warn', 'GEMINI_UNPARSED', { model, elapsedMs, cmdText });
        return { ok: true, mapped: null, status: 'unparsed', model, elapsedMs, error: cmdText };
    }

    pushLog('info', 'GEMINI_OK', { model, elapsedMs, cmdText, mappedType: mapped.type });
    return { ok: true, mapped, status: 'ok', model, cmdText, elapsedMs, error: null };
}

async function resolveUnknownWithGemini(rawText) {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const candidates = getGeminiModelCandidates();
    const primaryModel = candidates[0] || GEMINI_DEFAULT_MODEL;

    if (!apiKey) {
        pushLog('warn', 'GEMINI_SKIP', { reason: 'missing_GEMINI_API_KEY', model: primaryModel });
        return { mapped: null, status: 'missing_key', model: primaryModel, error: null };
    }

    const todayVN = formatNowVN().split(' ')[1];
    const systemPrompt = [
        'Bạn là bộ chuyển câu hỏi tiếng Việt sang lệnh tra cứu kho sơn DDC.',
        `Ngày hiện tại (VN): ${todayVN}.`,
        'Chỉ trả về JSON hợp lệ dạng {"command":"..."} hoặc {"command":null}.',
        'Các lệnh hợp lệ:',
        '- HELP',
        '- SYNC',
        '- TON <mã VT>',
        '- TONDA <tên/mã dự án>',
        '- TRACUU <mã/tên sơn>',
        '- TIM <từ khóa>',
        '- KHU <vị trí/kho>',
        '- BC ALL FROM DD-MM-YYYY TO DD-MM-YYYY',
        '- BCX <xưởng> FROM DD-MM-YYYY TO DD-MM-YYYY (alias: TP2-LA5, TP3-LA5)',
        'Không tự bịa số liệu, không giải thích ngoài JSON.',
    ].join('\n');
    const promptText = `${systemPrompt}\n\nTin nhắn: ${rawText}`;

    const tried = [];
    for (let i = 0; i < candidates.length; i++) {
        const model = candidates[i];
        try {
            const r = await callGeminiModel(model, apiKey, promptText);
            tried.push({ model, status: r.status, elapsedMs: r.elapsedMs });

            if (r.ok) {
                return {
                    mapped: r.mapped || null,
                    status: r.status,
                    model,
                    cmdText: r.cmdText || null,
                    error: r.error || null,
                    tried,
                };
            }

            if (r.statusCode === 404 && i < candidates.length - 1) {
                pushLog('warn', 'GEMINI_RETRY_404', { from: model, to: candidates[i + 1] });
                continue;
            }

            return {
                mapped: null,
                status: r.status,
                model,
                error: r.error,
                tried,
            };
        } catch (err) {
            const msg = err?.message || String(err);
            pushLog('error', 'GEMINI_EXC', { model, err: msg });
            tried.push({ model, status: 'exception', error: msg });
            return { mapped: null, status: 'exception', model, error: msg, tried };
        }
    }

    return { mapped: null, status: 'http_404', model: primaryModel, error: 'All models returned 404', tried };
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

    const itemFirstImport = {};
    const txList = [];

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

            if (type === 'NHẬP' && !isTransfer && ts > 0) {
                if (!itemFirstImport[ma] || ts < itemFirstImport[ma].dateNum) {
                    itemFirstImport[ma] = { dateNum: ts, dateStr: normalizedDateStr };
                }
            }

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

    txList.sort((a, b) => {
        if (a.ts !== b.ts) return a.ts - b.ts;
        if (a.isTransfer && b.isTransfer) {
            if (a.type === 'XUẤT' && b.type === 'NHẬP') return -1;
            if (a.type === 'NHẬP' && b.type === 'XUẤT') return 1;
        }
        return a.order - b.order;
    });

    const invMap = new Map();
    const batchesMap = new Map();
    const transferPool = {};
    const logs = [];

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
                const transferKey = `${tx.ma}|${tx.p}`;
                const pool = transferPool[transferKey] || transferPool[tx.p];
                let needed = tx.sl;
                if (pool && pool.length > 0) {
                    while (pool.length > 0 && needed > 0) {
                        const slice = pool[0];
                        if (slice.sl <= needed) {
                            batches.push({ dateNum: slice.dateNum, dateStr: slice.dateStr, sl: slice.sl });
                            needed -= slice.sl;
                            pool.shift();
                        } else {
                            batches.push({ dateNum: slice.dateNum, dateStr: slice.dateStr, sl: needed });
                            slice.sl -= needed;
                            needed = 0;
                        }
                    }
                }
                if (needed > 0) {
                    const fb = itemFirstImport[tx.ma] || { dateNum: tx.ts, dateStr: tx.dateStr };
                    batches.push({ dateNum: fb.dateNum, dateStr: fb.dateStr, sl: needed });
                }
            } else {
                batches.push({ dateNum: tx.ts, dateStr: tx.dateStr, sl: tx.sl });
            }
        } else {
            row.xuat += tx.sl;
            let deductLeft = tx.sl;
            const transferredSlices = [];
            if (batches.length > 1 && batches[0].dateNum > batches[batches.length - 1].dateNum) {
                batches.sort((a, b) => a.dateNum - b.dateNum);
            }
            while (batches.length > 0 && deductLeft > 0) {
                const b = batches[0];
                if (b.sl <= deductLeft) {
                    transferredSlices.push({ dateNum: b.dateNum, dateStr: b.dateStr, sl: b.sl });
                    deductLeft -= b.sl;
                    batches.shift();
                } else {
                    transferredSlices.push({ dateNum: b.dateNum, dateStr: b.dateStr, sl: deductLeft });
                    b.sl -= deductLeft;
                    deductLeft = 0;
                }
            }
            if (deductLeft > 0) {
                const fb = itemFirstImport[tx.ma] || { dateNum: tx.ts, dateStr: tx.dateStr };
                transferredSlices.push({ dateNum: fb.dateNum, dateStr: fb.dateStr, sl: deductLeft });
            }
            if (tx.isTransfer) {
                const transferKey = `${tx.ma}|${tx.p}`;
                if (!transferPool[transferKey]) transferPool[transferKey] = [];
                transferPool[transferKey].push(...transferredSlices);
                if (!transferPool[tx.p]) transferPool[tx.p] = [];
                transferPool[tx.p].push(...transferredSlices);
            }
        }
    }

    const nowTime = Date.now();
    const inventory = Array.from(invMap.values()).map((i) => {
        i.nhap = round3(i.nhap);
        i.xuat = round3(i.xuat);
        i.ton = round3(i.nhap - i.xuat);
        const batches = (batchesMap.get(`${i.ma}|${i.kho}|${i.vt}`) || []).sort((a, b) => a.dateNum - b.dateNum);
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
    const sumStr = sumAll.toLocaleString('vi-VN', { maximumFractionDigits: 3 });
    const breakdown = totals
        .map((t) => `${t.total.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} ${t.unit}`)
        .join(', ');
    return `${sumStr} (trong đó ${breakdown})`;
}

function formatUnitTotals(totals) {
    if (!totals.length) return '0';
    return totals
        .map((t) => `${t.total.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} ${t.unit}`)
        .join(' | ');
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
            ...rows.map((r) => `- ${r.kho} | VT: ${r.vt} | ${round3(r.ton).toLocaleString('vi-VN', { maximumFractionDigits: 3 })} ${r.dvt || ''} | ${r.ageDays}d (nhập: ${r.oldestDate})`),
            `Cập nhật: ${updatedAt}`,
        ]);
    }

    if (cmd.type === 'TONDA') {
        const q = cmd.project.toLowerCase();
        const rows = nonTransferLogs.filter(
            (l) => (l.da || '').toLowerCase().includes(q) || (l.tenda || '').toLowerCase().includes(q)
        );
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
            ...rows.map((r) => `- ${r.ma} | ${r.kho} | VT: ${r.vt} | ${round3(r.ton).toLocaleString('vi-VN', { maximumFractionDigits: 3 })} ${r.dvt || ''}`),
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
            .sort((a, b) => (a.ma === cmd.query ? 0 : 1) - (b.ma === cmd.query ? 0 : 1));
        if (!matches.length) return `Không tìm thấy quy cách đóng gói cho "${cmd.query}" (cập nhật: ${updatedAt}).`;
        const lines = matches.slice(0, 15).map((m) =>
            `- ${m.ma} | ${m.ten}\n  Quy cách: ${m.dvt1 || 'N/A'} (${m.slqd || 'N/A'} ${m.dvt2 || 'N/A'}) | ĐVT chuẩn: ${m.dvt2 || 'N/A'}`
        );
        return truncateLines([`TRACUU "${cmd.query}" (${matches.length} kết quả):`, ...lines, `Cập nhật: ${updatedAt}`]);
    }

    if (cmd.type === 'BC_ALL' || cmd.type === 'BCX') {
        const workshopQ = cmd.type === 'BCX' ? String(cmd.workshop || '').trim().toLowerCase() : '';
        const rows = nonTransferLogs.filter((l) => {
            if (!l.ts || l.ts < cmd.from.startMs || l.ts > cmd.to.endMs) return false;
            if (cmd.type === 'BCX' && !String(l.ncc_xuong || '').toLowerCase().includes(workshopQ)) return false;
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
        let geminiInfo = null;

        if (cmd.type === 'UNKNOWN') {
            geminiInfo = await resolveUnknownWithGemini(rawText);
            if (geminiInfo.mapped) cmd = geminiInfo.mapped;
        }

        pushLog('info', 'CMD', { type: cmd.type, geminiStatus: geminiInfo?.status || null, geminiModel: geminiInfo?.model || null });

        const store = ['GREETING', 'INVALID', 'UNKNOWN'].includes(cmd.type)
            ? { inventory: [], mvtList: [], logs: [], updatedAt: null }
            : await fetchWarehouseStore(cmd.type === 'SYNC');

        const reply = handleCommand(cmd, store, geminiInfo);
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