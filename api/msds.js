const DEFAULT_MSDS_FOLDER_ID = '1EVcrmQgQkKokpSr71Toqr8WCikkQM2FW';
const CACHE_TTL_MS = 5 * 60 * 1000;

let cachedCatalog = null;
let cachedAt = 0;

function matchLangToken(tok) {
  if (
    tok === 'VI' ||
    tok === 'VN' ||
    tok === 'VIE' ||
    tok === 'TV' ||
    tok === 'TIENG VIET' ||
    tok === 'TIẾNG VIỆT'
  ) {
    return 'VI';
  }
  if (
    tok === 'EN' ||
    tok === 'ENG' ||
    tok === 'ENGLISH' ||
    tok === 'TA' ||
    tok === 'TIENG ANH' ||
    tok === 'TIẾNG ANH'
  ) {
    return 'EN';
  }
  return '';
}

function matchPartToken(tok) {
  if (
    tok === 'PARTA' ||
    tok === 'PART A' ||
    tok === 'COMPA' ||
    tok === 'COMP A' ||
    tok === 'PHAN A' ||
    tok === 'PHẦN A' ||
    tok === 'PA' ||
    tok === 'A'
  ) {
    return 'PART A';
  }
  if (
    tok === 'PARTB' ||
    tok === 'PART B' ||
    tok === 'COMPB' ||
    tok === 'COMP B' ||
    tok === 'PHAN B' ||
    tok === 'PHẦN B' ||
    tok === 'PB' ||
    tok === 'B'
  ) {
    return 'PART B';
  }
  if (
    tok === 'PARTC' ||
    tok === 'PART C' ||
    tok === 'COMPC' ||
    tok === 'COMP C' ||
    tok === 'PHAN C' ||
    tok === 'PHẦN C' ||
    tok === 'PC' ||
    tok === 'C'
  ) {
    return 'PART C';
  }
  return '';
}

/**
 * Tách tên file MSDS theo cấu trúc "MVT-PARTA/B-VI/EN" từ phải sang trái
 */
export function parseMsdsFileEntry(rawName, fileId = '', fileUrl = '', parentFolderName = '') {
  if (!rawName) return null;
  const cleanBase = rawName
    .replace(/\.[^/.]+$/, '')
    .replace(/\(\d+\)\s*$/, '')
    .trim()
    .toUpperCase();
  if (!cleanBase) return null;

  let rawSegments = cleanBase
    .split(/[-_]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawSegments.length === 1 && /\s+/.test(rawSegments[0])) {
    rawSegments = rawSegments[0].split(/\s+/).filter(Boolean);
  }

  if (rawSegments.length > 1 && (rawSegments[0] === 'MSDS' || rawSegments[0] === 'SDS')) {
    rawSegments.shift();
  }

  let part = '';
  let lang = '';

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
  if ((!ma || matchPartToken(ma) || matchLangToken(ma)) && parentFolderName) {
    const pMatch = matchPartToken(ma);
    const lMatch = matchLangToken(ma);
    if (pMatch && !part) part = pMatch;
    if (lMatch && !lang) lang = lMatch;
    ma = parentFolderName.trim().toUpperCase();
  }
  if (!ma) return null;

  const extractedId =
    fileId || ((fileUrl || '').match(/\/d\/([a-zA-Z0-9_-]+)/) || [])[1] || '';
  const finalUrl =
    fileUrl || (extractedId ? `https://drive.google.com/file/d/${extractedId}/view` : '');
  const previewUrl = extractedId
    ? `https://drive.google.com/file/d/${extractedId}/preview`
    : finalUrl;
  const downloadUrl = extractedId
    ? `https://drive.google.com/uc?export=download&id=${extractedId}`
    : finalUrl;

  return {
    ma,
    id: extractedId,
    name: rawName,
    url: finalUrl,
    previewUrl,
    downloadUrl,
    part,
    lang,
  };
}

function sortMsdsDict(msdsDict) {
  const partRank = (p) => (p === 'PART A' ? 1 : p === 'PART B' ? 2 : p === 'PART C' ? 3 : 0);
  const langRank = (l) => (l === 'VI' ? 1 : l === 'EN' ? 2 : 3);
  Object.keys(msdsDict).forEach((ma) => {
    const seen = new Set();
    msdsDict[ma] = msdsDict[ma]
      .filter((item) => {
        const key = item.id || item.url || item.name;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((a, b) => {
        if (partRank(a.part) !== partRank(b.part)) return partRank(a.part) - partRank(b.part);
        if (langRank(a.lang) !== langRank(b.lang)) return langRank(a.lang) - langRank(b.lang);
        return (a.name || '').localeCompare(b.name || '');
      });
  });
  return msdsDict;
}

function decodeHtmlEntities(str = '') {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Quét trực tiếp thư mục Google Drive công khai (embeddedfolderview) không cần API Key
 */
async function crawlPublicDriveFolder(rootFolderId) {
  const msdsDict = {};
  const queue = [{ id: rootFolderId, name: '' }];
  const visited = new Set([rootFolderId]);
  let restricted = false;

  while (queue.length > 0 && visited.size <= 35) {
    const current = queue.shift();
    const viewUrl = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(current.id)}#list`;
    const resp = await fetch(viewUrl, {
      redirect: 'follow',
    });
    if (!resp.ok) continue;

    const html = await resp.text();
    if (
      html.includes('ServiceLogin') ||
      html.includes('accounts.google.com/v3/signin') ||
      html.includes('enable_storage_access')
    ) {
      restricted = true;
      break;
    }

    const anchorRegex = /<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = anchorRegex.exec(html)) !== null) {
      const href = decodeHtmlEntities(match[1] || '');
      const innerHtml = match[2] || '';
      const titleMatch = innerHtml.match(/class="flip-entry-title"[^>]*>([\s\S]*?)<\/div>/i);
      const rawText = decodeHtmlEntities(
        (titleMatch ? titleMatch[1] : innerHtml).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      );
      if (!rawText) continue;

      const folderMatch = href.match(/\/folders\/([a-zA-Z0-9_-]+)/);
      if (folderMatch && folderMatch[1]) {
        const subId = folderMatch[1];
        if (!visited.has(subId)) {
          visited.add(subId);
          queue.push({ id: subId, name: rawText });
        }
        continue;
      }

      const fileMatch = href.match(/\/d\/([a-zA-Z0-9_-]+)/);
      if (fileMatch && fileMatch[1]) {
        const parsed = parseMsdsFileEntry(rawText, fileMatch[1], href, current.name);
        if (parsed && parsed.ma) {
          if (!msdsDict[parsed.ma]) msdsDict[parsed.ma] = [];
          msdsDict[parsed.ma].push({
            id: parsed.id,
            name: parsed.name,
            url: parsed.url,
            previewUrl: parsed.previewUrl,
            downloadUrl: parsed.downloadUrl,
            part: parsed.part,
            lang: parsed.lang,
          });
        }
      }
    }
  }

  return { msdsDict: sortMsdsDict(msdsDict), restricted };
}

