import React, { useState } from "react";
import {
  Menu,
  Moon,
  Sun,
  GraduationCap,
  ShieldCheck,
  HelpCircle,
  LogOut,
  Settings,
  ChevronDown,
  CheckCircle2,
  School,
  BookOpen,
  Crown,
  Search
} from "lucide-react";
import { Pengaturan, GuruUser } from "../types";

interface HeaderProps {
  activeTab: string;
  onToggleSidebar: () => void;
  isDarkMode: boolean;
  onSetDarkMode: (isDark: boolean) => void;
  onToggleDarkMode?: () => void;
  isConnected: boolean;
  config: Pengaturan;
  currentUser?: GuruUser | null;
  onLogout?: () => void;
  onOpenSettings?: () => void;
  onOpenWelcomeGuide?: () => void;
  onOpenSuperadmin?: () => void;
  onOpenCommandPalette?: () => void;
}

const TAB_TITLES: Record<string, string> = {
  dashboard: "Dashboard",
  siswa: "Kelola Data Siswa",
  kartu: "Cetak Kartu QR Siswa",
  mapel: "Mata Pelajaran",
  jadwal: "Jadwal Mengajar",
  absensi: "Presensi & Scan QR",
  penilaian: "Input Penilaian & Leger",
  "nilai-tambah": "Nilai Tambah & Poin",
  raport: "Cetak Rapor Merdeka",
  agenda: "Agenda Mengajar",
  bimbingan: "Bimbingan Guru Wali",
  perangkat_ai: "Generator Perangkat Ajar",
  modulai: "Modul Ajar & LKPD",
  asistenai: "Asisten Guru AI",
  lkpdai: "Generator LKPD per Pertemuan",
  laporan: "Pusat Laporan PDF",
  pengaturan: "Pengaturan & Profil",
  superadmin: "Panel Superadmin",
  resetdb: "Reset Database"
};

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onToggleSidebar,
  isDarkMode,
  onSetDarkMode,
  onToggleDarkMode,
  isConnected,
  config,
  currentUser,
  onLogout,
  onOpenSettings,
  onOpenWelcomeGuide,
  onOpenSuperadmin,
  onOpenCommandPalette
}) => {
  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const handleSelectDark = (dark: boolean) => {
    if (onSetDarkMode) {
      onSetDarkMode(dark);
    } else if (onToggleDarkMode) {
      onToggleDarkMode();
    }
  };

  const displayName = currentUser?.displayName || config.Nama_Guru || "Guru EduFutura";
  const initial = displayName.charAt(0).toUpperCase() || "G";
  const email = currentUser?.email || "guru@sekolah.id";
  const nip = currentUser?.nip || config.NIP_Guru || "-";
  const sekolah = currentUser?.sekolah || config.Nama_Sekolah || "Satuan Pendidikan";
  const isSuperadmin = currentUser?.role === "superadmin";

  return (
    <header className="sticky top-0 h-16 bg-white/95 dark:bg-[#0d121c]/95 backdrop-blur-md border-b border-[#d8e1e6] dark:border-white/10 flex items-center justify-between px-3 sm:px-5 lg:px-6 shrink-0 z-30 transition-colors">
      {/* Left: Mobile Drawer trigger + Brand (mobile) & Active Page Title */}
      <div className="flex items-center space-x-2.5 sm:space-x-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="lg:hidden min-w-[44px] min-h-[44px] rounded-lg text-[#1f3038] dark:text-slate-200 hover:bg-[#ecf0f2] dark:hover:bg-white/10 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
          aria-label="Buka menu navigasi"
          title="Buka menu navigasi"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center space-x-2.5 min-w-0">
          <div className="lg:hidden w-9 h-9 bg-[#0d7480] dark:bg-teal-600 rounded-lg flex items-center justify-center text-white shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>

          <div className="flex flex-col min-w-0 leading-tight justify-center">
            <span className="lg:hidden font-display font-bold text-sm sm:text-base tracking-tight text-[#1f3038] dark:text-[#e9edf3] whitespace-nowrap">
              EduFutura AI
            </span>
            <h2 className="hidden lg:block font-display font-bold text-base text-[#1f3038] dark:text-[#e9edf3] truncate">
              {TAB_TITLES[activeTab] || "Dashboard"}
            </h2>
            <span className="lg:hidden text-xs text-[#51636c] dark:text-slate-400 font-medium truncate max-w-[150px] sm:max-w-xs">
              {activeTab !== "dashboard" && TAB_TITLES[activeTab]
                ? TAB_TITLES[activeTab]
                : sekolah}
            </span>
            <span className="hidden lg:block text-[11px] text-[#51636c] dark:text-slate-400 truncate max-w-xs">
              {sekolah}
            </span>
          </div>
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center space-x-2 shrink-0 ml-2">
        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex items-center space-x-2 px-2.5 sm:px-3 min-h-[38px] rounded-lg bg-[#f7f9fa] hover:bg-[#ecf0f2] dark:bg-white/5 dark:hover:bg-white/10 text-[#51636c] dark:text-slate-300 border border-[#d8e1e6] dark:border-white/10 transition-colors text-xs cursor-pointer shrink-0"
            title="Cari cepat menu atau siswa (Ctrl+K)"
            aria-label="Cari cepat menu atau siswa"
          >
            <Search className="w-3.5 h-3.5 text-[#0d7480] dark:text-teal-400" />
            <span className="hidden md:inline font-medium">Cari menu atau siswa...</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-[#d8e1e6] dark:border-slate-700 font-mono text-[10px] text-[#51636c] dark:text-slate-400">
              Ctrl K
            </kbd>
          </button>
        )}
        {/* Calm Sync Status Pill */}
        <div
          className={`hidden md:inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
            isConnected
              ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60"
              : "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-white/10"
          }`}
          title={isConnected ? "Data tersinkronisasi dengan cloud" : "Bekerja pada penyimpanan lokal"}
        >
          <span
            className={`inline-block w-2 h-2 rounded-full ${
              isConnected ? "bg-emerald-600 dark:bg-emerald-400" : "bg-amber-500"
            }`}
          />
          <span>{isConnected ? "Tersinkron" : "Mode Lokal"}</span>
        </div>

        {/* Welcome Guide Button */}
        {onOpenWelcomeGuide && (
          <button
            type="button"
            onClick={onOpenWelcomeGuide}
            className="inline-flex items-center space-x-1.5 px-3 min-h-[40px] rounded-lg bg-[#ecf0f2] hover:bg-[#dfe6ea] dark:bg-white/5 dark:hover:bg-white/10 text-[#1f3038] dark:text-slate-200 border border-[#d8e1e6] dark:border-white/10 transition-colors text-xs font-semibold shrink-0 cursor-pointer active:scale-[0.98]"
            title="Buka panduan penggunaan"
            aria-label="Buka panduan penggunaan"
          >
            <HelpCircle className="w-4 h-4 text-[#0d7480] dark:text-teal-400" />
            <span className="hidden sm:inline">Panduan</span>
          </button>
        )}

        {/* Theme Switcher */}
        <div className="flex items-center bg-[#ecf0f2] dark:bg-white/5 p-1 rounded-lg border border-[#d8e1e6] dark:border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectDark(false)}
            className={`p-1.5 rounded-md transition-colors flex items-center justify-center min-w-[34px] min-h-[34px] cursor-pointer ${
              !isDarkMode
                ? "bg-white text-[#1f3038] shadow-xs"
                : "text-slate-400 hover:text-slate-200"
            }`}
            title="Tema terang"
            aria-label="Aktifkan tema terang"
            aria-pressed={!isDarkMode}
          >
            <Sun className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => handleSelectDark(true)}
            className={`p-1.5 rounded-md transition-colors flex items-center justify-center min-w-[34px] min-h-[34px] cursor-pointer ${
              isDarkMode
                ? "bg-[#1b2232] text-teal-400 shadow-xs"
                : "text-[#51636c] hover:text-[#1f3038]"
            }`}
            title="Tema gelap"
            aria-label="Aktifkan tema gelap"
            aria-pressed={isDarkMode}
          >
            <Moon className="w-4 h-4" />
          </button>
        </div>

        {/* Profile Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsProfileOpen(!isProfileOpen)}
            className="flex items-center space-x-2 bg-white hover:bg-[#ecf0f2] dark:bg-[#131824] dark:hover:bg-[#1b2232] px-2.5 min-h-[42px] rounded-lg border border-[#d8e1e6] dark:border-white/10 shrink-0 transition-colors cursor-pointer active:scale-[0.98]"
            title="Menu profil akun"
            aria-label="Menu profil akun"
            aria-expanded={isProfileOpen}
          >
            {currentUser?.photoURL ? (
              <img
                src={currentUser.photoURL}
                alt={displayName}
                className="w-7 h-7 rounded-md object-cover shrink-0"
              />
            ) : (
              <div
                className={`w-7 h-7 rounded-md flex items-center justify-center text-white font-bold text-xs shrink-0 ${
                  isSuperadmin ? "bg-amber-600" : "bg-[#0d7480] dark:bg-teal-600"
                }`}
              >
                {isSuperadmin ? <Crown className="w-3.5 h-3.5" /> : initial}
              </div>
            )}

            <div className="hidden sm:flex flex-col items-start min-w-0 text-left">
              <span className="text-xs font-semibold text-[#1f3038] dark:text-[#e9edf3] max-w-[125px] truncate leading-tight">
                {displayName}
              </span>
              <span
                className={`text-[11px] leading-tight ${
                  isSuperadmin
                    ? "text-amber-700 dark:text-amber-400 font-semibold"
                    : "text-[#51636c] dark:text-slate-400"
                }`}
              >
                {isSuperadmin ? "Superadmin" : currentUser?.isGuest ? "Mode Tamu" : "Guru"}
              </span>
            </div>

            <ChevronDown
              className={`w-3.5 h-3.5 text-[#51636c] dark:text-slate-400 transition-transform duration-150 ${
                isProfileOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {isProfileOpen && (
            <div className="fixed inset-0 z-40" onClick={() => setIsProfileOpen(false)} />
          )}

          {isProfileOpen && (
            <div className="absolute right-0 top-full mt-2 w-72 sm:w-80 bg-white dark:bg-[#131824] rounded-xl border border-[#d8e1e6] dark:border-white/12 p-4 shadow-xl z-50 popover-enter">
              <div className="flex items-center space-x-3 pb-3 border-b border-[#d8e1e6] dark:border-white/10">
                {currentUser?.photoURL ? (
                  <img
                    src={currentUser.photoURL}
                    alt={displayName}
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center text-white font-bold text-base shrink-0 ${
                      isSuperadmin ? "bg-amber-600" : "bg-[#0d7480] dark:bg-teal-600"
                    }`}
                  >
                    {isSuperadmin ? <Crown className="w-5 h-5" /> : initial}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center space-x-1.5">
                    <h4 className="font-semibold text-sm text-[#1f3038] dark:text-white truncate">
                      {displayName}
                    </h4>
                    {isSuperadmin ? (
                      <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0d7480] dark:text-teal-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-[#51636c] dark:text-slate-400 truncate font-mono">
                    {email}
                  </p>
                  <span
                    className={`inline-block mt-1 text-[11px] px-2 py-0.5 rounded-full font-medium border ${
                      isSuperadmin
                        ? "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700/50"
                        : "bg-teal-50 text-[#0d7480] border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/60"
                    }`}
                  >
                    {isSuperadmin
                      ? "Akses Superadmin"
                      : currentUser?.isGuest
                      ? "Sesi Tamu (Lokal)"
                      : "Ruang Kerja Guru"}
                  </span>
                </div>
              </div>

              <div className="py-3 space-y-2 text-xs border-b border-[#d8e1e6] dark:border-white/10">
                <div className="flex items-center justify-between text-[#51636c] dark:text-slate-400">
                  <span className="flex items-center space-x-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0d7480] dark:text-teal-400" />
                    <span>NIP</span>
                  </span>
                  <span className="font-mono font-medium text-[#1f3038] dark:text-slate-200 text-right truncate max-w-[160px]">
                    {nip}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[#51636c] dark:text-slate-400">
                  <span className="flex items-center space-x-1.5">
                    <School className="w-3.5 h-3.5 text-[#0d7480] dark:text-teal-400" />
                    <span>Sekolah</span>
                  </span>
                  <span className="font-medium text-[#1f3038] dark:text-slate-200 text-right truncate max-w-[160px]">
                    {sekolah}
                  </span>
                </div>

                {currentUser?.mapelUtama && (
                  <div className="flex items-center justify-between text-[#51636c] dark:text-slate-400">
                    <span className="flex items-center space-x-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[#0d7480] dark:text-teal-400" />
                      <span>Mapel</span>
                    </span>
                    <span className="font-medium text-[#1f3038] dark:text-slate-200 text-right truncate max-w-[160px]">
                      {currentUser.mapelUtama}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-3 space-y-2">
                {isSuperadmin && onOpenSuperadmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileOpen(false);
                      onOpenSuperadmin();
                    }}
                    className="w-full flex items-center justify-between px-3 min-h-[40px] rounded-lg text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-950/70 border border-amber-200 dark:border-amber-800/50 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center space-x-2">
                      <Crown className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span>Buka Panel Superadmin</span>
                    </span>
                    <span className="text-xs">&rarr;</span>
                  </button>
                )}

                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full flex items-center justify-between px-3 min-h-[40px] rounded-lg text-xs font-semibold text-[#1f3038] dark:text-slate-200 hover:bg-[#ecf0f2] dark:hover:bg-white/5 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center space-x-2">
                      <Settings className="w-4 h-4 text-[#51636c] dark:text-slate-400" />
                      <span>Pengaturan &amp; Profil Sekolah</span>
                    </span>
                    <span className="text-xs text-[#51636c]">&rarr;</span>
                  </button>
                )}

                {onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center justify-center space-x-2 px-3 min-h-[40px] rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Keluar Akun</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
