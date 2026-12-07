import React, { useState, useEffect, useRef } from "react";
import { 
  Wand2, 
  Printer, 
  Download, 
  Sparkles, 
  FileText, 
  Loader2, 
  AlertTriangle, 
  BookOpen, 
  CheckCircle2, 
  Copy, 
  ChevronDown, 
  ChevronUp, 
  Building2, 
  FileCheck, 
  Layers, 
  PenTool,
  Compass,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  SlidersHorizontal
} from "lucide-react";
import { ModulFormState, Pengaturan, Siswa, Mapel, Jadwal } from "../types";
import { notifySimpanSuccess, notifySimpanError, notifyCetakSuccess, notifyUnduhSuccess, notifyUnduhError } from "../lib/swal";
import { 
  getPerangkatSyncData, 
  getDefaultBabList, 
  syncModulStateToPerangkat,
  PerangkatAjarSyncData, 
  PerangkatBabItem 
} from "../utils/perangkatSyncHelper";
import {
  calculateMeetingsFromPattern,
  deriveRosterFromJadwal,
  distributeJpAcrossMeetings,
  inferMenitPerJp,
  MAX_MEETINGS_PER_BAB,
  parseTotalJpFromWaktu,
  recalculateAllocationForMeetings
} from "../utils/rosterHelper";
import { getActiveUserId } from "../lib/firebase";
import { buildCompleteModulAjarHtml } from "../utils/athirahModulBuilder";
import { convertInlineSvgsToPngDataUris, getLkpdProPrintCss } from "../utils/lkpdVisualBuilder";
import { sanitizeHtml } from "../utils/sanitizeHtml";
import { AiProgressStepper } from "./AiProgressStepper";

interface ModulAjarAIViewProps {
  config: Pengaturan;
  siswaList?: Siswa[];
  mapelList?: Mapel[];
  jadwalList?: Jadwal[];
  onNavigateToLkpd?: () => void;
  onNavigateToPerangkat?: () => void;
}

