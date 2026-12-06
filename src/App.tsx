import React, { useState, useEffect, Suspense, lazy } from "react";
import { 
  PieChart, 
  GraduationCap, 
  Sparkles, 
  Printer, 
  Clock, 
  ClipboardCheck, 
  Star, 
  Calendar, 
  HeartHandshake, 
  FileCheck, 
  Wand2, 
  Bot, 
  Settings,
  ChevronRight,
  X,
  SlidersHorizontal,
  Award,
  Crown,
  Eye
} from "lucide-react";
import { Sidebar } from "./components/Sidebar";
import { Header } from "./components/Header";
import { ViewLoadingSkeleton } from "./components/ViewLoadingSkeleton";
import { CommandPaletteModal } from "./components/CommandPaletteModal";

const WelcomeGuideModal = lazy(() => import("./components/WelcomeGuideModal").then(m => ({ default: m.WelcomeGuideModal })));
const RincianNilaiSiswaModal = lazy(() => import("./components/RincianNilaiSiswaModal").then(m => ({ default: m.RincianNilaiSiswaModal })));

// Dynamic Code-Splitting for all views to reduce initial bundle size and maximize load speed
const DashboardView = lazy(() => import("./components/DashboardView").then(m => ({ default: m.DashboardView })));
const KelolaSiswaView = lazy(() => import("./components/KelolaSiswaView").then(m => ({ default: m.KelolaSiswaView })));
const CetakKartuQRView = lazy(() => import("./components/CetakKartuQRView").then(m => ({ default: m.CetakKartuQRView })));
const KelolaMapelView = lazy(() => import("./components/KelolaMapelView").then(m => ({ default: m.KelolaMapelView })));
const JadwalMengajarView = lazy(() => import("./components/JadwalMengajarView").then(m => ({ default: m.JadwalMengajarView })));
const InputAbsensiView = lazy(() => import("./components/InputAbsensiView").then(m => ({ default: m.InputAbsensiView })));
const InputPenilaianView = lazy(() => import("./components/InputPenilaianView").then(m => ({ default: m.InputPenilaianView })));
const CetakRaportView = lazy(() => import("./components/CetakRaportView").then(m => ({ default: m.CetakRaportView })));
const AgendaMengajarView = lazy(() => import("./components/AgendaMengajarView").then(m => ({ default: m.AgendaMengajarView })));
const BimbinganWaliView = lazy(() => import("./components/BimbinganWaliView").then(m => ({ default: m.BimbinganWaliView })));
const GeneratorPerangkatAjarAIView = lazy(() => import("./components/GeneratorPerangkatAjarAIView").then(m => ({ default: m.GeneratorPerangkatAjarAIView })));
const ModulAjarAIView = lazy(() => import("./components/ModulAjarAIView").then(m => ({ default: m.ModulAjarAIView })));
const AsistenGuruAIView = lazy(() => import("./components/AsistenGuruAIView").then(m => ({ default: m.AsistenGuruAIView })));
const GeneratorLkpdAIView = lazy(() => import("./components/GeneratorLkpdAIView").then(m => ({ default: m.GeneratorLkpdAIView })));
const PusatLaporanView = lazy(() => import("./components/PusatLaporanView").then(m => ({ default: m.PusatLaporanView })));
const PengaturanView = lazy(() => import("./components/PengaturanView").then(m => ({ default: m.PengaturanView })));
const ResetDatabaseView = lazy(() => import("./components/ResetDatabaseView").then(m => ({ default: m.ResetDatabaseView })));
const SuperadminView = lazy(() => import("./components/SuperadminView").then(m => ({ default: m.SuperadminView })));


import { LoginView } from "./components/LoginView";
import Swal from "./lib/swal";

import { 
  subscribeAuthUser,
  logoutUser,
  setActiveUserId,
  getActiveUserId,
  subscribeCollection, 
  subscribePengaturan, 
  batchSaveDocuments, 
  savePengaturan,
  syncAllLocalDataToFirestore,
  COLLECTIONS 
} from "./lib/firebase";

import { 
  Siswa, 
  Mapel, 
  Jadwal, 
  LogAbsensi, 
  DataNilai, 
  JurnalAgenda, 
  SiswaBimbingan, 
  BimbinganWali, 
  Pengaturan,
  GuruUser
} from "./types";

const DEFAULT_CONFIG: Pengaturan = {
  Nama_Guru: "Nama Guru Mata Pelajaran",
  NIP_Guru: "-",
  Pemerintah: "YAYASAN HADJI KALLA",
  Nama_Sekolah: "Sekolah Islam Athirah",
  Alamat_Sekolah: "Jl. Kajaolalido No. 22, Makassar",
  Nama_Kepsek: "Nama Kepala Sekolah",
  NIP_Kepsek: "-",
  Tempat_Tanda_Tangan: "Makassar",
  Logo_Kiri: "/logo-athirah.png",
  Logo_Kanan: "/logo-athirah.png"
};

