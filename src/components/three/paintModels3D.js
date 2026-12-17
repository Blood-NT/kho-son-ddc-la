import * as THREE from 'three';
import { formatNum, getConversionInfo } from '../../utils/helpers';

/**
 * Phân loại loại thùng chứa thực tế dựa trên ĐVT quy đổi (dvt1) và hệ số quy đổi (slqd)
 * Hỗ trợ: 'phuy' (Phuy 200L), 'bo' (Bộ sơn 2 thành phần A+B), 'thung' (Thùng 18-20L), 'can' (Can vuông), 'lon' (Lon nhỏ 1-5L)
 */
export function classifyContainerType(dvt1Raw, slqd = 0) {
  const u = (dvt1Raw || '').toString().trim().toLowerCase();
  if (u.includes('phuy') || u.includes('drum') || slqd >= 150) {
    return {
      type: 'phuy',
      label: dvt1Raw && dvt1Raw !== '-' ? dvt1Raw : 'Phuy',
      footprint: 0.62, // mét
      height: 0.90,
      maxStack: 2,
    };
  }
  if (u.includes('bộ') || u.includes('bo') || u.includes('set')) {
    return {
      type: 'bo',
      label: dvt1Raw && dvt1Raw !== '-' ? dvt1Raw : 'Bộ',
      footprint: 0.46, // Tổ hợp Thùng A + Lon đóng rắn B
      height: 0.39,
      maxStack: 3,
    };
  }
  if (u.includes('can')) {
    return {
      type: 'can',
      label: dvt1Raw && dvt1Raw !== '-' ? dvt1Raw : 'CAN',
      footprint: 0.33,
      height: 0.40,
      maxStack: 3,
    };
  }
  if (u.includes('lon') || (slqd > 0 && slqd <= 6)) {
    return {
      type: 'lon',
      label: dvt1Raw && dvt1Raw !== '-' ? dvt1Raw : 'Lon',
      footprint: 0.23,
      height: 0.23,
      maxStack: 4,
    };
  }
  return {
    type: 'thung',
    label: dvt1Raw && dvt1Raw !== '-' && dvt1Raw !== '' ? dvt1Raw : 'Thùng',
    footprint: 0.35,
    height: 0.38,
    maxStack: 3,
  };
}

/**
 * Tính toán danh sách đơn vị thùng quy đổi thực tế cho một dòng tồn kho
 */
export function computeItemContainerSummary(mvtDict, item) {
  const conv = getConversionInfo(mvtDict, item.ma, item.ton);
  const spec = classifyContainerType(conv.dvt1, conv.slqd);

  let fullUnits = 0;
  let hasRemainder = false;
  let remainderLit = 0;
  let estimatedFallback = false;

  if (conv.slqd > 0) {
    const exact = item.ton / conv.slqd;
    const nearest = Math.round(exact);
    if (Math.abs(exact - nearest) < 0.001) {
      fullUnits = Math.max(0, nearest);
      hasRemainder = false;
    } else {
      fullUnits = Math.max(0, Math.floor(exact));
      remainderLit = Math.round((item.ton - fullUnits * conv.slqd) * 1000) / 1000;
      hasRemainder = remainderLit > 0.001;
    }
  } else {
    // Trường hợp mã vật tư chưa khai báo hệ số quy đổi: ước lượng theo thùng 20L để vẫn hiển thị trực quan
    estimatedFallback = true;
    const est = item.ton / 20;
    fullUnits = Math.max(1, Math.floor(est));
    remainderLit = Math.round((item.ton - fullUnits * 20) * 1000) / 1000;
    hasRemainder = item.ton > 20 && remainderLit > 0.5;
  }

  const totalVisualUnits = Math.max(1, fullUnits + (hasRemainder ? 1 : 0));

  return {
    ...conv,
    containerType: spec.type,
    containerLabel: spec.label,
    spec,
    fullUnits,
    hasRemainder,
    remainderLit,
    totalVisualUnits,
    estimatedFallback,
    displayConverted: estimatedFallback
      ? `~${formatNum(Math.ceil(item.ton / 20))} Thùng (${formatNum(item.ton)} ${conv.dvt2})`
      : conv.slChuaQuyDoiText,
  };
}

