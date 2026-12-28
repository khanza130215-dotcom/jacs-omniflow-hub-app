import React, { useState, useEffect } from 'react';
import { Lock, KeyRound, AlertCircle, X, ShieldAlert, Eye, EyeOff } from 'lucide-react';
import { verifySuperAdminPin } from '../utils/rootAuthority';

interface SuperAdminPinModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onOpenFirstRunWizard?: () => void;
}

export const SuperAdminPinModal: React.FC<SuperAdminPinModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [shake, setShake] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPinInput('');
      setShowPassword(false);
      setErrorMessage(null);
      setShake(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const cleanInput = pinInput.trim();
    // Default PIN is "Admin123" (case-sensitive) or verified via rootAuthority
    const isDefaultMatch = cleanInput === 'Admin123';
    const isRootMatch = verifySuperAdminPin(cleanInput);

    if (isDefaultMatch || isRootMatch) {
      try {
        sessionStorage.setItem('jacs_superadmin_unlocked', 'true');
      } catch {}
      onSuccess();
    } else {
      setErrorMessage('PIN Superadmin salah. Akses ditolak.');
      setShake(true);
      setTimeout(() => setShake(false), 500);
      setPinInput('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/90 backdrop-blur-md animate-fadeIn">
      <div
        className={`bg-slate-900 [body.light-theme_&]:bg-white border-2 ${
          shake ? 'border-red-500 animate-bounce' : 'border-rose-600/70 [body.light-theme_&]:border-rose-500'
        } rounded-2xl w-full max-w-sm flex flex-col shadow-2xl overflow-hidden [body.light-theme_&]:text-slate-900 transition-all`}
      >
        {/* Header */}
        <div className="p-3.5 px-4 bg-gradient-to-r from-red-950/80 to-slate-950 border-b border-rose-600/40 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-600/25 text-rose-400 border border-rose-500/50 flex items-center justify-center shadow-[0_0_15px_rgba(225,29,72,0.4)]">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
            </div>
            <div>
              <h3 className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <span>Superadmin Access</span>
                <span className="text-[9px] px-1.5 py-0.2 rounded bg-rose-600 text-white font-mono font-black">
                  ROOT
                </span>
              </h3>
              <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500">
                Otorisasi Keamanan Akses Penuh Sistem
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 flex flex-col items-center gap-4">
          <div className="text-center space-y-1">
            <p className="text-xs font-bold text-slate-200 [body.light-theme_&]:text-slate-800">
              Masukkan PIN Superadmin
            </p>
            <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
              Modul Superadmin dilindungi dengan kata sandi root terenkripsi.
            </p>
          </div>

          {/* Password Input with Show/Hide Eye Toggle */}
          <div className="w-full relative">
            <input
              type={showPassword ? 'text' : 'password'}
              autoFocus
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setErrorMessage(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleSubmit(e);
                }
              }}
              placeholder="Masukkan PIN Superadmin..."
              className={`w-full py-2.5 pl-3 pr-10 rounded-xl bg-slate-950 border-2 ${
                shake ? 'border-red-500 bg-red-950/20' : 'border-slate-700 focus:border-rose-500'
              } text-white font-mono text-sm [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900 outline-none transition-all shadow-inner`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors cursor-pointer"
              title={showPassword ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="w-full p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] font-bold flex items-center gap-2 animate-fadeIn">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Buttons */}
          <div className="w-full flex items-center gap-2 pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-all cursor-pointer [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!pinInput.trim()}
              className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-rose-700 to-red-600 hover:from-rose-600 hover:to-red-500 text-white text-xs font-black shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Buka Superadmin</span>
            </button>
          </div>

          <p className="text-[10px] text-slate-500 [body.light-theme_&]:text-slate-400 text-center font-mono">
            🔒 Protected by Root Security Protocol
          </p>
        </form>
      </div>
    </div>
  );
};
