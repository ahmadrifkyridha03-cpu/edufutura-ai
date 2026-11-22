import React from "react";
import {
  PieChart,
  Users,
  IdCard,
  BookOpen,
  Clock,
  ClipboardCheck,
  Star,
  Calendar,
  HeartHandshake,
  Wand2,
  Bot,
  Sparkles,
  Printer,
  Settings,
  GraduationCap,
  Trash2,
  X,
  FileCheck,
  Download,
  Globe,
  Award,
  Zap,
  Crown,
  LogOut
} from "lucide-react";
import { GuruUser } from "../types";

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  currentUser?: GuruUser | null;
  onLogout?: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isAi?: boolean;
  dangerous?: boolean;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isOpen,
  setIsOpen,
  currentUser,
  onLogout
}) => {
  const isSuperadmin = currentUser?.role === "superadmin";

  const navItems: NavGroup[] = [
    ...(isSuperadmin
      ? [
          {
            group: "Superadmin",
            items: [{ id: "superadmin", label: "Panel Superadmin", icon: Crown }]
          }
        ]
      : []),
    {
      group: "Ringkasan & Data",
      items: [
        { id: "dashboard", label: "Dashboard", icon: PieChart },
        { id: "siswa", label: "Kelola Siswa", icon: Users },
        { id: "kartu", label: "Cetak Kartu QR", icon: IdCard },
        { id: "mapel", label: "Mata Pelajaran", icon: BookOpen }
      ]
    },
    {
      group: "Operasional Akademik",
      items: [
        { id: "jadwal", label: "Jadwal Mengajar", icon: Clock },
        { id: "absensi", label: "Presensi & Scan QR", icon: ClipboardCheck },
        { id: "penilaian", label: "Input Penilaian", icon: Star },
        { id: "nilai-tambah", label: "Nilai Tambah & Poin", icon: Zap },
        { id: "raport", label: "Cetak Rapor Siswa", icon: Award },
        { id: "agenda", label: "Agenda Mengajar", icon: Calendar },
        { id: "bimbingan", label: "Bimbingan Guru Wali", icon: HeartHandshake },
        { id: "downloadperangkat", label: "Unduh Perangkat Ajar", icon: Download }
      ]
    },
    {
      group: "Perangkat & Modul AI",
      items: [
        { id: "perangkat_ai", label: "Generator Perangkat Ajar", icon: FileCheck, isAi: true },
        { id: "modulai", label: "Modul Ajar & LKPD", icon: Wand2, isAi: true },
        { id: "lkpdai", label: "Generator LKPD", icon: Sparkles, isAi: true },
        { id: "perangkat_kbc", label: "Perangkat Ajar KBC", icon: HeartHandshake, isAi: true },
        { id: "asistenai", label: "Asisten Guru AI", icon: Bot, isAi: true },
        { id: "ailainnya", label: "Generator AI Lainnya", icon: Globe, isAi: true }
      ]
    },
    {
      group: "Laporan & Sistem",
      items: [
        { id: "laporan", label: "Pusat Laporan PDF", icon: Printer },
        { id: "pengaturan", label: "Pengaturan & Profil", icon: Settings },
        { id: "resetdb", label: "Hapus Isi Database", icon: Trash2, dangerous: true }
      ]
    }
  ];

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 z-40 backdrop-blur-xs transition-opacity"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Navigasi utama"
        className={`fixed top-0 bottom-0 left-0 z-50 w-72 bg-white dark:bg-[#0d121c] text-[#1f3038] dark:text-[#e9edf3] flex flex-col border-r border-[#d8e1e6] dark:border-white/10 shadow-xl transition-transform duration-200 ease-out ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-[#d8e1e6] dark:border-white/10 shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 bg-[#0d7480] dark:bg-teal-600 rounded-lg flex items-center justify-center text-white">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <span className="font-display font-bold text-base tracking-tight block leading-none">
                EduFutura AI
              </span>
              <span className="text-xs text-[#51636c] dark:text-slate-400 block mt-0.5">
                Administrasi Guru
              </span>
            </div>
          </div>

          <button
            type="button"
            className="text-[#51636c] dark:text-slate-400 hover:text-[#1f3038] dark:hover:text-white hover:bg-[#ecf0f2] dark:hover:bg-white/10 rounded-lg min-w-[44px] min-h-[44px] flex items-center justify-center transition-colors cursor-pointer"
            onClick={() => setIsOpen(false)}
            aria-label="Tutup menu navigasi"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Groups */}
        <div className="flex-1 overflow-y-auto py-4 px-3 space-y-5 custom-scrollbar pb-safe">
          {navItems.map((group, idx) => (
            <div key={idx} className="space-y-1">
              <p className="px-3 mb-1.5 text-xs font-semibold text-[#51636c] dark:text-slate-400">
                {group.group}
              </p>

              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setIsOpen(false);
                    }}
                    className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors min-h-[44px] cursor-pointer relative ${
                      isActive
                        ? item.dangerous
                          ? "bg-rose-600 text-white font-semibold"
                          : "bg-[#0d7480] dark:bg-teal-600 text-white font-semibold"
                        : item.dangerous
                        ? "text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        : "text-[#1f3038] dark:text-slate-200 hover:bg-[#ecf0f2] dark:hover:bg-white/8"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive
                          ? "text-white"
                          : item.dangerous
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-[#51636c] dark:text-slate-400"
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Teacher Profile Footer */}
        {currentUser && (
          <div className="p-3 border-t border-[#d8e1e6] dark:border-white/10 bg-[#f7f9fa] dark:bg-[#131824]">
            <div className="flex items-center justify-between space-x-2">
              <div className="flex items-center space-x-2.5 min-w-0">
                {currentUser.photoURL ? (
                  <img
                    src={currentUser.photoURL}
                    alt={currentUser.displayName || "Guru"}
                    className="w-8 h-8 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold text-xs shrink-0 ${
                      isSuperadmin ? "bg-amber-600" : "bg-[#0d7480] dark:bg-teal-600"
                    }`}
                  >
                    {isSuperadmin ? (
                      <Crown className="w-4 h-4" />
                    ) : (
                      (currentUser.displayName || "G").charAt(0).toUpperCase()
                    )}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#1f3038] dark:text-white truncate leading-tight">
                    {currentUser.displayName || "Guru EduFutura"}
                  </div>
                  <div className="text-[11px] text-[#51636c] dark:text-slate-400 truncate leading-tight">
                    {isSuperadmin
                      ? "Superadmin"
                      : currentUser.nip || currentUser.email || "Guru"}
                  </div>
                </div>
              </div>

              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onLogout();
                  }}
                  className="min-w-[38px] min-h-[38px] rounded-lg text-[#51636c] dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  title="Keluar akun"
                  aria-label="Keluar akun"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        )}
      </aside>
    </>
  );
};