/**
 * Suy luận màu sơn thực tế từ tên sơn / mã vật tư (hoặc theo tuổi tồn FIFO)
 */
export function resolvePaintColorHex(item, colorMode = 'realistic') {
  if (colorMode === 'aging') {
    if (item.ageStatus === 'warning') return '#dc2626'; // Đỏ > 180 ngày
    if (item.ageStatus === 'medium') return '#f59e0b'; // Vàng cam 60 - 180 ngày
    return '#10b981'; // Xanh ngọc < 60 ngày
  }

  const txt = `${item.ma || ''} ${item.ten || ''}`.toLowerCase();
  if (txt.includes('đỏ') || txt.includes('red') || txt.includes('oxide') || txt.includes('chống rỉ')) {
    return '#9b2c2c';
  }
  if (txt.includes('vàng') || txt.includes('yellow') || txt.includes('orange') || txt.includes('cam')) {
    return '#d97706';
  }
  if (txt.includes('xanh lá') || txt.includes('green')) {
    return '#15803d';
  }
  if (txt.includes('xanh') || txt.includes('blue')) {
    return '#1d4ed8';
  }
  if (txt.includes('trắng') || txt.includes('white')) {
    return '#f1f5f9';
  }
  if (txt.includes('đen') || txt.includes('black')) {
    return '#1e293b';
  }
  if (txt.includes('kẽm') || txt.includes('zinc')) {
    return '#52606d';
  }
  if (txt.includes('xám') || txt.includes('grey') || txt.includes('gray') || txt.includes('sil')) {
    return '#64748b';
  }
  if (txt.includes('dung môi') || txt.includes('thinner') || txt.includes('solvent')) {
    return '#0284c7';
  }

  // Bảng màu thùng sơn công nghiệp (Jotun / International / Nippon / Hải Âu) theo mã băm ổn định
  const palette = ['#1e40af', '#b91c1c', '#0f766e', '#b45309', '#4338ca', '#334155', '#0369a1', '#9f1239'];
  let hash = 0;
  const code = item.ma || 'DDC';
  for (let i = 0; i < code.length; i++) {
    hash = (hash * 31 + code.charCodeAt(i)) | 0;
  }
  return palette[Math.abs(hash) % palette.length];
}

// Bộ nhớ đệm Texture nhãn thùng sơn để tối ưu hiệu năng GPU
const labelTextureCache = new Map();

function getIndustrialLabelTexture(primaryHex, tagText = 'DDC-LA', isPartial = false) {
  const key = `${primaryHex}|${tagText}|${isPartial}`;
  if (labelTextureCache.has(key)) return labelTextureCache.get(key);

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  // Nền thân thùng
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, 256, 128);

  // Dải nhãn trắng/kem công nghiệp ở giữa thân thùng
  ctx.fillStyle = isPartial ? '#fef08a' : '#f8fafc';
  ctx.fillRect(0, 34, 256, 56);

  // Viền kim loại / cảnh báo mảnh
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 30, 256, 4);
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 90, 256, 4);

  // Họa tiết cảnh báo sọc chéo nếu là thùng lẻ (đang khui dở)
  if (isPartial) {
    ctx.fillStyle = 'rgba(185, 28, 28, 0.22)';
    for (let x = -64; x < 280; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 34);
      ctx.lineTo(x + 12, 34);
      ctx.lineTo(x + 32, 90);
      ctx.lineTo(x + 20, 90);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Logo & Mã ngắn trên thân thùng (lặp 2 mặt trước/sau)
  [54, 182].forEach((cx) => {
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(cx - 34, 40, 68, 15);
    ctx.fillStyle = '#fde047';
    ctx.font = '900 10px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DDC-LA PAINT', cx, 47.5);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 11px Inter, Arial, sans-serif';
    ctx.fillText(tagText.slice(0, 10), cx, 67);

    // Biểu tượng thoi cảnh báo GHS
    ctx.save();
    ctx.translate(cx + 38, 64);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-6, -6, 12, 12);
    ctx.strokeRect(-6, -6, 12, 12);
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  labelTextureCache.set(key, tex);
  return tex;
}