// Sub-Menu Categories Definitions for Complete Android Navigation
const AKADEMIK_ITEMS = [
  { id: "jadwal", label: "Jadwal Mengajar", icon: Clock, desc: "Kelola & cetak jadwal pelajaran" },
  { id: "absensi", label: "Input Absensi", icon: ClipboardCheck, desc: "Pencatatan kehadiran harian siswa" },
  { id: "penilaian", label: "Input Penilaian", icon: Star, desc: "Rekap & input nilai formatif/sumatif" },
  { id: "nilai-tambah", label: "Nilai Tambah", icon: Sparkles, desc: "Poin keaktifan, Public Speaking & tugas tambahan" },
  { id: "agenda", label: "Agenda Mengajar", icon: Calendar, desc: "Jurnal kegiatan belajar harian guru" },
  { id: "bimbingan", label: "Bimbingan Guru Wali", icon: HeartHandshake, desc: "Catatan bimbingan & konseling wali kelas" },
];

const AI_TOOLS_ITEMS = [
  { id: "perangkat_ai", label: "Generator Perangkat Ajar AI", icon: FileCheck, desc: "Buat RPP & ATP otomatis dengan AI", badge: "AI Pro" },
  { id: "modulai", label: "Modul Ajar AI", icon: Wand2, desc: "Susun Modul Ajar Deep Learning Kurikulum Merdeka", badge: "Deep Learning" },
  { id: "asistenai", label: "Asisten Guru AI", icon: Bot, desc: "Tanya jawab & konsultasi materi mengajar", badge: "Chatbot" },
  { id: "lkpdai", label: "Generator LKPD AI", icon: Sparkles, desc: "Buat Lembar Kerja Peserta Didik interaktif", badge: "LKPD" },
];

