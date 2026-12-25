import React, { useMemo, useState } from 'react';
import {
  Bot,
  Play,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Cpu,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { useOmniFlow } from '../../context/OmniFlowContext';
import {
  AgentDomainTag,
  AgentExecutionResult,
  runSingleSimulatorAgent,
  SIMULATOR_21_AGENTS,
  SimulatorAgentContext,
} from '../../services/superAdmin21AgentSimulator';

interface SuperAdmin21AgentSimulatorPanelProps {
  onNotify?: (msg: string) => void;
}

export const SuperAdmin21AgentSimulatorPanel: React.FC<
  SuperAdmin21AgentSimulatorPanelProps
> = ({ onNotify }) => {
  const { state } = useOmniFlow();
  const [selectedDomain, setSelectedDomain] = useState<AgentDomainTag | 'ALL'>('ALL');
  const [isRunningAll, setIsRunningAll] = useState(false);

  const [resultsById, setResultsById] = useState<Record<string, AgentExecutionResult>>(() => {
    const init: Record<string, AgentExecutionResult> = {};
    for (const ag of SIMULATOR_21_AGENTS) {
      init[ag.id] = {
        agentId: ag.id,
        code: ag.code,
        name: ag.name,
        domain: ag.domain,
        status: 'IDLE',
        durationMs: 0,
        assertionsPassed: 0,
        assertionsTotal: 0,
        evidenceSummary: 'Siap dieksekusi',
      };
    }
    return init;
  });

  const ctx: SimulatorAgentContext = useMemo(
    () => ({
      products: state.products,
      orders: state.deliveryNotes,
      invoices: state.invoices,
      receivables: state.piutang,
      armada: state.armada,
      employees: state.employees,
      storeMapLocations: state.storeMapLocations,
    }),
    [
      state.products,
      state.deliveryNotes,
      state.invoices,
      state.piutang,
      state.armada,
      state.employees,
      state.storeMapLocations,
    ]
  );

  const handleRunOne = async (agentId: string) => {
    const def = SIMULATOR_21_AGENTS.find((a) => a.id === agentId);
    if (!def) return;
    setResultsById((prev) => ({
      ...prev,
      [agentId]: { ...prev[agentId], status: 'RUNNING', evidenceSummary: 'Menjalankan asersi...' },
    }));
    const outcome = await runSingleSimulatorAgent(def, ctx);
    setResultsById((prev) => ({ ...prev, [agentId]: outcome }));
  };

  const handleRunAll21 = async () => {
    if (isRunningAll) return;
    setIsRunningAll(true);
    let passCount = 0;
    let failCount = 0;

    for (const def of SIMULATOR_21_AGENTS) {
      setResultsById((prev) => ({
        ...prev,
        [def.id]: { ...prev[def.id], status: 'RUNNING', evidenceSummary: 'Menguji modul...' },
      }));
      const outcome = await runSingleSimulatorAgent(def, ctx);
      if (outcome.status === 'PASS') passCount += 1;
      else failCount += 1;
      setResultsById((prev) => ({ ...prev, [def.id]: outcome }));
      await new Promise((r) => setTimeout(r, 35));
    }

    setIsRunningAll(false);
    onNotify?.(
      failCount === 0
        ? `✓ Simulasi 21 Agen Selesai: ${passCount}/21 Agen LULUS (100% Clean)!`
        : `⚠️ Simulasi selesai: ${passCount} Lulus, ${failCount} Gagal.`
    );
  };

  const handleReset = () => {
    const resetMap: Record<string, AgentExecutionResult> = {};
    for (const ag of SIMULATOR_21_AGENTS) {
      resetMap[ag.id] = {
        agentId: ag.id,
        code: ag.code,
        name: ag.name,
        domain: ag.domain,
        status: 'IDLE',
        durationMs: 0,
        assertionsPassed: 0,
        assertionsTotal: 0,
        evidenceSummary: 'Siap dieksekusi',
      };
    }
    setResultsById(resetMap);
  };

  const allResults = Object.values(resultsById);
  const passCount = allResults.filter((r) => r.status === 'PASS').length;
  const failCount = allResults.filter((r) => r.status === 'FAIL').length;
  const completedCount = passCount + failCount;
  const totalAssertionsPassed = allResults.reduce((s, r) => s + r.assertionsPassed, 0);
  const progressPct = Math.round((completedCount / SIMULATOR_21_AGENTS.length) * 100);

  const domains = useMemo(
    () => Array.from(new Set(SIMULATOR_21_AGENTS.map((a) => a.domain))),
    []
  );

  const visibleAgents = useMemo(() => {
    if (selectedDomain === 'ALL') return SIMULATOR_21_AGENTS;
    return SIMULATOR_21_AGENTS.filter((a) => a.domain === selectedDomain);
  }, [selectedDomain]);

  return (
    <div className="rounded-2xl bg-slate-900/85 border border-rose-500/40 p-4 space-y-3.5 shadow-xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-600 to-purple-600 text-white flex items-center justify-center shadow-[0_0_16px_rgba(225,29,72,0.45)]">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-black text-white">
                Simulator Pengujian Otomatis • 21 Agen Independen Pure B2B
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                21 AGENTS READY
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Verifikasi end-to-end seluruh asersi Kredit, Promo, Harga, FEFO, Karantina, Armada/OTIF, Retur CN, AR/QRIS/Giro, Jurnal Double-Entry, AI Sentinel &amp; Impor Produk.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isRunningAll}
            onClick={handleReset}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold border border-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            disabled={isRunningAll}
            onClick={handleRunAll21}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white text-xs font-black shadow-[0_0_16px_rgba(225,29,72,0.4)] flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{isRunningAll ? 'Menjalankan 21 Agen...' : 'Jalankan Semua 21 Agen'}</span>
          </button>
        </div>
      </div>

      {/* KPI Summary & Progress */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
          <span className="text-[10px] text-slate-400 uppercase font-bold block">Total Agen Terdaftar</span>
          <strong className="text-base font-mono font-black text-white">
            {SIMULATOR_21_AGENTS.length} Agen
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/40">
          <span className="text-[10px] text-emerald-300 uppercase font-bold block">Lulus (PASS)</span>
          <strong className="text-base font-mono font-black text-emerald-400">
            {passCount} / {SIMULATOR_21_AGENTS.length}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/40">
          <span className="text-[10px] text-rose-300 uppercase font-bold block">Gagal (FAIL)</span>
          <strong className="text-base font-mono font-black text-rose-400">{failCount}</strong>
        </div>
        <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/40">
          <span className="text-[10px] text-cyan-300 uppercase font-bold block">Asersi Terverifikasi</span>
          <strong className="text-base font-mono font-black text-cyan-300">
            {totalAssertionsPassed} Checks
          </strong>
        </div>
      </div>

      <div className="w-full h-2 rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${
            failCount > 0
              ? 'bg-gradient-to-r from-emerald-500 to-rose-500'
              : 'bg-gradient-to-r from-cyan-500 to-emerald-500'
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Domain Filter */}
      <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
        <button
          type="button"
          onClick={() => setSelectedDomain('ALL')}
          className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer border ${
            selectedDomain === 'ALL'
              ? 'bg-rose-600 text-white border-rose-400'
              : 'bg-slate-950 text-slate-300 border-slate-800'
          }`}
        >
          Semua ({SIMULATOR_21_AGENTS.length})
        </button>
        {domains.map((dom) => (
          <button
            key={dom}
            type="button"
            onClick={() => setSelectedDomain(dom)}
            className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer border ${
              selectedDomain === dom
                ? 'bg-rose-600 text-white border-rose-400'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
            }`}
          >
            {dom}
          </button>
        ))}
      </div>

      {/* 21 Agents Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
        {visibleAgents.map((ag) => {
          const res = resultsById[ag.id];
          return (
            <div
              key={ag.id}
              className={`p-3 rounded-xl border text-xs flex flex-col justify-between gap-2 transition ${
                res.status === 'PASS'
                  ? 'bg-emerald-950/15 border-emerald-500/40'
                  : res.status === 'FAIL'
                  ? 'bg-rose-950/25 border-rose-500/60'
                  : res.status === 'RUNNING'
                  ? 'bg-amber-950/20 border-amber-500/50 animate-pulse'
                  : 'bg-slate-950/75 border-slate-800'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono font-bold text-[10px] shrink-0">
                      {ag.code}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-800 text-[9.5px] font-semibold shrink-0">
                      {ag.domain}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {res.status === 'PASS' && (
                      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>PASS ({res.assertionsPassed}/{res.assertionsTotal})</span>
                      </span>
                    )}
                    {res.status === 'FAIL' && (
                      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-black bg-rose-600 text-white flex items-center gap-1">
                        <XCircle className="w-3 h-3" />
                        <span>FAIL</span>
                      </span>
                    )}
                    {res.status === 'IDLE' && (
                      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono bg-slate-800 text-slate-400">
                        IDLE
                      </span>
                    )}
                    {res.status === 'RUNNING' && (
                      <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono bg-amber-500 text-slate-950 font-bold">
                        RUNNING
                      </span>
                    )}
                  </div>
                </div>

                <div className="font-bold text-white flex items-center gap-1.5">
                  <Bot className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span className="truncate">{ag.name}</span>
                </div>
                <p className="text-[10.5px] text-slate-400 leading-snug">{ag.description}</p>
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[10.5px]">
                <span
                  className={`font-mono truncate ${
                    res.status === 'FAIL'
                      ? 'text-rose-300 font-bold'
                      : res.status === 'PASS'
                      ? 'text-emerald-300'
                      : 'text-slate-500'
                  }`}
                  title={res.errorMessage || res.evidenceSummary}
                >
                  {res.errorMessage || res.evidenceSummary}
                </span>

                <div className="flex items-center gap-2 shrink-0">
                  {res.durationMs > 0 && (
                    <span className="text-[10px] font-mono text-slate-500 flex items-center gap-0.5">
                      <Clock className="w-2.5 h-2.5" />
                      {res.durationMs}ms
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={isRunningAll}
                    onClick={() => void handleRunOne(ag.id)}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white text-[10px] font-bold cursor-pointer transition flex items-center gap-1"
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>Uji</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