// Chia sẻ vật liệu kim loại, gỗ, nhựa dùng chung để giảm draw overhead
const SHARED_MATS = {
  steelRim: new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.82, roughness: 0.24 }),
  chromeWire: new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.9, roughness: 0.18 }),
  galvanizedLid: new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.72, roughness: 0.32 }),
  hardenerBody: new THREE.MeshStandardMaterial({ color: '#f59e0b', metalness: 0.45, roughness: 0.35 }),
  capRed: new THREE.MeshStandardMaterial({ color: '#dc2626', metalness: 0.15, roughness: 0.4 }),
  woodTop: new THREE.MeshStandardMaterial({ color: '#c69c6d', roughness: 0.85, metalness: 0.05 }),
  woodDark: new THREE.MeshStandardMaterial({ color: '#9c7144', roughness: 0.9, metalness: 0.05 }),
};

// Chia sẻ Geometry chuẩn để tái sử dụng cho hàng trăm thùng sơn mượt 60FPS
const SHARED_GEOMS = {
  // 1. Phuy 200L (Ø 0.57m, cao 0.89m)
  drumBody: new THREE.CylinderGeometry(0.285, 0.285, 0.86, 22, 1, false),
  drumRib: new THREE.TorusGeometry(0.292, 0.014, 8, 24),
  drumChime: new THREE.TorusGeometry(0.287, 0.016, 8, 24),
  drumTopDisk: new THREE.CylinderGeometry(0.275, 0.275, 0.02, 20),
  drumBungBig: new THREE.CylinderGeometry(0.032, 0.032, 0.035, 12),
  drumBungSmall: new THREE.CylinderGeometry(0.018, 0.018, 0.035, 10),

  // 2. Thùng sơn 18L-20L hình côn (Ø trên 0.155m*2=0.31m, Ø đáy 0.136m*2=0.272m, cao 0.37m)
  pailBody: new THREE.CylinderGeometry(0.152, 0.136, 0.35, 20),
  pailLidCollar: new THREE.CylinderGeometry(0.158, 0.155, 0.032, 20),
  pailLidInner: new THREE.CylinderGeometry(0.146, 0.146, 0.015, 20),
  pailHandle: new THREE.TorusGeometry(0.145, 0.0055, 6, 18, Math.PI),
  pailEar: new THREE.CylinderGeometry(0.012, 0.012, 0.018, 8),

  // 3. Lon nhỏ / Đóng rắn Part B (Ø 0.16m, cao 0.19m)
  tinBody: new THREE.CylinderGeometry(0.082, 0.082, 0.18, 18),
  tinRim: new THREE.TorusGeometry(0.083, 0.006, 6, 18),
  tinInnerLid: new THREE.CylinderGeometry(0.068, 0.068, 0.01, 16),

  // 4. Can vuông (Jerrycan 0.25m x 0.35m x 0.21m)
  canBody: new THREE.BoxGeometry(0.24, 0.31, 0.20),
  canShoulder: new THREE.BoxGeometry(0.21, 0.05, 0.17),
  canHandleBar: new THREE.BoxGeometry(0.11, 0.024, 0.034),
  canHandlePost: new THREE.BoxGeometry(0.026, 0.045, 0.034),
  canCap: new THREE.CylinderGeometry(0.026, 0.028, 0.038, 12),
};

/**
 * Tạo Pallet gỗ công nghiệp kê sơn dưới sàn kho
 */