const LAPORAN_ITEMS = [
  { id: "raport", label: "Cetak Rapor Merdeka", icon: Award, desc: "Cetak Rapor Nilai & Capaian Belajar Siswa" },
  { id: "laporan", label: "Pusat Laporan", icon: Printer, desc: "Cetak Rekap Absensi, Leger & Jurnal PDF" },
  { id: "pengaturan", label: "Pengaturan Profil & Kop", icon: Settings, desc: "Atur data guru, sekolah & kop dokumen" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeCategorySheet, setActiveCategorySheet] = useState<"akademik" | "ai" | "laporan" | null>(null);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("edadmin_theme");
    return saved ? saved === "dark" : true; // Default to Futuristic Cyber Dark Mode
  });
  const [isConnected, setIsConnected] = useState(false);
  const [isWelcomeGuideOpen, setIsWelcomeGuideOpen] = useState<boolean>(() => {
    return localStorage.getItem("guru_welcome_guide_seen") !== "true";
  });
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [globalDetailSiswaId, setGlobalDetailSiswaId] = useState<string | null>(null);

  // Global Ctrl+K / Cmd+K shortcut for instant Command Palette toggle (zero animation per design-eng)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  // Sync dark class on documentElement and body for Tailwind CSS theme switching
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add("dark");
      document.body.classList.add("dark");
      localStorage.setItem("edadmin_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      document.body.classList.remove("dark");
      localStorage.setItem("edadmin_theme", "light");
    }
  }, [isDarkMode]);

  // Authentication & Active Teacher State
  const [currentUser, setCurrentUser] = useState<GuruUser | null>(null);
  const [inspectedTeacher, setInspectedTeacher] = useState<GuruUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);

  // Firestore Data Collections
  const [siswaList, setSiswaList] = useState<Siswa[]>([]);
  const [mapelList, setMapelList] = useState<Mapel[]>([]);
  const [jadwalList, setJadwalList] = useState<Jadwal[]>([]);
  const [absensiList, setAbsensiList] = useState<LogAbsensi[]>([]);
  const [nilaiList, setNilaiList] = useState<DataNilai[]>([]);
  const [agendaList, setAgendaList] = useState<JurnalAgenda[]>([]);
  const [siswaBimbinganList, setSiswaBimbinganList] = useState<SiswaBimbingan[]>([]);
  const [bimbinganList, setBimbinganList] = useState<BimbinganWali[]>([]);
  const [config, setConfig] = useState<Pengaturan>(DEFAULT_CONFIG);

  // Initial Auth Session Listener
  useEffect(() => {
    const unsubscribeAuth = subscribeAuthUser((user) => {
      setCurrentUser(user);
      if (user) {
        setActiveUserId(user.uid);
      } else {
        setActiveUserId(null);
      }
      setAuthLoading(false);
    });

    return () => {
      unsubscribeAuth();
    };
  }, []);

  // Subscribe to Firebase real-time collections scoped to active teacher (or inspected teacher for superadmin)
  useEffect(() => {
    const activeTarget = inspectedTeacher || currentUser;
    if (!activeTarget) {
      setSiswaList([]);
      setMapelList([]);
      setJadwalList([]);
      setAbsensiList([]);
      setNilaiList([]);
      setAgendaList([]);
      setSiswaBimbinganList([]);
      setBimbinganList([]);
      setIsConnected(false);
      return;
    }

    setActiveUserId(activeTarget.uid);
    let unsubs: Array<() => void> = [];

    unsubs.push(subscribeCollection<Siswa>(COLLECTIONS.SISWA, (data) => {
      setSiswaList(data);
      setIsConnected(true);
    }));

    unsubs.push(subscribeCollection<Mapel>(COLLECTIONS.MAPEL, (data) => {
      setMapelList(data);
    }));

    unsubs.push(subscribeCollection<Jadwal>(COLLECTIONS.JADWAL, (data) => {
      setJadwalList(data);
    }));

    unsubs.push(subscribeCollection<LogAbsensi>(COLLECTIONS.LOG_ABSENSI, (data) => {
      setAbsensiList(data);
    }));

    unsubs.push(subscribeCollection<DataNilai>(COLLECTIONS.DATA_NILAI, (data) => {
      setNilaiList(data);
    }));

    unsubs.push(subscribeCollection<JurnalAgenda>(COLLECTIONS.JURNAL_AGENDA, (data) => {
      setAgendaList(data);
    }));

    unsubs.push(subscribeCollection<SiswaBimbingan>(COLLECTIONS.SISWA_BIMBINGAN, (data) => {
      setSiswaBimbinganList(data);
    }));

    unsubs.push(subscribeCollection<BimbinganWali>(COLLECTIONS.BIMBINGAN_WALI, (data) => {
      setBimbinganList(data);
    }));

    unsubs.push(subscribePengaturan((cfg) => {
      if (cfg && Object.keys(cfg).length > 0) {
        setConfig((prev) => ({ ...prev, ...cfg }));
      } else {
        // Fallback or seed with registered teacher info
        setConfig((prev) => ({
          ...prev,
          Nama_Guru: currentUser.displayName || prev.Nama_Guru,
          NIP_Guru: currentUser.nip || prev.NIP_Guru,
          Nama_Sekolah: currentUser.sekolah || prev.Nama_Sekolah,
        }));
      }
    }));

    // Auto-sync any existing local storage data for this teacher
    syncAllLocalDataToFirestore().catch((err) => {
      console.warn("Background auto-sync notice:", err);
    });

    return () => {
      unsubs.forEach((unsub) => unsub());
    };
  }, [currentUser?.uid, inspectedTeacher?.uid]);

  // Seed sample initial data if database is empty on first boot for this teacher
  useEffect(() => {
    if (!currentUser || !isConnected) return;

    const seedInitialData = async () => {
      // Do not re-seed sample data if database was explicitly cleared/wiped by user
      if (
        localStorage.getItem(`edadmin_database_cleared_${currentUser.uid}`) === "true" ||
        config?.isDatabaseCleared === true
      ) {
        return;
      }

      // Seed Siswa if empty
      if (siswaList.length === 0 && isConnected) {
        const sampleSiswa: Siswa[] = [
          { id: "1001", nisn: "0012345678", nama: "Ahmad Fulan", kelas: "VII A" },
          { id: "1002", nisn: "0012345679", nama: "Siti Aminah", kelas: "VII A" },
          { id: "1003", nisn: "0012345680", nama: "Budi Pratama", kelas: "VII B" },
          { id: "1004", nisn: "0012345681", nama: "Rizky Febrian", kelas: "VII B" }
        ];
        await batchSaveDocuments(COLLECTIONS.SISWA, sampleSiswa);
      }

      // Seed Mapel if empty
      if (mapelList.length === 0 && isConnected) {
        const sampleMapel: Mapel[] = [
          { id: "m1", namaMapel: currentUser.mapelUtama || "Informatika", semester: "Ganjil", tahunAjaran: "2026/2027" },
          { id: "m2", namaMapel: "Matematika", semester: "Ganjil", tahunAjaran: "2026/2027" },
          { id: "m3", namaMapel: "Bahasa Indonesia", semester: "Ganjil", tahunAjaran: "2026/2027" },
          { id: "m4", namaMapel: "IPA Terpadu", semester: "Ganjil", tahunAjaran: "2026/2027" }
        ];
        await batchSaveDocuments(COLLECTIONS.MAPEL, sampleMapel);
      }

      // Seed Jadwal if empty
      if (jadwalList.length === 0 && isConnected) {
        const sampleJadwal: Jadwal[] = [
          { id: "j1", hari: "Senin", jam: "07:30 - 09:00", kelas: "VII A", mapel: currentUser.mapelUtama || "Informatika" },
          { id: "j2", hari: "Selasa", jam: "09:15 - 10:45", kelas: "VII B", mapel: currentUser.mapelUtama || "Informatika" }
        ];
        await batchSaveDocuments(COLLECTIONS.JADWAL, sampleJadwal);
      }

      // Save initial config if empty
      if (!config.Nama_Guru && isConnected) {
        await savePengaturan({
          ...DEFAULT_CONFIG,
          Nama_Guru: currentUser.displayName || DEFAULT_CONFIG.Nama_Guru,
          NIP_Guru: currentUser.nip || DEFAULT_CONFIG.NIP_Guru,
          Nama_Sekolah: currentUser.sekolah || DEFAULT_CONFIG.Nama_Sekolah,
        });
      }
    };

    seedInitialData();
  }, [currentUser?.uid, isConnected, siswaList.length, mapelList.length, jadwalList.length, config.Nama_Guru, config.isDatabaseCleared]);

  const handleSuccessReset = () => {
    setConfig((prev) => ({ ...prev, isDatabaseCleared: true }));
    setSiswaList([]);
    setMapelList([]);
    setJadwalList([]);
    setAbsensiList([]);
    setNilaiList([]);
    setAgendaList([]);
    setSiswaBimbinganList([]);
    setBimbinganList([]);
  };

  const handleLogout = async () => {
    const result = await Swal.fire({
      title: "Keluar Akun Guru?",
      text: "Sesi kerja Anda saat ini akan ditutup dengan aman.",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Ya, Keluar Akun",
      cancelButtonText: "Batal",
      background: isDarkMode ? "#0f172a" : "#ffffff",
      color: isDarkMode ? "#f8fafc" : "#0f172a",
    });

    if (result.isConfirmed) {
      setInspectedTeacher(null);
      await logoutUser();
      setCurrentUser(null);
      setActiveUserId(null);
      Swal.fire({
        icon: "success",
        title: "Berhasil Keluar",
        text: "Sampai jumpa kembali di EduFutura AI!",
        timer: 1600,
        showConfirmButton: false,
        background: isDarkMode ? "#0f172a" : "#ffffff",
        color: isDarkMode ? "#f8fafc" : "#0f172a",
      });
    }
  };

  // Auth Loading State
  if (authLoading) {
    return (
      <div className={`min-h-screen flex items-center justify-center bg-[#f7f9fa] dark:bg-[#0a0d14] text-[#1f3038] dark:text-[#e9edf3] font-sans ${isDarkMode ? "dark" : ""}`}>
        <div className="flex flex-col items-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#0d7480] dark:bg-teal-600 flex items-center justify-center text-white">
            <GraduationCap className="w-6 h-6" />
          </div>
          <div className="text-center">
            <h2 className="text-lg font-display font-bold tracking-tight">
              EduFutura AI
            </h2>
            <p className="text-xs text-[#51636c] dark:text-slate-400 mt-1">Memeriksa sesi guru...</p>
          </div>
        </div>
      </div>
    );
  }

  // Unauthenticated: Render Teacher Login & Registration Portal
  if (!currentUser) {
    return (
      <LoginView
        onLoginSuccess={(user) => {
          setCurrentUser(user);
          setActiveUserId(user.uid);
        }}
        isDarkMode={isDarkMode}
        onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
      />
    );
  }

  return (
    <div className={`min-h-screen flex bg-[#f7f9fa] dark:bg-[#0a0d14] text-[#1f3038] dark:text-[#e9edf3] font-sans transition-colors relative overflow-x-clip ${isDarkMode ? "dark" : ""}`}>
      <a href="#main-content" className="skip-link">
        Lewati ke konten utama
      </a>

      {/* Navigation Sidebar */}
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative z-10">
        <Header
          activeTab={activeTab}
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          isDarkMode={isDarkMode}
          onSetDarkMode={(isDark) => setIsDarkMode(isDark)}
          onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
          isConnected={isConnected}
          config={config}
          currentUser={currentUser}
          onLogout={handleLogout}
          onOpenSettings={() => setActiveTab("pengaturan")}
          onOpenWelcomeGuide={() => setIsWelcomeGuideOpen(true)}
          onOpenSuperadmin={() => setActiveTab("superadmin")}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        />

        {/* Workspace Inspection Banner for Superadmin */}
        {inspectedTeacher && (
          <div className="bg-amber-50 dark:bg-amber-950/70 border-b border-amber-300 dark:border-amber-700/60 text-amber-950 dark:text-amber-100 px-4 py-2.5 flex items-center justify-between text-xs font-semibold shrink-0 z-20">
            <div className="flex items-center space-x-2 truncate">
              <Eye className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <span className="truncate">
                Mode Inspeksi: <strong>{inspectedTeacher.displayName}</strong> ({inspectedTeacher.sekolah || "Sekolah"})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setInspectedTeacher(null);
                if (currentUser) setActiveUserId(currentUser.uid);
              }}
              className="ml-3 px-3 py-1.5 bg-[#1f3038] hover:bg-slate-800 text-white rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer"
            >
              Kembali ke Workspace Saya &rarr;
            </button>
          </div>
        )}

        {/* Sub-Header Pill Navigation Bar: Akademik (mobile/tablet only — desktop uses persistent Sidebar) */}
        {AKADEMIK_ITEMS.some(item => item.id === activeTab) && (
          <div className="lg:hidden bg-white dark:bg-[#0d121c] border-b border-[#d8e1e6] dark:border-white/10 px-3 sm:px-5 py-2 flex items-center space-x-2 overflow-x-auto custom-scrollbar shrink-0 select-none">
            <button
              type="button"
              onClick={() => setActiveCategorySheet("akademik")}
              className="flex items-center space-x-1.5 pr-3 border-r border-[#d8e1e6] dark:border-white/10 shrink-0 text-[#0d7480] dark:text-teal-400 font-display font-semibold text-xs min-h-[36px] cursor-pointer"
              title="Buka daftar menu Akademik"
            >
              <GraduationCap className="w-4 h-4" />
              <span>Akademik</span>
              <SlidersHorizontal className="w-3 h-3 text-[#51636c] dark:text-slate-400 ml-0.5" />
            </button>
            {AKADEMIK_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? "bg-[#0d7480] dark:bg-teal-600 text-white"
                      : "bg-[#ecf0f2] dark:bg-white/5 text-[#1f3038] dark:text-slate-300 hover:bg-[#dfe6ea] dark:hover:bg-white/10"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Sub-Header Pill Navigation Bar: AI Tools (mobile/tablet only) */}
        {AI_TOOLS_ITEMS.some(item => item.id === activeTab) && (
          <div className="lg:hidden bg-white dark:bg-[#0d121c] border-b border-[#d8e1e6] dark:border-white/10 px-3 sm:px-5 py-2 flex items-center space-x-2 overflow-x-auto custom-scrollbar shrink-0 select-none">
            <button
              type="button"
              onClick={() => setActiveCategorySheet("ai")}
              className="flex items-center space-x-1.5 pr-3 border-r border-[#d8e1e6] dark:border-white/10 shrink-0 text-[#0d7480] dark:text-teal-400 font-display font-semibold text-xs min-h-[36px] cursor-pointer"
              title="Buka daftar menu Perangkat & Modul AI"
            >
              <Sparkles className="w-4 h-4" />
              <span>Perangkat AI</span>
              <SlidersHorizontal className="w-3 h-3 text-[#51636c] dark:text-slate-400 ml-0.5" />
            </button>
            {AI_TOOLS_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? "bg-[#0d7480] dark:bg-teal-600 text-white"
                      : "bg-[#ecf0f2] dark:bg-white/5 text-[#1f3038] dark:text-slate-300 hover:bg-[#dfe6ea] dark:hover:bg-white/10"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Sub-Header Pill Navigation Bar: Laporan (mobile/tablet only) */}
        {LAPORAN_ITEMS.some(item => item.id === activeTab) && (
          <div className="lg:hidden bg-white dark:bg-[#0d121c] border-b border-[#d8e1e6] dark:border-white/10 px-3 sm:px-5 py-2 flex items-center space-x-2 overflow-x-auto custom-scrollbar shrink-0 select-none">
            <button
              type="button"
              onClick={() => setActiveCategorySheet("laporan")}
              className="flex items-center space-x-1.5 pr-3 border-r border-[#d8e1e6] dark:border-white/10 shrink-0 text-[#0d7480] dark:text-teal-400 font-display font-semibold text-xs min-h-[36px] cursor-pointer"
              title="Buka daftar menu Laporan"
            >
              <Printer className="w-4 h-4" />
              <span>Laporan</span>
              <SlidersHorizontal className="w-3 h-3 text-[#51636c] dark:text-slate-400 ml-0.5" />
            </button>
            {LAPORAN_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center space-x-1.5 px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? "bg-[#0d7480] dark:bg-teal-600 text-white"
                      : "bg-[#ecf0f2] dark:bg-white/5 text-[#1f3038] dark:text-slate-300 hover:bg-[#dfe6ea] dark:hover:bg-white/10"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <main id="main-content" className="flex-1 overflow-y-auto p-3 sm:p-5 lg:p-8 custom-scrollbar pb-24 lg:pb-8">
          <Suspense fallback={<ViewLoadingSkeleton />}>
            {activeTab === "dashboard" && (
              <DashboardView
                siswaList={siswaList}
                mapelList={mapelList}
                absensiList={absensiList}
                nilaiList={nilaiList}
                jadwalList={jadwalList}
                onNavigate={(tab) => setActiveTab(tab)}
                onOpenWelcomeGuide={() => setIsWelcomeGuideOpen(true)}
              />
            )}

            {activeTab === "siswa" && <KelolaSiswaView siswaList={siswaList} />}

            {activeTab === "kartu" && <CetakKartuQRView siswaList={siswaList} config={config} />}

            {activeTab === "mapel" && <KelolaMapelView mapelList={mapelList} />}

            {activeTab === "jadwal" && (
              <JadwalMengajarView
                jadwalList={jadwalList}
                mapelList={mapelList}
                siswaList={siswaList}
                onNavigateToPerangkat={() => setActiveTab("perangkat_ai")}
              />
            )}

            {activeTab === "absensi" && (
              <InputAbsensiView
                siswaList={siswaList}
                mapelList={mapelList}
                absensiList={absensiList}
                config={config}
              />
            )}

            {activeTab === "penilaian" && (
              <InputPenilaianView
                siswaList={siswaList}
                mapelList={mapelList}
                nilaiList={nilaiList}
                config={config}
                initialSubTab="master"
              />
            )}

            {activeTab === "nilai-tambah" && (
              <InputPenilaianView
                siswaList={siswaList}
                mapelList={mapelList}
                nilaiList={nilaiList}
                config={config}
                initialSubTab="nilai_tambah"
              />
            )}

            {activeTab === "raport" && (
              <CetakRaportView
                siswaList={siswaList}
                mapelList={mapelList}
                absensiList={absensiList}
                nilaiList={nilaiList}
                config={config}
              />
            )}

            {activeTab === "agenda" && (
              <AgendaMengajarView
                agendaList={agendaList}
                mapelList={mapelList}
                siswaList={siswaList}
                config={config}
              />
            )}

            {activeTab === "bimbingan" && (
              <BimbinganWaliView
                bimbinganList={bimbinganList}
                siswaBimbinganList={siswaBimbinganList}
                siswaList={siswaList}
                config={config}
              />
            )}

            {activeTab === "perangkat_ai" && (
              <GeneratorPerangkatAjarAIView 
                config={config}
                siswaList={siswaList}
                mapelList={mapelList}
                jadwalList={jadwalList}
                onNavigateToModulAjar={() => setActiveTab("modulai")}
                onNavigateToJadwal={() => setActiveTab("jadwal")}
              />
            )}

            {activeTab === "modulai" && (
              <ModulAjarAIView
                config={config}
                siswaList={siswaList}
                mapelList={mapelList}
                jadwalList={jadwalList}
                onNavigateToLkpd={() => setActiveTab("lkpdai")}
                onNavigateToPerangkat={() => setActiveTab("perangkat_ai")}
              />
            )}

            {activeTab === "asistenai" && <AsistenGuruAIView config={config} />}

            {activeTab === "lkpdai" && (
              <GeneratorLkpdAIView
                config={config}
                siswaList={siswaList}
                mapelList={mapelList}
                jadwalList={jadwalList}
                onNavigateToModulAjar={() => setActiveTab("modulai")}
                onNavigateToPerangkat={() => setActiveTab("perangkat_ai")}
              />
            )}

            {activeTab === "laporan" && (
              <PusatLaporanView
                siswaList={siswaList}
                mapelList={mapelList}
                absensiList={absensiList}
                nilaiList={nilaiList}
                agendaList={agendaList}
                bimbinganList={bimbinganList}
                config={config}
                onNavigateToRaport={() => setActiveTab("raport")}
              />
            )}

            {activeTab === "pengaturan" && (
              <PengaturanView
                config={config}
                onNavigateToReset={() => setActiveTab("resetdb")}
                nilaiList={nilaiList}
                siswaList={siswaList}
                mapelList={mapelList}
              />
            )}

            {activeTab === "resetdb" && (
              <ResetDatabaseView onSuccessReset={handleSuccessReset} />
            )}

            {activeTab === "superadmin" && currentUser?.role === "superadmin" && (
              <SuperadminView
                currentUser={currentUser}
                onSwitchWorkspace={(teacher) => {
                  setInspectedTeacher(teacher);
                  if (teacher) {
                    setActiveUserId(teacher.uid);
                  } else if (currentUser) {
                    setActiveUserId(currentUser.uid);
                  }
                }}
                activeInspectedTeacher={inspectedTeacher}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            )}
          </Suspense>
        </main>

        {/* Mobile Bottom Navigation Bar */}
        <nav
          className="lg:hidden fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-[#0d121c]/95 backdrop-blur-md border-t border-[#d8e1e6] dark:border-white/10 z-30 px-2 py-1.5 pb-safe flex items-center justify-around transition-colors select-none"
          aria-label="Navigasi bawah"
        >
          <button
            type="button"
            onClick={() => {
              setActiveCategorySheet(null);
              setActiveTab("dashboard");
            }}
            className={`flex flex-col items-center justify-center flex-1 min-w-[56px] min-h-[44px] py-1 px-2 rounded-lg transition-colors cursor-pointer ${
              activeTab === "dashboard"
                ? "text-[#0d7480] dark:text-teal-400 font-semibold"
                : "text-[#51636c] dark:text-slate-400 hover:text-[#1f3038] dark:hover:text-slate-200"
            }`}
          >
            <PieChart className="w-5 h-5" />
            <span className="text-[11px] mt-0.5 tracking-tight truncate">Dashboard</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveCategorySheet(activeCategorySheet === "akademik" ? null : "akademik");
              if (!AKADEMIK_ITEMS.some(i => i.id === activeTab)) {
                setActiveTab("absensi");
              }
            }}
            className={`flex flex-col items-center justify-center flex-1 min-w-[56px] min-h-[44px] py-1 px-2 rounded-lg transition-colors cursor-pointer ${
              AKADEMIK_ITEMS.some(i => i.id === activeTab)
                ? "text-[#0d7480] dark:text-teal-400 font-semibold"
                : "text-[#51636c] dark:text-slate-400 hover:text-[#1f3038] dark:hover:text-slate-200"
            }`}
          >
            <GraduationCap className="w-5 h-5" />
            <span className="text-[11px] mt-0.5 tracking-tight truncate">Akademik</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveCategorySheet(activeCategorySheet === "ai" ? null : "ai");
              if (!AI_TOOLS_ITEMS.some(i => i.id === activeTab)) {
                setActiveTab("perangkat_ai");
              }
            }}
            className={`flex flex-col items-center justify-center flex-1 min-w-[56px] min-h-[44px] py-1 px-2 rounded-lg transition-colors cursor-pointer ${
              AI_TOOLS_ITEMS.some(i => i.id === activeTab)
                ? "text-[#0d7480] dark:text-teal-400 font-semibold"
                : "text-[#51636c] dark:text-slate-400 hover:text-[#1f3038] dark:hover:text-slate-200"
            }`}
          >
            <Sparkles className="w-5 h-5" />
            <span className="text-[11px] mt-0.5 tracking-tight truncate">Perangkat AI</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveCategorySheet(activeCategorySheet === "laporan" ? null : "laporan");
              if (!LAPORAN_ITEMS.some(i => i.id === activeTab)) {
                setActiveTab("laporan");
              }
            }}
            className={`flex flex-col items-center justify-center flex-1 min-w-[56px] min-h-[44px] py-1 px-2 rounded-lg transition-colors cursor-pointer ${
              LAPORAN_ITEMS.some(i => i.id === activeTab)
                ? "text-[#0d7480] dark:text-teal-400 font-semibold"
                : "text-[#51636c] dark:text-slate-400 hover:text-[#1f3038] dark:hover:text-slate-200"
            }`}
          >
            <Printer className="w-5 h-5" />
            <span className="text-[11px] mt-0.5 tracking-tight truncate">Laporan</span>
          </button>
        </nav>

        {/* Android Native Bottom Sheet Chooser Modal */}
        {activeCategorySheet && (
          <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end select-none">
            {/* Dark Backdrop */}
            <div 
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs transition-opacity"
              onClick={() => setActiveCategorySheet(null)}
            />

            {/* Bottom Sheet Modal Container */}
            <div className="relative bg-white dark:bg-[#131824] rounded-t-3xl border-t border-[#d8e1e6] dark:border-slate-800 p-5 shadow-2xl z-10 max-h-[80vh] overflow-y-auto custom-scrollbar sheet-enter pb-20">
              {/* Top Drag Handle Bar */}
              <div className="w-12 h-1.5 bg-[#d8e1e6] dark:bg-slate-700 rounded-full mx-auto mb-4" />

              {/* Sheet Header Title */}
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#d8e1e6] dark:border-slate-800">
                <div className="flex items-center space-x-2.5">
                  <div className="w-9 h-9 bg-teal-50 dark:bg-teal-950/50 text-[#0d7480] dark:text-teal-400 rounded-xl flex items-center justify-center shrink-0">
                    {activeCategorySheet === "akademik" && <GraduationCap className="w-5 h-5" />}
                    {activeCategorySheet === "ai" && <Sparkles className="w-5 h-5" />}
                    {activeCategorySheet === "laporan" && <Printer className="w-5 h-5" />}
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-base text-[#1f3038] dark:text-white">
                      {activeCategorySheet === "akademik" && "Menu Akademik"}
                      {activeCategorySheet === "ai" && "Perangkat & Modul AI"}
                      {activeCategorySheet === "laporan" && "Laporan & Sistem"}
                    </h3>
                    <p className="text-xs text-[#51636c] dark:text-slate-400">
                      {activeCategorySheet === "akademik" && "Semua modul administrasi akademik guru"}
                      {activeCategorySheet === "ai" && "Penyusunan perangkat ajar, modul, LKPD, dan soal"}
                      {activeCategorySheet === "laporan" && "Rekapitulasi cetak PDF & pengaturan"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveCategorySheet(null)}
                  aria-label="Tutup menu"
                  className="p-2 rounded-xl text-[#51636c] hover:text-[#1f3038] dark:text-slate-400 dark:hover:text-white bg-[#ecf0f2] dark:bg-slate-800 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Item List Options */}
              <div className="space-y-2">
                {activeCategorySheet === "akademik" && AKADEMIK_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setActiveCategorySheet(null);
                      }}
                      className={`w-full flex items-center justify-between p-3.5 min-h-[56px] rounded-xl border text-left transition-colors cursor-pointer ${
                        isActive
                          ? "bg-teal-50/80 dark:bg-teal-950/40 border-[#0d7480]/40 dark:border-teal-700 text-[#0d7480] dark:text-teal-200 font-semibold"
                          : "bg-[#f7f9fa] dark:bg-slate-800/50 border-[#d8e1e6] dark:border-slate-800 hover:bg-[#ecf0f2] dark:hover:bg-slate-800 text-[#1f3038] dark:text-slate-200"
                      }`}
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                          isActive ? "bg-[#0d7480] text-white" : "bg-white dark:bg-slate-800 text-[#0d7480] dark:text-teal-400 border border-[#d8e1e6] dark:border-slate-700"
                        }`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-xs sm:text-sm truncate">{item.label}</div>
                          <div className="text-[11px] text-[#51636c] dark:text-slate-400 truncate">{item.desc}</div>
                        </div>
                      </div>
                      <ChevronRight className={`w-5 h-5 shrink-0 ${isActive ? "text-[#0d7480] dark:text-teal-400" : "text-slate-400"}`} />
                    </button>
                  );
                })}

                {activeCategorySheet === "ai" && AI_TOOLS_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setActiveCategorySheet(null);
                      }}
                      className={`w-full flex items-center justify-between p-3.5 min-h-[56px] rounded-xl border text-left transition-colors cursor-pointer ${
                        isActive
                          ? "bg-teal-50/80 dark:bg-teal-950/40 border-[#0d7480]/40 dark:border-teal-700 text-[#0d7480] dark:text-teal-200 font-semibold"
                          : "bg-[#f7f9fa] dark:bg-slate-800/50 border-[#d8e1e6] dark:border-slate-800 hover:bg-[#ecf0f2] dark:hover:bg-slate-800 text-[#1f3038] dark:text-slate-200"
                      }`}
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                          isActive ? "bg-[#0d7480] text-white" : "bg-white dark:bg-slate-800 text-[#0d7480] dark:text-teal-400 border border-[#d8e1e6] dark:border-slate-700"
                        }`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <span className="font-bold text-xs sm:text-sm truncate">{item.label}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300 font-semibold border border-teal-200/80 dark:border-teal-800">
                              {item.badge}
                            </span>
                          </div>
                          <div className="text-[11px] text-[#51636c] dark:text-slate-400 truncate">{item.desc}</div>
                        </div>
                      </div>
                      <ChevronRight className={`w-5 h-5 shrink-0 ${isActive ? "text-[#0d7480] dark:text-teal-400" : "text-slate-400"}`} />
                    </button>
                  );
                })}

                {activeCategorySheet === "laporan" && LAPORAN_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setActiveCategorySheet(null);
                      }}
                      className={`w-full flex items-center justify-between p-3.5 min-h-[56px] rounded-xl border text-left transition-colors cursor-pointer ${
                        isActive
                          ? "bg-teal-50/80 dark:bg-teal-950/40 border-[#0d7480]/40 dark:border-teal-700 text-[#0d7480] dark:text-teal-200 font-semibold"
                          : "bg-[#f7f9fa] dark:bg-slate-800/50 border-[#d8e1e6] dark:border-slate-800 hover:bg-[#ecf0f2] dark:hover:bg-slate-800 text-[#1f3038] dark:text-slate-200"
                      }`}
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                          isActive ? "bg-[#0d7480] text-white" : "bg-white dark:bg-slate-800 text-[#0d7480] dark:text-teal-400 border border-[#d8e1e6] dark:border-slate-700"
                        }`}>
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-xs sm:text-sm truncate">{item.label}</div>
                          <div className="text-[11px] text-[#51636c] dark:text-slate-400 truncate">{item.desc}</div>
                        </div>
                      </div>
                      <ChevronRight className={`w-5 h-5 shrink-0 ${isActive ? "text-[#0d7480] dark:text-teal-400" : "text-slate-400"}`} />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Welcome Guide Modal for New Teachers */}
      {isWelcomeGuideOpen && (
        <Suspense fallback={null}>
          <WelcomeGuideModal
            isOpen={isWelcomeGuideOpen}
            onClose={() => setIsWelcomeGuideOpen(false)}
            onNavigate={(tab) => setActiveTab(tab)}
            teacherName={config.Nama_Guru}
          />
        </Suspense>
      )}

      {/* Global Command Palette (Ctrl+K) */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigate={(tab) => setActiveTab(tab)}
        siswaList={siswaList}
        onSelectSiswa={(siswaId) => setGlobalDetailSiswaId(siswaId)}
      />

      {/* Global Student Score Breakdown Modal opened from Command Palette */}
      {Boolean(globalDetailSiswaId) && (
        <Suspense fallback={null}>
          <RincianNilaiSiswaModal
            isOpen={Boolean(globalDetailSiswaId)}
            onClose={() => setGlobalDetailSiswaId(null)}
            siswaId={globalDetailSiswaId}
            siswaList={siswaList}
            mapelList={mapelList}
            nilaiList={nilaiList}
            onNavigateToPenilaian={() => setActiveTab("penilaian")}
            onNavigateToRaport={() => setActiveTab("raport")}
            onSelectSiswaId={(newId) => setGlobalDetailSiswaId(newId)}
          />
        </Suspense>
      )}
    </div>
  );
}
