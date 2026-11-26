import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Search,
  X,
  PieChart,
  Star,
  Zap,
  Wand2,
  FileCheck,
  Sparkles,
  ClipboardCheck,
  Award,
  Printer,
  Users,
  BookOpen,
  Clock,
  Calendar,
  HeartHandshake,
  IdCard,
  Bot,
  Settings,
  CornerDownLeft,
  User
} from "lucide-react";
import { Siswa } from "../types";

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (tab: string) => void;
  siswaList: Siswa[];
  onSelectSiswa: (siswaId: string) => void;
}

interface PaletteEntry {
  kind: "menu" | "siswa";
  id: string;
  label: string;
  sublabel: string;
  keywords?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const MENU_COMMANDS: PaletteEntry[] = [
  { kind: "menu", id: "dashboard", label: "Dashboard & Ringkasan", sublabel: "Ringkasan KPI, jadwal terdekat & grafik", keywords: "beranda home kpi", icon: PieChart },
  { kind: "menu", id: "penilaian", label: "Input Penilaian & Leger", sublabel: "Input sumatif, UTS, UAS & cetak leger", keywords: "nilai ujian sumatif uts uas leger", icon: Star },
  { kind: "menu", id: "nilai-tambah", label: "Nilai Tambah & Poin", sublabel: "Bonus keaktifan, Public Speaking & tugas", keywords: "poin bonus public speaking", icon: Zap },
  { kind: "menu", id: "modulai", label: "Modul Ajar & LKPD", sublabel: "Susun Formulir 015/017 Athirah & Merdeka", keywords: "modul rpp 015 017", icon: Wand2 },
  { kind: "menu", id: "perangkat_ai", label: "Generator Perangkat Ajar", sublabel: "RME, CP, TP, ATP, Prota, Prosem & KKTP", keywords: "cp tp atp prota prosem rme kktp", icon: FileCheck },
  { kind: "menu", id: "lkpdai", label: "Generator LKPD per Pertemuan", sublabel: "Lembar kerja peserta didik tiap pertemuan", keywords: "lkpd lembar kerja", icon: Sparkles },
  { kind: "menu", id: "absensi", label: "Presensi & Scan QR", sublabel: "Absensi harian manual & kamera QR", keywords: "absen hadir izin sakit alpa qr", icon: ClipboardCheck },
  { kind: "menu", id: "raport", label: "Cetak Rapor Merdeka", sublabel: "Laporan capaian belajar resmi siswa", keywords: "rapor raport cetak", icon: Award },
  { kind: "menu", id: "laporan", label: "Pusat Laporan PDF", sublabel: "Ekspor PDF absensi, leger & jurnal", keywords: "pdf export rekap cetak", icon: Printer },
  { kind: "menu", id: "siswa", label: "Kelola Data Siswa", sublabel: "Tambah, edit & impor Excel daftar siswa", keywords: "murid nisn kelas", icon: Users },
  { kind: "menu", id: "mapel", label: "Mata Pelajaran", sublabel: "Atur daftar mata pelajaran diampu", keywords: "mapel kurikulum", icon: BookOpen },
  { kind: "menu", id: "jadwal", label: "Jadwal Mengajar", sublabel: "Kelola & cetak jadwal tatap muka", keywords: "jam hari mengajar", icon: Clock },
  { kind: "menu", id: "agenda", label: "Agenda Mengajar", sublabel: "Jurnal kegiatan belajar harian guru", keywords: "jurnal kbm catatan", icon: Calendar },
  { kind: "menu", id: "bimbingan", label: "Bimbingan Guru Wali", sublabel: "Catatan pembinaan & konseling siswa", keywords: "wali konseling bimbingan", icon: HeartHandshake },
  { kind: "menu", id: "kartu", label: "Cetak Kartu QR Siswa", sublabel: "Kartu pelajar QR & barcode PDF", keywords: "kartu id card barcode", icon: IdCard },
  { kind: "menu", id: "asistenai", label: "Asisten Guru AI", sublabel: "Tanya jawab pedagogi & soal HOTS", keywords: "chat ai tanya asisten", icon: Bot },
  { kind: "menu", id: "pengaturan", label: "Pengaturan & Profil", sublabel: "Identitas guru, sekolah, kop & zona bahaya", keywords: "profil sekolah kop nip backup reset", icon: Settings }
];

/**
 * Command Palette global (Ctrl+K / Cmd+K) untuk berpindah menu atau melihat rincian nilai siswa secara instan.
 * Sengaja tanpa animasi buka/tutup agar responsif 0ms saat dipicu keyboard.
 */
export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  onNavigate,
  siswaList,
  onSelectSiswa
}) => {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  const { menuResults, siswaResults, flatResults } = useMemo(() => {
    const q = query.trim().toLowerCase();

    const matchedMenus = q
      ? MENU_COMMANDS.filter(
          (m) =>
            m.label.toLowerCase().includes(q) ||
            m.sublabel.toLowerCase().includes(q) ||
            (m.keywords && m.keywords.toLowerCase().includes(q))
        )
      : MENU_COMMANDS.slice(0, 7);

    const matchedSiswa: PaletteEntry[] = (q
      ? siswaList.filter(
          (s) =>
            s.nama.toLowerCase().includes(q) ||
            (s.nisn && s.nisn.toLowerCase().includes(q)) ||
            (s.kelas && s.kelas.toLowerCase().includes(q))
        )
      : siswaList.slice(0, 4)
    )
      .slice(0, 8)
      .map((s) => ({
        kind: "siswa",
        id: s.id,
        label: s.nama,
        sublabel: `Kelas ${s.kelas || "-"} • NISN: ${s.nisn || "-"} (Lihat Rincian Nilai)`,
        icon: User
      }));

    return {
      menuResults: matchedMenus,
      siswaResults: matchedSiswa,
      flatResults: [...matchedMenus, ...matchedSiswa]
    };
  }, [query, siswaList]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const executeEntry = (entry: PaletteEntry) => {
    onClose();
    if (entry.kind === "menu") {
      onNavigate(entry.id);
    } else {
      onSelectSiswa(entry.id);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (flatResults.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % flatResults.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flatResults.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + flatResults.length) % flatResults.length);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = flatResults[selectedIndex];
      if (target) executeEntry(target);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian cepat menu dan siswa"
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-[#131824] rounded-2xl border border-[#d8e1e6] dark:border-slate-700/80 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Header */}
        <div className="flex items-center px-4 py-3 border-b border-[#d8e1e6] dark:border-slate-800 gap-3">
          <Search className="w-4 h-4 text-[#0d7480] dark:text-teal-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ketik nama menu, fitur (contoh: Rapor, Leger, LKPD), atau nama/NISN siswa..."
            className="flex-1 bg-transparent text-sm text-[#1f3038] dark:text-white placeholder:text-[#51636c] dark:placeholder:text-slate-400 outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="no-press p-1.5 rounded-lg text-[#51636c] hover:text-[#1f3038] dark:text-slate-400 dark:hover:text-white hover:bg-[#ecf0f2] dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Tutup pencarian cepat"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[60vh] overflow-y-auto custom-scrollbar p-2 space-y-3">
          {flatResults.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#51636c] dark:text-slate-400">
              Tidak ditemukan menu atau siswa untuk "{query}".
            </div>
          ) : (
            <>
              {menuResults.length > 0 && (
                <div>
                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#51636c] dark:text-slate-400">
                    Navigasi Menu
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {menuResults.map((item, idx) => {
                      const Icon = item.icon;
                      const isSelected = selectedIndex === idx;
                      return (
                        <button
                          key={`menu-${item.id}`}
                          type="button"
                          onClick={() => executeEntry(item)}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          className={`no-press w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left cursor-pointer ${
                            isSelected
                              ? "bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300"
                              : "text-[#1f3038] dark:text-slate-200 hover:bg-[#f7f9fa] dark:hover:bg-white/5"
                          }`}
                        >
                          <div className="flex items-center space-x-3 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? "bg-[#0d7480] text-white dark:bg-teal-600"
                                  : "bg-[#ecf0f2] dark:bg-slate-800 text-[#51636c] dark:text-slate-400"
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{item.label}</div>
                              <div className="text-[11px] text-[#51636c] dark:text-slate-400 truncate">
                                {item.sublabel}
                              </div>
                            </div>
                          </div>
                          {isSelected && <CornerDownLeft className="w-3.5 h-3.5 shrink-0 opacity-75" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {siswaResults.length > 0 && (
                <div>
                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#51636c] dark:text-slate-400">
                    Siswa ({siswaResults.length})
                  </div>
                  <div className="space-y-0.5 mt-1">
                    {siswaResults.map((item, sIdx) => {
                      const flatIdx = menuResults.length + sIdx;
                      const isSelected = selectedIndex === flatIdx;
                      const Icon = item.icon;
                      return (
                        <button
                          key={`siswa-${item.id}`}
                          type="button"
                          onClick={() => executeEntry(item)}
                          onMouseEnter={() => setSelectedIndex(flatIdx)}
                          className={`no-press w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left cursor-pointer ${
                            isSelected
                              ? "bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300"
                              : "text-[#1f3038] dark:text-slate-200 hover:bg-[#f7f9fa] dark:hover:bg-white/5"
                          }`}
                        >
                          <div className="flex items-center space-x-3 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? "bg-[#0d7480] text-white dark:bg-teal-600"
                                  : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400"
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold truncate">{item.label}</div>
                              <div className="text-[11px] text-[#51636c] dark:text-slate-400 truncate font-mono">
                                {item.sublabel}
                              </div>
                            </div>
                          </div>
                          {isSelected && <CornerDownLeft className="w-3.5 h-3.5 shrink-0 opacity-75" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Keyboard Footer Hints */}
        <div className="px-4 py-2 bg-[#f7f9fa] dark:bg-[#0d121c] border-t border-[#d8e1e6] dark:border-slate-800 flex items-center justify-between text-[11px] text-[#51636c] dark:text-slate-400">
          <div className="flex items-center gap-3">
            <span><kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-[#d8e1e6] dark:border-slate-700 font-mono text-[10px]">↑↓</kbd> Pilih</span>
            <span><kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-[#d8e1e6] dark:border-slate-700 font-mono text-[10px]">Enter</kbd> Buka</span>
          </div>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 border border-[#d8e1e6] dark:border-slate-700 font-mono text-[10px]">Esc</kbd> Tutup</span>
        </div>
      </div>
    </div>
  );
};
export default CommandPaletteModal;