export function createWoodenPallet(width = 1.1, depth = 1.1) {
  const group = new THREE.Group();
  const palletH = 0.11;

  // 3 thanh đố ngang chịu lực dưới
  const runnerGeom = new THREE.BoxGeometry(width * 0.96, 0.075, 0.09);
  [-depth * 0.38, 0, depth * 0.38].forEach((zPos) => {
    const r = new THREE.Mesh(runnerGeom, SHARED_MATS.woodDark);
    r.position.set(0, 0.038, zPos);
    r.castShadow = true;
    r.receiveShadow = true;
    group.add(r);
  });

  // 6 ván mặt trên pallet
  const slatCount = 6;
  const slatDepth = (depth * 0.94) / (slatCount * 1.28);
  const slatGeom = new THREE.BoxGeometry(width * 0.98, 0.026, slatDepth);
  for (let i = 0; i < slatCount; i++) {
    const t = slatCount === 1 ? 0 : -0.44 + (i / (slatCount - 1)) * 0.88;
    const s = new THREE.Mesh(slatGeom, SHARED_MATS.woodTop);
    s.position.set(0, palletH - 0.013, t * depth);
    s.castShadow = true;
    s.receiveShadow = true;
    group.add(s);
  }

  group.userData.palletHeight = palletH;
  return group;
}

/**
 * Tạo 1 mô hình 3D thùng chứa thực tế theo đúng loại: 'phuy' | 'bo' | 'thung' | 'can' | 'lon'
 */
export function createPaintContainerMesh({ type, colorHex, maCode, isPartial = false }) {
  const group = new THREE.Group();
  const labelTex = getIndustrialLabelTexture(
    colorHex,
    isPartial ? `${maCode} (LẺ)` : maCode,
    isPartial
  );

  const bodyMat = new THREE.MeshStandardMaterial({
    map: labelTex,
    roughness: type === 'can' ? 0.42 : 0.32,
    metalness: type === 'phuy' || type === 'lon' ? 0.38 : 0.15,
    transparent: isPartial,
    opacity: isPartial ? 0.86 : 1.0,
  });

  const solidColorMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.36,
    metalness: 0.2,
  });

  if (type === 'phuy') {
    // THÙNG PHUY THÉP 200L CÓ 2 GÂN NỔI & 2 NẮP BUNG
    const body = new THREE.Mesh(SHARED_GEOMS.drumBody, bodyMat);
    body.position.y = 0.44;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // 2 gân gia cường giữa thân phuy
    [0.31, 0.57].forEach((ry) => {
      const rib = new THREE.Mesh(SHARED_GEOMS.drumRib, solidColorMat);
      rib.rotation.x = Math.PI / 2;
      rib.position.y = ry;
      group.add(rib);
    });

    // Vành thép cuốn đỉnh & đáy
    [0.016, 0.872].forEach((cy) => {
      const chime = new THREE.Mesh(SHARED_GEOMS.drumChime, SHARED_MATS.steelRim);
      chime.rotation.x = Math.PI / 2;
      chime.position.y = cy;
      group.add(chime);
    });

    // Mặt nắp phuy mạ kẽm + 2 nút vặn
    const topDisk = new THREE.Mesh(SHARED_GEOMS.drumTopDisk, SHARED_MATS.galvanizedLid);
    topDisk.position.y = 0.865;
    group.add(topDisk);

    const bung1 = new THREE.Mesh(SHARED_GEOMS.drumBungBig, SHARED_MATS.capRed);
    bung1.position.set(0.15, 0.88, 0.04);
    group.add(bung1);

    const bung2 = new THREE.Mesh(SHARED_GEOMS.drumBungSmall, SHARED_MATS.steelRim);
    bung2.position.set(-0.14, 0.88, -0.05);
    group.add(bung2);
  } else if (type === 'bo') {
    // BỘ SƠN 2 THÀNH PHẦN: THÙNG SƠN CHÍNH (PART A) + LON ĐÓNG RẮN (PART B) ĐI KÈM
    const partA = buildTaperedPailMesh(bodyMat, solidColorMat);
    partA.position.set(-0.065, 0, 0);
    group.add(partA);

    // Lon đóng rắn Part B đặt sát cạnh trong cùng 1 bộ
    const partB = buildTinCanMesh(SHARED_MATS.hardenerBody, true);
    partB.scale.set(0.86, 0.92, 0.86);
    partB.position.set(0.145, 0, 0.045);
    group.add(partB);
  } else if (type === 'can') {
    // CAN VUÔNG HÓA CHẤT / DUNG MÔI (JERRYCAN)
    const body = new THREE.Mesh(SHARED_GEOMS.canBody, bodyMat);
    body.position.y = 0.155;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const shoulder = new THREE.Mesh(SHARED_GEOMS.canShoulder, solidColorMat);
    shoulder.position.y = 0.325;
    group.add(shoulder);

    // Tay xách trên đỉnh can
    const hBar = new THREE.Mesh(SHARED_GEOMS.canHandleBar, solidColorMat);
    hBar.position.set(-0.035, 0.378, 0);
    group.add(hBar);

    [-0.08, 0.01].forEach((hx) => {
      const post = new THREE.Mesh(SHARED_GEOMS.canHandlePost, solidColorMat);
      post.position.set(hx, 0.355, 0);
      group.add(post);
    });

    // Nắp vặn đỏ lệch một bên
    const cap = new THREE.Mesh(SHARED_GEOMS.canCap, SHARED_MATS.capRed);
    cap.position.set(0.068, 0.365, 0);
    group.add(cap);
  } else if (type === 'lon') {
    // LON SƠN KIM LOẠI NHỎ (1L - 5L)
    const tin = buildTinCanMesh(bodyMat, false);
    group.add(tin);
  } else {
    // THÙNG SƠN 18L - 20L TIÊU CHUẨN CÓ QUAI XÁCH
    const pail = buildTaperedPailMesh(bodyMat, solidColorMat);
    group.add(pail);
  }

  return group;
}

