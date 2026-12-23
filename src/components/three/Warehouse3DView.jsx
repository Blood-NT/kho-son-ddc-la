import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

import khoLanhStlUrl from '../../../kho LẠNH DDC.stl?url';
import khoX6StlUrl from '../../../kho x6 ddc.stl?url';
import { formatNum } from '../../utils/helpers';
import MsdsButton from '../common/MsdsButton';
import {
  computeItemContainerSummary,
  createPaintContainerMesh,
  createWoodenPallet,
  resolvePaintColorHex,
} from './paintModels3D';
import PaintUnitIcon from './PaintUnitIcon';

/**
 * Cấu hình tọa độ các vị trí kho khớp chính xác với khu vực quản lý sơn trên file STL:
 * - Kho X6: CHỈ đặt A1..A10 và B1..B10 trong khu vực KHO SƠN (Y: 1360..1400),
 *   KHÔNG đặt vào khu KHO NHIÊN LIỆU - BULON (Y: 1340..1360).
 *   + Dãy A (A1..A10) nằm đúng dưới bức tường có chữ nổi "VỊ TRÍ A" (X: 250.25..254.30)
 *   + Dãy B (B1..B10) nằm đúng dưới bức tường có chữ nổi "VỊ TRÍ B" (X: 255.70..259.75)
 *   + Góc nhìn mặc định hướng từ +X sang -X để Dãy A nằm hàng trên (A1->A10 từ trái qua phải),
 *     Đường đi chính ở giữa, Dãy B nằm hàng dưới (B1->B10 từ trái qua phải) giống hệt sơ đồ 2D.
 * - Kho Lạnh: CHỈ đặt A1..A3, B1..B5, C1..C4 trong buồng Kho Lạnh (Y: 4.0..9.0),
 *   khớp đúng 3 vách chữ nổi "VỊ TRÍ A", "VỊ TRÍ B", "VỊ TRÍ C" (không đặt sang kho vật liệu hàn).
 */
function getWarehouse3DConfig(warehouseType) {
  if (warehouseType === 'x6') {
    const cx = 254.75;
    const cy = 1370.0;
    const baseZ = 0.0;
    const padZ = 0.215;
    const zones = [];

    // Toàn bộ 10 ô A1..A10 và 10 ô B1..B10 nằm gọn trong 40m KHO SƠN (Y: 1360.6 .. 1399.4)
    // Mỗi ô dài ~3.55m, sâu 4.0m
    const startY = 1360.65;
    const stepY = 3.88;
    const bayLenY = 3.48;

    for (let i = 0; i < 10; i++) {
      const y0 = startY + i * stepY;
      // Khu vực A: nằm bên tường chữ nổi "VỊ TRÍ A" (X = 250.02..250.52)
      zones.push({
        vt: `A${i + 1}`,
        minX: 250.26,
        maxX: 254.28,
        minY: y0,
        maxY: y0 + bayLenY,
        padZ,
      });
      // Khu vực B: nằm bên tường chữ nổi "VỊ TRÍ B" (X = 259.48..259.98)
      zones.push({
        vt: `B${i + 1}`,
        minX: 255.72,
        maxX: 259.74,
        minY: y0,
        maxY: y0 + bayLenY,
        padZ,
      });
    }

    // Tâm của riêng khu KHO SƠN (Y = 1380 -> worldZ = -(1380 - 1370) = -10)
    return {
      url: khoX6StlUrl,
      title: 'KHO SƠN X6',
      cx,
      cy,
      baseZ,
      focusTarget: [0, 0.8, -10],
      defaultCamPos: [25, 21, -10],
      topCamPos: [0.01, 48, -10],
      frontSignCamPos: [-28, 16, 4],
      zones,
    };
  }

  // kho LẠNH DDC.stl: X [3.80..9.20], Y [-0.25..9.20]
  const cx = 6.5;
  const cy = 4.475;
  const baseZ = 0.0;
  const padZ = 0.015;
  const zones = [];

  // Khu vực A (A3, A2, A1) sát vách ngăn chữ nổi "VỊ TRÍ A" (Y = 4.0)
  ['A3', 'A2', 'A1'].forEach((vt, idx) => {
    const x0 = 4.14 + idx * 1.26;
    zones.push({ vt, minX: x0, maxX: x0 + 1.14, minY: 4.12, maxY: 5.0, padZ });
  });

  // Khu vực B (B1..B5) sát vách chữ nổi "VỊ TRÍ B" (X = 4.0)
  for (let i = 0; i < 5; i++) {
    const y0 = 5.14 + i * 0.75;
    zones.push({ vt: `B${i + 1}`, minX: 4.14, maxX: 6.08, minY: y0, maxY: y0 + 0.67, padZ });
  }

  // Khu vực C (C1..C4) sát vách chữ nổi "VỊ TRÍ C" (X = 9.0)
  for (let i = 0; i < 4; i++) {
    const y0 = 5.76 + i * 0.78;
    zones.push({ vt: `C${i + 1}`, minX: 6.92, maxX: 8.86, minY: y0, maxY: y0 + 0.7, padZ });
  }

  return {
    url: khoLanhStlUrl,
    title: 'KHO LẠNH DDC-LA',
    cx,
    cy,
    baseZ,
    focusTarget: [0, 0.7, -2.0],
    defaultCamPos: [8.2, 8.8, 6.2],
    topCamPos: [0, 15.0, -1.8],
    frontSignCamPos: [-6.5, 6.5, 9.5],
    zones,
  };
}

