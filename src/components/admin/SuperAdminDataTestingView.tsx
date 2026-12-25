import React, { useState } from 'react';
import {
  Database,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  Sparkles,
  Layers,
  Tags,
  PackageCheck,
  CreditCard,
  QrCode,
  Lock,
  AlertTriangle,
} from 'lucide-react';
import { useOmniFlow } from '../../context/OmniFlowContext';
import { executeCleanZeroStateReset, seedModuleData } from '../../services/dataTestingService';
import { MASTER_PRODUCTS, CUSTOMER_MASTER, RECENT_ORDERS, RECEIVABLES, ARMADA_LIST, EMPLOYEES, DEFAULT_DISPATCH_ASSIGNMENTS, DEFAULT_DRIVER_CARGO_MAP } from '../../data/mockData';

interface SuperAdminDataTestingViewProps {
  onNotify?: (msg: string) => void;
}

export const SuperAdminDataTestingView: React.FC<SuperAdminDataTestingViewProps> = ({ onNotify }) => {
  const { state, dispatch } = useOmniFlow();

  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);
  const [isSeeding, setIsSeeding] = useState<string | null>(null);

  // Determine Data Mode
  const isZeroState =
    state.deliveryNotes.length === 0 &&
    state.invoices.length === 0 &&
    state.piutang.length === 0 &&
    state.products.every((p) => (p.stock ?? 0) === 0);

  const handleConfirmReset = () => {
    if (pinInput !== '8888' && pinInput !== '1234') {
      setPinError(true);
      onNotify?.('⚠️ PIN Super Admin salah! Masukkan 8888.');
      return;
    }
    setPinError(false);
    setIsResetModalOpen(false);
    setPinInput('');
    void executeCleanZeroStateReset(dispatch, state);
    try {
      localStorage.setItem('omni_data_mode', 'CLEAN');
    } catch {}
    onNotify?.('✓ Berhasil! Kunci Default Mode Riil Kosong diaktifkan (Clean Start 0).');
  };

  const handleRunSeeder = async (
    key: 'MASTER_OUTLET' | 'PROMO_PRICE' | 'FEFO_QUARANTINE' | 'CREDIT_GIRO' | 'QRIS_RETURN' | 'ALL_ONE_CLICK',
    label: string
  ) => {
    setIsSeeding(key);
    try {
      const res = await seedModuleData(key, dispatch, state);
      // Also apply mock seeding in context
      if (key === 'ALL_ONE_CLICK' || key === 'MASTER_OUTLET') {
        dispatch({ type: 'SET_PRODUCTS', payload: MASTER_PRODUCTS });
        dispatch({ type: 'SET_CUSTOMERS', payload: CUSTOMER_MASTER });
        dispatch({ type: 'SET_DELIVERY_NOTES', payload: RECENT_ORDERS });
        dispatch({ type: 'SET_PIUTANG', payload: RECEIVABLES });
      }
      if (key === 'ALL_ONE_CLICK') {
        dispatch({ type: 'SET_ARMADA', payload: ARMADA_LIST });
        dispatch({ type: 'SET_EMPLOYEES', payload: EMPLOYEES });
        dispatch({ type: 'SET_DISPATCH_ASSIGNMENTS', payload: DEFAULT_DISPATCH_ASSIGNMENTS });
        dispatch({ type: 'SET_DRIVER_CARGO_MAP', payload: DEFAULT_DRIVER_CARGO_MAP });
        try {
          localStorage.setItem('omni_data_mode', 'SIMULATION');
        } catch {}
      }
      onNotify?.(res.message || `✓ Berhasil menyuntikkan ${label}!`);
    } catch (err: any) {
      onNotify?.(`⚠️ Gagal menyuntikkan data: ${err?.message || 'Error'}`);
    } finally {
      setIsSeeding(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / Indicator */}
      <div className="glass-panel p-5 rounded-2xl border border-slate-700/80 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 flex flex-wrap items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl shadow-lg ${
              isZeroState
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 shadow-[0_0_20px_rgba(16,185,129,0.35)]'
                : 'bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-[0_0_20px_rgba(245,158,11,0.35)]'
            }`}
          >
            <Database className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm sm:text-base font-black text-white [body.light-theme_&]:text-slate-900 tracking-tight">
                Mode Data &amp; Uji Fitur OmniFlow Hub (V2.1)
              </h2>
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-mono font-black border flex items-center gap-1.5 ${
                  isZeroState
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-[0_0_12px_rgba(16,185,129,0.35)]'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-[0_0_12px_rgba(245,158,11,0.35)]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full animate-pulse ${
                    isZeroState ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {isZeroState ? 'MODE: RIIL (KOSONG)' : 'MODE: SIMULASI / DUMMY'}
              </span>
            </div>
            <p className="text-xs text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
              Kelola status awal database (Clean Start zero-state) atau aktifkan simulasi dummy lengkap untuk pengujian lintas modul.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="text-right font-mono text-[11px] text-slate-400 [body.light-theme_&]:text-slate-500 hidden sm:block">
            <div>SKU: {state.products.length}</div>
            <div>Order: {state.deliveryNotes.length} | Piutang: {state.piutang.length}</div>
          </div>
        </div>
      </div>

      {/* Grid of Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* CARD 1: KOSONGKAN SELURUH DATA (MODE RIIL) */}
        <div className="glass-panel p-5 rounded-2xl border border-rose-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:border-rose-200 flex flex-col justify-between space-y-4 shadow-lg">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black text-rose-300 [body.light-theme_&]:text-rose-700">
                  1. Mode Riil Kosong (Clean Start)
                </h3>
                <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  Status default aplikasi (0 data)
                </p>
              </div>
            </div>
            <p className="text-xs text-slate-300 [body.light-theme_&]:text-slate-700 leading-relaxed">
              Menghapus seluruh transaksi, stok aktif, piutang, dan log armada di <code className="text-rose-400 font-mono">localStorage</code> &amp; <code className="text-rose-400 font-mono">DistIndexedDBStore</code> serta mengunci status default <code className="text-rose-400 font-mono">dist_data_mode = 'CLEAN'</code>.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsResetModalOpen(true)}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white font-black text-xs shadow-[0_0_15px_rgba(225,29,72,0.4)] cursor-pointer transition flex items-center justify-center gap-2"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Reset &amp; Kunci Mode Riil Kosong</span>
          </button>
        </div>

        {/* CARD 2: GENERATOR DATA DUMMY PER FITUR (MODULAR SEEDER) */}
        <div className="lg:col-span-2 glass-panel p-5 rounded-2xl border border-slate-700/80 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 space-y-4 shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-800 [body.light-theme_&]:border-slate-200 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                  2. Skenario Uji Lintas Fitur (Simulasi Dummy)
                </h3>
                <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  Suntikkan data dummy terpadu ke semua modul
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={isSeeding !== null}
              onClick={() => handleRunSeeder('ALL_ONE_CLICK', 'Simulasi Dummy Lengkap (1-Klik)')}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-black text-xs shadow-[0_0_15px_rgba(6,182,212,0.4)] cursor-pointer transition flex items-center gap-1.5 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{isSeeding === 'ALL_ONE_CLICK' ? 'Menyuntikkan...' : '⚡ Aktifkan Simulasi Dummy Lengkap (1-Klik)'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {/* SEED 1 */}
            <button
              type="button"
              disabled={isSeeding !== null}
              onClick={() => handleRunSeeder('MASTER_OUTLET', 'Master & Outlet B2B')}
              className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 text-left transition cursor-pointer flex items-center justify-between group"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
                  <Layers className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white [body.light-theme_&]:text-slate-900 group-hover:text-cyan-300">
                    Seed Master &amp; Outlet
                  </div>
                  <div className="text-[10px] text-slate-400">10 SKU &amp; 5 Outlet B2B Tiered</div>
                </div>
              </div>
              <span className="text-[11px] font-mono text-cyan-400 font-bold">+Suntik</span>
            </button>

            {/* SEED 2 */}
            <button
              type="button"
              disabled={isSeeding !== null}
              onClick={() => handleRunSeeder('PROMO_PRICE', 'Trade Promo & Revisi Harga')}
              className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 text-left transition cursor-pointer flex items-center justify-between group"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                  <Tags className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white [body.light-theme_&]:text-slate-900 group-hover:text-amber-300">
                    Seed Promo &amp; Harga
                  </div>
                  <div className="text-[10px] text-slate-400">3 Skema Promo &amp; Kontrak Override</div>
                </div>
              </div>
              <span className="text-[11px] font-mono text-amber-400 font-bold">+Suntik</span>
            </button>

            {/* SEED 3 */}
            <button
              type="button"
              disabled={isSeeding !== null}
              onClick={() => handleRunSeeder('FEFO_QUARANTINE', 'FEFO Batch & Karantina WH')}
              className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 text-left transition cursor-pointer flex items-center justify-between group"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-orange-500/20 text-orange-400 flex items-center justify-center shrink-0">
                  <PackageCheck className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white [body.light-theme_&]:text-slate-900 group-hover:text-orange-300">
                    Seed FEFO &amp; Karantina
                  </div>
                  <div className="text-[10px] text-slate-400">4 Batch ED &amp; Zone Quarantine</div>
                </div>
              </div>
              <span className="text-[11px] font-mono text-orange-400 font-bold">+Suntik</span>
            </button>

            {/* SEED 4 */}
            <button
              type="button"
              disabled={isSeeding !== null}
              onClick={() => handleRunSeeder('CREDIT_GIRO', 'Credit Hold & Giro')}
              className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 text-left transition cursor-pointer flex items-center justify-between group"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                  <CreditCard className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white [body.light-theme_&]:text-slate-900 group-hover:text-rose-300">
                    Seed Credit Hold &amp; Giro
                  </div>
                  <div className="text-[10px] text-slate-400">Overlimit, Overdue &amp; Bounced Giro</div>
                </div>
              </div>
              <span className="text-[11px] font-mono text-rose-400 font-bold">+Suntik</span>
            </button>

            {/* SEED 5 */}
            <button
              type="button"
              disabled={isSeeding !== null}
              onClick={() => handleRunSeeder('QRIS_RETURN', 'QRIS & Retur CN')}
              className="p-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 text-left transition cursor-pointer flex items-center justify-between group sm:col-span-2"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                  <QrCode className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white [body.light-theme_&]:text-slate-900 group-hover:text-emerald-300">
                    Seed QRIS, Retur QC, Credit Note &amp; Fleet Manifest
                  </div>
                  <div className="text-[10px] text-slate-400">QRIS Dinamis/Statis, Retur Karantina &amp; Cost-to-Serve Armada</div>
                </div>
              </div>
              <span className="text-[11px] font-mono text-emerald-400 font-bold">+Suntik Skenario</span>
            </button>
          </div>
        </div>
      </div>

      {/* CONFIRMATION MODAL FOR CLEAN START */}
      {isResetModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel w-full max-w-md p-6 rounded-2xl border border-rose-500/50 bg-slate-900 shadow-2xl space-y-5 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center justify-center">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black text-white">Konfirmasi Kosongkan Seluruh Data</h3>
                <p className="text-xs text-rose-300">Tindakan ini permanen &amp; tidak dapat dibatalkan</p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200 space-y-2">
              <p>
                Anda akan menghapus seluruh data transaksi operasional, stok gudang, piutang, dan log arsip. Sistem akan kembali ke <strong>Mode Riil Kosong (Clean Start)</strong>.
              </p>
              <p className="font-mono text-[11px] text-amber-300">
                Wajib memasukkan PIN Super Admin (default: 8888) untuk otorisasi root.
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-300">PIN Otorisasi Super Admin</label>
              <input
                type="password"
                maxLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Masukkan 4 digit PIN (8888)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-center tracking-widest text-lg focus:outline-none focus:border-rose-500"
              />
              {pinError && <p className="text-[11px] text-rose-400 font-bold">PIN salah. Masukkan 8888.</p>}
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsResetModalOpen(false);
                  setPinInput('');
                  setPinError(false);
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer transition"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white text-xs font-black shadow-[0_0_15px_rgba(225,29,72,0.4)] cursor-pointer transition"
              >
                Ya, Kosongkan Sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
