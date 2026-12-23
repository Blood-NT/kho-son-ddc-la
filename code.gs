const ADMIN_EMAIL = 'sonnt@daidung.vn'; // Email Super Admin mặc định
const SS_ID = '1VT4cdLrw9iOJPXwBtOMFGnD5w0JdWINLi2BdqcPBF3s';
const MSDS_FOLDER_ID = '1EVcrmQgQkKokpSr71Toqr8WCikkQM2FW'; // Thư mục Google Drive lưu file MSDS

// --- HÀM LẤY DANH SÁCH PHÂN QUYỀN TỪ SHEET 'PHÂN QUYỀN' (CÓ CACHE) ---
function getPermissionsData(optSs) {
    const cache = CacheService.getScriptCache();
    const cached = cache.get('CACHE_PERMS_DATA');
    if (cached) {
        try {
            return JSON.parse(cached);
        } catch (e) { }
    }

    let ss = optSs || SpreadsheetApp.openById(SS_ID);
    let sheet = ss.getSheetByName('PHÂN QUYỀN');
    if (!sheet) {
        sheet = ss.insertSheet('PHÂN QUYỀN');
    }
    let values = sheet.getDataRange().getValues();
    if (values.length <= 1 || !values[0][0]) {
        sheet.clear();
        sheet.appendRow(['EMAIL', 'HỌ TÊN', 'VAI TRÒ', 'GHI CHÚ']);
        sheet.appendRow([ADMIN_EMAIL, 'Nguyễn Thanh Sơn (Chính)', 'ADMIN', 'Quản trị viên tối cao']);
        values = sheet.getDataRange().getValues();
    }

    let users = [];
    let adminEmails = [ADMIN_EMAIL.toLowerCase().trim()];

    for (let i = 1; i < values.length; i++) {
        let email = (values[i][0] || '').toString().trim().toLowerCase();
        let name = (values[i][1] || '').toString().trim();
        let role = (values[i][2] || 'ADMIN').toString().trim().toUpperCase();
        let note = (values[i][3] || '').toString().trim();
        if (email) {
            users.push({ email: email, name: name, role: role, note: note });
            if (role === 'ADMIN') {
                adminEmails.push(email);
            }
        }
    }
    adminEmails = [...new Set(adminEmails)];
    const res = { users: users, adminEmails: adminEmails };
    try {
        cache.put('CACHE_PERMS_DATA', JSON.stringify(res), 1200); // Lưu 20 phút
    } catch (e) { }
    return res;
}

