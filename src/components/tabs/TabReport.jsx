import React, { useEffect, useMemo, useRef, useState } from 'react';
import Chart from 'chart.js/auto';
import ChartDataLabels from 'chartjs-plugin-datalabels';
import * as XLSX from 'xlsx';
import { useWarehouse } from '../../context/WarehouseContext';
import {
  formatNum,
  getGroupedProject,
  getInitialSortAsc,
  getTodayISO,
  isTransferLog,
  sortArrayByKey,
} from '../../utils/helpers';
import SortTh from '../common/SortTh';
import ChartDetailModal from '../modals/ChartDetailModal';

Chart.register(ChartDataLabels);

export default function TabReport() {
  const { store, t, showToast, showModal } = useWarehouse();

  // Shared filters
  const [fDateFrom, setFDateFrom] = useState('');
  const [fDateTo, setFDateTo] = useState('');
  const [fP, setFP] = useState('');
  const [fM, setFM] = useState('');
  const [fNccXuong, setFNccXuong] = useState('');
  const [fDA, setFDA] = useState('');
  const [fK, setFK] = useState('');
  const [fTransMode, setFTransMode] = useState('exclude');

  const [subTab, setSubTab] = useState('tongquan');
  const [reportSort, setReportSort] = useState({ key: '', asc: true });
  const [duanSort, setDuanSort] = useState({ key: '', asc: true });
  const [chartDetail, setChartDetail] = useState(null);
  const [logLimit, setLogLimit] = useState(300);

  // Canvas refs
  const chartKhoRef = useRef(null);
  const chartAgeRef = useRef(null);
  const chartDuanRef = useRef(null);
  const chartXuongRef = useRef(null);
  const chartTopTonRef = useRef(null);
  const chartTopXuatRef = useRef(null);
  const chartInstancesRef = useRef({});

  const clearFilters = () => {
    setFDateFrom('');
    setFDateTo('');
    setFP('');
    setFM('');
    setFNccXuong('');
    setFDA('');
    setFK('');
    setFTransMode('exclude');
  };

  const { filteredLogs, kpis } = useMemo(() => {
    const timeFrom = fDateFrom ? new Date(fDateFrom).setHours(0, 0, 0, 0) : null;
    const timeTo = fDateTo ? new Date(fDateTo).setHours(23, 59, 59, 999) : null;
    const sP = fP.trim().toLowerCase();
    const m = fM.trim().toLowerCase();
    const nccX = fNccXuong.trim().toLowerCase();
    const da = fDA.trim().toLowerCase();
    const k = fK.trim().toLowerCase();

    const matchesFieldFilters = (l) => {
      const isTrans = isTransferLog(l);
      if (fTransMode === 'exclude' && isTrans) return false;
      if (fTransMode === 'only' && !isTrans) return false;

      if (sP && !(l.p || '').toLowerCase().includes(sP)) return false;
      if (m && !(l.ma || '').toLowerCase().includes(m)) return false;
      if (nccX && !(l.ncc_xuong || '').toLowerCase().includes(nccX)) return false;
      if (da && !((l.da || '').toLowerCase().includes(da) || (l.tenda || '').toLowerCase().includes(da)))
        return false;
      if (k && !(l.kho || '').toLowerCase().includes(k)) return false;
      return true;
    };

    let tonDau = 0;
    let totalIn = 0;
    let totalOut = 0;
    const logsInRange = [];

    (store.logs || []).forEach((l) => {
      if (!matchesFieldFilters(l)) return;

      const rowTime = l.dateNum || 0;
      if (timeFrom && rowTime > 0 && rowTime < timeFrom) {
        if (l.type === 'NHẬP') tonDau += l.sl || 0;
        else tonDau -= l.sl || 0;
        return;
      }

      if (timeFrom || timeTo) {
        if (!rowTime) return;
        if (timeFrom && rowTime < timeFrom) return;
        if (timeTo && rowTime > timeTo) return;
      }

      logsInRange.push(l);
      if (l.type === 'NHẬP') totalIn += l.sl || 0;
      else totalOut += l.sl || 0;
    });

    const sorted = reportSort.key
      ? sortArrayByKey(logsInRange, reportSort.key, reportSort.asc)
      : logsInRange;

    return {
      filteredLogs: sorted,
      kpis: {
        tonDau,
        totalIn,
        totalOut,
        bal: tonDau + totalIn - totalOut,
      },
    };
  }, [store.logs, fDateFrom, fDateTo, fP, fM, fNccXuong, fDA, fK, fTransMode, reportSort]);

  const duanItems = useMemo(() => {
    const timeFrom = fDateFrom ? new Date(fDateFrom).setHours(0, 0, 0, 0) : null;
    const timeTo = fDateTo ? new Date(fDateTo).setHours(23, 59, 59, 999) : null;
    const sP = fP.trim().toLowerCase();
    const m = fM.trim().toLowerCase();
    const nccX = fNccXuong.trim().toLowerCase();
    const filterDa = fDA.trim().toLowerCase();
    const k = fK.trim().toLowerCase();

    const duanData = {};

    (store.logs || []).forEach((l) => {
      const isTrans = isTransferLog(l);
      if (fTransMode === 'exclude' && isTrans) return;
      if (fTransMode === 'only' && !isTrans) return;

      if (sP && !(l.p || '').toLowerCase().includes(sP)) return;
      if (m && !(l.ma || '').toLowerCase().includes(m)) return;
      if (nccX && !(l.ncc_xuong || '').toLowerCase().includes(nccX)) return;
      if (
        filterDa &&
        !((l.da || '').toLowerCase().includes(filterDa) || (l.tenda || '').toLowerCase().includes(filterDa))
      )
        return;
      if (k && !(l.kho || '').toLowerCase().includes(k)) return;

      const rowTime = l.dateNum || 0;
      const isBefore = Boolean(timeFrom && rowTime > 0 && rowTime < timeFrom);
      const isWithin =
        (!timeFrom || (rowTime > 0 && rowTime >= timeFrom)) &&
        (!timeTo || (rowTime > 0 && rowTime <= timeTo));

      if (!isBefore && !isWithin) return;

      const tendaStr = l.tenda || store.master?.duan?.[(l.da || '').toUpperCase()] || '';
      const grp = getGroupedProject(l.da, tendaStr);

      const key = `${grp.da}|${l.ma}`;
      if (!duanData[key]) {
        duanData[key] = {
          da: grp.da,
          tenda: grp.tenda,
          ma: l.ma,
          ten: l.ten,
          tonDauKy: 0,
          nhap: 0,
          xuat: 0,
          diff: 0,
        };
      }

      const val = l.sl || 0;
      if (l.type === 'NHẬP') {
        if (isBefore) duanData[key].tonDauKy += val;
        if (isWithin) duanData[key].nhap += val;
      } else {
        if (isBefore) duanData[key].tonDauKy -= val;
        if (isWithin) duanData[key].xuat += val;
      }
    });

    const items = Object.values(duanData).map((d) => ({
      ...d,
      diff: d.tonDauKy + d.nhap - d.xuat,
    }));

    return duanSort.key ? sortArrayByKey(items, duanSort.key, duanSort.asc) : items;
  }, [store.logs, store.master, fDateFrom, fDateTo, fP, fM, fNccXuong, fDA, fK, fTransMode, duanSort]);

  // Draw Charts when subTab === 'tongquan'
  useEffect(() => {
    if (subTab !== 'tongquan') return;

    const destroyAll = () => {
      Object.keys(chartInstancesRef.current).forEach((k) => {
        if (chartInstancesRef.current[k]) {
          try {
            chartInstancesRef.current[k].destroy();
          } catch {
            // ignore
          }
          chartInstancesRef.current[k] = null;
        }
      });
    };

    destroyAll();

    const dlOptions = {
      color: '#fff',
      font: { weight: 'bold', size: 11 },
      formatter: (value) => (value > 0 ? formatNum(value) : ''),
      anchor: 'center',
      align: 'center',
    };

    // 1. CHART KHO
    const khoData = {};
    let totalTon = 0;
    (store.inventory || []).forEach((i) => {
      if (i.ton > 0) {
        khoData[i.kho] = (khoData[i.kho] || 0) + i.ton;
        totalTon += i.ton;
      }
    });
    const khoLabels = Object.keys(khoData);
    const khoVals = Object.values(khoData);

    const centerTextPlugin = {
      id: 'centerText',
      beforeDraw(chart) {
        if (chart.config.type === 'doughnut') {
          const ctx = chart.ctx;
          const meta = chart.getDatasetMeta(0);
          const centerX = meta?.data?.[0] ? meta.data[0].x : chart.width / 2;
          const centerY = meta?.data?.[0]
            ? meta.data[0].y
            : chart.chartArea
            ? (chart.chartArea.top + chart.chartArea.bottom) / 2
            : chart.height / 2;
          const innerRadius = meta?.controller?.innerRadius || 40;

          ctx.save();
          const text = formatNum(totalTon);
          let fontSize = 15;
          ctx.font = `bold ${fontSize}px Inter, sans-serif`;
          const maxAllowedWidth = innerRadius * 1.6;
          while (ctx.measureText(text).width > maxAllowedWidth && fontSize > 9) {
            fontSize -= 1;
            ctx.font = `bold ${fontSize}px Inter, sans-serif`;
          }
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#991b1b';
          ctx.fillText(text, centerX, centerY);
          ctx.restore();
        }
      },
    };

    if (chartKhoRef.current) {
      chartInstancesRef.current.chartKho = new Chart(chartKhoRef.current, {
        type: 'doughnut',
        data: {
          labels: khoLabels,
          datasets: [
            {
              data: khoVals,
              backgroundColor: ['#ef4444', '#f59e0b', '#3b82f6', '#10b981', '#8b5cf6'],
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom' },
            datalabels: dlOptions,
          },
        },
        plugins: [centerTextPlugin],
      });
    }

    // 2. CHART TUỔI TỒN KHO
    const ageGroups = { '<60 ngày': 0, '60-180 ngày': 0, '>180 ngày': 0 };
    const ageDetails = { '<60 ngày': [], '60-180 ngày': [], '>180 ngày': [] };
    const kFilter = fK.trim().toLowerCase();
    const mFilter = fM.trim().toLowerCase();

    (store.inventory || []).forEach((i) => {
      if (i.ton > 0) {
        if (kFilter && !(i.kho || '').toLowerCase().includes(kFilter)) return;
        if (mFilter && !(i.ma || '').toLowerCase().includes(mFilter)) return;

        let group = '<60 ngày';
        if (i.ageStatus === 'warning' || (i.ageDays !== undefined && i.ageDays > 180)) {
          group = '>180 ngày';
        } else if (i.ageStatus === 'medium' || (i.ageDays !== undefined && i.ageDays >= 60)) {
          group = '60-180 ngày';
        }

        ageGroups[group] += i.ton;
        ageDetails[group].push({
          ma: i.ma,
          ten: i.ten,
          ton: i.ton,
          kho: i.kho,
          vt: i.vt,
          oldestDate: i.oldestDate || 'N/A',
        });
      }
    });

    if (chartAgeRef.current) {
      chartInstancesRef.current.chartAge = new Chart(chartAgeRef.current, {
        type: 'bar',
        data: {
          labels: ['<60 ngày', '60-180 ngày', '>180 ngày'],
          datasets: [
            {
              label: 'Số lượng tồn',
              data: [ageGroups['<60 ngày'], ageGroups['60-180 ngày'], ageGroups['>180 ngày']],
              backgroundColor: ['#10b981', '#f59e0b', '#ef4444'],
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false }, datalabels: dlOptions },
          onClick: (_e, elements) => {
            if (elements.length > 0) {
              const idx = elements[0].index;
              const group = ['<60 ngày', '60-180 ngày', '>180 ngày'][idx];
              const items = [...(ageDetails[group] || [])].sort((a, b) => b.ton - a.ton);
              setChartDetail({
                title: `CHI TIẾT TUỔI TỒN KHO: ${group}`,
                headers: ['Mã VT', 'Tên VT', 'Kho', 'Vị trí', 'Số lượng tồn', 'Ngày nhập kho'],
                rows: items.map((item) => [
                  item.ma,
                  item.ten,
                  item.kho,
                  <span className="px-2 py-0.5 bg-yellow-100 text-red-800 border border-yellow-300 font-bold rounded text-xs uppercase">
                    {item.vt || 'N/A'}
                  </span>,
                  <span className="font-bold text-red-700">{formatNum(item.ton)}</span>,
                  <span className="font-medium text-gray-800">{item.oldestDate || 'N/A'}</span>,
                ]),
              });
            }
          },
        },
      });
    }

    // 3. CHART DỰ ÁN IN/OUT
    const daSummary = {};
    const daDetails = {};
    filteredLogs.forEach((l) => {
      const da = l.da || 'CHƯA RÕ';
      const tendaStr = l.tenda || store.master?.duan?.[da.toUpperCase()] || '';
      const grp = getGroupedProject(da, tendaStr);
      const label = grp.da;
      if (label === 'CHƯA RÕ') return;

      if (!daSummary[label]) {
        daSummary[label] = { nhap: 0, xuat: 0, name: grp.tenda };
        daDetails[label] = { nhap: [], xuat: [] };
      }

      const val = l.sl || 0;
      const row = [
        l.date,
        l.p,
        l.ma,
        l.ten,
        <span className={`font-bold ${l.type === 'NHẬP' ? 'text-green-600' : 'text-red-600'}`}>
          {formatNum(val)}
        </span>,
        l.kho,
      ];

      if (l.type === 'NHẬP') {
        daSummary[label].nhap += val;
        daDetails[label].nhap.push(row);
      } else {
        daSummary[label].xuat += val;
        daDetails[label].xuat.push(row);
      }
    });

    const topDa = Object.keys(daSummary)
      .sort((a, b) => daSummary[b].nhap + daSummary[b].xuat - (daSummary[a].nhap + daSummary[a].xuat))
      .slice(0, 15);

    if (chartDuanRef.current && topDa.length > 0) {
      chartInstancesRef.current.chartDuanInOut = new Chart(chartDuanRef.current, {
        type: 'bar',
        data: {
          labels: topDa,
          datasets: [
            { label: 'Nhập', data: topDa.map((k) => daSummary[k].nhap), backgroundColor: '#3b82f6' },
            { label: 'Xuất', data: topDa.map((k) => daSummary[k].xuat), backgroundColor: '#ef4444' },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            tooltip: {
              callbacks: {
                title: (items) => {
                  if (!items.length) return '';
                  const key = topDa[items[0].dataIndex];
                  const name = daSummary[key]?.name;
                  return name ? `${key} - ${name}` : key;
                },
              },
            },
            datalabels: {
              ...dlOptions,
              anchor: 'end',
              align: 'top',
              color: '#000000',
              font: { weight: 'bold', size: 11 },
              formatter: (val) => (val > 0 ? formatNum(val) : ''),
            },
          },
          scales: { x: { stacked: false }, y: { stacked: false } },
          onClick: (_e, elements) => {
            if (elements.length > 0) {
              const idx = elements[0].index;
              const dsIdx = elements[0].datasetIndex;
              const key = topDa[idx];
              const type = dsIdx === 0 ? 'nhap' : 'xuat';
              const typeName = dsIdx === 0 ? 'NHẬP' : 'XUẤT';
              const daFullName = daSummary[key]?.name ? ` - ${daSummary[key].name}` : '';
              setChartDetail({
                title: `CHI TIẾT ${typeName} - DỰ ÁN: ${key}${daFullName}`,
                headers: ['Ngày', 'Phiếu', 'Mã VT', 'Tên VT', 'Số lượng', 'Kho'],
                rows: daDetails[key][type],
              });
            }
          },
        },
      });
    }

    // 4. CHART XƯỞNG
    const xuongSummary = {};
    const xuongDetails = {};
    filteredLogs.forEach((l) => {
      if (l.type === 'XUẤT' && l.ncc_xuong) {
        const k = l.ncc_xuong;
        xuongSummary[k] = (xuongSummary[k] || 0) + (l.sl || 0);
        if (!xuongDetails[k]) xuongDetails[k] = [];
        xuongDetails[k].push([
          l.date,
          l.p,
          l.ma,
          l.ten,
          <span className="font-bold text-red-600">{formatNum(l.sl || 0)}</span>,
          l.da || '-',
        ]);
      }
    });
    const topXuong = Object.keys(xuongSummary)
      .sort((a, b) => xuongSummary[b] - xuongSummary[a])
      .slice(0, 10);

    if (chartXuongRef.current && topXuong.length > 0) {
      chartInstancesRef.current.chartXuong = new Chart(chartXuongRef.current, {
        type: 'bar',
        data: {
          labels: topXuong,
          datasets: [
            {
              label: 'Số lượng Xuất',
              data: topXuong.map((k) => xuongSummary[k]),
              backgroundColor: '#3b82f6',
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            datalabels: {
              ...dlOptions,
              anchor: 'end',
              align: 'top',
              color: '#000000',
              font: { weight: 'bold', size: 11 },
            },
          },
          onClick: (_e, elements) => {
            if (elements.length > 0) {
              const k = topXuong[elements[0].index];
              setChartDetail({
                title: `CHI TIẾT XUẤT - XƯỞNG ${k}`,
                headers: ['Ngày', 'Phiếu', 'Mã VT', 'Tên VT', 'Số lượng', 'Dự án'],
                rows: xuongDetails[k],
              });
            }
          },
        },
      });
    }

    // 5. TOP 10 TỒN KHO
    const mapTonByMa = {};
    (store.inventory || []).forEach((i) => {
      if (i.ton > 0) {
        if (kFilter && !(i.kho || '').toLowerCase().includes(kFilter)) return;
        if (mFilter && !(i.ma || '').toLowerCase().includes(mFilter)) return;

        const ma = (i.ma || '').trim().toUpperCase();
        if (!ma) return;
        if (!mapTonByMa[ma]) {
          mapTonByMa[ma] = { ma, ten: i.ten || '', ton: 0, locations: [] };
        }
        mapTonByMa[ma].ton = Math.round((mapTonByMa[ma].ton + i.ton) * 1000) / 1000;
        if (!mapTonByMa[ma].ten && i.ten) mapTonByMa[ma].ten = i.ten;
        mapTonByMa[ma].locations.push(i);
      }
    });

    const topTonData = Object.values(mapTonByMa)
      .sort((a, b) => b.ton - a.ton)
      .slice(0, 10);

    if (chartTopTonRef.current && topTonData.length > 0) {
      chartInstancesRef.current.chartTopTon = new Chart(chartTopTonRef.current, {
        type: 'bar',
        data: {
          labels: topTonData.map((i) => i.ma),
          datasets: [{ label: 'Tồn kho', data: topTonData.map((i) => i.ton), backgroundColor: '#3b82f6' }],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: (items) => {
                  if (!items.length) return '';
                  const it = topTonData[items[0].dataIndex];
                  return it ? `${it.ma} - ${it.ten || ''}` : '';
                },
                label: (item) => `Tồn kho: ${formatNum(item.raw)} Lít`,
              },
            },
            datalabels: {
              ...dlOptions,
              anchor: 'end',
              align: 'right',
              color: '#000000',
              font: { weight: 'bold', size: 11 },
            },
          },
          onClick: (_e, elements) => {
            if (elements.length > 0) {
              const item = topTonData[elements[0].index];
              const tonList = [...(item.locations || [])].sort((a, b) => b.ton - a.ton);
              const rows = tonList.map((loc) => [
                loc.ma,
                loc.ten,
                loc.kho,
                <span className="px-2 py-0.5 bg-yellow-100 text-red-800 border border-yellow-300 font-bold rounded text-xs uppercase">
                  {loc.vt || 'N/A'}
                </span>,
                <span className="font-bold text-blue-700">{formatNum(loc.ton)}</span>,
                <span className="font-medium text-gray-800">{loc.oldestDate || 'N/A'}</span>,
              ]);
              if (tonList.length > 1) {
                rows.push([
                  <span className="font-black text-red-700 uppercase">TỔNG CỘNG</span>,
                  <span className="font-bold text-gray-700">{tonList.length} vị trí</span>,
                  '',
                  '',
                  <span className="font-black text-blue-800 text-base">{formatNum(item.ton)}</span>,
                  '',
                ]);
              }
              setChartDetail({
                title: `CHI TIẾT TỒN KHO - VẬT TƯ: ${item.ma}${item.ten ? ` - ${item.ten}` : ''} (Tổng tồn: ${formatNum(item.ton)} Lít)`,
                headers: ['Mã VT', 'Tên VT', 'Kho', 'Vị trí', 'Số lượng tồn', 'Ngày nhập kho'],
                rows,
              });
            }
          },
        },
      });
    }

    // 6. TOP 10 XUẤT
    const vtXuatData = {};
    const vtXuatDetails = {};
    filteredLogs.forEach((l) => {
      if (l.type === 'XUẤT') {
        vtXuatData[l.ma] = (vtXuatData[l.ma] || 0) + (l.sl || 0);
        if (!vtXuatDetails[l.ma]) vtXuatDetails[l.ma] = { ten: l.ten, rows: [] };
        vtXuatDetails[l.ma].rows.push([
          l.date,
          l.p,
          l.ma,
          l.ten,
          <span className="font-bold text-red-600">{formatNum(l.sl || 0)}</span>,
          l.kho,
          l.ncc_xuong || l.da || '-',
        ]);
      }
    });

    const topXuatData = Object.keys(vtXuatData)
      .map((k) => ({ ma: k, val: vtXuatData[k], ten: vtXuatDetails[k]?.ten || '' }))
      .sort((a, b) => b.val - a.val)
      .slice(0, 10);

    if (chartTopXuatRef.current && topXuatData.length > 0) {
      chartInstancesRef.current.chartTopXuat = new Chart(chartTopXuatRef.current, {
        type: 'bar',
        data: {
          labels: topXuatData.map((i) => i.ma),
          datasets: [
            { label: 'Số lượng Xuất', data: topXuatData.map((i) => i.val), backgroundColor: '#ef4444' },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: (items) => {
                  if (!items.length) return '';
                  const it = topXuatData[items[0].dataIndex];
                  return it ? `${it.ma} - ${it.ten || ''}` : '';
                },
                label: (item) => `Số lượng xuất: ${formatNum(item.raw)} Lít`,
              },
            },
            datalabels: {
              ...dlOptions,
              anchor: 'end',
              align: 'right',
              color: '#000000',
              font: { weight: 'bold', size: 11 },
            },
          },
          onClick: (_e, elements) => {
            if (elements.length > 0) {
              const item = topXuatData[elements[0].index];
              const rows = [...(vtXuatDetails[item.ma]?.rows || [])];
              if (rows.length > 1) {
                rows.push([
                  <span className="font-black text-red-700 uppercase">TỔNG CỘNG</span>,
                  <span className="font-bold text-gray-700">{rows.length} phiếu</span>,
                  '',
                  '',
                  <span className="font-black text-red-700 text-base">{formatNum(item.val)}</span>,
                  '',
                  '',
                ]);
              }
              setChartDetail({
                title: `CHI TIẾT XUẤT - VẬT TƯ: ${item.ma}${item.ten ? ` - ${item.ten}` : ''} (Tổng xuất: ${formatNum(item.val)} Lít)`,
                headers: ['Ngày', 'Phiếu', 'Mã VT', 'Tên VT', 'Số lượng xuất', 'Kho', 'Xưởng / Dự án'],
                rows,
              });
            }
          },
        },
      });
    }

    return destroyAll;
  }, [subTab, store.inventory, store.master, filteredLogs, fK, fM]);

  const handleSortReport = (key) => {
    setReportSort((prev) =>
      prev.key === key ? { key, asc: !prev.asc } : { key, asc: getInitialSortAsc(key) }
    );
  };

  const handleSortDuan = (key) => {
    setDuanSort((prev) =>
      prev.key === key ? { key, asc: !prev.asc } : { key, asc: getInitialSortAsc(key) }
    );
  };

  const exportActiveReport = () => {
    if (subTab === 'duan') {
      if (duanItems.length === 0) {
        return showModal('Không có dữ liệu dự án để xuất Excel!', 'warning');
      }
      const excelData = duanItems.map((d, idx) => ({
        STT: idx + 1,
        'Mã Dự Án': d.da,
        'Tên Dự Án': d.tenda,
        'Mã VT': d.ma,
        'Tên Vật Tư': d.ten,
        'Tồn đầu kỳ': Math.round(d.tonDauKy * 1000) / 1000,
        Nhập: Math.round(d.nhap * 1000) / 1000,
        Xuất: Math.round(d.xuat * 1000) / 1000,
        Tồn: Math.round(d.diff * 1000) / 1000,
      }));
      const ws = XLSX.utils.json_to_sheet(excelData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'BaoCaoDuAn');
      XLSX.writeFile(wb, `Bao-Cao-Du-An_${getTodayISO()}.xlsx`);
      showToast(`Đã xuất ${duanItems.length} dòng báo cáo dự án ra Excel!`, 'success');
    } else {
      if (filteredLogs.length === 0) {
        return showModal('Không có dữ liệu báo cáo chi tiết để xuất Excel!', 'warning');
      }
      const excelData = filteredLogs.map((l, idx) => {
        const isTrans = isTransferLog(l);
        let loai = l.type || '';
        if (isTrans) loai = l.type === 'NHẬP' ? 'NHẬP CHUYỂN' : 'XUẤT CHUYỂN';
        return {
          STT: idx + 1,
          'Loại giao dịch': loai,
          'Số phiếu': l.p || '',
          Ngày: l.date || '',
          'Mã vật tư': l.ma || '',
          'Tên sơn / Vật tư': l.ten || '',
          'Mã dự án': l.da || '',
          'Tên dự án': l.tenda || '',
          'NCC / Xưởng nhận': l.ncc_xuong || '',
          'Số lượng': Number(l.sl) || 0,
          Kho: l.kho || '',
          'Vị trí': l.vt || '',
          'Ghi chú': l.note || '',
        };
      });
      const ws = XLSX.utils.json_to_sheet(excelData);
      ws['!cols'] = [
        { wch: 6 },
        { wch: 15 },
        { wch: 16 },
        { wch: 12 },
        { wch: 18 },
        { wch: 35 },
        { wch: 15 },
        { wch: 25 },
        { wch: 22 },
        { wch: 12 },
        { wch: 14 },
        { wch: 10 },
        { wch: 30 },
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'BaoCaoChiTiet');
      XLSX.writeFile(wb, `Bao-Cao-Chi-Tiet_${getTodayISO()}.xlsx`);
      showToast(`Đã xuất thành công ${filteredLogs.length} dòng báo cáo chi tiết ra Excel!`, 'success');
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* KPI CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-4 mb-4 flex-shrink-0">
        <div className="bg-white p-4 border-l-4 border-blue-500 shadow-sm rounded-xl flex flex-col justify-center">
          <p className="text-[10px] md:text-xs font-bold text-gray-500 uppercase">{t('Tồn đầu kỳ')}</p>
          <h3
            className={`text-xl md:text-2xl font-black ${
              kpis.tonDau >= 0 ? 'text-blue-600' : 'text-red-600'
            }`}
          >
            {kpis.tonDau > 0 ? '+ ' : kpis.tonDau < 0 ? '- ' : ''}
            {formatNum(Math.abs(kpis.tonDau))}
          </h3>
        </div>

        <div className="bg-white p-4 border-l-4 border-green-500 shadow-sm rounded-xl flex flex-col justify-center">
          <p className="text-[10px] md:text-xs font-bold text-gray-500 uppercase">{t('Tổng nhập')}</p>
          <h3 className="text-xl md:text-2xl font-black text-green-600">+ {formatNum(kpis.totalIn)}</h3>
        </div>

        <div className="bg-white p-4 border-l-4 border-red-500 shadow-sm rounded-xl flex flex-col justify-center">
          <p className="text-[10px] md:text-xs font-bold text-gray-500 uppercase">{t('Tổng xuất')}</p>
          <h3 className="text-xl md:text-2xl font-black text-red-600">- {formatNum(kpis.totalOut)}</h3>
        </div>

        <div className="bg-white p-4 border-l-4 border-yellow-500 shadow-sm rounded-xl flex flex-col justify-center">
          <p className="text-[10px] md:text-xs font-bold text-gray-500 uppercase">{t('Tồn kho')}</p>
          <h3 className={`text-xl md:text-2xl font-black ${kpis.bal >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            {kpis.bal > 0 ? '+ ' : kpis.bal < 0 ? '- ' : ''}
            {formatNum(Math.abs(kpis.bal))}
          </h3>
        </div>

        <div className="flex flex-col gap-2 col-span-2 sm:col-span-2 lg:col-span-1 justify-center">
          <button
            type="button"
            onClick={() => showToast(`Đã lọc ${filteredLogs.length} giao dịch phù hợp`, 'info')}
            className="bg-red-700 text-yellow-300 text-xs py-2 md:py-3 font-black rounded-lg uppercase hover:bg-red-800 transition-colors shadow border border-red-900"
          >
            {t('LỌC BÁO CÁO')}
          </button>
          <button
            type="button"
            onClick={exportActiveReport}
            className="bg-yellow-400 text-red-800 text-xs py-2 md:py-3 font-black rounded-lg uppercase hover:bg-yellow-500 transition-colors shadow border border-yellow-600"
          >
            {t('XUẤT EXCEL')}
          </button>
        </div>
      </div>

      {/* BỘ LỌC DÙNG CHUNG */}
      <div className="bg-white p-4 border-2 border-red-100 rounded-xl mb-4 shadow-sm grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3 flex-shrink-0">
        <div>
          <label className="form-label">{t('Từ ngày')}</label>
          <input
            type="date"
            value={fDateFrom}
            onChange={(e) => setFDateFrom(e.target.value)}
            className="form-input text-xs"
          />
        </div>
        <div>
          <label className="form-label">{t('Đến ngày')}</label>
          <input
            type="date"
            value={fDateTo}
            onChange={(e) => setFDateTo(e.target.value)}
            className="form-input text-xs"
          />
        </div>
        <div>
          <label className="form-label">{t('Số phiếu')}</label>
          <input
            type="text"
            value={fP}
            onChange={(e) => setFP(e.target.value)}
            className="form-input text-xs"
            placeholder="Lọc phiếu..."
          />
        </div>
        <div>
          <label className="form-label">{t('Mã VT')}</label>
          <input
            type="text"
            value={fM}
            onChange={(e) => setFM(e.target.value)}
            className="form-input text-xs"
            placeholder="Mã VT..."
          />
        </div>
        <div>
          <label className="form-label">{t('NCC/Xưởng')}</label>
          <input
            type="text"
            value={fNccXuong}
            onChange={(e) => setFNccXuong(e.target.value)}
            className="form-input text-xs"
            placeholder="NCC / Xưởng..."
          />
        </div>
        <div>
          <label className="form-label">{t('Dự án')}</label>
          <input
            type="text"
            value={fDA}
            onChange={(e) => setFDA(e.target.value)}
            className="form-input text-xs"
            placeholder="Dự án..."
          />
        </div>
        <div>
          <label className="form-label">{t('Kho')}</label>
          <input
            type="text"
            value={fK}
            onChange={(e) => setFK(e.target.value)}
            className="form-input text-xs"
            placeholder="Kho..."
          />
        </div>
        <div>
          <label className="form-label text-red-700 font-bold">
            <i className="fa-solid fa-arrows-rotate mr-1"></i>Chuyển kho
          </label>
          <select
            value={fTransMode}
            onChange={(e) => setFTransMode(e.target.value)}
            className="form-input text-xs font-bold text-red-900 border-red-300 bg-red-50/50"
          >
            <option value="exclude">⛔ Ẩn chuyển kho</option>
            <option value="all">👁️ Hiện tất cả</option>
            <option value="only">🔍 Chỉ xem chuyển kho</option>
          </select>
        </div>

        <button
          type="button"
          onClick={clearFilters}
          className="bg-gray-200 text-red-700 text-xs rounded-lg hover:bg-gray-300 font-bold transition-colors col-span-2 md:col-span-4 lg:col-span-8 py-1.5"
        >
          {t('Xóa Bộ Lọc')}
        </button>
      </div>

      {/* CHIA TAB TRONG BÁO CÁO */}
      <div className="flex gap-4 mb-4 border-b-2 border-red-100 flex-shrink-0 overflow-x-auto">
        <button
          type="button"
          onClick={() => setSubTab('tongquan')}
          className={`whitespace-nowrap px-6 py-3 font-bold transition-colors uppercase flex items-center gap-2 border-b-4 ${
            subTab === 'tongquan'
              ? 'text-red-700 border-red-700'
              : 'text-gray-500 hover:text-red-700 border-transparent'
          }`}
        >
          <i className="fa-solid fa-chart-pie"></i> Báo cáo tổng quan & Biểu đồ
        </button>
        <button
          type="button"
          onClick={() => setSubTab('duan')}
          className={`whitespace-nowrap px-6 py-3 font-bold transition-colors uppercase flex items-center gap-2 border-b-4 ${
            subTab === 'duan'
              ? 'text-red-700 border-red-700'
              : 'text-gray-500 hover:text-red-700 border-transparent'
          }`}
        >
          <i className="fa-solid fa-diagram-project"></i> Báo cáo dự án
        </button>
        <button
          type="button"
          onClick={() => setSubTab('chitiet')}
          className={`whitespace-nowrap px-6 py-3 font-bold transition-colors uppercase flex items-center gap-2 border-b-4 ${
            subTab === 'chitiet'
              ? 'text-red-700 border-red-700'
              : 'text-gray-500 hover:text-red-700 border-transparent'
          }`}
        >
          <i className="fa-solid fa-table-list"></i> Báo cáo chi tiết
        </button>
      </div>

      {/* SUBTAB 1: TỔNG QUAN & BIỂU ĐỒ */}
      {subTab === 'tongquan' && (
        <div className="flex flex-col h-full overflow-y-auto bg-transparent p-2 gap-6 flex-1 custom-scrollbar">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white p-4 border border-red-100 rounded-xl shadow-sm">
              <h3 className="font-black text-red-800 mb-4 text-center">BIỂU ĐỒ TỒN THEO KHO</h3>
              <div className="relative h-64">
                <canvas ref={chartKhoRef}></canvas>
              </div>
            </div>
            <div className="bg-white p-4 border border-red-100 rounded-xl shadow-sm">
              <h3 className="font-black text-red-800 mb-4 text-center">BIỂU ĐỒ TUỔI TỒN KHO</h3>
              <div className="relative h-64">
                <canvas ref={chartAgeRef}></canvas>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6">
            <div className="bg-white p-4 border border-red-100 rounded-xl shadow-sm">
              <h3 className="font-black text-red-800 mb-4 text-center">BIỂU ĐỒ NHẬP XUẤT THEO DỰ ÁN</h3>
              <div className="relative h-80">
                <canvas ref={chartDuanRef}></canvas>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6">
            <div className="bg-white p-4 border border-red-100 rounded-xl shadow-sm">
              <h3 className="font-black text-red-800 mb-4 text-center">BIỂU ĐỒ XUẤT THEO XƯỞNG</h3>
              <div className="relative h-72">
                <canvas ref={chartXuongRef}></canvas>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white p-4 border border-red-100 rounded-xl shadow-sm">
              <h3 className="font-black text-red-800 mb-4 text-center">10 VẬT TƯ TỒN KHO NHIỀU NHẤT</h3>
              <div className="relative h-64">
                <canvas ref={chartTopTonRef}></canvas>
              </div>
            </div>
            <div className="bg-white p-4 border border-red-100 rounded-xl shadow-sm">
              <h3 className="font-black text-red-800 mb-4 text-center">10 VẬT TƯ XUẤT NHIỀU NHẤT</h3>
              <div className="relative h-64">
                <canvas ref={chartTopXuatRef}></canvas>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: BÁO CÁO DỰ ÁN */}
      {subTab === 'duan' && (
        <div className="flex flex-col h-full overflow-hidden flex-1">
          <div className="bg-white border-2 border-red-100 rounded-xl shadow-sm table-container flex-1 overflow-auto relative">
            <table className="w-full text-xs">
              <thead className="bg-red-700 text-yellow-300 sticky top-0 z-10 shadow select-none">
                <tr>
                  <SortTh label="Mã Dự Án" sortKey="da" currentSort={duanSort} onSort={handleSortDuan} />
                  <SortTh
                    label="Tên Dự Án"
                    sortKey="tenda"
                    currentSort={duanSort}
                    onSort={handleSortDuan}
                    className="py-3 text-left"
                  />
                  <SortTh label="Mã VT" sortKey="ma" currentSort={duanSort} onSort={handleSortDuan} />
                  <SortTh
                    label="Tên Vật Tư"
                    sortKey="ten"
                    currentSort={duanSort}
                    onSort={handleSortDuan}
                    className="py-3 text-left"
                  />
                  <SortTh
                    label="Tồn đầu kỳ"
                    sortKey="tonDauKy"
                    currentSort={duanSort}
                    onSort={handleSortDuan}
                    className="py-3 text-blue-300"
                  />
                  <SortTh
                    label="Nhập"
                    sortKey="nhap"
                    currentSort={duanSort}
                    onSort={handleSortDuan}
                    className="py-3 text-green-300"
                  />
                  <SortTh
                    label="Xuất"
                    sortKey="xuat"
                    currentSort={duanSort}
                    onSort={handleSortDuan}
                    className="py-3 text-red-300"
                  />
                  <SortTh
                    label="Tồn"
                    sortKey="diff"
                    currentSort={duanSort}
                    onSort={handleSortDuan}
                    className="py-3 bg-red-800 text-yellow-300 font-black"
                  />
                </tr>
              </thead>
              <tbody>
                {duanItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-gray-400 italic text-center">
                      Không có dữ liệu dự án trong khoảng thời gian lọc
                    </td>
                  </tr>
                ) : (
                  duanItems.map((d) => (
                    <tr
                      key={`${d.da}|${d.ma}`}
                      className="hover:bg-red-50 border-b transition-colors border-gray-200"
                    >
                      <td className="font-bold text-gray-900">{d.da}</td>
                      <td className="text-left font-medium text-gray-700">{d.tenda}</td>
                      <td className="font-bold text-gray-900">{d.ma}</td>
                      <td className="text-left font-medium text-gray-700">{d.ten}</td>
                      <td className="text-blue-600 font-bold">{formatNum(d.tonDauKy)}</td>
                      <td className="text-green-600 font-bold">{formatNum(d.nhap)}</td>
                      <td className="text-red-600 font-bold">{formatNum(d.xuat)}</td>
                      <td className={`font-black ${d.diff >= 0 ? 'text-green-700' : 'text-red-700'}`}>
                        {formatNum(d.diff)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 3: BÁO CÁO CHI TIẾT */}
      {subTab === 'chitiet' && (
        <div className="flex flex-col h-full overflow-hidden flex-1">
          <div className="bg-white border-2 border-red-100 rounded-xl shadow-sm table-container flex-1 overflow-auto relative">
            <table className="w-full text-xs">
              <thead className="bg-red-700 text-yellow-300 sticky top-0 z-10 shadow select-none">
                <tr>
                  <SortTh label="Loại" sortKey="type" currentSort={reportSort} onSort={handleSortReport} />
                  <SortTh label="Số phiếu" sortKey="p" currentSort={reportSort} onSort={handleSortReport} />
                  <SortTh label="Ngày" sortKey="date" currentSort={reportSort} onSort={handleSortReport} />
                  <SortTh label="Mã VT" sortKey="ma" currentSort={reportSort} onSort={handleSortReport} />
                  <SortTh
                    label="Tên VT"
                    sortKey="ten"
                    currentSort={reportSort}
                    onSort={handleSortReport}
                    className="py-3 text-left"
                  />
                  <SortTh label="Mã DA" sortKey="da" currentSort={reportSort} onSort={handleSortReport} />
                  <SortTh
                    label="Tên Dự Án"
                    sortKey="tenda"
                    currentSort={reportSort}
                    onSort={handleSortReport}
                    className="py-3 text-left"
                  />
                  <SortTh
                    label="NCC/Xưởng"
                    sortKey="ncc_xuong"
                    currentSort={reportSort}
                    onSort={handleSortReport}
                  />
                  <SortTh label="SL" sortKey="sl" currentSort={reportSort} onSort={handleSortReport} />
                  <SortTh label="Kho" sortKey="kho" currentSort={reportSort} onSort={handleSortReport} />
                  <SortTh label="Vị trí" sortKey="vt" currentSort={reportSort} onSort={handleSortReport} />
                  <SortTh
                    label="Ghi chú"
                    sortKey="note"
                    currentSort={reportSort}
                    onSort={handleSortReport}
                    className="py-3 text-left"
                  />
                </tr>
              </thead>
              <tbody>
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="p-8 text-gray-400 italic text-center">
                      Không có giao dịch nào phù hợp với bộ lọc
                    </td>
                  </tr>
                ) : (
                  filteredLogs.slice(0, logLimit).map((l, idx) => {
                    const isN = l.type === 'NHẬP';
                    const isTrans = isTransferLog(l);
                    return (
                      <tr
                        key={`${l.p}-${l.ma}-${idx}`}
                        className={`hover:bg-red-50 border-b border-gray-200 transition-colors ${
                          isTrans ? 'bg-amber-50/30' : ''
                        }`}
                      >
                        <td>
                          {isTrans ? (
                            isN ? (
                              <span className="px-2 py-0.5 rounded text-[11px] font-black bg-blue-100 text-blue-800 border border-blue-300 inline-flex items-center gap-1">
                                <i className="fa-solid fa-arrows-rotate text-[9px]"></i> NHẬP CHUYỂN
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[11px] font-black bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-1">
                                <i className="fa-solid fa-arrows-rotate text-[9px]"></i> XUẤT CHUYỂN
                              </span>
                            )
                          ) : isN ? (
                            <span className="text-green-600 font-black">NHẬP</span>
                          ) : (
                            <span className="text-red-600 font-black">XUẤT</span>
                          )}
                        </td>
                        <td className="font-mono text-gray-600">{l.p}</td>
                        <td>{l.date}</td>
                        <td className="font-bold text-gray-900">{l.ma}</td>
                        <td className="text-left font-medium text-gray-800">{l.ten}</td>
                        <td className="font-bold text-gray-900">{l.da || '-'}</td>
                        <td
                          className="text-left font-medium text-gray-700 max-w-[200px] truncate"
                          title={l.tenda || ''}
                        >
                          {l.tenda || '-'}
                        </td>
                        <td>{l.ncc_xuong || '-'}</td>
                        <td className={`font-black ${isN ? 'text-green-600' : 'text-red-600'}`}>
                          {formatNum(l.sl)}
                        </td>
                        <td>{l.kho}</td>
                        <td>
                          <span className="px-2 py-0.5 bg-gray-100 border rounded font-bold">{l.vt}</span>
                        </td>
                        <td className="text-left text-gray-500">{l.note || ''}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            {filteredLogs.length > logLimit && (
              <div className="p-3 bg-red-50 border-t border-red-100 flex items-center justify-center gap-3 text-xs font-bold text-red-800">
                <span>
                  Đang hiển thị {logLimit} / {formatNum(filteredLogs.length)} giao dịch
                </span>
                <button
                  type="button"
                  onClick={() => setLogLimit((v) => v + 400)}
                  className="px-3 py-1 bg-white border border-red-300 rounded-lg hover:bg-red-100 transition-colors"
                >
                  Xem thêm (+400)
                </button>
                <button
                  type="button"
                  onClick={() => setLogLimit(filteredLogs.length)}
                  className="px-3 py-1 bg-red-700 text-yellow-300 rounded-lg hover:bg-red-800 transition-colors"
                >
                  Hiện tất cả
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <ChartDetailModal detail={chartDetail} onClose={() => setChartDetail(null)} />
    </div>
  );
}