export async function fetchAndBuildMsdsCatalog({ force = false, env = process.env } = {}) {
  const now = Date.now();
  if (!force && cachedCatalog && now - cachedAt < CACHE_TTL_MS) {
    return cachedCatalog;
  }

  const folderId = (env.MSDS_FOLDER_ID || env.VITE_MSDS_FOLDER_ID || DEFAULT_MSDS_FOLDER_ID).trim();
  const folderUrl = `https://drive.google.com/drive/folders/${folderId}`;
  const gasUrl = (env.API_APPSCRIPT || env.VITE_API_APPSCRIPT || '').trim();

  let mergedDict = {};
  let source = 'none';
  let folderRestricted = false;

  // 1. Ưu tiên quét trực tiếp thư mục Google Drive công khai (~200ms, ai cũng xem được không cần đăng nhập)
  try {
    const crawled = await crawlPublicDriveFolder(folderId);
    folderRestricted = crawled.restricted;
    if (Object.keys(crawled.msdsDict).length > 0) {
      mergedDict = crawled.msdsDict;
      source = 'drive_public';
    }
  } catch {
    // Fallback sang Apps Script bên dưới nếu cần
  }

  // 2. Fallback gọi endpoint JSON getMsds trên Google Apps Script nếu Drive chưa trả dữ liệu
  if (Object.keys(mergedDict).length === 0 && gasUrl) {
    try {
      const sep = gasUrl.includes('?') ? '&' : '?';
      const target = `${gasUrl}${sep}action=getMsds${force ? '&force=true' : ''}`;
      const resp = await fetch(target, { redirect: 'follow' });
      if (resp.ok) {
        const text = await resp.text();
        if (text.trim().startsWith('{')) {
          const json = JSON.parse(text);
          if (json && json.status === 'success' && json.msdsDict && typeof json.msdsDict === 'object') {
            Object.entries(json.msdsDict).forEach(([ma, list]) => {
              const key = ma.trim().toUpperCase();
              if (!Array.isArray(list)) return;
              mergedDict[key] = list.map((f) => {
                const extractedId =
                  f.id || ((f.url || '').match(/\/d\/([a-zA-Z0-9_-]+)/) || [])[1] || '';
                return {
                  id: extractedId,
                  name: f.name || key,
                  url: f.url || (extractedId ? `https://drive.google.com/file/d/${extractedId}/view` : folderUrl),
                  previewUrl:
                    f.previewUrl ||
                    (extractedId ? `https://drive.google.com/file/d/${extractedId}/preview` : f.url),
                  downloadUrl:
                    f.downloadUrl ||
                    (extractedId ? `https://drive.google.com/uc?export=download&id=${extractedId}` : f.url),
                  part: f.part || '',
                  lang: f.lang || '',
                };
              });
            });
            source = 'appscript';
            folderRestricted = false;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  let totalFiles = 0;
  Object.values(mergedDict).forEach((arr) => {
    totalFiles += Array.isArray(arr) ? arr.length : 0;
  });

  sortMsdsDict(mergedDict);
  const result = {
    status: 'success',
    folderId,
    folderUrl,
    source,
    folderRestricted,
    totalItems: Object.keys(mergedDict).length,
    totalFiles,
    msdsDict: mergedDict,
  };

  if (Object.keys(mergedDict).length > 0) {
    cachedCatalog = result;
    cachedAt = now;
  }
  return result;
}

export default async function handler(req, res) {
  try {
    const force = req?.query?.force === 'true' || (req?.url || '').includes('force=true');
    const result = await fetchAndBuildMsdsCatalog({ force, env: process.env });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 's-maxage=180, stale-while-revalidate=300');
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (err) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        status: 'error',
        message: err?.message || String(err),
        folderId: DEFAULT_MSDS_FOLDER_ID,
        folderUrl: `https://drive.google.com/drive/folders/${DEFAULT_MSDS_FOLDER_ID}`,
        msdsDict: {},
      })
    );
  }
}
