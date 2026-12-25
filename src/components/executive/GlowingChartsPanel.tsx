import React, { useState } from 'react';
import {
  BarChart3,
  TrendingUp,
  DollarSign,
  Boxes,
  RotateCcw,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  Package,
} from 'lucide-react';

interface GlowingChartsPanelProps {
  grossRevenue: number;
  totalHpp: number;
  pettyCashCost: number;
  netProfit: number;
  assetStats: {
    total: number;
    filled: number;
    emptyInDepo: number;
    loanedToStores: number;
    damaged: number;
    estimatedLossRp: number;
  };
}

export const GlowingChartsPanel: React.FC<GlowingChartsPanelProps> = ({
  grossRevenue,
  totalHpp,
  pettyCashCost,
  netProfit,
  assetStats,
}) => {
  const [period, setPeriod] = useState<'today' | 'week' | 'month'>('today');
  const [chartType, setChartType] = useState<'bar' | 'curve' | 'radar' | 'horizontal'>('bar');
  const [hoveredMetricIdx, setHoveredMetricIdx] = useState<number | null>(null);

  // Multiplier for periods
  const mult = period === 'today' ? 1 : period === 'week' ? 6.8 : 28.5;

  const currentRevenue = Math.round(grossRevenue * mult);
  const currentHpp = Math.round(totalHpp * mult);
  const currentPettyCash = Math.round(pettyCashCost * mult);
  const currentNetProfit = Math.round(netProfit * mult);

  const maxVal = Math.max(currentRevenue, currentHpp, currentPettyCash, currentNetProfit, 1);

  // Chart metrics data with new color scheme for curve and general use
  const chartMetrics = [
    {
      label: 'Omzet Penjualan',
      val: currentRevenue,
      color: '#8B5CF6',
      colorAlt: '#06b6d4',
      gradient: ['#8B5CF6', '#6366F1'],
      barGradient: 'from-cyan-600 to-cyan-400',
      textColor: 'text-cyan-400',
      pct: 100,
      desc: 'Kotor Semua Item',
    },
    {
      label: 'Beban Pokok (HPP)',
      val: currentHpp,
      color: '#F97316',
      colorAlt: '#f59e0b',
      gradient: ['#F97316', '#FB923C'],
      barGradient: 'from-amber-600 to-amber-400',
      textColor: 'text-amber-400',
      pct: currentRevenue > 0 ? Math.round((currentHpp / currentRevenue) * 100) : 0,
      desc: 'HPP Supplier',
    },
    {
      label: 'Beban Kas Kecil',
      val: currentPettyCash,
      color: '#D946EF',
      colorAlt: '#f43f5e',
      gradient: ['#D946EF', '#E879F9'],
      barGradient: 'from-rose-600 to-rose-400',
      textColor: 'text-rose-400',
      pct: currentRevenue > 0 ? Math.round((currentPettyCash / currentRevenue) * 100) : 0,
      desc: 'BBM & Opex Gudang',
    },
    {
      label: 'Laba Bersih',
      val: currentNetProfit,
      color: '#14B8A6',
      colorAlt: '#10b981',
      gradient: ['#14B8A6', '#2DD4BF'],
      barGradient: 'from-emerald-600 to-emerald-400',
      textColor: 'text-emerald-400',
      pct: currentRevenue > 0 ? Math.round((currentNetProfit / currentRevenue) * 100) : 0,
      desc: 'Net Margin',
    },
  ];

  // Asset circulation percentages
  const totalAssets = Math.max(assetStats.total, 1);
  const filledPct = Math.round((assetStats.filled / totalAssets) * 100);
  const emptyPct = Math.round((assetStats.emptyInDepo / totalAssets) * 100);
  const loanedPct = Math.round((assetStats.loanedToStores / totalAssets) * 100);
  const damagedPct =
    assetStats.total > 0 && assetStats.damaged > 0
      ? Math.max(1, Math.round((assetStats.damaged / assetStats.total) * 100))
      : 0;

  return (
    <div className="space-y-4">
      {/* 4 Neon Highlight KPI Cards with Hover Glow */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Omzet Penjualan (Cyan Neon) */}
        <div className="glass-panel p-3.5 rounded-xl border border-slate-700/60 shadow-sm transition-all duration-300 hover:border-cyan-400 hover:shadow-[0_0_20px_rgba(34,211,238,0.45)] hover:-translate-y-1 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-cyan-500 group cursor-default">
          <div className="flex justify-between items-start">
            <span className="text-[10px] text-slate-700 dark:text-slate-400 uppercase font-black tracking-wider block">
              Omzet Penjualan (Bruto)
            </span>
            <div className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#06b6d4] animate-pulse"></div>
          </div>
          <span className="text-base sm:text-xl font-black text-cyan-800 dark:text-cyan-400 font-mono block mt-1">
            Rp {currentRevenue.toLocaleString('id-ID')}
          </span>
          <span className="text-[10.5px] text-cyan-900 dark:text-cyan-300 font-bold block mt-0.5">
            Baseline Pendapatan 100%
          </span>
        </div>

        {/* Beban Pokok HPP (Amber Neon) */}
        <div className="glass-panel p-3.5 rounded-xl border border-slate-700/60 shadow-sm transition-all duration-300 hover:border-amber-400 hover:shadow-[0_0_20px_rgba(251,191,36,0.45)] hover:-translate-y-1 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-amber-500 group cursor-default">
          <div className="flex justify-between items-start">
            <span className="text-[10px] text-slate-700 dark:text-slate-400 uppercase font-black tracking-wider block">
              Beban Pokok (HPP Produk)
            </span>
            <div className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_#f59e0b]"></div>
          </div>
          <span className="text-base sm:text-xl font-black text-amber-800 dark:text-amber-400 font-mono block mt-1">
            Rp {currentHpp.toLocaleString('id-ID')}
          </span>
          <span className="text-[10.5px] text-amber-900 dark:text-amber-300 font-bold block mt-0.5">
            {chartMetrics[1].pct}% Terhadap Omzet
          </span>
        </div>

        {/* Beban Kas Kecil (Rose Neon) */}
        <div className="glass-panel p-3.5 rounded-xl border border-slate-700/60 shadow-sm transition-all duration-300 hover:border-rose-400 hover:shadow-[0_0_20px_rgba(244,63,94,0.45)] hover:-translate-y-1 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-rose-500 group cursor-default">
          <div className="flex justify-between items-start">
            <span className="text-[10px] text-slate-700 dark:text-slate-400 uppercase font-black tracking-wider block">
              Beban Kas Kecil Operasional
            </span>
            <div className="w-2 h-2 rounded-full bg-rose-400 shadow-[0_0_8px_#f43f5e]"></div>
          </div>
          <span className="text-base sm:text-xl font-black text-rose-800 dark:text-rose-400 font-mono block mt-1">
            Rp {currentPettyCash.toLocaleString('id-ID')}
          </span>
          <span className="text-[10.5px] text-rose-900 dark:text-rose-300 font-bold block mt-0.5">
            BBM, Makan Supir, Maintenance
          </span>
        </div>

        {/* Laba Bersih (Emerald Neon) */}
        <div className="glass-panel p-3.5 rounded-xl border border-slate-700/60 shadow-sm transition-all duration-300 hover:border-emerald-400 hover:shadow-[0_0_20px_rgba(52,211,153,0.45)] hover:-translate-y-1 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-emerald-500 group cursor-default">
          <div className="flex justify-between items-start">
            <span className="text-[10px] text-emerald-800 dark:text-emerald-400 uppercase font-black tracking-wider block">
              Laba Bersih Operasional
            </span>
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#10b981] animate-ping"></div>
          </div>
          <span className="text-base sm:text-xl font-black text-emerald-800 dark:text-emerald-400 font-mono block mt-1">
            Rp {currentNetProfit.toLocaleString('id-ID')}
          </span>
          <span className="text-[10.5px] text-emerald-900 dark:text-emerald-300 font-bold block mt-0.5">
            Net Margin: {chartMetrics[3].pct}%
          </span>
        </div>
      </div>

      {/* PANEL 1: GRAFIK KOMPARASI FINANSIAL DENGAN DROPDOWN CHART MODERN */}
      <div className="glass-panel p-4 sm:p-5 rounded-2xl border border-cyan-500/40 shadow-[0_0_20px_rgba(6,182,212,0.2)] hover:shadow-[0_0_28px_rgba(6,182,212,0.35)] transition-all [body.light-theme_&]:bg-white [body.light-theme_&]:border-cyan-300 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-600 dark:text-cyan-400 border border-cyan-500/40 flex items-center justify-center shadow-[0_0_10px_rgba(6,182,212,0.3)]">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                <span>Grafik Komparasi Finansial: Omzet vs HPP vs Kas Kecil vs Laba</span>
                <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-cyan-100 dark:bg-cyan-500/20 text-cyan-900 dark:text-cyan-300 font-bold border border-cyan-300 dark:border-cyan-500/30">
                  {chartType === 'bar' ? 'BAR NEON' : chartType === 'curve' ? 'SMOOTH CURVE' : chartType === 'radar' ? 'RADAR SPIDER' : 'HORIZONTAL BAR'}
                </span>
              </h3>
              <p className="text-[10.5px] text-slate-600 dark:text-slate-400 font-medium">
                Visualisasi rasio serapan beban operasional terhadap omzet kotor penjualan
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Chart Type Selector Dropdown */}
            <select
              value={chartType}
              onChange={(e) => setChartType(e.target.value as any)}
              className="px-3 py-1.5 rounded-xl text-[10.5px] font-black bg-slate-100 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-cyan-500 cursor-pointer shadow-sm"
            >
              <option value="bar">Bar Vertikal (Neon)</option>
              <option value="curve">Kurva Modern (Smooth Area)</option>
              <option value="radar">Radar Perbandingan</option>
              <option value="horizontal">Horizontal Bar</option>
            </select>

            {/* Interactive Period Toggle */}
            <div className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-950/80 border border-slate-300 dark:border-slate-800">
              <button
                onClick={() => setPeriod('today')}
                className={`px-3 py-1.5 rounded-lg text-[10.5px] font-black transition-all cursor-pointer ${
                  period === 'today'
                    ? 'bg-cyan-600 text-white shadow-[0_0_10px_rgba(6,182,212,0.5)]'
                    : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-semibold'
                }`}
              >
                Hari Ini
              </button>
              <button
                onClick={() => setPeriod('week')}
                className={`px-3 py-1.5 rounded-lg text-[10.5px] font-black transition-all cursor-pointer ${
                  period === 'week'
                    ? 'bg-cyan-600 text-white shadow-[0_0_10px_rgba(6,182,212,0.5)]'
                    : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-semibold'
                }`}
              >
                7 Hari Berjalan
              </button>
              <button
                onClick={() => setPeriod('month')}
                className={`px-3 py-1.5 rounded-lg text-[10.5px] font-black transition-all cursor-pointer ${
                  period === 'month'
                    ? 'bg-cyan-600 text-white shadow-[0_0_10px_rgba(6,182,212,0.5)]'
                    : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white font-semibold'
                }`}
              >
                Proyeksi 30 Hari
              </button>
            </div>
          </div>
        </div>

        {/* Dynamic Chart Area */}
        <div className="p-4 rounded-xl bg-slate-950/60 [body.light-theme_&]:bg-slate-50 border border-slate-800/80 [body.light-theme_&]:border-slate-200 relative overflow-hidden">
          {maxVal <= 1 && (
            <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-[1px] flex items-center justify-center z-10 animate-pulse">
              <span className="text-[10px] font-mono text-cyan-400 bg-slate-900 px-3 py-1 rounded-full border border-cyan-500/30">
                Baseline 0% (Menunggu Transaksi Finansial)
              </span>
            </div>
          )}

          {/* 1. BAR VERTICAL CHART */}
          {chartType === 'bar' && (
            <div className="grid grid-cols-4 gap-3 sm:gap-6 h-56 sm:h-64 items-end pt-8 pb-3 px-2">
              {chartMetrics.map((m, idx) => (
                <div
                  key={m.label}
                  onMouseEnter={() => setHoveredMetricIdx(idx)}
                  onMouseLeave={() => setHoveredMetricIdx(null)}
                  className="flex flex-col items-center h-full justify-end group cursor-pointer hover:-translate-y-1.5 transition-all duration-300"
                >
                  <span className={`text-[10px] sm:text-xs font-mono font-black ${m.textColor} mb-1.5 text-center group-hover:scale-105 transition-transform`}>
                    Rp {m.val.toLocaleString('id-ID')}
                  </span>
                  <div className="w-full max-w-[64px] bg-slate-900 [body.light-theme_&]:bg-slate-200 rounded-t-xl overflow-hidden flex items-end h-full p-0.5 border border-transparent group-hover:border-cyan-400/60 transition-all">
                    <div
                      style={{ height: `${m.val > 0 ? Math.max(12, Math.round((m.val / maxVal) * 100)) : 4}%` }}
                      className={`w-full bg-gradient-to-t ${m.barGradient} rounded-t-xl border-t-2 border-x border-white/20 shadow-lg transition-all duration-500 relative flex items-center justify-center`}
                    >
                      <span className="text-[9px] font-mono font-bold text-white drop-shadow">
                        {m.pct}%
                      </span>
                    </div>
                  </div>
                  <span className={`text-[10.5px] font-black ${m.textColor} mt-2 text-center`}>
                    {m.label}
                  </span>
                  <span className="text-[9px] text-slate-500 hidden sm:block">{m.desc}</span>
                </div>
              ))}
            </div>
          )}

          {/* 2. SMOOTH CURVE (AREA SPLINE) */}
          {chartType === 'curve' && (
            <div className="h-56 sm:h-64 relative flex flex-col justify-between pt-4 pb-2 px-2">
              <svg viewBox="0 0 600 220" className="w-full h-full overflow-visible">
                <defs>
                  <linearGradient id="curveGrad0" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="curveGrad1" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F97316" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#F97316" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="curveGrad2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#D946EF" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#D946EF" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="curveGrad3" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#14B8A6" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#14B8A6" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Grid lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                  const y = 25 + (1 - r) * 150;
                  const val = Math.round(maxVal * r);
                  return (
                    <g key={r}>
                      <line x1="40" y1={y} x2="580" y2={y} stroke="rgba(148,163,184,0.15)" strokeDasharray="3 3" />
                      <text x="32" y={y + 3} textAnchor="end" className="fill-slate-500 font-mono text-[8.5px]">
                        {val >= 1000000 ? `${(val / 1000000).toFixed(1)}jt` : `${Math.round(val / 1000)}rb`}
                      </text>
                    </g>
                  );
                })}

                {/* Plotted Points & Curves */}
                {(() => {
                  const pts = chartMetrics.map((m, i) => {
                    const x = 70 + i * 150;
                    const y = 175 - (maxVal > 0 ? (m.val / maxVal) * 150 : 0);
                    return { x, y, ...m };
                  });

                  let path = `M ${pts[0].x} ${pts[0].y}`;
                  for (let i = 0; i < pts.length - 1; i++) {
                    const cpX = (pts[i].x + pts[i + 1].x) / 2;
                    path += ` C ${cpX} ${pts[i].y}, ${cpX} ${pts[i + 1].y}, ${pts[i + 1].x} ${pts[i + 1].y}`;
                  }

                  const areaPath = `${path} L ${pts[pts.length - 1].x} 175 L ${pts[0].x} 175 Z`;

                  return (
                    <g>
                      <path d={areaPath} fill="url(#curveGrad0)" />
                      <path d={path} fill="none" stroke="#8B5CF6" strokeWidth="3.5" strokeLinecap="round" />
                      {pts.map((p, idx) => (
                        <g key={p.label} className="cursor-pointer" onMouseEnter={() => setHoveredMetricIdx(idx)} onMouseLeave={() => setHoveredMetricIdx(null)}>
                          <circle cx={p.x} cy={p.y} r={hoveredMetricIdx === idx ? 7 : 5} fill={p.color} stroke="#020617" strokeWidth="2" />
                          <text x={p.x} y="198" textAnchor="middle" className="fill-slate-300 font-bold text-[9.5px]">
                            {p.label}
                          </text>
                          <text x={p.x} y={p.y - 12} textAnchor="middle" className="fill-white font-mono text-[9.5px] font-black drop-shadow">
                            Rp {(p.val / 1000).toFixed(0)}rb ({p.pct}%)
                          </text>
                        </g>
                      ))}
                    </g>
                  );
                })()}
              </svg>
            </div>
          )}

          {/* 3. RADAR PERBANDINGAN (SPIDER CHART) */}
          {chartType === 'radar' && (
            <div className="h-56 sm:h-64 relative flex items-center justify-center p-2">
              <svg viewBox="0 0 300 220" className="w-full h-full overflow-visible">
                <defs>
                  <radialGradient id="radarGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#14B8A6" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.05" />
                  </radialGradient>
                </defs>

                <g transform="translate(150, 110)">
                  {/* Concentric polygons */}
                  {[0.25, 0.5, 0.75, 1].map((scale) => {
                    const r = 85 * scale;
                    return (
                      <polygon
                        key={scale}
                        points={`0,-${r} ${r},0 0,${r} -${r},0`}
                        fill={scale === 1 ? 'url(#radarGlow)' : 'none'}
                        stroke="rgba(148,163,184,0.25)"
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* Axis lines */}
                  <line x1="0" y1="-85" x2="0" y2="85" stroke="rgba(148,163,184,0.3)" strokeWidth="1" />
                  <line x1="-85" y1="0" x2="85" y2="0" stroke="rgba(148,163,184,0.3)" strokeWidth="1" />

                  {/* Calculated Polygon points */}
                  {(() => {
                    const radius = 85;
                    const pts = chartMetrics.map((m, i) => {
                      const ratio = maxVal > 0 ? Math.min(1, Math.max(0.15, m.val / maxVal)) : 0.15;
                      const angle = (i * Math.PI) / 2 - Math.PI / 2; // 4 directions
                      const x = Math.cos(angle) * radius * ratio;
                      const y = Math.sin(angle) * radius * ratio;
                      return { x, y, ...m };
                    });

                    const polyPoints = pts.map((p) => `${p.x},${p.y}`).join(' ');

                    return (
                      <g>
                        <polygon points={polyPoints} fill="rgba(20, 184, 166, 0.3)" stroke="#14B8A6" strokeWidth="2.5" />
                        {pts.map((p, idx) => {
                          const labelAngle = (idx * Math.PI) / 2 - Math.PI / 2;
                          const lx = Math.cos(labelAngle) * 110;
                          const ly = Math.sin(labelAngle) * 110;
                          return (
                            <g key={p.label} className="cursor-pointer" onMouseEnter={() => setHoveredMetricIdx(idx)} onMouseLeave={() => setHoveredMetricIdx(null)}>
                              <circle cx={p.x} cy={p.y} r="5" fill={p.color} stroke="#fff" strokeWidth="1.5" />
                              <text x={lx} y={ly + 4} textAnchor="middle" className="fill-slate-200 font-bold text-[9px]">
                                {p.label} ({p.pct}%)
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    );
                  })()}
                </g>
              </svg>
            </div>
          )}

          {/* 4. HORIZONTAL BAR */}
          {chartType === 'horizontal' && (
            <div className="h-56 sm:h-64 flex flex-col justify-center space-y-3.5 px-2 py-2 overflow-y-auto">
              {chartMetrics.map((m, idx) => {
                const barW = maxVal > 0 ? Math.max(8, Math.round((m.val / maxVal) * 100)) : 5;
                return (
                  <div
                    key={m.label}
                    onMouseEnter={() => setHoveredMetricIdx(idx)}
                    onMouseLeave={() => setHoveredMetricIdx(null)}
                    className="p-2.5 rounded-xl bg-slate-900/80 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-slate-200 space-y-1.5 transition-all hover:border-cyan-500/50"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-black ${m.textColor}`}>{m.label}</span>
                      <span className="font-mono font-bold text-white [body.light-theme_&]:text-slate-900">
                        Rp {m.val.toLocaleString('id-ID')} <span className="text-slate-400 font-normal">({m.pct}%)</span>
                      </span>
                    </div>
                    <div className="w-full h-3.5 rounded-lg bg-slate-950 overflow-hidden flex p-0.5">
                      <div
                        style={{ width: `${barW}%` }}
                        className={`h-full bg-gradient-to-r ${m.barGradient} rounded-md shadow-md transition-all duration-500`}
                      ></div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Hover Tooltip Footer Notification */}
          {hoveredMetricIdx !== null && (
            <div className="absolute bottom-2 left-2 right-2 p-2 rounded-lg bg-slate-900/95 border border-cyan-500/60 text-center text-xs font-mono text-cyan-300 shadow-lg z-20 animate-fade-in">
              🔍 <b>{chartMetrics[hoveredMetricIdx].label}</b>: Rp {chartMetrics[hoveredMetricIdx].val.toLocaleString('id-ID')} · Serapan Rasio: <b>{chartMetrics[hoveredMetricIdx].pct}%</b> ({chartMetrics[hoveredMetricIdx].desc})
            </div>
          )}
        </div>
      </div>

      {/* PANEL 2: GRAFIK SIRKULASI ASET KEMASAN & STOK */}
      <div className="glass-panel p-4 sm:p-5 rounded-2xl border border-emerald-500/40 shadow-[0_0_20px_rgba(16,185,129,0.2)] hover:shadow-[0_0_28px_rgba(16,185,129,0.35)] transition-all [body.light-theme_&]:bg-white [body.light-theme_&]:border-emerald-300 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shadow-[0_0_10px_rgba(16,185,129,0.3)]">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                <span>Grafik Sirkulasi Aset Kemasan &amp; Stok (Ratio &amp; Progress Bar)</span>
                <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                  REAL-TIME RATIO
                </span>
              </h3>
              <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                Total Populasi: <strong className="text-white [body.light-theme_&]:text-slate-900">{assetStats.total} Unit</strong> Aset Kemasan &amp; Barang
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-emerald-400 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30">
            Sirkulasi Sehat: {filledPct + loanedPct}% Aktif
          </span>
        </div>

        {/* Multi-Segmented Glowing Progress Bar */}
        <div className="space-y-2">
          <div className="w-full h-5 rounded-xl bg-slate-950 border border-slate-700/80 overflow-hidden flex p-0.5 shadow-inner">
            {/* Terisi (Emerald) */}
            <div
              style={{ width: `${filledPct}%` }}
              className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-l-lg shadow-[0_0_12px_rgba(16,185,129,0.7)] transition-all duration-500"
              title={`Stok Siap Kirim: ${assetStats.filled} (${filledPct}%)`}
            ></div>
            {/* Kosong di Gudang (Cyan) */}
            <div
              style={{ width: `${emptyPct}%` }}
              className="h-full bg-gradient-to-r from-cyan-500 to-blue-400 shadow-[0_0_12px_rgba(6,182,212,0.7)] transition-all duration-500"
              title={`Kosong di Gudang: ${assetStats.emptyInDepo} (${emptyPct}%)`}
            ></div>
            {/* Beredar di Toko (Amber) */}
            <div
              style={{ width: `${loanedPct}%` }}
              className="h-full bg-gradient-to-r from-amber-500 to-yellow-400 shadow-[0_0_12px_rgba(245,158,11,0.7)] transition-all duration-500"
              title={`Beredar di Mitra: ${assetStats.loanedToStores} (${loanedPct}%)`}
            ></div>
            {/* Hilang / Rusak (Rose) */}
            <div
              style={{ width: `${damagedPct}%` }}
              className="h-full bg-gradient-to-r from-rose-500 to-pink-500 rounded-r-lg shadow-[0_0_12px_rgba(244,63,94,0.7)] transition-all duration-500"
              title={`Susut / Rusak: ${assetStats.damaged} (${damagedPct}%)`}
            ></div>
          </div>

          {/* 4 Cards Status Sirkulasi dengan Border Menyala on Hover */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
            {/* Stok Siap Jual */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-700/60 shadow-sm transition-all duration-300 hover:border-emerald-400 hover:shadow-[0_0_20px_rgba(52,211,153,0.45)] hover:-translate-y-1 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-emerald-500 cursor-default">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold text-emerald-400">Stok Siap Jual</span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                  {filledPct}%
                </span>
              </div>
              <span className="text-base sm:text-lg font-black text-white [body.light-theme_&]:text-slate-900 font-mono block mt-1">
                {assetStats.filled} Unit
              </span>
              <span className="text-[9.5px] text-slate-400 block mt-0.5">
                Tersedia di gudang untuk SO
              </span>
            </div>

            {/* Stok Dipesan / Booked */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-700/60 shadow-sm transition-all duration-300 hover:border-cyan-400 hover:shadow-[0_0_20px_rgba(34,211,238,0.45)] hover:-translate-y-1 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-cyan-500 cursor-default">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold text-cyan-400">Stok Dipesan / Booked</span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-300">
                  {emptyPct}%
                </span>
              </div>
              <span className="text-base sm:text-lg font-black text-white [body.light-theme_&]:text-slate-900 font-mono block mt-1">
                {assetStats.emptyInDepo} Unit
              </span>
              <span className="text-[9.5px] text-slate-400 block mt-0.5">
                Teralokasi di Sales Order aktif
              </span>
            </div>

            {/* Stok Retur / Karantina */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-700/60 shadow-sm transition-all duration-300 hover:border-amber-400 hover:shadow-[0_0_20px_rgba(251,191,36,0.45)] hover:-translate-y-1 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-amber-500 cursor-default">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold text-amber-400">Stok Retur / Karantina</span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300">
                  {loanedPct}%
                </span>
              </div>
              <span className="text-base sm:text-lg font-black text-white [body.light-theme_&]:text-slate-900 font-mono block mt-1">
                {assetStats.loanedToStores} Unit
              </span>
              <span className="text-[9.5px] text-slate-400 block mt-0.5">
                Menunggu inspeksi / klaim supplier
              </span>
            </div>

            {/* Stok Rusak / Susut */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-700/60 shadow-sm transition-all duration-300 hover:border-rose-400 hover:shadow-[0_0_20px_rgba(244,63,94,0.45)] hover:-translate-y-1 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-rose-500 cursor-default">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold text-rose-400">Stok Rusak / Susut</span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300">
                  {damagedPct}%
                </span>
              </div>
              <span className="text-base sm:text-lg font-black text-rose-400 [body.light-theme_&]:text-rose-600 font-mono block mt-1">
                {assetStats.damaged} Unit
              </span>
              <span className="text-[9.5px] text-rose-500 font-bold block mt-0.5">
                Rugi: Rp 0
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