// --- HỖ TRỢ BỘ NHỚ ĐỆM DỮ LIỆU LỚN (>100KB) TRÊN GOOGLE APPS SCRIPT ---
function setBigCache(cache, key, obj, expirationInSeconds) {
    try {
        const str = JSON.stringify(obj);
        const CHUNK_SIZE = 30000; // 30,000 ký tự đảm bảo an toàn tuyệt đối (<90KB) cho UTF-8 tiếng Việt
        const numChunks = Math.ceil(str.length / CHUNK_SIZE);
        const entries = {};
        entries[key + '_count'] = String(numChunks);
        for (let i = 0; i < numChunks; i++) {
            entries[key + '_' + i] = str.substring(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        }
        cache.putAll(entries, expirationInSeconds);
    } catch (e) {
        console.warn('Lỗi setBigCache:', e);
    }
}

function getBigCache(cache, key) {
    try {
        const countStr = cache.get(key + '_count');
        if (!countStr) return null;
        const numChunks = parseInt(countStr, 10);
        const keys = [];
        for (let i = 0; i < numChunks; i++) keys.push(key + '_' + i);
        const chunkMap = cache.getAll(keys);
        let str = '';
        for (let i = 0; i < numChunks; i++) {
            const chunk = chunkMap[key + '_' + i];
            if (!chunk) return null;
            str += chunk;
        }
        return JSON.parse(str);
    } catch (e) {
        return null;
    }
}

function clearBigCache(cache, key) {
    try {
        const countStr = cache.get(key + '_count');
        if (countStr) {
            const numChunks = parseInt(countStr, 10);
            const keys = [key + '_count'];
            for (let i = 0; i < numChunks; i++) {
                keys.push(key + '_' + i);
            }
            cache.removeAll(keys);
        }
    } catch (e) { }
}

// --- PHÂN TÍCH TÊN FILE MSDS THEO CẤU TRÚC "MVT-PARTA/B-VI/EN" ---
function parseMsdsFileEntry(rawName, fileId, fileUrl, parentFolderName) {
    if (!rawName) return null;
    // Bỏ đuôi file (.pdf, .docx...) và hậu tố bản sao Google Drive như (1), (2)
    let cleanBase = rawName
        .replace(/\.[^/.]+$/, '')
        .replace(/\(\d+\)\s*$/, '')
        .trim()
        .toUpperCase();
    if (!cleanBase) return null;

    // Tách theo dấu gạch ngang hoặc gạch dưới; nếu không có thì tách theo khoảng trắng
    let rawSegments = cleanBase.split(/[-_]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (rawSegments.length === 1 && /\s+/.test(rawSegments[0])) {
        rawSegments = rawSegments[0].split(/\s+/).filter(Boolean);
    }

    // Bỏ tiền tố MSDS / SDS ở đầu nếu người dùng đặt tên kiểu "MSDS-11000301-PARTA-VI"
    if (rawSegments.length > 1 && (rawSegments[0] === 'MSDS' || rawSegments[0] === 'SDS')) {
        rawSegments.shift();
    }

    let part = '';
    let lang = '';

    const matchLangToken = function (tok) {
        if (tok === 'VI' || tok === 'VN' || tok === 'VIE' || tok === 'TV' || tok === 'TIENG VIET' || tok === 'TIẾNG VIỆT') return 'VI';
        if (tok === 'EN' || tok === 'ENG' || tok === 'ENGLISH' || tok === 'TA' || tok === 'TIENG ANH' || tok === 'TIẾNG ANH') return 'EN';
        return '';
    };

    const matchPartToken = function (tok) {
        if (tok === 'PARTA' || tok === 'PART A' || tok === 'COMPA' || tok === 'COMP A' || tok === 'PHAN A' || tok === 'PHẦN A' || tok === 'PA' || tok === 'A') return 'PART A';
        if (tok === 'PARTB' || tok === 'PART B' || tok === 'COMPB' || tok === 'COMP B' || tok === 'PHAN B' || tok === 'PHẦN B' || tok === 'PB' || tok === 'B') return 'PART B';
        if (tok === 'PARTC' || tok === 'PART C' || tok === 'COMPC' || tok === 'COMP C' || tok === 'PHAN C' || tok === 'PHẦN C' || tok === 'PC' || tok === 'C') return 'PART C';
        return '';
    };

    // Bóc tách các hậu tố PART / NGÔN NGỮ từ phải sang trái để bảo toàn trọn vẹn Mã VT (kể cả Mã VT có dấu gạch ngang)
    while (rawSegments.length > 1) {
        const lastSeg = rawSegments[rawSegments.length - 1];
        const lMatch = matchLangToken(lastSeg);
        if (lMatch && !lang) {
            lang = lMatch;
            rawSegments.pop();
            continue;
        }
        const pMatch = matchPartToken(lastSeg);
        if (pMatch && !part) {
            part = pMatch;
            rawSegments.pop();
            continue;
        }
        // Trường hợp gộp chung trong 1 cụm như "PARTA VI" hoặc "A EN"
        const subToks = lastSeg.split(/\s+/).filter(Boolean);
        if (subToks.length === 2) {
            const subP = matchPartToken(subToks[0]);
            const subL = matchLangToken(subToks[1]);
            if (subP && subL) {
                if (!part) part = subP;
                if (!lang) lang = subL;
                rawSegments.pop();
                continue;
            }
        }
        if (lastSeg === 'MSDS' || lastSeg === 'SDS') {
            rawSegments.pop();
            continue;
        }
        break;
    }

    let ma = rawSegments.join('-').trim();
    // Nếu đặt file tên "PARTA-VI.pdf" nằm trong thư mục con mang tên Mã VT
    if ((!ma || matchPartToken(ma) || matchLangToken(ma)) && parentFolderName) {
        const pMatch = matchPartToken(ma);
        const lMatch = matchLangToken(ma);
        if (pMatch && !part) part = pMatch;
        if (lMatch && !lang) lang = lMatch;
        ma = parentFolderName.trim().toUpperCase();
    }
    if (!ma) return null;

    const previewUrl = fileId ? ('https://drive.google.com/file/d/' + fileId + '/preview') : fileUrl;
    return {
        ma: ma,
        id: fileId || '',
        name: rawName,
        url: fileUrl,
        previewUrl: previewUrl,
        part: part,
        lang: lang
    };
}

// --- HÀM LẤY DANH SÁCH FILE MSDS TỪ GOOGLE DRIVE (HỖ TRỢ THƯ MỤC CON, CÓ CACHE 10 PHÚT) ---
let LAST_MSDS_ERROR = '';

// Chạy hàm này 1 lần trong trình soạn thảo Apps Script (nút ▶ Run) để cấp quyền đọc Google Drive, sau đó Deploy -> New version
function authorizeMsdsAccess() {
    const folder = DriveApp.getFolderById(MSDS_FOLDER_ID);
    const dict = getMsdsData(true);
    let total = 0;
    Object.keys(dict).forEach(function (k) { total += dict[k].length; });
    Logger.log('Thư mục: ' + folder.getName() + ' | Số mã VT có MSDS: ' + Object.keys(dict).length + ' | Tổng file: ' + total + ' | Lỗi: ' + (LAST_MSDS_ERROR || 'không'));
}

function getMsdsData(forceRefresh) {
    const cache = CacheService.getScriptCache();
    LAST_MSDS_ERROR = '';
    if (!forceRefresh) {
        const cached = getBigCache(cache, 'CACHE_MSDS_DATA_V2');
        if (cached && Object.keys(cached).length > 0) return cached;
    }

    let msdsDict = {}; // { "MVT": [ { id, name, url, previewUrl, part, lang } ] }
    try {
        const rootFolder = DriveApp.getFolderById(MSDS_FOLDER_ID);
        const rootId = rootFolder.getId();
        const folderQueue = [rootFolder];
        const visitedFolderIds = {};
        visitedFolderIds[rootId] = true;

        while (folderQueue.length > 0) {
            const currentFolder = folderQueue.shift();
            const isRoot = currentFolder.getId() === rootId;
            const parentFolderName = isRoot ? '' : (currentFolder.getName() || '');

            const files = currentFolder.getFiles();
            while (files.hasNext()) {
                const file = files.next();
                if (file.isTrashed()) continue;

                const parsed = parseMsdsFileEntry(file.getName(), file.getId(), file.getUrl(), parentFolderName);
                if (!parsed || !parsed.ma) continue;

                if (!msdsDict[parsed.ma]) msdsDict[parsed.ma] = [];
                msdsDict[parsed.ma].push({
                    id: parsed.id,
                    name: parsed.name,
                    url: parsed.url,
                    previewUrl: parsed.previewUrl,
                    part: parsed.part,
                    lang: parsed.lang
                });
            }

            const subFolders = currentFolder.getFolders();
            while (subFolders.hasNext()) {
                const sf = subFolders.next();
                const sfId = sf.getId();
                if (!sf.isTrashed() && !visitedFolderIds[sfId]) {
                    visitedFolderIds[sfId] = true;
                    folderQueue.push(sf);
                }
            }
        }

        // Sắp xếp: Chung -> Part A -> Part B -> Part C; trong mỗi nhóm ưu tiên Tiếng Việt (VI) trước Tiếng Anh (EN)
        const partRank = function (p) {
            if (p === 'PART A') return 1;
            if (p === 'PART B') return 2;
            if (p === 'PART C') return 3;
            return 0;
        };
        const langRank = function (l) {
            if (l === 'VI') return 1;
            if (l === 'EN') return 2;
            return 3;
        };
        Object.keys(msdsDict).forEach(function (ma) {
            msdsDict[ma].sort(function (a, b) {
                if (partRank(a.part) !== partRank(b.part)) return partRank(a.part) - partRank(b.part);
                if (langRank(a.lang) !== langRank(b.lang)) return langRank(a.lang) - langRank(b.lang);
                return a.name.localeCompare(b.name);
            });
        });

        if (Object.keys(msdsDict).length > 0) {
            setBigCache(cache, 'CACHE_MSDS_DATA_V2', msdsDict, 600);
        } else {
            LAST_MSDS_ERROR = 'Thư mục MSDS đọc được nhưng không có file nào (kiểm tra MSDS_FOLDER_ID và quyền truy cập).';
        }
    } catch (e) {
        LAST_MSDS_ERROR = e.toString();
        console.warn('Lỗi đọc thư mục MSDS:', e);
    }
    return msdsDict;
}

function doGet(e) {
    // Endpoint JSON phục vụ Web ReactJS lấy danh sách MSDS từ Google Drive
    if (e && e.parameter && e.parameter.action === 'getMsds') {
        const force = e.parameter.force === 'true';
        const msdsDict = getMsdsData(force);
        return ContentService.createTextOutput(JSON.stringify({
            status: 'success',
            folderId: MSDS_FOLDER_ID,
            folderUrl: 'https://drive.google.com/drive/folders/' + MSDS_FOLDER_ID,
            msdsDict: msdsDict
        })).setMimeType(ContentService.MimeType.JSON);
    }

    // Trả về HTML Shell ngay lập tức (<0.8s) để trình duyệt vẽ UI tức thì, KHÔNG BỊ PENDING!
    let template = HtmlService.createTemplateFromFile('Index');
    let perms = getPermissionsData();
    let userEmail = Session.getActiveUser().getEmail().toLowerCase().trim();
    template.userEmail = userEmail;
    template.isAdmin = perms && perms.adminEmails ? perms.adminEmails.includes(userEmail) : false;

    return template.evaluate()
        .setTitle('KHO SƠN DDC-LA')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
        .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function getDataFromServer(optSs, optPerms, optUserEmail, forceRefresh) {
    try {
        const cache = CacheService.getScriptCache();
        const userEmail = optUserEmail || Session.getActiveUser().getEmail().toLowerCase().trim();

        // 1. TẬN DỤNG CACHE TOÀN PHẦN (CACHE HIT TRONG ~50MS, GIẢM TẢI 99% CHO GOOGLE SHEETS)
        if (!forceRefresh) {
            const cachedData = getBigCache(cache, 'CACHE_FULL_STORE');
            if (cachedData && cachedData.status === 'success') {
                const ss = optSs || SpreadsheetApp.openById(SS_ID);
                const perms = optPerms || getPermissionsData(ss);
                cachedData.currentUserEmail = userEmail;
                cachedData.isAdmin = perms.adminEmails.includes(userEmail);
                cachedData.users = perms.users;
                if (!cachedData.msdsDict || Object.keys(cachedData.msdsDict).length === 0) {
                    cachedData.msdsDict = getMsdsData(false);
                    cachedData.msdsError = LAST_MSDS_ERROR;
                }
                return cachedData;
            }
        }

        const ss = optSs || SpreadsheetApp.openById(SS_ID);
        const sNhap = ss.getSheetByName('NHẬP');
        const sXuat = ss.getSheetByName('XUẤT');

        // --- 0. LẤY DỮ LIỆU PHÂN QUYỀN ---
        const perms = optPerms || getPermissionsData(ss);
        const isAdmin = perms.adminEmails.includes(userEmail);

        // --- 1. LẤY DỮ LIỆU DATA (CÓ CACHE) ---
        let masterData = null;
        const cachedMaster = cache.get('CACHE_MASTER_DATA');
        if (cachedMaster) {
            try { masterData = JSON.parse(cachedMaster); } catch (e) { }
        }
        if (!masterData) {
            const sData = ss.getSheetByName('DATA');
            const dataVals = sData ? sData.getDataRange().getDisplayValues() : [];
            masterData = { ncc: [], xuong: [], kho: [], vitri: [], duan: {} };

            if (dataVals.length > 1) {
                dataVals.slice(1).forEach(r => {
                    if (r[0]) masterData.duan[r[0].trim().toUpperCase()] = r[1] ? r[1].trim() : '';
                    if (r[7]) masterData.ncc.push(r[7].trim());
                    if (r[8]) masterData.xuong.push(r[8].trim());
                    if (r[9]) masterData.kho.push(r[9].trim());
                    if (r[10]) masterData.vitri.push(r[10].trim());
                });
            }
            masterData.ncc = [...new Set(masterData.ncc)].filter(Boolean);
            masterData.xuong = [...new Set(masterData.xuong)].filter(Boolean);
            masterData.kho = [...new Set(masterData.kho)].filter(Boolean);
            masterData.vitri = [...new Set(masterData.vitri)].filter(Boolean);
            try { cache.put('CACHE_MASTER_DATA', JSON.stringify(masterData), 1200); } catch (e) { }
        }

        // --- 2. LẤY DỮ LIỆU MVT MỚI (CÓ CACHE) ---
        let mvtDict = {};
        let mvtList = [];
        const cachedMvt = cache.get('CACHE_MVT_DATA');
        if (cachedMvt) {
            try {
                const parsedMvt = JSON.parse(cachedMvt);
                mvtDict = parsedMvt.mvtDict || {};
                mvtList = parsedMvt.mvtList || [];
            } catch (e) { }
        }

        if (!mvtList || mvtList.length === 0) {
            const sMvt = ss.getSheetByName('MVT MỚI');
            const mvtVals = sMvt ? sMvt.getDataRange().getDisplayValues() : [];
            mvtDict = {};
            mvtList = [];
            if (mvtVals.length > 1) {
                mvtVals.slice(1).forEach(r => {
                    if (r[0]) {
                        let ma = r[0].trim().toUpperCase();
                        let ten = r[1] ? r[1].trim() : '';
                        let dvt1 = r[2] ? r[2].trim() : '';
                        let slqdRaw = r[3] ? r[3].toString().trim() : '';
                        // Hỗ trợ cả định dạng số có dấu phẩy '11,6', '11,6l' chuyển thành '11.6'
                        let slqdNorm = slqdRaw.includes(',') && !slqdRaw.includes('.') ? slqdRaw.replace(',', '.') : slqdRaw;
                        let slqd = slqdNorm.replace(/[^0-9.]/g, '');
                        let dvt2 = r[4] ? r[4].trim() : '';

                        let obj = {
                            ma: ma,
                            ten: ten,
                            dvt1: dvt1,
                            slqd: slqd || slqdRaw,
                            dvt2: dvt2,
                            quycach: `${dvt1} (${slqd || slqdRaw} ${dvt2})`,
                            dvt: dvt2
                        };
                        mvtDict[ma] = obj;
                        mvtList.push(obj);
                    }
                });
            }
            try {
                let mvtStr = JSON.stringify({ mvtDict: mvtDict, mvtList: mvtList });
                if (mvtStr.length < 100000) {
                    cache.put('CACHE_MVT_DATA', mvtStr, 1200);
                }
            } catch (e) { }
        }

        // --- 3. XỬ LÝ NHẬP - XUẤT & TÍNH TUỔI TỒN KHO THEO FIFO (ĐỌC 1 LẦN DUY NHẤT) ---
        const vNhapDisp = sNhap ? sNhap.getDataRange().getDisplayValues() : [];
        const vXuatDisp = sXuat ? sXuat.getDataRange().getDisplayValues() : [];

        let inventory = {};
        let logs = [];
        let locationBatches = {}; // Lưu danh sách các lô hàng tại từng vị trí (ma|kho|vt)
        let locationDeficit = {}; // Bù trừ âm tồn tạm thời tại vị trí để không giữ lại lô cũ ảo (01/01/2026)
        let transferPool = {};    // Lưu các phần lô được xuất điều chuyển theo mã VT + mã phiếu
        const EPS = 1e-6;         // Ngưỡng bỏ sai số số thực khi trừ lô FIFO

        const numCache = {};
        const getNum = (dispVal) => {
            if (typeof dispVal === 'number') return Math.abs(dispVal);
            if (!dispVal && dispVal !== 0) return 0;
            let str = dispVal.toString().trim();
            if (!str) return 0;
            if (numCache[str] !== undefined) return numCache[str];

            let clean = str.replace(/-$/, '').replace(/^-/, '').trim();
            if (!clean) {
                numCache[str] = 0;
                return 0;
            }

            if (clean.includes('.') && clean.includes(',')) {
                if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
                    clean = clean.replace(/\./g, '').replace(',', '.');
                } else {
                    clean = clean.replace(/,/g, '');
                }
            } else if (clean.includes(',')) {
                clean = clean.replace(/,/g, '.');
            } else if ((clean.match(/\./g) || []).length > 1) {
                clean = clean.replace(/\./g, '');
            } else if (clean.includes('.')) {
                let parts = clean.split('.');
                if (parts[0] !== '0' && parts[0] !== '' && parts[1].length === 3) {
                    clean = parts[0] + parts[1];
                }
            }
            let val = parseFloat(clean) || 0;
            numCache[str] = val;
            return val;
        };

        const tsCache = {};
        const getTimestamp = (dispVal) => {
            if (dispVal instanceof Date) return dispVal.getTime();
            let str = (dispVal || '').toString().trim();
            if (!str) return 0;
            if (tsCache[str] !== undefined) return tsCache[str];

            let iso = str.match(/^(\d{4})[-\/\.](\d{1,2})[-\/\.](\d{1,2})/);
            if (iso) {
                let ts = new Date(parseInt(iso[1]), parseInt(iso[2]) - 1, parseInt(iso[3])).getTime();
                tsCache[str] = ts;
                return ts;
            }

            let dmy = str.match(/^(\d{1,2})[-\/\.](\d{1,2})[-\/\.](\d{2}|\d{4})$/);
            if (dmy) {
                let yr = parseInt(dmy[3], 10);
                if (yr < 100) yr += 2000;
                let ts = new Date(yr, parseInt(dmy[2], 10) - 1, parseInt(dmy[1], 10)).getTime();
                tsCache[str] = ts;
                return ts;
            }

            let dmyPrefix = str.match(/^(\d{1,2})[-\/\.](\d{1,2})[-\/\.](\d{4})/);
            if (dmyPrefix) {
                let ts = new Date(parseInt(dmyPrefix[3], 10), parseInt(dmyPrefix[2], 10) - 1, parseInt(dmyPrefix[1], 10)).getTime();
                tsCache[str] = ts;
                return ts;
            }

            let parsed = new Date(str);
            let res = isNaN(parsed.getTime()) ? 0 : parsed.getTime();
            tsCache[str] = res;
            return res;
        };

        // Tạo bảng băm tra cứu Dự án siêu nhanh O(1)
        const duanUpper = {};
        const duanByTenUpper = {};
        if (masterData && masterData.duan) {
            for (let k in masterData.duan) {
                let uK = k.toUpperCase().trim();
                let uV = (masterData.duan[k] || '').toUpperCase().trim();
                duanUpper[uK] = masterData.duan[k];
                if (uV) duanByTenUpper[uV] = k;
            }
        }

        let allTransactions = [];

        // 1. Thu thập toàn bộ giao dịch Nhập
        vNhapDisp.slice(1).forEach((d, idx) => {
            let ma = (d[4] || "").trim().toUpperCase();
            if (!ma) return;
            let sl = getNum(d[7]);
            let kho = (d[11] || "Chưa rõ").trim().toUpperCase();
            let vt = (d[13] || "N/A").trim().toUpperCase();
            let ncc_xuong = (d[10] || "").trim();
            let p = (d[3] || "").trim();
            let maDa = (d[8] || "").trim();
            let tenDa = (d[9] || "").trim();
            let note = (d[12] || "").trim();
            let ts = getTimestamp(d[2]);

            let uMa = maDa.toUpperCase();
            let uTen = tenDa.toUpperCase();
            if (!tenDa && uMa && duanUpper[uMa]) {
                tenDa = duanUpper[uMa];
            } else if (!maDa && uTen && duanByTenUpper[uTen]) {
                maDa = duanByTenUpper[uTen];
            } else if (uMa && !duanUpper[uMa] && duanByTenUpper[uMa]) {
                if (!tenDa) tenDa = maDa;
                maDa = duanByTenUpper[uMa];
            }

            let isTransfer = p.toUpperCase().startsWith('DC') || maDa.toUpperCase() === 'CHUYENKHO' || maDa.toUpperCase() === 'DIEUCHUYEN' || tenDa.toLowerCase().includes('điều chuyển') || ncc_xuong.toLowerCase().includes('điều chuyển') || note.toLowerCase().includes('chuyển từ');

            allTransactions.push({
                type: 'NHẬP',
                order: idx,
                ts: ts,
                dateStr: d[2],
                p: p,
                ma: ma,
                ten: (d[5] || '').trim(),
                dvt: (d[6] || '').trim(),
                sl: sl,
                da: maDa,
                tenda: tenDa,
                ncc_xuong: ncc_xuong,
                kho: kho,
                vt: vt,
                note: note,
                isTransfer: isTransfer
            });
        });

        // 2. Thu thập toàn bộ giao dịch Xuất
        vXuatDisp.slice(1).forEach((d, idx) => {
            let ma = (d[4] || "").trim().toUpperCase();
            if (!ma) return;
            let sl = getNum(d[7]);
            let kho = (d[11] || "Chưa rõ").trim().toUpperCase();
            let vt = (d[13] || "N/A").trim().toUpperCase();
            let ncc_xuong = (d[10] || "").trim();
            let p = (d[3] || "").trim();
            let maDa = (d[8] || "").trim();
            let tenDa = (d[9] || "").trim();
            let note = (d[12] || "").trim();
            let ts = getTimestamp(d[2]);

            let uMa = maDa.toUpperCase();
            let uTen = tenDa.toUpperCase();
            if (!tenDa && uMa && duanUpper[uMa]) {
                tenDa = duanUpper[uMa];
            } else if (!maDa && uTen && duanByTenUpper[uTen]) {
                maDa = duanByTenUpper[uTen];
            } else if (uMa && !duanUpper[uMa] && duanByTenUpper[uMa]) {
                if (!tenDa) tenDa = maDa;
                maDa = duanByTenUpper[uMa];
            }

            let isTransfer = p.toUpperCase().startsWith('DC') || maDa.toUpperCase() === 'CHUYENKHO' || maDa.toUpperCase() === 'DIEUCHUYEN' || tenDa.toLowerCase().includes('điều chuyển') || ncc_xuong.toLowerCase().includes('điều chuyển') || note.toLowerCase().includes('chuyển từ');

            allTransactions.push({
                type: 'XUẤT',
                order: idx,
                ts: ts,
                dateStr: d[2],
                p: p,
                ma: ma,
                ten: (d[5] || '').trim(),
                dvt: (d[6] || '').trim(),
                sl: sl,
                da: maDa,
                tenda: tenDa,
                ncc_xuong: ncc_xuong,
                kho: kho,
                vt: vt,
                note: note,
                isTransfer: isTransfer
            });
        });

        // Sắp xếp dòng thời gian chuẩn khi cùng ngày:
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

        const buildTransferKey = (ma, p, ts) => {
            const pClean = (p || '').toString().trim().toUpperCase();
            if (!pClean || pClean === '-') return ma + '|NO_P_' + ts;
            return ma + '|' + pClean;
        };

        const pushBatchWithDeficit = (key, batch) => {
            if (!batch || batch.sl <= EPS) return;
            let def = locationDeficit[key] || 0;
            if (def > EPS) {
                if (batch.sl <= def + EPS) {
                    locationDeficit[key] = Math.max(0, def - batch.sl);
                    return;
                } else {
                    batch = { dateNum: batch.dateNum, dateStr: batch.dateStr, sl: batch.sl - def };
                    locationDeficit[key] = 0;
                }
            }
            locationBatches[key].push(batch);
        };

        // 3. Thực thi FIFO chi tiết từng vị trí và truyền thừa ngày nhập gốc khi đổi vị trí
        allTransactions.forEach(tx => {
            let key = tx.ma + "|" + tx.kho + "|" + tx.vt;

            if (!inventory[key]) {
                inventory[key] = { ma: tx.ma, ten: tx.ten, nhap: 0, xuat: 0, ton: 0, kho: tx.kho, vt: tx.vt };
            } else if (!inventory[key].ten && tx.ten) {
                inventory[key].ten = tx.ten;
            }
            if (!locationBatches[key]) locationBatches[key] = [];

            logs.push({
                type: tx.type,
                dateNum: tx.ts,
                date: tx.dateStr,
                p: tx.p,
                ma: tx.ma,
                ten: tx.ten,
                da: tx.da,
                tenda: tx.tenda,
                ncc_xuong: tx.ncc_xuong,
                sl: tx.sl,
                kho: tx.kho,
                vt: tx.vt,
                note: tx.note,
                isTransfer: tx.isTransfer
            });

            if (tx.type === 'NHẬP') {
                inventory[key].nhap += tx.sl;

                if (tx.isTransfer) {
                    // Nhập do chuyển vị trí: lấy lại đúng lô gốc từ transferPool theo (ma|phieu) trong cửa sổ hợp lệ
                    let transferKey = buildTransferKey(tx.ma, tx.p, tx.ts);
                    let pool = transferPool[transferKey];
                    // Bỏ qua các slice mồ côi quá 14 ngày (tránh trùng mã phiếu chung như "DC" từ đầu năm)
                    if (pool && pool.length > 0 && tx.ts > 0) {
                        while (pool.length > 0 && pool[0].exportTs > 0 && (tx.ts - pool[0].exportTs) > 14 * 86400000) {
                            pool.shift();
                        }
                    }
                    let needed = tx.sl;

                    if (pool && pool.length > 0) {
                        while (pool.length > 0 && needed > EPS) {
                            let slice = pool[0];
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
                        // Không dùng itemFirstImport (tránh tuổi tồn nhảy về 01/01/2026), fallback về ngày giao dịch chuyển kho
                        pushBatchWithDeficit(key, { dateNum: tx.ts, dateStr: tx.dateStr, sl: needed });
                    }
                } else {
                    // Nhập thông thường từ Nhà cung cấp
                    if (tx.sl > EPS) {
                        pushBatchWithDeficit(key, { dateNum: tx.ts, dateStr: tx.dateStr, sl: tx.sl });
                    }
                }
            } else {
                // XUẤT
                inventory[key].xuat += tx.sl;
                let deductLeft = tx.sl;
                let transferredSlices = [];

                if (locationBatches[key].length > 1 && locationBatches[key][0].dateNum > locationBatches[key][locationBatches[key].length - 1].dateNum) {
                    locationBatches[key].sort((a, b) => a.dateNum - b.dateNum);
                }

                while (locationBatches[key].length > 0 && deductLeft > EPS) {
                    let b = locationBatches[key][0];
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
                    // Ghi nhận phần âm tồn tạm thời tại vị trí để cấn trừ khi có lô nhập bù sau đó
                    locationDeficit[key] = (locationDeficit[key] || 0) + deductLeft;
                    transferredSlices.push({ dateNum: tx.ts, dateStr: tx.dateStr, sl: deductLeft });
                }

                if (tx.isTransfer) {
                    let transferKey = buildTransferKey(tx.ma, tx.p, tx.ts);
                    if (!transferPool[transferKey]) transferPool[transferKey] = [];
                    transferredSlices.forEach(s => {
                        transferPool[transferKey].push({
                            dateNum: s.dateNum,
                            dateStr: s.dateStr,
                            sl: s.sl,
                            exportTs: tx.ts
                        });
                    });
                }
            }
        });

        const nowTime = (new Date()).getTime();

        // 4. Tính toán Tồn kho & Tuổi tồn chính xác cho từng vị trí
        let invArray = Object.values(inventory).map(i => {
            i.ton = Math.round((i.nhap - i.xuat) * 1000) / 1000;
            i.nhap = Math.round(i.nhap * 1000) / 1000;
            i.xuat = Math.round(i.xuat * 1000) / 1000;

            let key = i.ma + "|" + i.kho + "|" + i.vt;
            let rawBatches = (locationBatches[key] || [])
                .filter(b => b.sl > EPS)
                .map(b => ({ dateNum: b.dateNum, dateStr: b.dateStr, sl: b.sl }));
            rawBatches.sort((a, b) => a.dateNum - b.dateNum);

            // Đảm bảo tổng lượng các lô còn lại khớp chặt chẽ với tồn thực tế i.ton (cắt bỏ mọi lô cũ dư thừa nếu có)
            if (i.ton > EPS && rawBatches.length > 0) {
                let batchSum = rawBatches.reduce((acc, b) => acc + b.sl, 0);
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

            let datedBatches = rawBatches.filter(b => b.dateNum > 0);
            let batches = datedBatches.length > 0 ? datedBatches : rawBatches;

            if (batches.length > 0 && i.ton > 0) {
                let oldest = batches[0];
                i.oldestDate = oldest.dateStr || (oldest.dateNum > 0 ? Utilities.formatDate(new Date(oldest.dateNum), "GMT+7", "dd/MM/yyyy") : 'N/A');
                i.oldestDateNum = oldest.dateNum;
                if (oldest.dateNum > 0) {
                    i.ageDays = Math.max(0, Math.floor((nowTime - oldest.dateNum) / (1000 * 60 * 60 * 24)));
                } else {
                    i.ageDays = 0;
                }
            } else {
                i.oldestDate = 'N/A';
                i.oldestDateNum = 0;
                i.ageDays = 0;
            }

            // Phân loại tuổi tồn
            if (i.ageDays < 60) {
                i.ageStatus = 'safe'; // 🟢 < 60 ngày
            } else if (i.ageDays <= 180) {
                i.ageStatus = 'medium'; // 🟡 60 - 180 ngày
            } else {
                i.ageStatus = 'warning'; // 🔴 > 180 ngày
            }

            return i;
        });

        const msdsDict = getMsdsData(forceRefresh);
        const msdsError = LAST_MSDS_ERROR;

        const finalResult = {
            status: 'success',
            inventory: invArray,
            logs: logs,
            master: masterData,
            mvtDict: mvtDict,
            mvtList: mvtList,
            msdsDict: msdsDict,
            msdsError: msdsError,
            users: perms.users,
            isAdmin: isAdmin,
            currentUserEmail: userEmail
        };

        // Lưu toàn bộ dữ liệu vào BigCache
        setBigCache(cache, 'CACHE_FULL_STORE', finalResult, 60);
        return finalResult;

    } catch (e) {
        return { status: 'error', message: e.toString() };
    }
}

// --- HÀM KIỂM TRA QUYỀN ADMIN CHO CÁC HÀM GHI ---
function checkAdminPermission(ss) {
    const perms = getPermissionsData(ss);
    const userEmail = Session.getActiveUser().getEmail().toLowerCase().trim();
    return perms.adminEmails.includes(userEmail);
}

function saveNhap(payload) {
    try {
        const ss = SpreadsheetApp.openById(SS_ID);
        if (!checkAdminPermission(ss)) return { status: 'error', message: 'Bạn không có quyền thực hiện chức năng này!' };

        const sheet = ss.getSheetByName('NHẬP');
        const rows = payload.items.map(item => [
            "", "", payload.header.date, payload.header.phieu, item.ma, item.ten, item.dvt, item.sl, payload.header.da, payload.header.tenda, payload.header.ncc, item.kho, "", item.vt
        ]);
        if (rows.length > 0) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
        clearBigCache(CacheService.getScriptCache(), 'CACHE_FULL_STORE');
        return { status: 'success' };
    } catch (e) { return { status: 'error', message: e.toString() }; }
}

function saveXuat(payload) {
    try {
        const ss = SpreadsheetApp.openById(SS_ID);
        if (!checkAdminPermission(ss)) return { status: 'error', message: 'Bạn không có quyền thực hiện chức năng này!' };

        const sheet = ss.getSheetByName('XUẤT');
        const rows = payload.items.map(item => [
            "", "", payload.header.date, payload.header.phieu, item.ma, item.ten, item.dvt, item.sl, payload.header.da, payload.header.tenda, payload.header.xuong, item.kho, "", item.vt
        ]);
        if (rows.length > 0) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
        clearBigCache(CacheService.getScriptCache(), 'CACHE_FULL_STORE');
        return { status: 'success' };
    } catch (e) { return { status: 'error', message: e.toString() }; }
}

function saveSetting(type, data) {
    try {
        const ss = SpreadsheetApp.openById(SS_ID);
        if (!checkAdminPermission(ss)) return { status: 'error', message: 'Bạn không có quyền thực hiện chức năng này!' };

        if (type === 'MVT') {
            const sheet = ss.getSheetByName('MVT MỚI');
            sheet.appendRow([data.ma, data.ten, data.dvtQuyDoi, data.slQuyDoi, data.dvt]);
        } else if (type === 'USER') {
            const sheet = ss.getSheetByName('PHÂN QUYỀN') || ss.insertSheet('PHÂN QUYỀN');
            if (data.action === 'add') {
                const nextRow = getNextEmptyRowInColumn(sheet, 1);
                sheet.getRange(nextRow, 1, 1, 4).setValues([[data.email.trim().toLowerCase(), data.name.trim(), data.role || 'ADMIN', data.note || '']]);
            } else if (data.action === 'delete') {
                const vals = sheet.getDataRange().getValues();
                for (let i = 1; i < vals.length; i++) {
                    if ((vals[i][0] || '').toString().trim().toLowerCase() === data.email.trim().toLowerCase()) {
                        sheet.deleteRow(i + 1);
                        break;
                    }
                }
            }
        } else {
            const sheet = ss.getSheetByName('DATA');
            if (type === 'DA') {
                const nextRow = getNextEmptyRowInColumn(sheet, 1);
                sheet.getRange(nextRow, 1).setValue(data.ma);
                sheet.getRange(nextRow, 2).setValue(data.ten);
            } else if (type === 'NCC') {
                const nextRow = getNextEmptyRowInColumn(sheet, 8);
                sheet.getRange(nextRow, 8).setValue(data.name);
            } else if (type === 'XUONG') {
                const nextRow = getNextEmptyRowInColumn(sheet, 9);
                sheet.getRange(nextRow, 9).setValue(data.name);
            }
        }
        try {
            CacheService.getScriptCache().removeAll(['CACHE_MASTER_DATA', 'CACHE_PERMS_DATA', 'CACHE_MVT_DATA']);
            clearBigCache(CacheService.getScriptCache(), 'CACHE_FULL_STORE');
        } catch (e) { }
        return { status: 'success' };
    } catch (e) { return { status: 'error', message: e.toString() }; }
}

// --- HÀM LƯU NHẬP - XUẤT NÂNG CAO (MỖI DÒNG ĐỘC LẬP) ---
function saveNhapBulk(payload) {
    try {
        const ss = SpreadsheetApp.openById(SS_ID);
        if (!checkAdminPermission(ss)) return { status: 'error', message: 'Bạn không có quyền thực hiện chức năng này!' };

        const sheet = ss.getSheetByName('NHẬP');
        const rows = payload.items.map(item => [
            "", "", item.date, item.phieu, item.ma, item.ten, item.dvt, item.sl, item.da, item.tenda, item.ncc_xuong, item.kho, "", item.vt
        ]);
        if (rows.length > 0) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
        clearBigCache(CacheService.getScriptCache(), 'CACHE_FULL_STORE');
        return { status: 'success' };
    } catch (e) { return { status: 'error', message: e.toString() }; }
}

function saveXuatBulk(payload) {
    try {
        const ss = SpreadsheetApp.openById(SS_ID);
        if (!checkAdminPermission(ss)) return { status: 'error', message: 'Bạn không có quyền thực hiện chức năng này!' };

        const sheet = ss.getSheetByName('XUẤT');
        const rows = payload.items.map(item => [
            "", "", item.date, item.phieu, item.ma, item.ten, item.dvt, item.sl, item.da, item.tenda, item.ncc_xuong, item.kho, "", item.vt
        ]);
        if (rows.length > 0) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
        clearBigCache(CacheService.getScriptCache(), 'CACHE_FULL_STORE');
        return { status: 'success' };
    } catch (e) { return { status: 'error', message: e.toString() }; }
}

// --- HÀM ĐỔI VỊ TRÍ KHO VẬT TƯ ---
function chuyenViTriKho(payload) {
    try {
        const ss = SpreadsheetApp.openById(SS_ID);
        if (!checkAdminPermission(ss)) return { status: 'error', message: 'Chỉ Quản trị viên (Admin) mới có quyền đổi vị trí kho!' };

        const sNhap = ss.getSheetByName('NHẬP');
        const sXuat = ss.getSheetByName('XUẤT');

        const now = new Date();
        const dateStr = payload.date || Utilities.formatDate(now, "GMT+7", "dd/MM/yyyy");
        const phieu = payload.phieu || ("DC-" + Utilities.formatDate(now, "GMT+7", "yyyyMMdd-HHmmss"));
        const note = payload.note || (`Chuyển từ ${payload.khoCu} - ${payload.vtCu} sang ${payload.khoMoi} - ${payload.vtMoi}`);
        const da = payload.da || "CHUYENKHO";
        const tenda = payload.tenda || "Điều chuyển vị trí";
        const slNum = Number(payload.sl);

        // 1. Ghi 1 dòng Xuất khỏi vị trí cũ
        const xuatRow = [
            "", "", dateStr, phieu, payload.ma, payload.ten, payload.dvt || "", slNum,
            da, tenda, "", payload.khoCu, note, payload.vtCu
        ];
        sXuat.getRange(sXuat.getLastRow() + 1, 1, 1, xuatRow.length).setValues([xuatRow]);

        // 2. Ghi 1 dòng Nhập vào vị trí mới
        const nhapRow = [
            "", "", dateStr, phieu, payload.ma, payload.ten, payload.dvt || "", slNum,
            da, tenda, "", payload.khoMoi, note, payload.vtMoi
        ];
        sNhap.getRange(sNhap.getLastRow() + 1, 1, 1, nhapRow.length).setValues([nhapRow]);

        clearBigCache(CacheService.getScriptCache(), 'CACHE_FULL_STORE');
        return { status: 'success', message: 'Đổi vị trí kho thành công!' };
    } catch (e) {
        return { status: 'error', message: e.toString() };
    }
}

function getNextEmptyRowInColumn(sheet, columnNumber) {
    const vals = sheet.getRange(1, columnNumber, sheet.getLastRow() || 1, 1).getValues();
    for (let i = 0; i < vals.length; i++) { if (!vals[i][0]) return i + 1; }
    return vals.length + 1;
}