function buildTaperedPailMesh(bodyMat, lidMat) {
  const pail = new THREE.Group();

  const body = new THREE.Mesh(SHARED_GEOMS.pailBody, bodyMat);
  body.position.y = 0.175;
  body.castShadow = true;
  body.receiveShadow = true;
  pail.add(body);

  // Vành nắp đậy có gờ
  const collar = new THREE.Mesh(SHARED_GEOMS.pailLidCollar, lidMat);
  collar.position.y = 0.358;
  pail.add(collar);

  const innerLid = new THREE.Mesh(SHARED_GEOMS.pailLidInner, SHARED_MATS.steelRim);
  innerLid.position.y = 0.372;
  pail.add(innerLid);

  // Tai gắn quai 2 bên + Quai xách thép uốn cong
  [-0.156, 0.156].forEach((ex) => {
    const ear = new THREE.Mesh(SHARED_GEOMS.pailEar, SHARED_MATS.steelRim);
    ear.rotation.z = Math.PI / 2;
    ear.position.set(ex, 0.315, 0);
    pail.add(ear);
  });

  const handle = new THREE.Mesh(SHARED_GEOMS.pailHandle, SHARED_MATS.chromeWire);
  handle.position.set(0, 0.315, 0.015);
  // Nghiêng nhẹ quai xách tự nhiên như thùng sơn thật
  handle.rotation.x = 1.05;
  pail.add(handle);

  return pail;
}

function buildTinCanMesh(bodyMat, isHardener) {
  const tin = new THREE.Group();

  const body = new THREE.Mesh(SHARED_GEOMS.tinBody, bodyMat);
  body.position.y = 0.092;
  body.castShadow = true;
  body.receiveShadow = true;
  tin.add(body);

  // Viền kim loại sáng bóng đáy & miệng lon
  [0.006, 0.182].forEach((ry) => {
    const rim = new THREE.Mesh(SHARED_GEOMS.tinRim, SHARED_MATS.chromeWire);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = ry;
    tin.add(rim);
  });

  const lid = new THREE.Mesh(
    SHARED_GEOMS.tinInnerLid,
    isHardener ? SHARED_MATS.capRed : SHARED_MATS.galvanizedLid
  );
  lid.position.y = 0.184;
  tin.add(lid);

  return tin;
}