export const ModulAjarAIView: React.FC<ModulAjarAIViewProps> = ({ config, siswaList = [], mapelList = [], jadwalList = [], onNavigateToLkpd, onNavigateToPerangkat }) => {
  const availableClasses = Array.from(new Set(siswaList.map((s) => s.kelas).filter(Boolean))).sort();
  const availableMapels = Array.from(new Set(mapelList.map((m) => m.namaMapel || (m as any).nama).filter(Boolean))).sort();

  const [form, setForm] = useState<ModulFormState>({
    namaGuru: config.Nama_Guru || "",
    nipGuru: config.NIP_Guru || "",
    pemerintah: config.Pemerintah || "YAYASAN PENDIDIKAN ISLAM ATHIRAH",
    namaSekolah: config.Nama_Sekolah || "Sekolah Islam Athirah",
    alamatSekolah: config.Alamat_Sekolah || "",
    namaKepsek: config.Nama_Kepsek || "",
    nipKepsek: config.NIP_Kepsek || "",
    tempatTtd: config.Tempat_Tanda_Tangan || "Makassar",
    tanggalTtd: new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" }),
    tahunAjaran: "2026/2027",
    semester: "Ganjil",
    jenjang: "SMP",
    fase: "Fase D (Kelas 7-9)",
    kelas: availableClasses[0] || "VII",
    waktu: "4 JP (2 Pertemuan × 2 JP @ 40 Menit)",
    mataPelajaran: availableMapels[0] || "Informatika",
    topik: "Bab 1: Berpikir Komputasional dan Algoritma Dasar",
    jumlahPertemuan: "2",
    jpPerPertemuan: 2,
    polaJpPerPertemuan: undefined,
    hariPertemuanList: undefined,
    rosterRingkasan: undefined,
    model: "Problem Based Learning (PBL)",
    tujuan: "",
    karakteristik: "Heterogen, aktif, siap belajar mandiri dan kolaboratif.",
    formatOutput: "sekolah_format1_iso",
    templateCategory: "sekolah",
    docNumberIso: "015/F/KUR/00/IX/2025",
    programKhas: "Public Speaking",
    kepemimpinan: "Kalla Core Values & Kepemimpinan Athirah: Ikhlas, Cepat, Cerdas, Keras",
    spiritualisasi: "",
    sertakanKop: true,
    sertakanTtd: true,
    sertakanLkpd: true,
    sertakanLampiran017: true,
  });

  // State sinkronisasi Perangkat Ajar AI
  const [syncData, setSyncData] = useState<PerangkatAjarSyncData | null>(null);
  const [daftarBab, setDaftarBab] = useState<PerangkatBabItem[]>([]);
  const [selectedBabId, setSelectedBabId] = useState<string>("bab-1");
  const [isManualBabInput, setIsManualBabInput] = useState<boolean>(false);
  const [isSyncActive, setIsSyncActive] = useState<boolean>(false);

  const activeUid = getActiveUserId();
  const modulCacheKey = `edufutura_cache_modul_v1_${activeUid || (config.Nama_Guru || "default").replace(/\s+/g, "_")}`;
  const isMountedRef = useRef(false);
  const skipAutoSyncCyclesRef = useRef(2);

  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);
  const [isKopAccordionOpen, setIsKopAccordionOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [generatedHtml, setGeneratedHtml] = useState<string>(() => {
    try {
      return localStorage.getItem(modulCacheKey) || "";
    } catch {
      return "";
    }
  });
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [successMsg, setSuccessMsg] = useState<string>("");
  const [copied, setCopied] = useState(false);

  // Simpan hasil Modul Ajar ke cache lokal agar tidak hilang saat berpindah tab
  useEffect(() => {
    try {
      if (generatedHtml) {
        localStorage.setItem(modulCacheKey, generatedHtml);
      }
    } catch {}
  }, [generatedHtml, modulCacheKey]);

  // Sync state if config updates
  useEffect(() => {
    setForm(prev => ({
      ...prev,
      namaGuru: prev.namaGuru || config.Nama_Guru || "",
      nipGuru: prev.nipGuru || config.NIP_Guru || "",
      pemerintah: prev.pemerintah === "PEMERINTAH KABUPATEN / KOTA" && config.Pemerintah ? config.Pemerintah : prev.pemerintah,
      namaSekolah: prev.namaSekolah || config.Nama_Sekolah || "",
      alamatSekolah: prev.alamatSekolah || config.Alamat_Sekolah || "",
      namaKepsek: prev.namaKepsek || config.Nama_Kepsek || "",
      nipKepsek: prev.nipKepsek || config.NIP_Kepsek || "",
      tempatTtd: prev.tempatTtd === "Kerinci" && config.Tempat_Tanda_Tangan ? config.Tempat_Tanda_Tangan : prev.tempatTtd
    }));
  }, [config]);

  // Sync kelas & mataPelajaran when siswaList / mapelList arrive from Firestore
  useEffect(() => {
    setForm(prev => ({
      ...prev,
      kelas: (!prev.kelas || prev.kelas === "VII") && availableClasses.length > 0 ? availableClasses[0] : prev.kelas,
      mataPelajaran: (!prev.mataPelajaran || prev.mataPelajaran === "Informatika") && availableMapels.length > 0 && !isSyncActive ? availableMapels[0] : prev.mataPelajaran,
    }));
  }, [availableClasses.join(","), availableMapels.join(","), isSyncActive]);

  const applySyncData = (data: PerangkatAjarSyncData | null, preferSavedSelection = true) => {
    skipAutoSyncCyclesRef.current = 2;
    if (!data || !data.daftarBab || data.daftarBab.length === 0) {
      const defBabs = getDefaultBabList(form.mataPelajaran, form.fase);
      setDaftarBab(defBabs);
      setIsSyncActive(false);
      return;
    }

    setSyncData(data);
    setIsSyncActive(true);
    setDaftarBab(data.daftarBab);

    const hasSavedBabMatch = Boolean(
      data.selectedBabId && data.daftarBab.some((b) => b.id === data.selectedBabId)
    );
    const resolvedBabId =
      preferSavedSelection && hasSavedBabMatch
        ? (data.selectedBabId as string)
        : data.daftarBab.some((b) => b.id === selectedBabId)
        ? selectedBabId
        : data.daftarBab[0].id;

    const activeBab = data.daftarBab.find((b) => b.id === resolvedBabId) || data.daftarBab[0];
    const useManual = Boolean(data.isManualBab && data.activeTopik);
    const useActiveRefinements =
      !useManual && Boolean(data.selectedBabId && activeBab && data.selectedBabId === activeBab.id);

    setIsManualBabInput(useManual);
    setSelectedBabId(useManual ? "custom" : resolvedBabId);

    // Otomatis sinkronkan identitas & parameter modul dari rantai data Perangkat Ajar / LKPD
    setForm(prev => {
      const nextMapel = data.mataPelajaran || prev.mataPelajaran;
      const nextKelas = data.kelas || prev.kelas;
      const derivedJadwalRoster = deriveRosterFromJadwal(jadwalList, nextMapel, nextKelas || data.fase || prev.fase);
      const resolvedJumlahPertemuan =
        useManual && data.activeJumlahPertemuan
          ? data.activeJumlahPertemuan
          : useActiveRefinements && data.activeJumlahPertemuan
          ? data.activeJumlahPertemuan
          : activeBab?.jumlahPertemuan || prev.jumlahPertemuan;
      const resolvedMeetingCount = Math.max(1, parseInt(String(resolvedJumlahPertemuan || "2"), 10) || 2);
      const rawCandidatePola =
        useManual
          ? data.polaJpPerPertemuan
          : useActiveRefinements && data.activeWaktu
          ? data.polaJpPerPertemuan
          : activeBab?.polaJpPerPertemuan;
      const nextPola =
        Array.isArray(rawCandidatePola) && rawCandidatePola.length === resolvedMeetingCount
          ? rawCandidatePola
          : undefined;
      const rawCandidateHari =
        useManual
          ? data.hariPertemuanList
          : useActiveRefinements && data.activeWaktu
          ? data.hariPertemuanList
          : activeBab?.hariPertemuanList;
      const nextHari =
        Array.isArray(rawCandidateHari) && rawCandidateHari.length === resolvedMeetingCount
          ? rawCandidateHari
          : undefined;
      const nextRosterRingkasan =
        data.rosterRingkasan ||
        (derivedJadwalRoster.isActive ? derivedJadwalRoster.ringkasanSingkat : undefined);

      return {
        ...prev,
        mataPelajaran: nextMapel,
        jenjang: data.jenjang || prev.jenjang,
        fase: data.fase || prev.fase,
        kelas: nextKelas,
        tahunAjaran: data.tahunAjaran || prev.tahunAjaran,
        namaSekolah: data.namaSekolah || prev.namaSekolah,
        alamatSekolah: data.alamatSekolah || prev.alamatSekolah,
        pemerintah: data.pemerintah || prev.pemerintah,
        namaGuru: data.namaGuru || prev.namaGuru,
        nipGuru: data.nipGuru || prev.nipGuru,
        namaKepsek: data.namaKepsek || prev.namaKepsek,
        nipKepsek: data.nipKepsek || prev.nipKepsek,
        tempatTtd: data.tempatTtd || prev.tempatTtd,
        semester:
          useManual && data.activeSemester
            ? data.activeSemester
            : useActiveRefinements && data.activeSemester
            ? data.activeSemester
            : activeBab?.semester === "2" || activeBab?.semester === "Genap"
            ? "Genap"
            : "Ganjil",
        topik:
          useManual && data.activeTopik
            ? data.activeTopik
            : useActiveRefinements && data.activeTopik
            ? data.activeTopik
            : activeBab?.judulBab || prev.topik,
        tujuan:
          useManual && data.activeTujuan
            ? data.activeTujuan
            : useActiveRefinements && data.activeTujuan
            ? data.activeTujuan
            : activeBab?.tujuanPembelajaran || prev.tujuan,
        waktu:
          useManual && data.activeWaktu
            ? data.activeWaktu
            : useActiveRefinements && data.activeWaktu
            ? data.activeWaktu
            : activeBab?.alokasiWaktu || prev.waktu,
        jumlahPertemuan:
          useManual && data.activeJumlahPertemuan
            ? data.activeJumlahPertemuan
            : useActiveRefinements && data.activeJumlahPertemuan
            ? data.activeJumlahPertemuan
            : activeBab?.jumlahPertemuan || prev.jumlahPertemuan,
        jpPerPertemuan:
          useManual && data.activeJpPerPertemuan
            ? data.activeJpPerPertemuan
            : useActiveRefinements && data.activeJpPerPertemuan
            ? data.activeJpPerPertemuan
            : activeBab?.jpPerPertemuan || prev.jpPerPertemuan,
        polaJpPerPertemuan: nextPola,
        hariPertemuanList: nextHari,
        rosterRingkasan: nextRosterRingkasan,
        model: data.model || prev.model,
        programKhas: data.programKhas || prev.programKhas,
        formatOutput: data.formatOutput || prev.formatOutput,
        templateCategory: data.templateCategory || prev.templateCategory,
        docNumberIso: data.docNumberIso || prev.docNumberIso
      };
    });
  };

  // Muat data sinkron awal dan dengarkan perubahan real-time dari Generator Perangkat Ajar / LKPD
  useEffect(() => {
    const data = getPerangkatSyncData();
    applySyncData(data, true);
    isMountedRef.current = true;

    const handleSyncEvent = (e: any) => {
      const freshData = e?.detail || getPerangkatSyncData();
      if (freshData?.__source === "modul_ajar") return;
      applySyncData(freshData, true);
    };

    window.addEventListener("edufutura_perangkat_sync_updated", handleSyncEvent);
    return () => window.removeEventListener("edufutura_perangkat_sync_updated", handleSyncEvent);
  }, []);

  // Otomatis teruskan perubahan parameter Modul Ajar ke rantai data agar tetap sinkron jika guru pindah lewat Sidebar
  useEffect(() => {
    if (!isMountedRef.current) return;
    if (skipAutoSyncCyclesRef.current > 0) {
      skipAutoSyncCyclesRef.current -= 1;
      return;
    }
    if (daftarBab.length === 0 && !form.topik) return;
    const synced = syncModulStateToPerangkat(form, daftarBab, selectedBabId, isManualBabInput, "modul_ajar");
    if (!isManualBabInput && synced?.daftarBab?.length > 0) {
      setDaftarBab((prev) => {
        const prevBab = prev.find((b) => b.id === selectedBabId);
        const nextBab = synced.daftarBab.find((b) => b.id === selectedBabId);
        if (
          prevBab &&
          nextBab &&
          prevBab.alokasiWaktu === nextBab.alokasiWaktu &&
          prevBab.jumlahPertemuan === nextBab.jumlahPertemuan &&
          prevBab.judulBab === nextBab.judulBab &&
          prevBab.tujuanPembelajaran === nextBab.tujuanPembelajaran &&
          (prevBab.polaJpPerPertemuan || []).join(",") === (nextBab.polaJpPerPertemuan || []).join(",")
        ) {
          return prev;
        }
        return synced.daftarBab;
      });
    }
  }, [
    form.mataPelajaran,
    form.kelas,
    form.fase,
    form.jenjang,
    form.semester,
    form.tahunAjaran,
    form.topik,
    form.tujuan,
    form.waktu,
    form.jumlahPertemuan,
    form.jpPerPertemuan,
    form.polaJpPerPertemuan?.join(","),
    form.model,
    form.programKhas,
    form.formatOutput,
    form.templateCategory,
    form.docNumberIso,
    form.namaGuru,
    form.namaSekolah,
    selectedBabId,
    isManualBabInput
  ]);

  // Handler saat guru memilih bab dari dropdown hasil perangkat ajar
  const handleBabSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const bId = e.target.value;
    setSelectedBabId(bId);

    if (bId === "custom") {
      setIsManualBabInput(true);
      syncModulStateToPerangkat(form, daftarBab, "custom", true, "modul_ajar");
      return;
    }

    const bab = daftarBab.find(b => b.id === bId);
    if (bab) {
      setIsManualBabInput(false);
      const derivedJadwalRoster = deriveRosterFromJadwal(jadwalList, form.mataPelajaran, form.kelas || form.fase);
      const babMeetings = Math.max(1, parseInt(String(bab.jumlahPertemuan || form.jumlahPertemuan || "2"), 10) || 2);
      const babPolaValid =
        Array.isArray(bab.polaJpPerPertemuan) && bab.polaJpPerPertemuan.length === babMeetings
          ? bab.polaJpPerPertemuan
          : undefined;
      const babHariValid =
        Array.isArray(bab.hariPertemuanList) && bab.hariPertemuanList.length === babMeetings
          ? bab.hariPertemuanList
          : undefined;

      const nextForm: ModulFormState = {
        ...form,
        semester: bab.semester === "2" || bab.semester === "Genap" ? "Genap" : "Ganjil",
        topik: bab.judulBab,
        tujuan: bab.tujuanPembelajaran,
        waktu: bab.alokasiWaktu || form.waktu,
        jumlahPertemuan: bab.jumlahPertemuan || form.jumlahPertemuan,
        jpPerPertemuan: bab.jpPerPertemuan || form.jpPerPertemuan,
        polaJpPerPertemuan: babPolaValid,
        hariPertemuanList: babHariValid,
        rosterRingkasan: syncData?.rosterRingkasan || (derivedJadwalRoster.isActive ? derivedJadwalRoster.ringkasanSingkat : undefined)
      };
      setForm(nextForm);
      syncModulStateToPerangkat(nextForm, daftarBab, bId, false, "modul_ajar");
      notifySimpanSuccess(`Bab dan Tujuan Pembelajaran "${bab.judulBab}" berhasil diterapkan!`);
    }
  };

  // Simpan posisi modul aktif lalu arahkan ke Generator LKPD AI
  const handleNavigateToLkpd = () => {
    syncModulStateToPerangkat(form, daftarBab, selectedBabId, isManualBabInput, "modul_ajar");
    if (onNavigateToLkpd) {
      onNavigateToLkpd();
    }
  };

  // Muat ulang data sinkron secara manual
  const handleManualSyncReload = () => {
    const data = getPerangkatSyncData();
    if (data) {
      applySyncData(data, true);
      notifySimpanSuccess("Data berhasil disinkronkan ulang dengan Generator Perangkat Ajar!");
    } else {
      const def = getDefaultBabList(form.mataPelajaran, form.fase);
      setDaftarBab(def);
      notifySimpanError("Belum ada data dari Generator Perangkat Ajar. Menampilkan daftar bab standar.");
    }
  };

  const getActiveWeeklyRosterCycle = (mapel: string, kelasOrFase: string) => {
    const derived = deriveRosterFromJadwal(jadwalList, mapel, kelasOrFase);
    if (derived.isActive) {
      return {
        pola: derived.polaJpPerPertemuan,
        hari: derived.hariPertemuanList
      };
    }
    if (Array.isArray(syncData?.weeklyPolaRoster) && syncData.weeklyPolaRoster.length > 0) {
      return {
        pola: syncData.weeklyPolaRoster,
        hari: syncData.weeklyHariRoster
      };
    }
    if (syncData?.rosterRingkasan && Array.isArray(syncData.polaJpPerPertemuan) && syncData.polaJpPerPertemuan.length > 0) {
      const cycleLen =
        syncData.pertemuanPerMinggu && syncData.pertemuanPerMinggu > 0
          ? Math.min(syncData.pertemuanPerMinggu, syncData.polaJpPerPertemuan.length)
          : syncData.polaJpPerPertemuan.length;
      return {
        pola: syncData.polaJpPerPertemuan.slice(0, cycleLen),
        hari: Array.isArray(syncData.hariPertemuanList)
          ? syncData.hariPertemuanList.slice(0, cycleLen)
          : undefined
      };
    }
    return { pola: undefined, hari: undefined };
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { id, value } = e.target;

    if (id === "jumlahPertemuan") {
      const targetN = Math.min(MAX_MEETINGS_PER_BAB, Math.max(1, parseInt(value, 10) || 1));
      setForm((prev) => {
        const { pola, hari } = getActiveWeeklyRosterCycle(prev.mataPelajaran, prev.kelas || prev.fase);
        const menitPerJp = inferMenitPerJp(`${prev.jenjang} ${prev.fase}`);
        const fallbackJp = prev.jpPerPertemuan && prev.jpPerPertemuan > 0 ? prev.jpPerPertemuan : 2;
        const nextAlloc = recalculateAllocationForMeetings(targetN, {
          polaRoster: pola,
          hariRoster: hari,
          fallbackJpPerPertemuan: fallbackJp,
          menitPerJp
        });
        const isNonUniform = nextAlloc.polaBab.some((v) => v !== nextAlloc.polaBab[0]);
        return {
          ...prev,
          jumlahPertemuan: String(nextAlloc.jumlahPertemuan),
          waktu: nextAlloc.alokasiWaktu,
          jpPerPertemuan: nextAlloc.jpPertemuanUtama,
          polaJpPerPertemuan: pola || isNonUniform ? nextAlloc.polaBab : undefined,
          hariPertemuanList: nextAlloc.hariBab.length > 0 ? nextAlloc.hariBab : undefined
        };
      });
      return;
    }

    if (id === "waktu") {
      setForm((prev) => {
        const parsedJp = parseTotalJpFromWaktu(value);
        if (!parsedJp) {
          return { ...prev, waktu: value };
        }
        const { pola, hari } = getActiveWeeklyRosterCycle(prev.mataPelajaran, prev.kelas || prev.fase);
        const menitPerJp = inferMenitPerJp(`${prev.jenjang} ${prev.fase}`);
        const fallbackJp = prev.jpPerPertemuan && prev.jpPerPertemuan > 0 ? prev.jpPerPertemuan : 2;
        const nextAlloc = calculateMeetingsFromPattern(parsedJp, pola, hari, menitPerJp, fallbackJp);
        const isNonUniform = nextAlloc.polaBab.some((v) => v !== nextAlloc.polaBab[0]);
        return {
          ...prev,
          waktu: value,
          jumlahPertemuan: String(nextAlloc.jumlahPertemuan),
          jpPerPertemuan: nextAlloc.jpPertemuanUtama,
          polaJpPerPertemuan: pola || isNonUniform ? nextAlloc.polaBab : undefined,
          hariPertemuanList: nextAlloc.hariBab.length > 0 ? nextAlloc.hariBab : undefined
        };
      });
      return;
    }

    setForm((prev) => ({ ...prev, [id]: value }));
  };

  // Normalisasi teks Alokasi Waktu Bab saat keluar fokus agar tidak menyisakan teks "(N Pertemuan)" lama yang bertentangan
  const handleWaktuBlur = () => {
    setForm((prev) => {
      const parsedJp = parseTotalJpFromWaktu(prev.waktu);
      if (!parsedJp) return prev;
      const { pola, hari } = getActiveWeeklyRosterCycle(prev.mataPelajaran, prev.kelas || prev.fase);
      const menitPerJp = inferMenitPerJp(`${prev.jenjang} ${prev.fase}`);
      const fallbackJp = prev.jpPerPertemuan && prev.jpPerPertemuan > 0 ? prev.jpPerPertemuan : 2;
      const nextAlloc = calculateMeetingsFromPattern(parsedJp, pola, hari, menitPerJp, fallbackJp);
      const isNonUniform = nextAlloc.polaBab.some((v) => v !== nextAlloc.polaBab[0]);
      return {
        ...prev,
        waktu: nextAlloc.alokasiWaktu,
        jumlahPertemuan: String(nextAlloc.jumlahPertemuan),
        jpPerPertemuan: nextAlloc.jpPertemuanUtama,
        polaJpPerPertemuan: pola || isNonUniform ? nextAlloc.polaBab : undefined,
        hariPertemuanList: nextAlloc.hariBab.length > 0 ? nextAlloc.hariBab : undefined
      };
    });
  };

  const cleanHtmlContent = (rawHtml: string): string => {
    if (!rawHtml) return "";
    return rawHtml
      .replace(/^```html\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .replace(/```[a-zA-Z]*\n?/g, "")
      .replace(/```/g, "")
      .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
      .replace(/\*(.*?)\*/g, "<em>$1</em>")
      .replace(/^#+\s*(.*?)$/gm, "<h3>$1</h3>")
      .replace(/`/g, "")
      .trim();
  };

  const handleGenerate = async () => {
    if (
      !form.namaGuru ||
      !form.namaSekolah ||
      !form.tahunAjaran ||
      !form.jenjang ||
      !form.fase ||
      !form.kelas ||
      !form.mataPelajaran ||
      !form.topik ||
      !form.waktu ||
      !form.model
    ) {
      notifySimpanError("Mohon lengkapi seluruh kolom formulir bertanda bintang (*)");
      return;
    }

    setErrorMsg("");
    setSuccessMsg("");
    syncModulStateToPerangkat(form, daftarBab, selectedBabId, isManualBabInput, "modul_ajar");
    setLoading(true);

    try {
      const res = await fetch("/api/ai/generate-modul", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });

      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("application/json")) {
        throw new Error("Fallback ke penyusun dokumen lokal.");
      }

      const data = await res.json();
      if (data.status === "success" && data.html) {
        const cleaned = cleanHtmlContent(data.html);
        setGeneratedHtml(cleaned);
        notifySimpanSuccess("Modul Ajar & LKPD Setiap Pertemuan berhasil disusun sesuai format pilihan!");
        setActiveStep(3);
      } else {
        throw new Error(data.message || "Fallback ke penyusun dokumen lokal.");
      }
    } catch (_err: any) {
      // Fallback otomatis langsung ke penyusun dokumen presisi 015 & 017 + LKPD Pertemuan
      const localHtml = buildCompleteModulAjarHtml(form);
      setGeneratedHtml(localHtml);
      notifySimpanSuccess("Modul Ajar (Formulir 015 & 017 + LKPD Pertemuan) berhasil disusun!");
      setActiveStep(3);
    } finally {
      setLoading(false);
    }
  };

  // Salin isi dokumen
  const handleCopy = () => {
    if (!generatedHtml) return;
    navigator.clipboard.writeText(generatedHtml).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      notifySimpanSuccess("Format HTML Modul Ajar berhasil disalin!");
    });
  };

  // Export Word .doc
  const handleExportWord = async () => {
    if (!generatedHtml) return;

    try {
      const wordReadyHtml = await convertInlineSvgsToPngDataUris(generatedHtml);
      const header = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
          <meta charset='utf-8'>
          <title>Modul Ajar - ${form.mataPelajaran}</title>
          <!--[if gte mso 9]>
          <xml>
          <w:WordDocument>
          <w:View>Print</w:View>
          <w:Zoom>100</w:Zoom>
          <w:DoNotOptimizeForBrowser/>
          </w:WordDocument>
          </xml>
          <![endif]-->
          <style>
            @page { size: A4 portrait; margin: 1.5cm 1.5cm 1.5cm 1.5cm; }
            body { font-family: 'Times New Roman', Times, serif; font-size: 11pt; line-height: 1.3; color: #000000; }
            h1 { font-size: 14pt; text-align: center; font-weight: bold; margin-bottom: 10pt; text-transform: uppercase; color: #000000; }
            h2 { font-size: 12pt; font-weight: bold; border-bottom: 1.5pt solid #1a3a5c; padding-bottom: 3pt; margin-top: 14pt; margin-bottom: 8pt; color: #1a3a5c; text-transform: uppercase; }
            h3 { font-size: 11pt; font-weight: bold; margin-top: 10pt; margin-bottom: 5pt; color: #000000; }
            h4 { font-size: 10.5pt; font-weight: bold; margin-top: 8pt; margin-bottom: 4pt; }
            p { margin-bottom: 6pt; text-align: justify; color: #000000; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 12pt; page-break-inside: auto; }
            thead { display: table-header-group; }
            tr { page-break-inside: avoid !important; break-inside: avoid !important; }
            th { border: 1pt solid #000000; padding: 5pt 6pt; vertical-align: middle; text-align: center; font-size: 11pt; font-weight: bold; background-color: #9CC2E5; color: #000000; font-family: 'Times New Roman', Times, serif; }
            td { border: 1pt solid #000000; padding: 4pt 6pt; vertical-align: top; text-align: left; font-size: 11pt; color: #000000; background-color: #ffffff; font-family: 'Times New Roman', Times, serif; }
            .iso-kop-table { width: 100% !important; border-collapse: collapse !important; border: 1pt solid #000000 !important; margin-bottom: 10pt !important; font-family: Arial, Helvetica, sans-serif !important; }
            .iso-kop-table td { border: 1pt solid #000000 !important; padding: 2pt 4pt !important; font-family: Arial, Helvetica, sans-serif !important; font-size: 8pt !important; vertical-align: middle !important; background-color: #ffffff !important; color: #000000 !important; }
            .iso-kop-table img.logo-athirah-kop { width: 65px !important; height: auto !important; display: block !important; margin: 0 auto !important; }
            .table-format1-athirah { width: 100% !important; border-collapse: collapse !important; border: 1pt solid #000000 !important; margin-bottom: 12pt !important; font-family: 'Times New Roman', Times, serif !important; font-size: 11pt !important; table-layout: fixed !important; }
            .table-format1-athirah th { border: 1pt solid #000000 !important; padding: 5pt 6pt !important; background-color: #9CC2E5 !important; color: #000000 !important; font-family: 'Times New Roman', Times, serif !important; font-weight: bold !important; text-align: center !important; font-size: 11pt !important; }
            .table-format1-athirah td { border: 1pt solid #000000 !important; padding: 4pt 6pt !important; vertical-align: top !important; font-family: 'Times New Roman', Times, serif !important; font-size: 11pt !important; }
            .table-asesmen-017 { width: 100% !important; border-collapse: collapse !important; border: 1pt solid #000000 !important; margin-bottom: 12pt !important; font-family: 'Times New Roman', Times, serif !important; font-size: 11pt !important; table-layout: fixed !important; }
            .table-asesmen-017 th { border: 1pt solid #000000 !important; padding: 5pt 6pt !important; background-color: #9CC2E5 !important; color: #000000 !important; font-family: 'Times New Roman', Times, serif !important; font-weight: bold !important; text-align: center !important; font-size: 11pt !important; }
            .table-asesmen-017 td { border: 1pt solid #000000 !important; padding: 4pt 6pt !important; vertical-align: top !important; font-family: 'Times New Roman', Times, serif !important; font-size: 11pt !important; }
            ${getLkpdProPrintCss()}
            ul, ol { margin-bottom: 4pt; padding-left: 18pt; }
            li { margin-bottom: 2pt; color: #000000; }
          </style>
        </head>
        <body>
      `;
      const footer = "</body></html>";
      const fullSource = header + wordReadyHtml + footer;

      const blob = new Blob(["\ufeff", fullSource], { type: "application/msword" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const cleanTopic = form.topik ? form.topik.replace(/\s+/g, "_") : "Modul";
      link.href = url;
      link.download = `Modul_Ajar_${form.formatOutput}_${cleanTopic}.doc`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      notifyUnduhSuccess("Modul Ajar (.DOC) berhasil diunduh dan siap diedit di Word!");
    } catch (err: any) {
      notifyUnduhError("Gagal mengunduh file Word.");
    }
  };

  // Print PDF
  const handlePrint = () => {
    if (!generatedHtml) return;

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      notifyCetakSuccess("Gagal membuka jendela cetak browser.");
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Cetak Modul Ajar - ${form.topik}</title>
          <style>
            @page { size: A4 portrait; margin: 1.5cm; }
            body { font-family: 'Times New Roman', Times, serif; font-size: 11pt; line-height: 1.3; color: #000000; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            h1 { font-size: 14pt; text-align: center; font-weight: bold; text-transform: uppercase; margin-bottom: 10px; color: #000000; }
            h2 { font-size: 12pt; font-weight: bold; border-bottom: 1.5px solid #1a3a5c; padding-bottom: 4px; margin-top: 14px; margin-bottom: 8px; color: #1a3a5c; text-transform: uppercase; }
            h3 { font-size: 11pt; font-weight: bold; margin-top: 10px; margin-bottom: 5px; color: #000000; }
            h4 { font-size: 10.5pt; font-weight: bold; margin-top: 8px; margin-bottom: 4px; }
            p { margin-bottom: 6px; text-align: justify; color: #000000; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 14px; page-break-inside: auto; }
            thead { display: table-header-group !important; }
            tr { page-break-inside: avoid !important; break-inside: avoid !important; }
            th { border: 1pt solid #000000; padding: 5pt 6pt; vertical-align: middle; text-align: center; font-size: 11pt; font-weight: bold; background-color: #9CC2E5; color: #000000; font-family: 'Times New Roman', Times, serif; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            td { border: 1pt solid #000000; padding: 4pt 6pt; vertical-align: top; text-align: left; font-size: 11pt; color: #000000; background-color: #ffffff; font-family: 'Times New Roman', Times, serif; }
            .iso-kop-table { width: 100% !important; border-collapse: collapse !important; border: 1pt solid #000000 !important; margin-bottom: 10pt !important; font-family: Arial, Helvetica, sans-serif !important; }
            .iso-kop-table td { border: 1pt solid #000000 !important; padding: 2pt 4pt !important; font-family: Arial, Helvetica, sans-serif !important; font-size: 8pt !important; vertical-align: middle !important; background-color: #ffffff !important; color: #000000 !important; }
            .iso-kop-table img.logo-athirah-kop { display: inline-block !important; width: 68px !important; height: auto !important; margin: 0 auto !important; }
            .table-format1-athirah { width: 100% !important; border-collapse: collapse !important; border: 1pt solid #000000 !important; margin-bottom: 14pt !important; font-family: 'Times New Roman', Times, serif !important; font-size: 11pt !important; table-layout: fixed !important; }
            .table-format1-athirah th { border: 1pt solid #000000 !important; padding: 5pt 6pt !important; background-color: #9CC2E5 !important; color: #000000 !important; font-family: 'Times New Roman', Times, serif !important; font-weight: 700 !important; text-align: center !important; font-size: 11pt !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            .table-format1-athirah td { border: 1pt solid #000000 !important; padding: 4pt 6pt !important; vertical-align: top !important; line-height: 1.3 !important; font-family: 'Times New Roman', Times, serif !important; font-size: 11pt !important; }
            .table-asesmen-017 { width: 100% !important; border-collapse: collapse !important; border: 1pt solid #000000 !important; margin-bottom: 14pt !important; font-family: 'Times New Roman', Times, serif !important; font-size: 11pt !important; table-layout: fixed !important; }
            .table-asesmen-017 th { border: 1pt solid #000000 !important; padding: 5pt 6pt !important; background-color: #9CC2E5 !important; color: #000000 !important; font-family: 'Times New Roman', Times, serif !important; font-weight: 700 !important; text-align: center !important; font-size: 11pt !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            .table-asesmen-017 td { border: 1pt solid #000000 !important; padding: 4pt 6pt !important; vertical-align: top !important; font-family: 'Times New Roman', Times, serif !important; font-size: 11pt !important; }
            ${getLkpdProPrintCss()}
            ul, ol { margin-bottom: 4px; padding-left: 18px; }
            li { margin-bottom: 2px; color: #000000; }
            @media print {
              body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
              table { page-break-inside: auto; }
              tr { page-break-inside: avoid !important; break-inside: avoid !important; }
              thead { display: table-header-group !important; }
              img.logo-athirah-kop { display: inline-block !important; }
            }
          </style>
        </head>
        <body>
          ${generatedHtml}
        </body>
      </html>
    `);

    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
      notifyCetakSuccess("Dokumen siap dicetak!");
    }, 500);
  };

  const getFormatBadgeLabel = (format?: string) => {
    switch (format) {
      case "sekolah_format1_iso":
        return "Template Sekolah: Format 1 Athirah (Standar ISO 015 & 14 Baris Terkunci)";
      case "sekolah_format2_iso":
        return "Template Sekolah: Format 2 Athirah (Standar ISO 015 & 4 Kolom Terkunci)";
      case "standar_merdeka":
        return "Standar Kurikulum Merdeka (Lengkap & Resmi)";
      case "deep_learning":
        return "Deep Learning Pro (Mindful, Meaningful, Joyful)";
      case "ringkas_1lembar":
        return "Format Ringkas Esensial (1-2 Lembar)";
      case "kemenag_kbc":
        return "Integrasi Kemenag / KBC (PPRA & Karakter)";
      default:
        return "Standar Kurikulum Merdeka";
    }
  };

  const isSekolahAthirahFormat =
    form.templateCategory === "sekolah" ||
    form.formatOutput === "sekolah_format1_iso" ||
    form.formatOutput === "sekolah_format2_iso";

  return (
    <div className="flex flex-col lg:flex-row gap-6 min-h-[85vh]">
      {/* Left Form Panel: Stepper 3 Tahap */}
      <div className="w-full lg:w-[460px] glass-card rounded-2xl flex flex-col shrink-0 overflow-hidden shadow-xs">
        {/* Header Panel */}
        <div className="p-5 bg-[#f7f9fa] dark:bg-slate-900/80 border-b border-[#d8e1e6] dark:border-slate-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#0d7480] dark:bg-teal-600 flex items-center justify-center text-white shrink-0">
                <Wand2 className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-base tracking-tight font-display text-[#1f3038] dark:text-white">
                  Penyusun Modul Ajar &amp; LKPD
                </h2>
                <p className="text-[11px] text-[#51636c] dark:text-slate-400">
                  Formulir ISO 015/017 Athirah &amp; Kurikulum Merdeka
                </p>
              </div>
            </div>
            <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300 border border-teal-200 dark:border-teal-800 font-semibold tabular-nums">
              {activeStep}/3
            </span>
          </div>

          {/* Stepper Navigation Pills */}
          <div className="grid grid-cols-3 gap-1.5 mt-4 p-1 rounded-xl bg-[#ecf0f2] dark:bg-[#0a0d14] border border-[#d8e1e6] dark:border-white/10">
            <button
              type="button"
              onClick={() => setActiveStep(1)}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors text-center cursor-pointer ${
                activeStep === 1
                  ? "bg-white dark:bg-[#1b2232] text-[#0d7480] dark:text-teal-300 shadow-xs"
                  : "text-[#51636c] dark:text-slate-400 hover:text-[#1f3038] dark:hover:text-slate-200"
              }`}
            >
              1. Identitas
            </button>
            <button
              type="button"
              onClick={() => setActiveStep(2)}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors text-center cursor-pointer ${
                activeStep === 2
                  ? "bg-white dark:bg-[#1b2232] text-[#0d7480] dark:text-teal-300 shadow-xs"
                  : "text-[#51636c] dark:text-slate-400 hover:text-[#1f3038] dark:hover:text-slate-200"
              }`}
            >
              2. Skenario
            </button>
            <button
              type="button"
              onClick={() => setActiveStep(3)}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors text-center cursor-pointer ${
                activeStep === 3
                  ? "bg-white dark:bg-[#1b2232] text-[#0d7480] dark:text-teal-300 shadow-xs"
                  : "text-[#51636c] dark:text-slate-400 hover:text-[#1f3038] dark:hover:text-slate-200"
              }`}
            >
              3. Eksekusi
            </button>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
          {errorMsg && (
            <div className="p-3 bg-rose-500/10 text-rose-300 border border-rose-500/30 text-xs font-semibold rounded-xl flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 text-xs font-semibold rounded-xl flex items-center space-x-2">
              <Sparkles className="w-4 h-4 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* STEP 1: IDENTITAS & FORMAT KURIKULUM */}
          {activeStep === 1 && (
            <div className="space-y-4">
              {/* Section: PILIHAN TEMPLATE MODUL AJAR (2 PILIHAN UTAMA: BAWAAN & SEKOLAH) */}
              <div className="space-y-3.5 p-4 bg-[#f7f9fa] dark:bg-slate-900/50 rounded-xl border border-[#d8e1e6] dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-[#1f3038] dark:text-white uppercase tracking-wider flex items-center gap-1.5 font-display">
                    <FileCheck className="w-4 h-4 text-[#0d7480] dark:text-teal-400" />
                    Pilihan Template Modul Ajar *
                  </label>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 text-[#0d7480] dark:text-teal-300 font-semibold border border-[#d8e1e6] dark:border-slate-700">
                    2 Opsi Template
                  </span>
                </div>

                {/* 2 Big Choice Cards: Template Bawaan vs Template Sekolah */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {/* Option 1: Template Bawaan */}
                  <button
                    type="button"
                    onClick={() => {
                      setForm(prev => ({
                        ...prev,
                        templateCategory: "bawaan",
                        formatOutput:
                          prev.formatOutput === "sekolah_format1_iso" || prev.formatOutput === "sekolah_format2_iso"
                            ? "standar_merdeka"
                            : prev.formatOutput
                      }));
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer relative overflow-hidden flex flex-col justify-between ${
                      !isSekolahAthirahFormat
                        ? "bg-white dark:bg-slate-900 border-[#0d7480] dark:border-teal-500 ring-2 ring-[#0d7480]/20 dark:ring-teal-500/25"
                        : "bg-white/70 dark:bg-slate-900/40 border-[#d8e1e6] dark:border-slate-800 hover:border-[#0d7480]/50"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                          Standar Nasional
                        </span>
                        {!isSekolahAthirahFormat && (
                          <CheckCircle2 className="w-4 h-4 text-[#0d7480] dark:text-teal-400 shrink-0" />
                        )}
                      </div>
                      <h4 className="font-bold text-xs text-[#1f3038] dark:text-white leading-snug">
                        1. Template Bawaan
                      </h4>
                      <p className="text-[10.5px] text-[#51636c] dark:text-slate-400 mt-1 leading-relaxed">
                        Format standar Kemdikbudristek, Deep Learning Pro, Ringkas 1-2 Lembar, & Kemenag/KBC.
                      </p>
                    </div>
                  </button>

                  {/* Option 2: Template Sekolah Saya (Sekolah Islam Athirah) */}
                  <button
                    type="button"
                    onClick={() => {
                      setForm(prev => ({
                        ...prev,
                        templateCategory: "sekolah",
                        formatOutput:
                          prev.formatOutput === "sekolah_format2_iso" ? "sekolah_format2_iso" : "sekolah_format1_iso",
                        docNumberIso: prev.docNumberIso || "015/F/KUR/00/IX/2025",
                        kepemimpinan: prev.kepemimpinan || "Kalla Core Values & Kepemimpinan Athirah: Ikhlas, Cepat, Cerdas, Keras"
                      }));
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer relative overflow-hidden flex flex-col justify-between ${
                      isSekolahAthirahFormat
                        ? "bg-white dark:bg-slate-900 border-emerald-600 dark:border-emerald-500 ring-2 ring-emerald-500/20"
                        : "bg-white/70 dark:bg-slate-900/40 border-[#d8e1e6] dark:border-slate-800 hover:border-emerald-500/50"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                          ISO 015 &amp; 017
                        </span>
                        {isSekolahAthirahFormat && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                      </div>
                      <h4 className="font-bold text-xs text-[#1f3038] dark:text-white leading-snug flex items-center gap-1.5">
                        <span>2. Template Sekolah Saya</span>
                      </h4>
                      <p className="text-[10.5px] text-[#51636c] dark:text-slate-400 mt-1 leading-relaxed">
                        Formulir Resmi 015 (Format 1 &amp; Format 2) &amp; 017 Sekolah Islam Athirah + Program Khas Public Speaking.
                      </p>
                    </div>
                  </button>
                </div>

                {/* SUB-OPTIONS JIKA PILIH TEMPLATE BAWAAN */}
                {!isSekolahAthirahFormat && (
                  <div className="pt-2 border-t border-[#d8e1e6] dark:border-slate-800 space-y-2">
                    <label className="text-[10.5px] font-semibold text-[#1f3038] dark:text-slate-300">
                      Varian Template Bawaan:
                    </label>
                    <select
                      id="formatOutput"
                      value={form.formatOutput}
                      onChange={handleChange}
                      className="w-full px-3 py-2 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-900 border-[#d8e1e6] dark:border-slate-700 text-[#1f3038] dark:text-slate-100 outline-none focus:ring-2 focus:ring-[#0d7480] font-sans"
                    >
                      <option value="standar_merdeka">1. Standar Kurikulum Merdeka (Lengkap & Resmi Kemendikbud)</option>
                      <option value="deep_learning">2. Deep Learning Pro (Mindful, Meaningful, Joyful)</option>
                      <option value="ringkas_1lembar">3. Format Ringkas Esensial (1-2 Lembar Praktis)</option>
                      <option value="kemenag_kbc">4. Integrasi Kemenag / KBC (PPRA & Karakter)</option>
                    </select>

                    <div className="text-[10.5px] text-[#51636c] dark:text-slate-300 leading-snug bg-white dark:bg-slate-900/60 p-2.5 rounded-lg border border-[#d8e1e6] dark:border-slate-800">
                      {form.formatOutput === "standar_merdeka" && (
                        <span>Format lengkap Kemdikbudristek: I. Informasi Umum, II. Komponen Inti (Tujuan, Pemahaman Bermakna, Pertanyaan Pemantik, Kegiatan Per Pertemuan, Asesmen), III. Lampiran LKPD & Glosarium.</span>
                      )}
                      {form.formatOutput === "deep_learning" && (
                        <span>Berfokus pada 3 Dimensi Deep Learning: Mindful (Sadar/Fokus), Meaningful (Bermakna), Joyful (Menggembirakan) dalam 3 Fase: Memahami, Mengaplikasi, dan Merefleksi.</span>
                      )}
                      {form.formatOutput === "ringkas_1lembar" && (
                        <span>Format padat praktis 1-2 lembar (RPP Esensial): 3 Komponen Inti (Tujuan, Langkah-Langkah Pembelajaran, dan Asesmen) untuk supervisi kilat.</span>
                      )}
                      {form.formatOutput === "kemenag_kbc" && (
                        <span>Terintegrasi nilai Kementerian Agama: Panca Cinta dan 10 Nilai Profil Pelajar Rahmatan lil 'Alamin (PPRA: Ta'addub, Qudwah, Tawassuth).</span>
                      )}
                    </div>
                  </div>
                )}

                {/* PENGATURAN KHUSUS JIKA PILIH TEMPLATE SEKOLAH (ISO 015 & 017) */}
                {isSekolahAthirahFormat && (
                  <div className="pt-2 border-t border-emerald-200/60 dark:border-emerald-800/40 space-y-3">
                    <div>
                      <label className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider block mb-1.5">
                        Model Tabel 015 Formulir-Modul Ajar.docx:
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setForm(prev => ({ ...prev, templateCategory: "sekolah", formatOutput: "sekolah_format1_iso" }))}
                          className={`px-2.5 py-2 rounded-lg text-[10.5px] font-bold border text-left transition-colors cursor-pointer ${
                            form.formatOutput !== "sekolah_format2_iso"
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                              : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-emerald-300 dark:border-slate-700"
                          }`}
                        >
                          Format Modul Ajar 1 (14 Baris Vertikal)
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm(prev => ({ ...prev, templateCategory: "sekolah", formatOutput: "sekolah_format2_iso" }))}
                          className={`px-2.5 py-2 rounded-lg text-[10.5px] font-bold border text-left transition-colors cursor-pointer ${
                            form.formatOutput === "sekolah_format2_iso"
                              ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                              : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-emerald-300 dark:border-slate-700"
                          }`}
                        >
                          Format Modul Ajar 2 (4 Kolom Horizontal)
                        </button>
                      </div>
                    </div>

                    <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 p-2.5 rounded-lg text-[10.5px] text-emerald-900 dark:text-emerald-200 leading-relaxed">
                      <strong>Standar Format Terkunci 100%:</strong> KOP Formulir ISO Mutu No. Dokumen: <code>015/F/KUR/00/IX/2025</code> (Logo Resmi Sekolah Islam Athirah), Tabel Resmi Header Biru Muda <code>#9CC2E5</code>, Program Khas <strong>Public Speaking</strong>, Lampiran Asesmen <code>017/F/KUR/00/IX/2025</code>, dan LKPD Setiap Pertemuan.
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block mb-1">
                          No. Dokumen ISO Mutu
                        </label>
                        <input
                          type="text"
                          id="docNumberIso"
                          value={form.docNumberIso || "015/F/KUR/00/IX/2025"}
                          onChange={handleChange}
                          className="w-full px-2.5 py-1.5 text-xs font-mono border rounded-lg bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-emerald-300 outline-none focus:ring-2 focus:ring-emerald-500"
                          placeholder="015/F/KUR/00/IX/2025"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase tracking-wider block mb-1">
                          Program Khas Sekolah *
                        </label>
                        <input
                          type="text"
                          id="programKhas"
                          value={form.programKhas || "Public Speaking"}
                          onChange={handleChange}
                          className="w-full px-2.5 py-1.5 text-xs font-bold border rounded-lg bg-emerald-50/70 dark:bg-slate-900 border-emerald-400 dark:border-emerald-700 text-emerald-900 dark:text-emerald-300 outline-none focus:ring-2 focus:ring-emerald-500"
                          placeholder="Public Speaking"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block mb-1">
                          Spiritualisasi Islam Khusus (Opsional)
                        </label>
                        <input
                          type="text"
                          id="spiritualisasi"
                          value={form.spiritualisasi || ""}
                          onChange={handleChange}
                          className="w-full px-2.5 py-1.5 text-xs border rounded-lg bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-emerald-300 outline-none focus:ring-2 focus:ring-emerald-500"
                          placeholder="Biarkan kosong untuk ayat/hadits otomatis sesuai topik"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Checkbox Options */}
                <div className="pt-2 border-t border-indigo-200/60 dark:border-indigo-800/40 space-y-2">
                  <label className="flex items-center space-x-2 text-xs text-slate-700 dark:text-slate-300 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.sertakanKop}
                      onChange={(e) => setForm(prev => ({ ...prev, sertakanKop: e.target.checked }))}
                      className="rounded text-cyan-600 focus:ring-cyan-500 w-3.5 h-3.5"
                    />
                    <span>Sertakan Kop Satuan Pendidikan / ISO Resmi</span>
                  </label>

                  <label className="flex items-center space-x-2 text-xs text-slate-700 dark:text-slate-300 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.sertakanTtd}
                      onChange={(e) => setForm(prev => ({ ...prev, sertakanTtd: e.target.checked }))}
                      className="rounded text-cyan-600 focus:ring-cyan-500 w-3.5 h-3.5"
                    />
                    <span>Sertakan Lembar Pengesahan Tanda Tangan (Kepsek & Guru)</span>
                  </label>

                  <label className="flex items-center space-x-2 text-xs text-slate-700 dark:text-slate-300 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.sertakanLkpd}
                      onChange={(e) => setForm(prev => ({ ...prev, sertakanLkpd: e.target.checked }))}
                      className="rounded text-cyan-600 focus:ring-cyan-500 w-3.5 h-3.5"
                    />
                    <span>Sertakan Lembar LKPD Setiap Pertemuan (Pertemuan 1 s.d. N)</span>
                  </label>

                  {isSekolahAthirahFormat && (
                    <label className="flex items-center space-x-2 text-xs text-emerald-800 dark:text-emerald-300 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.sertakanLampiran017 !== false}
                        onChange={(e) => setForm(prev => ({ ...prev, sertakanLampiran017: e.target.checked }))}
                        className="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5"
                      />
                      <span>Sertakan Form Lampiran Asesmen ISO 017 (Matriks 7 Kolom)</span>
                    </label>
                  )}
                </div>
              </div>

              {/* Collapsible: Pengaturan Kop & Tanda Tangan */}
              <div className="border border-slate-200 dark:border-white/10 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsKopAccordionOpen(!isKopAccordionOpen)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-white/5 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-cyan-500" />
                    <span>Data Kop & Pejabat Pengesahan</span>
                  </div>
                  {isKopAccordionOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {isKopAccordionOpen && (
                  <div className="p-3.5 space-y-3 bg-white dark:bg-slate-900/90 border-t border-slate-200 dark:border-white/10 text-xs">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Dinas / Instansi Naungan</label>
                      <input
                        type="text"
                        id="pemerintah"
                        value={form.pemerintah || ""}
                        onChange={handleChange}
                        placeholder="Contoh: PEMERINTAH KABUPATEN / PROVINSI"
                        className="w-full px-2.5 py-1.5 text-xs border rounded bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none focus:border-cyan-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Alamat Satuan Pendidikan</label>
                      <input
                        type="text"
                        id="alamatSekolah"
                        value={form.alamatSekolah || ""}
                        onChange={handleChange}
                        placeholder="Jalan, Kelurahan, Kecamatan, Kab/Kota"
                        className="w-full px-2.5 py-1.5 text-xs border rounded bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none focus:border-cyan-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Nama Kepala Sekolah</label>
                        <input
                          type="text"
                          id="namaKepsek"
                          value={form.namaKepsek || ""}
                          onChange={handleChange}
                          placeholder="Nama Kepsek"
                          className="w-full px-2.5 py-1.5 text-xs border rounded bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none focus:border-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">NIP Kepala Sekolah</label>
                        <input
                          type="text"
                          id="nipKepsek"
                          value={form.nipKepsek || ""}
                          onChange={handleChange}
                          placeholder="NIP Kepsek"
                          className="w-full px-2.5 py-1.5 text-xs border rounded bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none focus:border-cyan-500"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">NIP Guru Penyusun</label>
                        <input
                          type="text"
                          id="nipGuru"
                          value={form.nipGuru || ""}
                          onChange={handleChange}
                          placeholder="NIP Guru"
                          className="w-full px-2.5 py-1.5 text-xs border rounded bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none focus:border-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Kota / Titimangsa TTD</label>
                        <input
                          type="text"
                          id="tempatTtd"
                          value={form.tempatTtd || ""}
                          onChange={handleChange}
                          placeholder="Kerinci / Jakarta"
                          className="w-full px-2.5 py-1.5 text-xs border rounded bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none focus:border-cyan-500"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Data Identitas Modul */}
              <div className="space-y-3">
                <p className="text-[11px] font-bold text-cyan-700 dark:text-cyan-400 uppercase tracking-wider border-b border-slate-200 dark:border-white/10 pb-1 font-display">
                  Identitas Modul Ajar (Terhubung Rantai Data Kelas & Mapel)
                </p>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Penyusun / Guru *</label>
                    <input
                      type="text"
                      id="namaGuru"
                      value={form.namaGuru}
                      onChange={handleChange}
                      placeholder="Nama Lengkap & Gelar"
                      className="w-full px-3 py-2 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none focus:border-cyan-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Nama Satuan Pendidikan *</label>
                    <input
                      type="text"
                      id="namaSekolah"
                      value={form.namaSekolah}
                      onChange={handleChange}
                      placeholder="Sekolah Islam Athirah"
                      className="w-full px-3 py-2 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jenjang Pendidikan *</label>
                    <select
                      id="jenjang"
                      value={form.jenjang}
                      onChange={handleChange}
                      className="w-full px-3 py-2 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-950 border-slate-300 dark:border-white/10 outline-none"
                    >
                      <option value="SD">SD / MI</option>
                      <option value="SMP">SMP / MTs</option>
                      <option value="SMA">SMA / MA</option>
                      <option value="SMK">SMK</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Fase Kurikulum *</label>
                    <select
                      id="fase"
                      value={form.fase}
                      onChange={handleChange}
                      className="w-full px-3 py-2 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-950 border-slate-300 dark:border-white/10 outline-none"
                    >
                      <option value="Fase A (Kelas 1-2)">Fase A (Kelas 1-2)</option>
                      <option value="Fase B (Kelas 3-4)">Fase B (Kelas 3-4)</option>
                      <option value="Fase C (Kelas 5-6)">Fase C (Kelas 5-6)</option>
                      <option value="Fase D (Kelas 7-9)">Fase D (Kelas 7-9)</option>
                      <option value="Fase E (Kelas 10)">Fase E (Kelas 10)</option>
                      <option value="Fase F (Kelas 11-12)">Fase F (Kelas 11-12)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kelas Diampu *</label>
                    <input
                      type="text"
                      id="kelas"
                      value={form.kelas}
                      onChange={handleChange}
                      placeholder="Contoh: VII atau X"
                      className="w-full px-3 py-2 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none"
                    />
                    {availableClasses.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {availableClasses.slice(0, 6).map((kls) => (
                          <button
                            key={kls}
                            type="button"
                            onClick={() => setForm(prev => ({ ...prev, kelas: kls }))}
                            className={`text-[10px] px-2 py-0.5 rounded font-semibold transition-colors cursor-pointer ${
                              form.kelas === kls
                                ? "bg-[#0d7480] dark:bg-teal-600 text-white"
                                : "bg-[#ecf0f2] dark:bg-slate-800 text-[#1f3038] dark:text-slate-300 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                            }`}
                          >
                            {kls}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Mata Pelajaran *</label>
                    <input
                      type="text"
                      id="mataPelajaran"
                      value={form.mataPelajaran}
                      onChange={handleChange}
                      placeholder="Informatika / Matematika"
                      className="w-full px-3 py-2 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none"
                    />
                    {availableMapels.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {availableMapels.slice(0, 4).map((mpl) => (
                          <button
                            key={mpl}
                            type="button"
                            onClick={() => setForm(prev => ({ ...prev, mataPelajaran: mpl }))}
                            className={`text-[10px] px-2 py-0.5 rounded font-semibold transition-colors cursor-pointer truncate max-w-[110px] ${
                              form.mataPelajaran === mpl
                                ? "bg-[#0d7480] dark:bg-teal-600 text-white"
                                : "bg-[#ecf0f2] dark:bg-slate-800 text-[#1f3038] dark:text-slate-300 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                            }`}
                            title={mpl}
                          >
                            {mpl}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveStep(2)}
                className="w-full py-2.5 px-4 bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 transition-colors cursor-pointer min-h-[40px]"
              >
                <span>Lanjut ke Skenario &amp; Model</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 2: PEDAGOGI & SKENARIO */}
          {activeStep === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#d8e1e6] dark:border-white/10 pb-1.5">
                <p className="text-[11px] font-bold text-[#0d7480] dark:text-teal-400 uppercase tracking-wider font-display">
                  Topik &amp; Strategi Pembelajaran (1 Bab Penuh)
                </p>
                <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                  {form.mataPelajaran} &bull; {form.kelas}
                </span>
              </div>

              {/* Card Status Sinkronisasi Generator Perangkat Ajar */}
              <div className="p-3 bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/60 rounded-xl flex items-center justify-between gap-3">
                <div className="flex items-center space-x-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#0d7480] dark:bg-teal-600 text-white flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-[#1f3038] dark:text-white font-display">
                        Sinkron Perangkat Ajar
                      </span>
                      <span className={`text-[9.5px] font-mono px-2 py-0.5 rounded-full font-semibold ${
                        isSyncActive
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                          : "bg-white dark:bg-slate-800 text-[#0d7480] dark:text-teal-300 border border-[#d8e1e6] dark:border-slate-700"
                      }`}>
                        {isSyncActive ? "✓ Aktif" : "Standar Merdeka"}
                      </span>
                    </div>
                    <p className="text-[10px] text-[#51636c] dark:text-slate-400 truncate">
                      {form.mataPelajaran} &bull; {form.fase} &bull; {daftarBab.length} Bab Teridentifikasi
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleManualSyncReload}
                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#ecf0f2] dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#d8e1e6] dark:border-slate-700 text-[#0d7480] dark:text-teal-300 text-[10px] font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                  title="Perbarui & sinkronkan ulang dari Generator Perangkat Ajar"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Sinkronkan</span>
                </button>
              </div>

              {/* Pilihan Bab / Topik Utama */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5 font-display">
                    <BookOpen className="w-3.5 h-3.5 text-cyan-500" />
                    Bab / Topik Utama *
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsManualBabInput(!isManualBabInput)}
                    className="text-[10.5px] font-mono text-cyan-700 dark:text-cyan-400 hover:text-cyan-900 dark:hover:text-cyan-300 hover:underline flex items-center gap-1 cursor-pointer font-bold"
                  >
                    {isManualBabInput ? "← Pilih dari Hasil Perangkat Ajar" : "✏️ Ketik Judul Bab Manual"}
                  </button>
                </div>

                {!isManualBabInput && daftarBab.length > 0 ? (
                  <div className="space-y-2">
                    <div className="relative">
                      <select
                        value={selectedBabId}
                        onChange={handleBabSelect}
                        className="w-full px-3 py-2.5 text-xs font-bold text-cyan-950 dark:text-cyan-100 border-2 rounded-xl bg-white dark:bg-slate-900 border-cyan-500/60 dark:border-cyan-500/50 shadow-sm outline-none focus:ring-2 focus:ring-cyan-500 font-sans"
                      >
                        {daftarBab.map((bab) => (
                          <option key={bab.id} value={bab.id}>
                            {/pertemuan/i.test(bab.alokasiWaktu || "")
                              ? `${bab.judulBab} — ${bab.alokasiWaktu}`
                              : `${bab.judulBab} — ${bab.jumlahPertemuan} Pertemuan (${bab.alokasiWaktu})`}
                          </option>
                        ))}
                        <option value="custom">✏️ Masukkan Judul Bab Lain Secara Manual...</option>
                      </select>
                    </div>

                    {/* Ringkasan Ruang Lingkup Materi Bab */}
                    {daftarBab.find(b => b.id === selectedBabId)?.ringkasanMateri && (
                      <div className="text-[10.5px] text-slate-600 dark:text-slate-300 bg-white/60 dark:bg-slate-900/60 p-2.5 rounded-lg border border-cyan-200/60 dark:border-cyan-800/50 leading-relaxed flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-1.5 shrink-0"></span>
                        <div>
                          <strong className="text-cyan-900 dark:text-cyan-200">Ruang Lingkup Materi: </strong>
                          <span>{daftarBab.find(b => b.id === selectedBabId)?.ringkasanMateri}</span>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <input
                    type="text"
                    id="topik"
                    value={form.topik}
                    onChange={handleChange}
                    placeholder="Misal: Bab 1: Berpikir Komputasional dan Algoritma Dasar"
                    className="w-full px-3 py-2 text-xs font-bold text-cyan-900 dark:text-cyan-200 border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none focus:border-cyan-500"
                  />
                )}

                {/* Info Cakupan 1 Bab Penuh */}
                <div className="mt-2 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[10.5px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Modul ajar akan disusun secara utuh dari <strong>awal sampai akhir bab</strong> mencakup seluruh rangkaian pertemuan hingga LKPD.</span>
                </div>
              </div>

              {/* Alokasi Waktu & Jumlah Pertemuan Bab */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Alokasi Waktu Bab *</label>
                  <input
                    type="text"
                    id="waktu"
                    value={form.waktu}
                    onChange={handleChange}
                    onBlur={handleWaktuBlur}
                    placeholder="12 JP (4 Pertemuan × 3 JP @ 40 Menit)"
                    className="w-full px-3 py-2 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jumlah Pertemuan Bab *</label>
                  <select
                    id="jumlahPertemuan"
                    value={form.jumlahPertemuan}
                    onChange={handleChange}
                    className="w-full px-3 py-2 text-xs font-bold border rounded-lg bg-white dark:bg-slate-950 border-slate-300 dark:border-white/10 outline-none"
                  >
                    {Array.from(
                      { length: Math.max(16, Math.min(MAX_MEETINGS_PER_BAB, parseInt(String(form.jumlahPertemuan || "16"), 10) || 16)) },
                      (_, i) => i + 1
                    ).map((n) => (
                      <option key={n} value={String(n)}>
                        {n} Pertemuan
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {(() => {
                const parsedJp = parseTotalJpFromWaktu(form.waktu);
                const mCount = Math.max(1, parseInt(String(form.jumlahPertemuan || "1"), 10) || 1);
                const validPola =
                  Array.isArray(form.polaJpPerPertemuan) &&
                  form.polaJpPerPertemuan.length === mCount &&
                  (!parsedJp || form.polaJpPerPertemuan.reduce((a, b) => a + b, 0) === parsedJp)
                    ? form.polaJpPerPertemuan
                    : undefined;
                const displayJp = parsedJp || (validPola ? validPola.reduce((a, b) => a + b, 0) : (form.jpPerPertemuan || 2) * mCount);
                const effectivePola = validPola || distributeJpAcrossMeetings(displayJp, mCount);
                const isUniformPola = effectivePola.every((v) => v === effectivePola[0]);
                const polaDetail = isUniformPola
                  ? `${effectivePola[0]} JP/Pertemuan`
                  : `Pola ${effectivePola.length <= 8 ? effectivePola.join("+") : `${effectivePola.slice(0, 4).join("+")}+…`} JP`;
                return (
                  <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/50 text-[10.5px] text-emerald-800 dark:text-emerald-300 font-medium flex items-center justify-between gap-2">
                    <span>
                      Selaras: <strong>{displayJp} JP</strong> = <strong>{mCount} Pertemuan</strong> ({polaDetail})
                    </span>
                    <span className="text-[9.5px] font-mono opacity-80">Auto-Sync</span>
                  </div>
                );
              })()}
              {form.rosterRingkasan && (
                <div className="px-2.5 py-1.5 rounded-lg bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800/50 text-[10.5px] text-[#0d7480] dark:text-teal-300 font-medium">
                  Roster Aktif: <strong>{form.rosterRingkasan}</strong> &mdash; durasi tiap pertemuan otomatis mengikuti pola sesi tersebut.
                </div>
              )}

              {/* Model Pembelajaran */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Model Pembelajaran *</label>
                <select
                  id="model"
                  value={form.model}
                  onChange={handleChange}
                  className="w-full px-3 py-2 text-xs font-semibold border rounded-lg bg-white dark:bg-slate-950 border-slate-300 dark:border-white/10 outline-none"
                >
                  <option value="Problem Based Learning (PBL)">Problem Based Learning (PBL)</option>
                  <option value="Project Based Learning (PjBL)">Project Based Learning (PjBL)</option>
                  <option value="Discovery Learning">Discovery Learning</option>
                  <option value="Inquiry Learning">Inquiry Learning</option>
                  <option value="Cooperative Learning">Cooperative Learning</option>
                  <option value="Teaching at the Right Level (TaRL)">Teaching at the Right Level (TaRL)</option>
                  <option value="Differentiated Instruction">Diferensiasi Terbimbing (Konten & Produk)</option>
                </select>
              </div>

              {/* Karakteristik & Diferensiasi */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Karakteristik & Diferensiasi Siswa</label>
                <textarea
                  id="karakteristik"
                  rows={2}
                  value={form.karakteristik}
                  onChange={handleChange}
                  placeholder="Karakteristik murid (auditori, visual, kinestetik, heterogen)..."
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none custom-scrollbar"
                />
              </div>

              {/* Tujuan Pembelajaran Khusus (Otomatis dari Perangkat Ajar) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5 font-display">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
                    Tujuan Pembelajaran (Otomatis dari Perangkat Ajar)
                  </label>
                  {daftarBab.find(b => b.id === selectedBabId) && (
                    <button
                      type="button"
                      onClick={() => {
                        const b = daftarBab.find(bab => bab.id === selectedBabId);
                        if (b) {
                          setForm(prev => ({ ...prev, tujuan: b.tujuanPembelajaran }));
                          notifySimpanSuccess("Tujuan Pembelajaran bab dikembalikan ke formula perangkat ajar!");
                        }
                      }}
                      className="text-[10px] font-mono text-cyan-600 dark:text-cyan-400 hover:text-cyan-300 hover:underline flex items-center gap-1 cursor-pointer font-bold"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Reset TP Bab
                    </button>
                  )}
                </div>
                <textarea
                  id="tujuan"
                  rows={3}
                  value={form.tujuan}
                  onChange={handleChange}
                  placeholder="Tujuan Pembelajaran otomatis terisi dari Perangkat Ajar, dapat Anda sesuaikan..."
                  className="w-full px-3 py-2 text-xs border rounded-lg bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-white/10 outline-none custom-scrollbar font-sans leading-relaxed"
                />
                <p className="text-[9.5px] text-slate-500 dark:text-slate-400 mt-1">
                  Tujuan pembelajaran di atas otomatis diambil dari dokumen TP & ATP yang dihasilkan oleh Generator Perangkat Ajar AI.
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveStep(1)}
                  className="flex-1 py-2.5 px-3 bg-[#ecf0f2] dark:bg-slate-800 hover:bg-[#dfe6ea] dark:hover:bg-slate-700 text-[#1f3038] dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveStep(3)}
                  className="flex-2 py-2.5 px-4 bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center space-x-2 transition-colors cursor-pointer min-h-[40px]"
                >
                  <span>Review &amp; Eksekusi</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: REVIEW & EKSEKUSI GENERATE */}
          {activeStep === 3 && (
            <div className="space-y-4">
              <p className="text-[11px] font-bold text-cyan-600 dark:text-cyan-400 uppercase tracking-wider border-b border-slate-200 dark:border-white/10 pb-1 font-display">
                Konfirmasi & Matriks Parameter
              </p>

              {/* Summary Parameter HUD */}
              <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-white/10 space-y-2 text-xs">
                <div className="flex justify-between items-center py-1 border-b border-slate-200 dark:border-white/5">
                  <span className="text-slate-500 font-mono text-[10px]">TEMPLATE</span>
                  <span className="font-bold text-cyan-500 dark:text-cyan-300 text-right text-[11px]">
                    {form.formatOutput === "sekolah_format1_iso"
                      ? "Sekolah Saya: Format 1 ISO 015 Athirah"
                      : form.formatOutput === "sekolah_format2_iso"
                      ? "Sekolah Saya: Format 2 ISO 015 Athirah"
                      : getFormatBadgeLabel(form.formatOutput)}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-200 dark:border-white/5">
                  <span className="text-slate-500 font-mono text-[10px]">MAPEL / KELAS</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">{form.mataPelajaran} ({form.kelas})</span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-200 dark:border-white/5">
                  <span className="text-slate-500 font-mono text-[10px]">FASE / ALOKASI</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 text-right">
                    {form.fase} / {/pertemuan/i.test(form.waktu || "") ? form.waktu : `${form.waktu} (${form.jumlahPertemuan} Pertemuan)`}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-200 dark:border-white/5">
                  <span className="text-slate-500 font-mono text-[10px]">MODEL / PROGRAM KHAS</span>
                  <span className="font-bold text-[#0d7480] dark:text-teal-400 text-right">{form.model} &bull; {form.programKhas || "Public Speaking"}</span>
                </div>
                <div className="py-1">
                  <span className="text-slate-500 font-mono text-[10px] block mb-0.5">TOPIK UTAMA</span>
                  <span className="font-semibold text-slate-900 dark:text-white block">{form.topik}</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  className="py-2.5 px-3 bg-[#ecf0f2] dark:bg-slate-800 hover:bg-[#dfe6ea] dark:hover:bg-slate-700 text-[#1f3038] dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Ubah Data</span>
                </button>
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={loading}
                  className="flex-1 bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-bold py-3 px-4 rounded-xl shadow-xs transition-colors flex items-center justify-center space-x-2 disabled:opacity-60 cursor-pointer font-display min-h-[44px]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Menyusun Modul...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-4 h-4" />
                      <span>Generate Modul Ajar</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Preview Workspace */}
      <div className="flex-1 bg-white dark:bg-[#131824] rounded-2xl flex flex-col overflow-hidden border border-[#d8e1e6] dark:border-slate-800 shadow-xs">
        {/* Workspace Toolbar */}
        <div className="p-4 bg-[#f7f9fa] dark:bg-slate-900/70 border-b border-[#d8e1e6] dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950/50 border border-teal-200/80 dark:border-teal-800 flex items-center justify-center text-[#0d7480] dark:text-teal-400">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm text-[#1f3038] dark:text-white font-display">
                  Pratinjau Dokumen Modul Ajar
                </h3>
                {generatedHtml && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300 border border-teal-200 dark:border-teal-800">
                    {getFormatBadgeLabel(form.formatOutput)}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#51636c] dark:text-slate-400">
                Standar cetak resmi PDF, ekspor Word (.DOC), atau salin HTML
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {onNavigateToPerangkat && (
              <button
                type="button"
                onClick={onNavigateToPerangkat}
                className="flex-1 sm:flex-none bg-white hover:bg-[#ecf0f2] dark:bg-slate-800 dark:hover:bg-slate-700 border border-[#d8e1e6] dark:border-slate-700 text-[#1f3038] dark:text-slate-200 px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                title="Kembali ke Generator Perangkat Ajar"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Perangkat Ajar</span>
              </button>
            )}

            {onNavigateToLkpd && (
              <button
                type="button"
                onClick={handleNavigateToLkpd}
                className="flex-1 sm:flex-none bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/50 dark:hover:bg-teal-900/60 border border-teal-200 dark:border-teal-800 text-[#0d7480] dark:text-teal-300 px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
                title="Buka Generator LKPD Setiap Pertemuan"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>LKPD per Pertemuan</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopy}
              disabled={!generatedHtml}
              className="flex-1 sm:flex-none bg-[#ecf0f2] dark:bg-slate-800 hover:bg-[#dfe6ea] dark:hover:bg-slate-700 disabled:opacity-40 text-[#1f3038] dark:text-slate-100 px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
              title="Salin Kode HTML Dokumen"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copied ? "Tersalin!" : "Salin"}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={!generatedHtml}
              className="flex-1 sm:flex-none bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak PDF</span>
            </button>

            <button
              type="button"
              onClick={handleExportWord}
              disabled={!generatedHtml}
              className="flex-1 sm:flex-none bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-40 text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Word (.DOC)</span>
            </button>
          </div>
        </div>

        {/* Content Display */}
        <div className="flex-1 overflow-y-auto p-6 bg-[#f7f9fa] dark:bg-[#0a0d14] custom-scrollbar relative">
          {/* Empty State */}
          {!generatedHtml && !loading && (
            <div className="h-[540px] flex flex-col items-center justify-center text-center p-8 border-2 border-dashed border-[#d8e1e6] dark:border-slate-800 rounded-2xl bg-white dark:bg-[#131824]">
              <div className="w-14 h-14 rounded-2xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200/80 dark:border-teal-800 flex items-center justify-center text-[#0d7480] dark:text-teal-400 mb-4">
                <BookOpen className="w-7 h-7" />
              </div>
              <h4 className="font-bold text-[#1f3038] dark:text-slate-100 text-base font-display">
                Lembar Modul Ajar Siap Disusun
              </h4>
              <p className="text-xs text-[#51636c] dark:text-slate-400 max-w-sm mt-1 mb-5">
                Tersedia 2 pilihan template: <b>Template Bawaan Nasional</b> atau <b>Template Sekolah Saya (Format 1 ISO 015 &amp; 14 Baris Terkunci Athirah)</b>.
              </p>
              <div className="grid grid-cols-2 gap-2 text-left max-w-md w-full text-[11px]">
                <div className="p-3 rounded-xl bg-[#f7f9fa] dark:bg-slate-900 border border-[#d8e1e6] dark:border-slate-800">
                  <span className="font-bold text-[#0d7480] dark:text-teal-400 block mb-0.5">✓ 1. Template Bawaan</span>
                  Standar Merdeka, Deep Learning Pro, Ringkas, &amp; Kemenag/KBC
                </div>
                <div className="p-3 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60">
                  <span className="font-bold text-emerald-700 dark:text-emerald-400 block mb-0.5">✓ 2. Template Sekolah Saya</span>
                  Format 1 Resmi ISO 015 &amp; 14 Baris Terkunci Athirah
                </div>
              </div>
            </div>
          )}

          {/* Multi-Stage AI Progress Stepper during Generation */}
          {loading && (
            <div className="py-8 max-w-2xl mx-auto w-full">
              <AiProgressStepper
                overallProgress="Menyusun Modul Ajar Kurikulum Merdeka..."
                estimatedSeconds={26}
              />
            </div>
          )}

          {/* Generated Document Preview */}
          {generatedHtml && !loading && (
            <div className="document-preview-sheet max-w-4xl mx-auto bg-white text-black p-6 sm:p-10 shadow-2xl rounded-xl border border-slate-300 text-[11pt] leading-snug space-y-4" style={{ fontFamily: "'Times New Roman', Times, serif" }}>
              <div
                dangerouslySetInnerHTML={{ __html: sanitizeHtml(generatedHtml) }}
                className="max-w-none text-black"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