/**
 * Tách Geometry từ file STL bằng độ nhô thực tế khỏi mặt phẳng tường/sàn (Plane-Offset Separation):
 * - Tất cả các tam giác nằm phẳng trên mặt tường (X=250.00, X=250.02, X=259.98, Y=-0.20, Y=4.00, X=4.00, X=9.00...)
 *   được GIỮ NGUYÊN 100% trong lớp tường để không bao giờ bị lem mảng màu hay rách chữ!
 * - Chỉ những tam giác thực sự nhô khối 3D ra khỏi mặt phẳng tường/sàn mới được tách vào chữ Đỏ hoặc chữ Vàng.
 */
function splitStlArchitectureWithColors(rawGeometry, cfg, warehouseType) {
  const posAttr = rawGeometry.getAttribute('position');
  const floorVerts = [];
  const roadVerts = [];
  const wallVerts = [];
  const redZoneTextVerts = [];
  const yellowSignTextVerts = [];
  const floorTextVerts = [];

  for (let i = 0; i < posAttr.count; i += 3) {
    const sx0 = posAttr.getX(i), sy0 = posAttr.getY(i), sz0 = posAttr.getZ(i);
    const sx1 = posAttr.getX(i + 1), sy1 = posAttr.getY(i + 1), sz1 = posAttr.getZ(i + 1);
    const sx2 = posAttr.getX(i + 2), sy2 = posAttr.getY(i + 2), sz2 = posAttr.getZ(i + 2);

    const minX = Math.min(sx0, sx1, sx2), maxX = Math.max(sx0, sx1, sx2);
    const minY = Math.min(sy0, sy1, sy2), maxY = Math.max(sy0, sy1, sy2);
    const maxZ = Math.max(sz0, sz1, sz2);

    const cx = (sx0 + sx1 + sx2) / 3;
    const cy = (sy0 + sy1 + sy2) / 3;
    const cz = (sz0 + sz1 + sz2) / 3;

    const p0 = [sx0 - cfg.cx, sz0 - cfg.baseZ, -(sy0 - cfg.cy)];
    const p1 = [sx1 - cfg.cx, sz1 - cfg.baseZ, -(sy1 - cfg.cy)];
    const p2 = [sx2 - cfg.cx, sz2 - cfg.baseZ, -(sy2 - cfg.cy)];

    if (warehouseType === 'x6') {
      // 1. Chữ "VỊ TRÍ A": nhô từ mặt tường trong X=250.020 vào X=250.520 (chỉ lấy tam giác có đỉnh nhô > 250.025)
      const isViTriA =
        maxX > 250.025 &&
        maxX < 250.6 &&
        cy > 1380.0 &&
        cy < 1385.0 &&
        cz > 2.5 &&
        cz < 3.5;

      // 2. Chữ "VỊ TRÍ B": nhô từ mặt tường trong X=259.980 vào X=259.480 (chỉ lấy tam giác có đỉnh nhô < 259.975)
      const isViTriB =
        minX < 259.975 &&
        minX > 259.4 &&
        cy > 1380.0 &&
        cy < 1384.0 &&
        cz > 2.35 &&
        cz < 3.3;

      // 3. Bảng tên mặt tiền "KHO SƠN - HÓA CHẤT - NHIÊN LIỆU - BULON": nhô ra ngoài tường X=250.000 tới X=249.500 (< 249.995)
      const isFrontSign =
        minX < 249.995 &&
        maxX <= 250.005 &&
        cy > 1344.5 &&
        cy < 1360.5 &&
        cz > 3.5 &&
        cz < 4.6;

      // 4. Bảng tên trên vách ngăn giữa Y=1359.980 nhô sang Y=1359.480 (< 1359.975)
      const isDividerSign =
        minY < 1359.975 &&
        minY > 1359.4 &&
        cx > 250.1 &&
        cx < 254.5 &&
        cz > 3.0 &&
        cz < 4.6;

      // 5. Bảng tên "KHO NHIÊN LIỆU - BULON": nhô từ tường X=259.980 vào X=259.480 (< 259.975)
      const isBulonSign =
        minX < 259.975 &&
        minX > 259.4 &&
        cy > 1347.5 &&
        cy < 1357.5 &&
        cz > 3.4 &&
        cz < 4.3;

      if (isViTriA || isViTriB) {
        redZoneTextVerts.push(...p0, ...p1, ...p2);
      } else if (isFrontSign || isDividerSign || isBulonSign) {
        yellowSignTextVerts.push(...p0, ...p1, ...p2);
      } else if (maxZ > 0.36) {
        wallVerts.push(...p0, ...p1, ...p2);
      } else if (cz >= 0.26 && cz <= 0.35) {
        roadVerts.push(...p0, ...p1, ...p2);
      } else {
        floorVerts.push(...p0, ...p1, ...p2);
      }
    } else {
      // Kho Lạnh
      // 1. Chữ "VỊ TRÍ A": nhô từ vách ngăn Y=4.000 vào Y=4.010 (> 4.001)
      const isViTriA =
        maxY > 4.001 && maxY < 4.05 && cx > 4.05 && cx < 7.95 && cz > 2.05 && cz < 2.95;

      // 2. Chữ "VỊ TRÍ B": nhô từ tường trái X=4.000 vào X=4.010 (> 4.001)
      const isViTriB =
        maxX > 4.001 && maxX < 4.05 && cy > 4.05 && cy < 8.5 && cz > 2.05 && cz < 2.95;

      // 3. Chữ "VỊ TRÍ C": nhô từ tường phải X=9.000 vào X=8.990 (< 8.999)
      const isViTriC =
        minX < 8.999 && minX > 8.95 && cy > 5.9 && cy < 8.98 && cz > 2.05 && cz < 2.95;

      // 4. Bảng tên mặt tiền "KHO H-GRADE DDC-LA": nhô từ tường ngoài Y=-0.200 ra Y=-0.250 (< -0.201)
      const isExteriorTitle = minY < -0.201 && maxY <= -0.195 && cz > 2.1 && cz < 4.25;

      // 5. Chữ nổi trên đường đi chính Kho Lạnh: nhô từ mặt đường Z=0.010 lên Z=0.020 (> 0.011)
      const isAisleFloorText =
        maxZ > 0.011 && maxZ < 0.03 && cx > 6.22 && cx < 6.8 && cy > 5.9 && cy < 7.7;

      // 6. Chữ nổi dưới sàn "kho vật liệu hàn": nhô từ mặt sàn Z=0.000 lên Z=0.010 (> 0.001)
      const isWeldFloorText =
        maxZ > 0.001 && maxZ < 0.015 && cx > 5.1 && cx < 6.7 && cy > 0.05 && cy < 3.78;

      if (isViTriA || isViTriB || isViTriC) {
        redZoneTextVerts.push(...p0, ...p1, ...p2);
      } else if (isExteriorTitle || isAisleFloorText) {
        yellowSignTextVerts.push(...p0, ...p1, ...p2);
      } else if (isWeldFloorText) {
        floorTextVerts.push(...p0, ...p1, ...p2);
      } else if (maxZ > 0.12) {
        wallVerts.push(...p0, ...p1, ...p2);
      } else if (cz >= 0.005 && cz <= 0.04) {
        roadVerts.push(...p0, ...p1, ...p2);
      } else {
        floorVerts.push(...p0, ...p1, ...p2);
      }
    }
  }

  const makeGeom = (arr) => {
    if (arr.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    return g;
  };

  return {
    floorGeom: makeGeom(floorVerts),
    roadGeom: makeGeom(roadVerts),
    wallGeom: makeGeom(wallVerts),
    redZoneTextGeom: makeGeom(redZoneTextVerts),
    yellowSignTextGeom: makeGeom(yellowSignTextVerts),
    floorTextGeom: makeGeom(floorTextVerts),
  };
}

/**
 * Lọc chỉ giữ lại các đường viền cạnh kiến trúc chính của tòa nhà (dài >= 0.19m),
 * loại bỏ hoàn toàn các đoạn dây vụn quanh chân chữ khắc trên mặt kính X-Ray.
 */
function buildCleanArchitecturalEdges(wallGeom) {
  const rawEdges = new THREE.EdgesGeometry(wallGeom, 26);
  const pos = rawEdges.getAttribute('position');
  const cleanVerts = [];

  for (let i = 0; i < pos.count; i += 2) {
    const x0 = pos.getX(i), y0 = pos.getY(i), z0 = pos.getZ(i);
    const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
    const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
    if (len >= 0.19) {
      cleanVerts.push(x0, y0, z0, x1, y1, z1);
    }
  }
  rawEdges.dispose();

  const cleanGeom = new THREE.BufferGeometry();
  cleanGeom.setAttribute('position', new THREE.Float32BufferAttribute(cleanVerts, 3));
  return cleanGeom;
}

export default function Warehouse3DView({
  layoutKho,
  itemsByVt,
  mvtDict,
}) {
  const mountRef = useRef(null);
  const wrapperRef = useRef(null);
  const sceneCtxRef = useRef(null);

  const [stlLoading, setStlLoading] = useState(true);
  const [stlError, setStlError] = useState(null);
  const [selectedVt, setSelectedVt] = useState(null);
  const [xrayWalls, setXrayWalls] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [colorMode, setColorMode] = useState('realistic');
  const [isFullscreen, setIsFullscreen] = useState(false);

  const cfg = useMemo(() => getWarehouse3DConfig(layoutKho), [layoutKho]);

  // Tổng hợp dữ liệu quy đổi cho từng ô vị trí trong khu vực quản lý sơn
  const { enrichedZones, warehouseUnitTotals } = useMemo(() => {
    const knownSet = new Set(cfg.zones.map((z) => z.vt.toUpperCase()));
    const allZones = [...cfg.zones];

    // Nếu phát sinh mã vị trí tùy chỉnh ngoài danh sách chuẩn: vẫn đặt GỌN TRONG KHO SƠN (tuyệt đối không sang kho bulon / vật liệu hàn)
    const extraKeys = Object.keys(itemsByVt || {}).filter((k) => !knownSet.has(k.toUpperCase()));
    extraKeys.forEach((vtKey, idx) => {
      if (layoutKho === 'x6') {
        const y0 = 1361.0 + (idx % 6) * 4.2;
        allZones.push({
          vt: vtKey,
          minX: 254.55,
          maxX: 255.45,
          minY: y0,
          maxY: y0 + 2.2,
          padZ: 0.31,
        });
      } else {
        const x0 = 6.92;
        const y0 = 4.18 + (idx % 2) * 0.45;
        allZones.push({
          vt: vtKey,
          minX: x0,
          maxX: x0 + 1.0,
          minY: y0,
          maxY: y0 + 0.4,
          padZ: 0.015,
        });
      }
    });

    const totals = { phuy: 0, bo: 0, thung: 0, can: 0, lon: 0 };

    const enriched = allZones.map((z) => {
      const rawItems = itemsByVt[z.vt.toUpperCase()] || [];
      const items = rawItems.map((it) => {
        const conv = computeItemContainerSummary(mvtDict, it);
        const addVal = conv.slqd > 0 ? conv.slChuaQuyDoiNum : conv.totalVisualUnits;
        totals[conv.containerType] = Math.round(((totals[conv.containerType] || 0) + addVal) * 100) / 100;
        return { ...it, conv };
      });

      const byUnitLabel = {};
      let worstAging = 'safe';
      items.forEach((it) => {
        const uLabel = it.conv.containerLabel;
        const qty = it.conv.slqd > 0 ? Math.round(it.conv.slChuaQuyDoiNum * 10) / 10 : it.conv.totalVisualUnits;
        byUnitLabel[uLabel] = Math.round(((byUnitLabel[uLabel] || 0) + qty) * 10) / 10;
        if (it.ageStatus === 'warning') worstAging = 'warning';
        else if (it.ageStatus === 'medium' && worstAging !== 'warning') worstAging = 'medium';
      });

      const badgeSummary = Object.entries(byUnitLabel)
        .map(([u, q]) => `${formatNum(q)} ${u}`)
        .join(' • ');

      return {
        ...z,
        items,
        hasStock: items.length > 0,
        badgeSummary,
        worstAging,
      };
    });

    return { enrichedZones: enriched, warehouseUnitTotals: totals };
  }, [cfg, itemsByVt, mvtDict, layoutKho]);

  useEffect(() => {
    setSelectedVt(null);
  }, [layoutKho]);

  const applyWallMode = (wallMat, edgesMat, isXray) => {
    if (!wallMat || !edgesMat) return;
    if (isXray) {
      wallMat.transparent = true;
      wallMat.opacity = 0.28;
      wallMat.depthWrite = false;
      edgesMat.opacity = 0.65;
      edgesMat.color.set('#94a3b8');
    } else {
      wallMat.transparent = false;
      wallMat.opacity = 1.0;
      wallMat.depthWrite = true;
      edgesMat.opacity = 0.45;
      edgesMat.color.set('#64748b');
    }
    wallMat.needsUpdate = true;
  };

  // Khởi tạo không gian Three.js & Nạp mô hình STL với lớp màu chữ nổi được khôi phục
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f172a');
    scene.fog = new THREE.FogExp2('#0f172a', layoutKho === 'x6' ? 0.0075 : 0.016);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 350);
    camera.position.set(...cfg.defaultCamPos);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(width, height);
    labelRenderer.domElement.style.position = 'absolute';
    labelRenderer.domElement.style.top = '0';
    labelRenderer.domElement.style.left = '0';
    labelRenderer.domElement.style.pointerEvents = 'none';
    container.appendChild(labelRenderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 2.5;
    controls.maxDistance = layoutKho === 'x6' ? 95 : 35;
    controls.target.set(...cfg.focusTarget);
    controls.update();

    // Ánh sáng công nghiệp đa hướng làm nổi khối chữ 3D và thùng sơn
    const hemiLight = new THREE.HemisphereLight('#ffffff', '#334155', 1.2);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight('#fffbeb', 1.55);
    dirLight.position.set(20, 30, 16);
    dirLight.castShadow = true;
    const shadowExtent = layoutKho === 'x6' ? 38 : 11;
    dirLight.shadow.camera.left = -shadowExtent;
    dirLight.shadow.camera.right = shadowExtent;
    dirLight.shadow.camera.top = shadowExtent;
    dirLight.shadow.camera.bottom = -shadowExtent;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    dirLight.shadow.bias = -0.0005;
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.65);
    fillLight.position.set(-18, 16, -16);
    scene.add(fillLight);

    const gridSize = layoutKho === 'x6' ? 96 : 28;
    const gridHelper = new THREE.GridHelper(gridSize, gridSize / 2, '#334155', '#1e293b');
    gridHelper.position.y = -0.05;
    scene.add(gridHelper);

    const stlGroup = new THREE.Group();
    const stockGroup = new THREE.Group();
    scene.add(stlGroup);
    scene.add(stockGroup);

    // Raycaster bắt sự kiện click vào thùng sơn / pallet / ô sàn
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onPointerDown = (e) => {
      downPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e) => {
      if (Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(stockGroup.children, true);
      for (const hit of hits) {
        let obj = hit.object;
        while (obj && !obj.userData?.vt) {
          obj = obj.parent;
        }
        if (obj && obj.userData?.vt) {
          setSelectedVt(obj.userData.vt);
          return;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let isCancelled = false;
    setStlLoading(true);
    setStlError(null);

    const loader = new STLLoader();
    loader.load(
      cfg.url,
      (rawGeom) => {
        if (isCancelled) return;
        const {
          floorGeom,
          roadGeom,
          wallGeom,
          redZoneTextGeom,
          yellowSignTextGeom,
          floorTextGeom,
        } = splitStlArchitectureWithColors(rawGeom, cfg, layoutKho);
        rawGeom.dispose();

        // 1. Sàn kho bê tông sáng
        if (floorGeom) {
          const floorMesh = new THREE.Mesh(
            floorGeom,
            new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.78, metalness: 0.06 })
          );
          floorMesh.receiveShadow = true;
          stlGroup.add(floorMesh);
        }

        // 2. Đường đi chính màu đỏ đô DDC
        if (roadGeom) {
          const roadMesh = new THREE.Mesh(
            roadGeom,
            new THREE.MeshStandardMaterial({ color: '#8A1414', roughness: 0.55, metalness: 0.1 })
          );
          roadMesh.receiveShadow = true;
          stlGroup.add(roadMesh);
        }

        // 3. CHỮ NỔI GHI KHU VỰC ("VỊ TRÍ A", "VỊ TRÍ B", "VỊ TRÍ C") -> TÔ ĐỎ NỔI BẬT SẮC NÉT
        if (redZoneTextGeom) {
          const redTextMesh = new THREE.Mesh(
            redZoneTextGeom,
            new THREE.MeshStandardMaterial({
              color: '#ef4444',
              emissive: '#991b1b',
              emissiveIntensity: 0.35,
              roughness: 0.3,
              metalness: 0.12,
              side: THREE.DoubleSide,
            })
          );
          stlGroup.add(redTextMesh);
        }

        // 4. CÁC BẢNG TÊN KHO CHỮ NỔI TRÊN TƯỜNG -> MÀU VÀNG SHAPR3D SẮC NÉT (#facc15)
        if (yellowSignTextGeom) {
          const yellowTextMesh = new THREE.Mesh(
            yellowSignTextGeom,
            new THREE.MeshStandardMaterial({
              color: '#facc15',
              emissive: '#a16207',
              emissiveIntensity: 0.25,
              roughness: 0.3,
              metalness: 0.15,
              side: THREE.DoubleSide,
            })
          );
          stlGroup.add(yellowTextMesh);
        }

        // 5. Chữ ghi chú dưới sàn khu vực không quản lý ("kho vật liệu hàn")
        if (floorTextGeom) {
          const floorTxtMesh = new THREE.Mesh(
            floorTextGeom,
            new THREE.MeshStandardMaterial({
              color: '#b91c1c',
              roughness: 0.5,
              side: THREE.DoubleSide,
            })
          );
          stlGroup.add(floorTxtMesh);
        }

        // 6. Tường bao kiến trúc (hỗ trợ X-Ray hoặc Tường trắng đặc, đường viền sạch không lem chân chữ)
        if (wallGeom) {
          const wallMat = new THREE.MeshStandardMaterial({
            color: '#f1f5f9',
            roughness: 0.48,
            metalness: 0.12,
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          const wallMesh = new THREE.Mesh(wallGeom, wallMat);
          stlGroup.add(wallMesh);

          const edgesGeom = buildCleanArchitecturalEdges(wallGeom);
          const edgesMat = new THREE.LineBasicMaterial({
            color: '#94a3b8',
            transparent: true,
            opacity: 0.65,
          });
          const edgesLine = new THREE.LineSegments(edgesGeom, edgesMat);
          stlGroup.add(edgesLine);

          if (sceneCtxRef.current) {
            sceneCtxRef.current.wallMat = wallMat;
            sceneCtxRef.current.edgesMat = edgesMat;
            applyWallMode(wallMat, edgesMat, sceneCtxRef.current.xrayWalls);
          }
        }

        setStlLoading(false);
      },
      undefined,
      (err) => {
        if (isCancelled) return;
        console.error('Lỗi tải file STL:', err);
        setStlError('Không thể tải file mô hình STL 3D.');
        setStlLoading(false);
      }
    );

    let animId;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
      labelRenderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        labelRenderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    sceneCtxRef.current = {
      scene,
      camera,
      controls,
      renderer,
      labelRenderer,
      stlGroup,
      stockGroup,
      wallMat: null,
      edgesMat: null,
      xrayWalls: true,
    };

    return () => {
      isCancelled = true;
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      stockGroup.traverse((child) => {
        if (child instanceof CSS2DObject && child.element?.parentNode) {
          child.element.parentNode.removeChild(child.element);
        }
      });
      renderer.dispose();
    };
  }, [cfg, layoutKho]);

  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    ctx.xrayWalls = xrayWalls;
    applyWallMode(ctx.wallMat, ctx.edgesMat, xrayWalls);
  }, [xrayWalls]);

  // Sắp xếp Pallet & Thùng sơn thành NHIỀU CHỒNG THẤP CẠNH NHAU (giới hạn chiều cao tối đa 2-3 tầng thực tế)
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || !ctx.stockGroup) return;
    const { stockGroup } = ctx;

    while (stockGroup.children.length > 0) {
      const child = stockGroup.children[0];
      child.traverse((node) => {
        if (node instanceof CSS2DObject && node.element?.parentNode) {
          node.element.parentNode.removeChild(node.element);
        }
      });
      stockGroup.remove(child);
    }

    enrichedZones.forEach((zone) => {
      const bayGroup = new THREE.Group();
      bayGroup.userData.vt = zone.vt;

      const worldXCenter = (zone.minX + zone.maxX) / 2 - cfg.cx;
      const worldZCenter = -((zone.minY + zone.maxY) / 2 - cfg.cy);
      const bayW = Math.abs(zone.maxX - zone.minX);
      const bayD = Math.abs(zone.maxY - zone.minY);
      const baseY = zone.padZ - cfg.baseZ;

      bayGroup.position.set(worldXCenter, baseY, worldZCenter);

      const isSelected = selectedVt && selectedVt.toUpperCase() === zone.vt.toUpperCase();

      // 1. Ô vạch kẻ sàn vị trí
      const padGeom = new THREE.PlaneGeometry(bayW, bayD);
      const padColor = isSelected
        ? '#facc15'
        : zone.hasStock
        ? colorMode === 'aging'
          ? zone.worstAging === 'warning'
            ? '#fecaca'
            : zone.worstAging === 'medium'
            ? '#fde68a'
            : '#a7f3d0'
          : '#fef9c3'
        : '#334155';

      const padMesh = new THREE.Mesh(
        padGeom,
        new THREE.MeshStandardMaterial({
          color: padColor,
          roughness: 0.65,
          transparent: true,
          opacity: isSelected ? 0.92 : zone.hasStock ? 0.76 : 0.26,
          side: THREE.DoubleSide,
        })
      );
      padMesh.rotation.x = -Math.PI / 2;
      padMesh.position.y = 0.008;
      padMesh.receiveShadow = true;
      padMesh.userData.vt = zone.vt;
      bayGroup.add(padMesh);

      const borderEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(bayW, 0.02, bayD));
      const borderLine = new THREE.LineSegments(
        borderEdges,
        new THREE.LineBasicMaterial({
          color: isSelected ? '#dc2626' : zone.hasStock ? '#b91c1c' : '#64748b',
        })
      );
      borderLine.position.y = 0.012;
      bayGroup.add(borderLine);

      let highestStackY = 0.22;

      // 2. Xếp sơn thành NHIỀU CHỒNG CẠNH NHAU trên mặt Pallet (tuyệt đối không chồng cột cao vút!)
      if (zone.hasStock) {
        const palletW = Math.max(0.6, bayW * 0.88);
        const palletD = Math.max(0.5, bayD * 0.88);
        const pallet = createWoodenPallet(palletW, palletD);
        pallet.position.y = 0.01;
        pallet.userData.vt = zone.vt;
        bayGroup.add(pallet);

        const deckY = 0.01 + (pallet.userData.palletHeight || 0.11);

        // Giới hạn số mô hình vật lý tối đa mỗi ô để đảm bảo mượt 60FPS và vừa vặn nhiều chồng thấp
        const maxPhysical = layoutKho === 'lanh' ? 36 : 48;
        const descriptors = [];

        zone.items.forEach((it) => {
          const { conv } = it;
          const cHex = resolvePaintColorHex(it, colorMode);
          for (let u = 0; u < conv.fullUnits && descriptors.length < maxPhysical; u++) {
            descriptors.push({
              type: conv.containerType,
              spec: conv.spec,
              colorHex: cHex,
              maCode: it.ma,
              isPartial: false,
            });
          }
          if (conv.hasRemainder && descriptors.length < maxPhysical) {
            descriptors.push({
              type: conv.containerType,
              spec: conv.spec,
              colorHex: cHex,
              maCode: it.ma,
              isPartial: true,
            });
          }
        });

        if (descriptors.length > 0) {
          const hasPhuy = descriptors.some((d) => d.type === 'phuy');
          const allSmallLon = descriptors.every((d) => d.type === 'lon');
          // GIỚI HẠN CHIỀU CAO TỐI ĐA MỖI CHỒNG: Phuy tối đa 2 tầng, Bộ/Thùng/Can tối đa 3 tầng, Lon nhỏ tối đa 4 tầng
          const maxAllowedLayers = hasPhuy ? 2 : allSmallLon ? 4 : 3;

          const maxFootprint = Math.max(...descriptors.map((d) => d.spec.footprint));
          const maxTierH = Math.max(...descriptors.map((d) => d.spec.height));

          const usableW = palletW * 0.9;
          const usableD = palletD * 0.9;
          const aspect = usableW / Math.max(0.2, usableD);

          // Số vị trí chân chồng (số chồng đặt cạnh nhau trên mặt pallet) để không bao giờ vượt quá maxAllowedLayers!
          const minStacksOnFloor = Math.ceil(descriptors.length / maxAllowedLayers);

          // Ưu tiên trải rộng thành nhiều chồng trên mặt sàn trước khi chồng tầng cao
          const naturalCols = Math.max(1, Math.floor(usableW / maxFootprint));
          const naturalRows = Math.max(1, Math.floor(usableD / maxFootprint));
          const naturalSlots = naturalCols * naturalRows;

          let cols;
          let rows;
          if (naturalSlots >= minStacksOnFloor) {
            cols = naturalCols;
            rows = naturalRows;
          } else {
            cols = Math.max(1, Math.ceil(Math.sqrt(minStacksOnFloor * aspect)));
            rows = Math.max(1, Math.ceil(minStacksOnFloor / cols));
          }

          const perLayer = Math.max(1, cols * rows);

          // Tỉ lệ thu phóng đồng nhất để tất cả các chồng nằm gọn gàng cạnh nhau trên mặt pallet
          const fitW = (usableW * 0.94) / (cols * maxFootprint);
          const fitD = (usableD * 0.94) / (rows * maxFootprint);
          const finalScale = Math.max(0.4, Math.min(1.0, fitW, fitD));

          const stepX = usableW / cols;
          const stepZ = usableD / rows;
          const scaledTierH = maxTierH * finalScale;

          // Lưới chân đế cố định theo tầng 1 để các thùng tầng 2, tầng 3 luôn đặt đồng tâm chính xác lên nắp thùng tầng dưới
          const baseCount = Math.min(perLayer, descriptors.length);
          const activeCols = Math.min(cols, baseCount);
          const activeRows = Math.ceil(baseCount / activeCols);
          const pitchX = Math.min(stepX, maxFootprint * finalScale * 1.12);
          const pitchZ = Math.min(stepZ, maxFootprint * finalScale * 1.12);

          descriptors.forEach((desc, idx) => {
            const layer = Math.floor(idx / perLayer);
            const inLayer = idx % perLayer;

            const c = inLayer % activeCols;
            const r = Math.floor(inLayer / activeCols);

            const xOffset = (c - (activeCols - 1) / 2) * pitchX;
            const zOffset = (r - (activeRows - 1) / 2) * pitchZ;
            // Tầng trên đặt khít trực tiếp lên nắp tầng dưới, không bị hở khoảng không
            const yOffset = deckY + layer * (scaledTierH + 0.005);

            const mesh = createPaintContainerMesh(desc);
            mesh.scale.set(finalScale, finalScale, finalScale);
            mesh.position.set(xOffset, yOffset, zOffset);
            mesh.userData.vt = zone.vt;
            bayGroup.add(mesh);

            const topY = yOffset + desc.spec.height * finalScale;
            if (topY > highestStackY) highestStackY = topY;
          });
        }
      }

      // 3. Nhãn vị trí nổi 3D gọn gàng
      if (showLabels) {
        const el = document.createElement('div');
        el.style.pointerEvents = 'auto';
        el.style.cursor = 'pointer';
        el.onclick = (ev) => {
          ev.stopPropagation();
          setSelectedVt(zone.vt);
        };

        if (zone.hasStock) {
          const borderCls = isSelected
            ? 'border-2 border-yellow-300 ring-2 ring-red-500 scale-110 z-50'
            : 'border border-yellow-400/85 hover:scale-105 hover:z-40';
          const bgCls =
            zone.worstAging === 'warning' && colorMode === 'aging'
              ? 'bg-red-800/95'
              : 'bg-red-950/90';

          el.className = `${bgCls} ${borderCls} text-white px-1.5 py-0.5 rounded-md shadow-md transition-transform select-none flex flex-col items-center`;
          el.innerHTML = `
            <div class="text-[10px] font-black text-yellow-300 leading-tight">${zone.vt}</div>
            <div class="text-[9.5px] font-bold text-amber-100 whitespace-nowrap leading-tight max-w-[130px] truncate">${zone.badgeSummary}</div>
          `;
        } else {
          el.className = `px-1.5 py-0.5 rounded text-[10px] font-bold select-none transition-all ${
            isSelected
              ? 'bg-yellow-400 text-red-950 font-black shadow'
              : 'bg-slate-800/75 text-slate-300 border border-slate-600/60 hover:bg-slate-700'
          }`;
          el.textContent = zone.vt;
        }

        const labelObj = new CSS2DObject(el);
        labelObj.position.set(0, highestStackY + 0.18, 0);
        bayGroup.add(labelObj);
      }

      stockGroup.add(bayGroup);
    });
  }, [enrichedZones, cfg, selectedVt, showLabels, colorMode, layoutKho]);

  const setCameraPreset = useCallback(
    (preset) => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return;
      const { camera, controls } = ctx;
      if (preset === 'top') {
        camera.position.set(...cfg.topCamPos);
        controls.target.set(...cfg.focusTarget);
      } else if (preset === 'sign') {
        camera.position.set(...cfg.frontSignCamPos);
        controls.target.set(0, 1.5, 0);
      } else {
        camera.position.set(...cfg.defaultCamPos);
        controls.target.set(...cfg.focusTarget);
      }
      controls.update();
    },
    [cfg]
  );

  const toggleFullscreen = () => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      wrapperRef.current.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const selectedZone = useMemo(
    () =>
      selectedVt
        ? enrichedZones.find((z) => z.vt.toUpperCase() === selectedVt.toUpperCase()) || null
        : null,
    [selectedVt, enrichedZones]
  );

  return (
    <div
      ref={wrapperRef}
      className={`bg-slate-900 border-2 border-red-200 rounded-xl shadow-md flex flex-col overflow-hidden mb-4 relative ${
        isFullscreen ? 'fixed inset-0 z-[200] m-0 rounded-none h-screen' : 'h-[480px] md:h-[560px] flex-shrink-0'
      }`}
    >
      {/* Thanh điều khiển 3D phía trên */}
      <div className="bg-slate-950/90 border-b border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 z-20">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-black text-yellow-300 uppercase tracking-wide mr-1 flex items-center gap-1.5">
            <i className="fa-solid fa-cube text-red-500"></i>
            {cfg.title} (3D):
          </span>

          {[
            { key: 'bo', name: 'Bộ (A+B)' },
            { key: 'phuy', name: 'Phuy' },
            { key: 'thung', name: 'Thùng' },
            { key: 'can', name: 'CAN' },
            { key: 'lon', name: 'Lon' },
          ].map((u) => {
            const count = warehouseUnitTotals[u.key] || 0;
            return (
              <div
                key={u.key}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                  count > 0
                    ? 'bg-slate-800 border-slate-600 text-white'
                    : 'bg-slate-900/60 border-slate-800 text-slate-500'
                }`}
                title={`Tổng số ${u.name} quy đổi hiện có trong kho sơn`}
              >
                <PaintUnitIcon type={u.key} size={16} />
                <span className={count > 0 ? 'text-yellow-300 font-black' : ''}>
                  {formatNum(count)}
                </span>
                <span>{u.name}</span>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCameraPreset('default')}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700 transition-colors"
            title="Góc nhìn khớp thứ tự A (trên) - B (dưới) giống sơ đồ 2D"
          >
            <i className="fa-solid fa-video mr-1 text-yellow-400"></i>Góc Kho Sơn
          </button>
          <button
            type="button"
            onClick={() => setCameraPreset('top')}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700 transition-colors"
            title="Góc nhìn thẳng từ trên cao xuống giống mặt bằng 2D"
          >
            <i className="fa-solid fa-helicopter mr-1 text-sky-400"></i>Từ trên cao
          </button>
          <button
            type="button"
            onClick={() => setCameraPreset('sign')}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700 transition-colors"
            title="Góc nhìn toàn cảnh mặt tiền & bảng hiệu nhà kho"
          >
            <i className="fa-solid fa-building mr-1 text-emerald-400"></i>Toàn nhà kho
          </button>
          <button
            type="button"
            onClick={() => setXrayWalls((v) => !v)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
              xrayWalls
                ? 'bg-sky-900/80 border-sky-500 text-sky-200'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
            title="Làm mờ tường bao (chữ nổi Khu vực A, B, C vẫn giữ nguyên màu đỏ rõ nét)"
          >
            <i className="fa-solid fa-layer-group mr-1"></i>
            {xrayWalls ? 'Tường X-Ray' : 'Tường Đặc'}
          </button>
          <button
            type="button"
            onClick={() => setColorMode((m) => (m === 'realistic' ? 'aging' : 'realistic'))}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
              colorMode === 'aging'
                ? 'bg-amber-800/80 border-amber-400 text-yellow-200'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <i className="fa-solid fa-palette mr-1"></i>
            {colorMode === 'realistic' ? 'Màu Sơn Thực' : 'Màu Tuổi Tồn'}
          </button>
          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
              showLabels
                ? 'bg-red-900/80 border-red-500 text-yellow-200'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
          >
            <i className="fa-solid fa-tag mr-1"></i>Nhãn
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold border border-slate-700 transition-colors"
            title="Phóng to toàn màn hình"
          >
            <i className={`fa-solid ${isFullscreen ? 'fa-compress' : 'fa-expand'}`}></i>
          </button>
        </div>
      </div>

      {/* Khu vực Canvas WebGL 3D */}
      <div className="relative flex-1 w-full h-full overflow-hidden">
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {stlLoading && (
          <div className="absolute inset-0 bg-slate-900/80 backdrop-blur-xs flex flex-col items-center justify-center z-30">
            <div className="animate-spin rounded-full h-12 w-12 border-t-4 border-b-4 border-yellow-400 mb-3"></div>
            <span className="text-yellow-300 font-black text-xs uppercase tracking-wider">
              Đang dựng mô hình 3D {cfg.title}...
            </span>
          </div>
        )}

        {stlError && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/90 text-red-300 font-bold text-sm z-30">
            <i className="fa-solid fa-triangle-exclamation mr-2 text-yellow-400"></i>
            {stlError}
          </div>
        )}

        <div className="absolute left-3 bottom-3 z-20 pointer-events-none hidden sm:flex items-center gap-3 bg-slate-950/75 text-slate-300 border border-slate-700/70 px-3 py-1.5 rounded-lg text-[11px] font-semibold">
          <span>
            <i className="fa-solid fa-computer-mouse text-yellow-400 mr-1"></i>Trái: Xoay 3D
          </span>
          <span>• Phải: Di chuyển</span>
          <span>• Lăn chuột: Thu phóng</span>
          <span>• Click vào kiện sơn / nhãn để xem chi tiết</span>
        </div>

        {selectedZone && (
          <div className="absolute right-3 top-3 bottom-3 w-[310px] sm:w-[345px] max-w-[calc(100%-24px)] bg-red-950/95 text-white border-2 border-yellow-400 rounded-xl shadow-2xl z-30 flex flex-col overflow-hidden">
            <div className="p-3 bg-red-900/90 border-b border-yellow-400/40 flex justify-between items-center">
              <div>
                <h4 className="font-black text-yellow-300 uppercase text-sm flex items-center gap-1.5">
                  <i className="fa-solid fa-location-dot"></i> VỊ TRÍ: {selectedZone.vt}
                </h4>
                <p className="text-[11px] text-red-200 font-semibold">
                  {selectedZone.hasStock
                    ? `Quy đổi: ${selectedZone.badgeSummary}`
                    : 'Ô đang trống (Chưa có thùng sơn)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVt(null)}
                className="text-red-200 hover:text-white p-1 text-lg"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>

            <div className="p-3 flex-1 overflow-y-auto custom-scrollbar space-y-2.5">
              {!selectedZone.hasStock ? (
                <div className="text-center py-10 text-red-200 italic text-xs">
                  Vị trí <b>{selectedZone.vt}</b> hiện không có tồn kho.
                </div>
              ) : (
                selectedZone.items.map((item) => {
                  const ageCls =
                    item.ageStatus === 'warning'
                      ? 'bg-red-600 text-white'
                      : item.ageStatus === 'medium'
                      ? 'bg-amber-400 text-slate-950 font-black'
                      : 'bg-emerald-600 text-white';

                  return (
                    <div
                      key={`${item.ma}|${item.kho}|${item.vt}`}
                      className="bg-red-900/90 p-2.5 rounded-lg border border-red-700 hover:border-yellow-400 transition-colors shadow-sm"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div className="flex items-center gap-2">
                          <div className="bg-white/95 p-1 rounded-md shadow-xs flex-shrink-0">
                            <PaintUnitIcon type={item.conv.containerType} size={22} />
                          </div>
                          <div>
                            <div className="font-black text-yellow-200 text-sm leading-tight">
                              {item.ma}
                            </div>
                            <span className="text-[10px] text-amber-200/90 font-bold">
                              Quy cách: {item.conv.quycach}
                            </span>
                          </div>
                        </div>
                        <MsdsButton ma={item.ma} ten={item.ten} compact />
                      </div>

                      <div className="text-xs text-red-100 mt-1.5 leading-snug">{item.ten}</div>

                      <div className="mt-2 bg-red-950/80 border border-yellow-400/40 rounded-lg p-2 flex justify-between items-center">
                        <div>
                          <span className="text-[10px] uppercase text-red-300 font-bold block">
                            Số lượng thùng (Quy đổi)
                          </span>
                          <span className="text-base font-black text-yellow-300">
                            {item.conv.displayConverted}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] uppercase text-red-300 font-bold block">
                            SL Chuẩn
                          </span>
                          <span className="text-xs font-bold text-white">
                            {formatNum(item.ton)} {item.conv.dvt2}
                          </span>
                        </div>
                      </div>

                      {item.ageDays > 0 && (
                        <div className="mt-1.5 flex items-center justify-between text-[11px] pt-1">
                          <span className="text-red-200">Tuổi tồn FIFO:</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${ageCls}`}>
                            ⏳ {item.ageDays} ngày ({item.oldestDate || 'N/A'})
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
