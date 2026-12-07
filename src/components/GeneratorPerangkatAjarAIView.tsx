import React, { useState, useEffect } from "react";
import { 
  FileCheck, 
  Sparkles, 
  Printer, 
  Download, 
  BookOpen, 
  Loader2, 
  CheckCircle2, 
  Layers, 
  Calendar, 
  Award,
  RefreshCw,
  FileSpreadsheet,
  Building2,
  UserCheck,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  Clock,
  ArrowRightLeft,
  Wand2,
  AlertTriangle
} from "lucide-react";
import { Pengaturan, RmeMonthItem, AgendaSekolahItem, Siswa, Mapel, Jadwal, RosterSlot } from "../types";
import { notifySimpanSuccess, notifySimpanError, notifyUnduhSuccess } from "../lib/swal";
import { buildKurikulumMerdekaDocument } from "../utils/kurikulumMerdekaBuilder";
import {
  evaluatePerangkatCacheStaleness,
  extractUpstreamReference,
  parseCpElemen,
  type PerangkatDocGenerationMeta
} from "../utils/perangkatCurriculumHelper";
import { savePerangkatSyncData, extractSyncDataFromPerangkat } from "../utils/perangkatSyncHelper";
import { HARI_SEKOLAH, buildRosterSummaryFromSlots, deriveRosterFromJadwal } from "../utils/rosterHelper";
import { getActiveUserId } from "../lib/firebase";
import { AiProgressStepper } from "./AiProgressStepper";
import { sanitizeHtml } from "../utils/sanitizeHtml";

interface GeneratorPerangkatAjarAIViewProps {
  config: Pengaturan;
  siswaList?: Siswa[];
  mapelList?: Mapel[];
  jadwalList?: Jadwal[];
  onNavigateToModulAjar?: () => void;
  onNavigateToJadwal?: () => void;
}

const DEFAULT_RME_GANJIL: RmeMonthItem[] = [
  { month: "Juli", totalWeeks: 4, nonEffective: 2, effective: 2, note: "MPLS & Pengenalan Lingkungan Belajar (2 Pekan)" },
  { month: "Agustus", totalWeeks: 5, nonEffective: 0, effective: 5, note: "Pekan Efektif Penuh (Peringatan HUT RI)" },
  { month: "September", totalWeeks: 4, nonEffective: 1, effective: 3, note: "Penilaian Sumatif Tengah Semester (PTS/STS) Ganjil (1 Pekan)" },
  { month: "Oktober", totalWeeks: 5, nonEffective: 0, effective: 5, note: "Pekan Efektif Penuh" },
  { month: "November", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Pekan Efektif Penuh" },
  { month: "Desember", totalWeeks: 4, nonEffective: 3, effective: 1, note: "Sumatif Akhir Semester (SAS), Pembagian Rapor & Libur Semester 1 (3 Pekan)" }
];

const DEFAULT_RME_GENAP: RmeMonthItem[] = [
  { month: "Januari", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Pekan Efektif Penuh" },
  { month: "Februari", totalWeeks: 4, nonEffective: 0, effective: 4, note: "Pekan Efektif Penuh" },
  { month: "Maret", totalWeeks: 5, nonEffective: 2, effective: 3, note: "Libur Awal Ramadhan & PTS/STS Genap (2 Pekan)" },
  { month: "April", totalWeeks: 4, nonEffective: 2, effective: 2, note: "Libur Hari Raya Idul Fitri & Ujian Akhir Jenjang (2 Pekan)" },
  { month: "Mei", totalWeeks: 5, nonEffective: 1, effective: 4, note: "Sumatif Akhir Tahun (SAT) Genap (1 Pekan)" },
  { month: "Juni", totalWeeks: 4, nonEffective: 3, effective: 1, note: "Pengolahan Rapor, Wisuda & Libur Kenaikan Kelas (3 Pekan)" }
];

const DEFAULT_AGENDA_SEKOLAH: AgendaSekolahItem[] = [
  { id: "1", kegiatan: "Masa Pengenalan Lingkungan Sekolah (MPLS)", waktu: "13 - 24 Juli 2026", semester: "Ganjil", kategori: "Kurikuler" },
  { id: "2", kegiatan: "Peringatan HUT RI Ke-81", waktu: "17 Agustus 2026", semester: "Ganjil", kategori: "Karakter" },
  { id: "3", kegiatan: "Penilaian Sumatif Tengah Semester (STS) Ganjil", waktu: "21 - 26 September 2026", semester: "Ganjil", kategori: "Asesmen" },
  { id: "4", kegiatan: "Asesmen Sumatif Akhir Semester (SAS) Ganjil", waktu: "30 Nov - 11 Des 2026", semester: "Ganjil", kategori: "Asesmen" },
  { id: "5", kegiatan: "Penerimaan Rapor & Libur Semester Ganjil", waktu: "18 Des 2026 - 3 Jan 2027", semester: "Ganjil", kategori: "Libur" },
  { id: "6", kegiatan: "Hari Pertama Masuk Semester Genap", waktu: "4 Januari 2027", semester: "Genap", kategori: "Kurikuler" },
  { id: "7", kegiatan: "Perkiraan Libur Awal Ramadhan 1448 H", waktu: "8 - 13 Maret 2027", semester: "Genap", kategori: "Libur" },
  { id: "8", kegiatan: "Penilaian Sumatif Tengah Semester (STS) Genap", waktu: "15 - 20 Maret 2027", semester: "Genap", kategori: "Asesmen" },
  { id: "9", kegiatan: "Libur Hari Raya Idul Fitri 1448 H", waktu: "22 Maret - 3 April 2027", semester: "Genap", kategori: "Libur" },
  { id: "10", kegiatan: "Sumatif Akhir Tahun (SAT) / Asesmen Kenaikan Kelas", waktu: "24 Mei - 4 Juni 2027", semester: "Genap", kategori: "Asesmen" },
  { id: "11", kegiatan: "Penerimaan Rapor & Libur Kenaikan Kelas", waktu: "18 Juni - 10 Juli 2027", semester: "Genap", kategori: "Libur" }
];

const DEFAULT_CATATAN_KALENDER = "Kalender Pendidikan berpedoman pada Keputusan Kepala Dinas Pendidikan Provinsi/Kab/Kota & Kebijakan Kurikulum Sekolah. Seluruh pekan efektif dialokasikan penuh (100%) untuk pembelajaran intrakurikuler, asesmen autentik, dan penguatan Program Khas sekolah.";

const DEFAULT_MATEMATIKA_CP_RASIONAL =
  "Pada akhir Fase D, peserta didik mampu memahami, menyelesaikan masalah, dan bernalar menggunakan pola, relasi, bentuk aljabar, geometri, serta analisis data dan peluang dalam kehidupan sehari-hari.";

const DEFAULT_MATEMATIKA_CP_ELEMEN = `Elemen 1 — Bilangan:
Peserta didik mampu membaca, menulis, membandingkan bilangan bulat, rasional, dan irasional, serta menggunakannya dalam menyelesaikan masalah kontekstual.

Elemen 2 — Aljabar:
Peserta didik mampu menyatakan situasi ke dalam bentuk aljabar, menggunakan sifat-sifat operasi untuk menghasilkan bentuk aljabar yang ekuivalen, serta menyelesaikan sistem persamaan linier.

Elemen 3 — Pengukuran & Geometri:
Peserta didik mampu menghitung luas lingkaran, volume bangun ruang sisi datar, menggunakan teorema Pythagoras, dan transformasi geometri.

Elemen 4 — Analisis Data dan Peluang:
Peserta didik mampu merumuskan pertanyaan, mengumpulkan, menyajikan, dan menganalisis data untuk menjawab pertanyaan serta menentukan peluang empiris dan teoretis.`;

const DOC_DEPENDENCY_ORDER = ["analisis_cp", "tp", "atp", "prota", "prosem", "kktp"] as const;

interface SavedRmeConfigState {
  rmeGanjil?: RmeMonthItem[];
  rmeGenap?: RmeMonthItem[];
  agendaSekolah?: AgendaSekolahItem[];
  catatanKalender?: string;
  jpPerMinggu?: string;
}

interface SavedFormConfigState {
  subject?: string;
  singkatanMapel?: string;
  level?: string;
  year?: string;
  cpRasional?: string;
  cpElemen?: string;
  customInstructions?: string;
  isSubjectConfirmed?: boolean;
  isLevelConfirmed?: boolean;
}

function readSavedRmeConfig(cacheKey: string): SavedRmeConfigState | null {
  try {
    const raw = localStorage.getItem(`${cacheKey}_rme_state`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return parsed as SavedRmeConfigState;
  } catch {}
  return null;
}

function readSavedFormConfig(cacheKey: string): SavedFormConfigState | null {
  try {
    const raw = localStorage.getItem(`${cacheKey}_form_state`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") return parsed as SavedFormConfigState;
  } catch {}
  return null;
}

function isValidRmeMonthList(val: unknown): val is RmeMonthItem[] {
  return (
    Array.isArray(val) &&
    val.length > 0 &&
    val.every(
      (item: any) =>
        item &&
        typeof item === "object" &&
        typeof item.month === "string" &&
        Number.isFinite(Number(item.totalWeeks))
    )
  );
}

export const GeneratorPerangkatAjarAIView: React.FC<GeneratorPerangkatAjarAIViewProps> = ({
  config,
  siswaList = [],
  mapelList = [],
  jadwalList = [],
  onNavigateToModulAjar,
  onNavigateToJadwal
}) => {
  const availableKelas = Array.from(new Set(siswaList.map((s) => s.kelas).filter(Boolean))).sort();
  const availableMapels = Array.from(new Set(mapelList.map((m) => m.namaMapel || m.nama).filter(Boolean))).sort();
  const activeUid = getActiveUserId();
  const perangkatCacheKey = `edufutura_cache_perangkat_v1_${activeUid || (config.Nama_Guru || "default").replace(/\s+/g, "_")}`;
  const initialSavedRmeConfig = React.useMemo(() => readSavedRmeConfig(perangkatCacheKey), [perangkatCacheKey]);
  const initialSavedFormConfig = React.useMemo(() => readSavedFormConfig(perangkatCacheKey), [perangkatCacheKey]);
  const initialLegacySubject = React.useMemo(() => {
    try {
      const savedSubj = (localStorage.getItem(`${perangkatCacheKey}_subject`) || "").trim();
      if (!savedSubj) return "";
      const matched = availableMapels.find((m) => m.trim().toLowerCase() === savedSubj.toLowerCase());
      return matched || savedSubj;
    } catch {
      return "";
    }
  }, [perangkatCacheKey]);
  const userSelectedSubjectRef = React.useRef<boolean>(
    Boolean(
      initialSavedFormConfig?.isSubjectConfirmed ||
        (initialSavedFormConfig?.subject && availableMapels.length > 0) ||
        initialLegacySubject
    )
  );
  const userSelectedLevelRef = React.useRef<boolean>(
    Boolean(
      initialSavedFormConfig?.isLevelConfirmed ||
        (initialSavedFormConfig?.level && availableKelas.length > 0)
    )
  );

  const [activeDoc, setActiveDoc] = useState<"rme" | "analisis_cp" | "tp" | "atp" | "prota" | "prosem" | "kktp">(() => {
    try {
      const saved = localStorage.getItem(`${perangkatCacheKey}_tab`);
      if (saved && ["rme", "analisis_cp", "tp", "atp", "prota", "prosem", "kktp"].includes(saved)) {
        return saved as any;
      }
    } catch {}
    return "rme";
  });
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingProgress, setGeneratingProgress] = useState("");

  // Store generated HTML for each document type (persisted across tab switches)
  const [generatedDocs, setGeneratedDocs] = useState<Record<string, string>>(() => {
    const emptyDocs = {
      rme: "",
      analisis_cp: "",
      tp: "",
      atp: "",
      prota: "",
      prosem: "",
      kktp: ""
    };
    try {
      const cached = localStorage.getItem(perangkatCacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && typeof parsed === "object") {
          return { ...emptyDocs, ...parsed };
        }
      }
    } catch {}
    return emptyDocs;
  });

  // Metadata RME/Roster saat masing-masing dokumen di-generate (untuk deteksi dokumen cache usang)
  const [docGenerationMeta, setDocGenerationMeta] = useState<Record<string, PerangkatDocGenerationMeta>>(() => {
    try {
      const saved = localStorage.getItem(`${perangkatCacheKey}_doc_meta`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {}
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem(`${perangkatCacheKey}_tab`, activeDoc);
    } catch {}
  }, [activeDoc, perangkatCacheKey]);

  useEffect(() => {
    try {
      if (Object.values(generatedDocs).some((v) => Boolean(v))) {
        localStorage.setItem(perangkatCacheKey, JSON.stringify(generatedDocs));
      } else {
        localStorage.removeItem(perangkatCacheKey);
      }
    } catch {}
  }, [generatedDocs, perangkatCacheKey]);

  useEffect(() => {
    try {
      if (Object.keys(docGenerationMeta).length > 0) {
        localStorage.setItem(`${perangkatCacheKey}_doc_meta`, JSON.stringify(docGenerationMeta));
      } else {
        localStorage.removeItem(`${perangkatCacheKey}_doc_meta`);
      }
    } catch {}
  }, [docGenerationMeta, perangkatCacheKey]);

  const [formData, setFormData] = useState(() => {
    const initSubject =
      initialSavedFormConfig?.subject || initialLegacySubject || availableMapels[0] || "Matematika";
    const initLevel =
      initialSavedFormConfig?.level ||
      (availableKelas[0] ? `Fase D / Kelas ${availableKelas[0]}` : "Fase D / Kelas VIII");
    const isInitMtk = /matematika|mtk/i.test(initSubject);
    return {
      school: config.Nama_Sekolah || "SMP Islam Athirah Baruga Antang",
      subject: initSubject,
      singkatanMapel:
        initialSavedFormConfig?.singkatanMapel || initSubject.slice(0, 3).toUpperCase(),
      level: initLevel,
      year: initialSavedFormConfig?.year || "2026/2027",
      totalJp: "114 JP / Tahun",
      jpPerMinggu: initialSavedRmeConfig?.jpPerMinggu || "3 JP/Minggu",
      teacher: config.Nama_Guru || "Ahmad Rifky Ridha, M.Pd.",
      nipTeacher: config.NIP_Guru || "-",
      cityDate: `${config.Tempat_Tanda_Tangan || "Makassar"}, 14 Juli 2026`,
      principal: config.Nama_Kepsek || "Dr. Suriana, S.Pd., M.Pd.",
      nipPrincipal: config.NIP_Kepsek || "-",
      cpRasional:
        initialSavedFormConfig?.cpRasional !== undefined
          ? initialSavedFormConfig.cpRasional
          : isInitMtk
          ? DEFAULT_MATEMATIKA_CP_RASIONAL
          : `Pada akhir ${initLevel}, peserta didik memiliki pemahaman mendalam, keterampilan bernalar kritis, dan kemampuan komunikasi (Public Speaking) pada mata pelajaran ${initSubject}.`,
      cpElemen:
        initialSavedFormConfig?.cpElemen !== undefined
          ? initialSavedFormConfig.cpElemen
          : isInitMtk
          ? DEFAULT_MATEMATIKA_CP_ELEMEN
          : "",
      customInstructions: initialSavedFormConfig?.customInstructions || ""
    };
  });

  const hasGeneratedDownstreamDocs = DOC_DEPENDENCY_ORDER.some((id) => Boolean(generatedDocs[id]));

  // Persistensi field form inti lintas perpindahan tab agar subjek/CP/instruksi tidak hilang dan tidak menghapus cache dokumen
  useEffect(() => {
    try {
      const formPayload: SavedFormConfigState = {
        subject: formData.subject,
        singkatanMapel: formData.singkatanMapel,
        level: formData.level,
        year: formData.year,
        cpRasional: formData.cpRasional,
        cpElemen: formData.cpElemen,
        customInstructions: formData.customInstructions,
        isSubjectConfirmed:
          userSelectedSubjectRef.current || hasGeneratedDownstreamDocs || availableMapels.length > 0,
        isLevelConfirmed:
          userSelectedLevelRef.current || hasGeneratedDownstreamDocs || availableKelas.length > 0
      };
      localStorage.setItem(`${perangkatCacheKey}_form_state`, JSON.stringify(formPayload));
    } catch {}
  }, [
    formData.subject,
    formData.singkatanMapel,
    formData.level,
    formData.year,
    formData.cpRasional,
    formData.cpElemen,
    formData.customInstructions,
    hasGeneratedDownstreamDocs,
    availableMapels.length,
    availableKelas.length,
    perangkatCacheKey
  ]);

  const resetDownstreamDocsForSubjectChange = (nextSubject: string) => {
    try {
      localStorage.setItem(`${perangkatCacheKey}_subject`, nextSubject.trim().toLowerCase());
      localStorage.removeItem(`${perangkatCacheKey}_doc_meta`);
    } catch {}
    setDocGenerationMeta({});
    setGeneratedDocs((prev) => ({
      rme: prev.rme,
      analisis_cp: "",
      tp: "",
      atp: "",
      prota: "",
      prosem: "",
      kktp: ""
    }));
  };

  useEffect(() => {
    setFormData((prev) => {
      const nextSubject =
        !userSelectedSubjectRef.current &&
        (!prev.subject || prev.subject === "Matematika") &&
        availableMapels.length > 0
          ? availableMapels[0]
          : prev.subject;
      const nextLevel =
        !userSelectedLevelRef.current &&
        (!prev.level || prev.level === "Fase D / Kelas VIII") &&
        availableKelas.length > 0
          ? `Fase D / Kelas ${availableKelas[0]}`
          : prev.level;
      if (nextSubject === prev.subject && nextLevel === prev.level) {
        return prev;
      }
      const switchedAwayFromDefaultMtk =
        nextSubject !== prev.subject && !/matematika|mtk/i.test(nextSubject);
      return {
        ...prev,
        subject: nextSubject,
        singkatanMapel:
          nextSubject !== prev.subject ? nextSubject.slice(0, 3).toUpperCase() : prev.singkatanMapel,
        level: nextLevel,
        cpRasional:
          switchedAwayFromDefaultMtk && prev.cpRasional === DEFAULT_MATEMATIKA_CP_RASIONAL
            ? `Pada akhir ${nextLevel}, peserta didik memiliki pemahaman mendalam, keterampilan bernalar kritis, dan kemampuan komunikasi (Public Speaking) pada mata pelajaran ${nextSubject}.`
            : prev.cpRasional,
        cpElemen:
          switchedAwayFromDefaultMtk && prev.cpElemen === DEFAULT_MATEMATIKA_CP_ELEMEN
            ? ""
            : prev.cpElemen,
      };
    });
  }, [availableMapels.join(","), availableKelas.join(",")]);

  // Hindari cache dokumen lama milik mapel berbeda mencemari rantai hulu/sinkronisasi
  useEffect(() => {
    try {
      const cachedSubj = (localStorage.getItem(`${perangkatCacheKey}_subject`) || "").trim().toLowerCase();
      const currSubj = (formData.subject || "").trim().toLowerCase();
      if (cachedSubj && currSubj && cachedSubj !== currSubj) {
        resetDownstreamDocsForSubjectChange(formData.subject);
      } else if (!cachedSubj && currSubj) {
        localStorage.setItem(`${perangkatCacheKey}_subject`, currSubj);
      }
    } catch {}
  }, [formData.subject, perangkatCacheKey]);

  // State untuk Rencana Minggu Efektif (RME / RPE) & Kalender Pendidikan (dipersistenkan lintas perpindahan tab)
  const [rmeGanjil, setRmeGanjil] = useState<RmeMonthItem[]>(() =>
    isValidRmeMonthList(initialSavedRmeConfig?.rmeGanjil)
      ? initialSavedRmeConfig!.rmeGanjil!
      : DEFAULT_RME_GANJIL
  );
  const [rmeGenap, setRmeGenap] = useState<RmeMonthItem[]>(() =>
    isValidRmeMonthList(initialSavedRmeConfig?.rmeGenap)
      ? initialSavedRmeConfig!.rmeGenap!
      : DEFAULT_RME_GENAP
  );
  const [agendaSekolah, setAgendaSekolah] = useState<AgendaSekolahItem[]>(() =>
    Array.isArray(initialSavedRmeConfig?.agendaSekolah) && initialSavedRmeConfig!.agendaSekolah!.length > 0
      ? initialSavedRmeConfig!.agendaSekolah!
      : DEFAULT_AGENDA_SEKOLAH
  );
  const [catatanKalender, setCatatanKalender] = useState<string>(
    () => initialSavedRmeConfig?.catatanKalender || DEFAULT_CATATAN_KALENDER
  );
  const [isRmeExpanded, setIsRmeExpanded] = useState<boolean>(true);
  const [activeRmeTab, setActiveRmeTab] = useState<"ganjil" | "genap" | "agenda">("ganjil");

  useEffect(() => {
    try {
      const payloadToSave: SavedRmeConfigState = {
        rmeGanjil,
        rmeGenap,
        agendaSekolah,
        catatanKalender,
        jpPerMinggu: formData.jpPerMinggu
      };
      localStorage.setItem(`${perangkatCacheKey}_rme_state`, JSON.stringify(payloadToSave));
    } catch {}
  }, [rmeGanjil, rmeGenap, agendaSekolah, catatanKalender, formData.jpPerMinggu, perangkatCacheKey]);

  // State Opsional Roster Pelajaran Mingguan (tidak wajib diisi; otomatis aktif jika jadwal cocok atau guru membuat pola cepat)
  const [useRosterMode, setUseRosterMode] = useState<"auto" | "custom" | "off">(() => {
    try {
      const saved = localStorage.getItem(`${perangkatCacheKey}_roster_mode`);
      if (saved === "auto" || saved === "custom" || saved === "off") return saved;
    } catch {}
    return "auto";
  });
  const [customRosterSlots, setCustomRosterSlots] = useState<RosterSlot[]>(() => {
    try {
      const saved = localStorage.getItem(`${perangkatCacheKey}_roster`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  const [newRosterHari, setNewRosterHari] = useState<string>("Senin");
  const [newRosterJp, setNewRosterJp] = useState<number>(2);
  const [newRosterJam, setNewRosterJam] = useState<string>("07:30 - 09:00");
  const [isRosterPanelOpen, setIsRosterPanelOpen] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(`${perangkatCacheKey}_roster_mode`, useRosterMode);
    } catch {}
  }, [useRosterMode, perangkatCacheKey]);

  useEffect(() => {
    try {
      localStorage.setItem(`${perangkatCacheKey}_roster`, JSON.stringify(customRosterSlots));
    } catch {}
  }, [customRosterSlots, perangkatCacheKey]);

  const jadwalRoster = deriveRosterFromJadwal(jadwalList, formData.subject, formData.level);
  const customRoster = buildRosterSummaryFromSlots(customRosterSlots, formData.level);
  const activeRoster =
    useRosterMode === "off"
      ? buildRosterSummaryFromSlots([], formData.level)
      : useRosterMode === "custom"
      ? customRoster
      : jadwalRoster.isActive
      ? jadwalRoster
      : customRoster;

  // Kalkulasi Otomatis Total Pekan & Distribusi Jam Pelajaran (JP)
  const parsedJpPerMinggu = activeRoster.isActive
    ? activeRoster.totalJpPerMinggu
    : parseInt(formData.jpPerMinggu) || 3;
  const pertemuanPerMinggu = activeRoster.isActive ? activeRoster.pertemuanPerMinggu : 0;

  const totGanjilTotal = rmeGanjil.reduce((acc, m) => acc + (Number(m.totalWeeks) || 0), 0);
  const totGanjilNon = rmeGanjil.reduce((acc, m) => acc + (Number(m.nonEffective) || 0), 0);
  const totGanjilEff = rmeGanjil.reduce((acc, m) => acc + (Number(m.effective) || 0), 0);
  const jpGanjil = totGanjilEff * parsedJpPerMinggu;

  const totGenapTotal = rmeGenap.reduce((acc, m) => acc + (Number(m.totalWeeks) || 0), 0);
  const totGenapNon = rmeGenap.reduce((acc, m) => acc + (Number(m.nonEffective) || 0), 0);
  const totGenapEff = rmeGenap.reduce((acc, m) => acc + (Number(m.effective) || 0), 0);
  const jpGenap = totGenapEff * parsedJpPerMinggu;

  const totTahunanTotal = totGanjilTotal + totGenapTotal;
  const totTahunanNon = totGanjilNon + totGenapNon;
  const totTahunanEff = totGanjilEff + totGenapEff;
  const totalJpCalculated = totTahunanEff * parsedJpPerMinggu;
  const jpIntrakurikuler = totalJpCalculated;
  const pertemuanGanjil = pertemuanPerMinggu > 0 ? totGanjilEff * pertemuanPerMinggu : 0;
  const pertemuanGenap = pertemuanPerMinggu > 0 ? totGenapEff * pertemuanPerMinggu : 0;
  const totalPertemuanTahunan = pertemuanGanjil + pertemuanGenap;

  // Sinkronkan Alokasi Waktu Total otomatis setiap kali RME, JP/Minggu, atau Roster berubah
  useEffect(() => {
    const autoTotalJpText = `${totalJpCalculated} JP / Tahun (${jpGanjil} JP Sem 1, ${jpGenap} JP Sem 2)`;
    setFormData((prev) => (prev.totalJp === autoTotalJpText ? prev : { ...prev, totalJp: autoTotalJpText }));
  }, [totalJpCalculated, jpGanjil, jpGenap]);

  const handleAddCustomRosterSlot = () => {
    const slot: RosterSlot = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      hari: newRosterHari,
      jam: newRosterJam.trim() || undefined,
      jp: Math.min(8, Math.max(1, Number(newRosterJp) || 2))
    };
    setCustomRosterSlots((prev) => [...prev, slot]);
    setUseRosterMode("custom");
  };

  const handleRemoveCustomRosterSlot = (idx: number) => {
    setCustomRosterSlots((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleRmeGanjilChange = (index: number, field: keyof RmeMonthItem, value: any) => {
    setRmeGanjil((prev) => {
      const updated = [...prev];
      const item = { ...updated[index], [field]: value };
      if (field === "totalWeeks" || field === "nonEffective") {
        const total = field === "totalWeeks" ? Number(value) : Number(item.totalWeeks);
        const non = field === "nonEffective" ? Number(value) : Number(item.nonEffective);
        item.effective = Math.max(0, total - non);
      }
      updated[index] = item;
      return updated;
    });
  };

  const handleRmeGenapChange = (index: number, field: keyof RmeMonthItem, value: any) => {
    setRmeGenap((prev) => {
      const updated = [...prev];
      const item = { ...updated[index], [field]: value };
      if (field === "totalWeeks" || field === "nonEffective") {
        const total = field === "totalWeeks" ? Number(value) : Number(item.totalWeeks);
        const non = field === "nonEffective" ? Number(value) : Number(item.nonEffective);
        item.effective = Math.max(0, total - non);
      }
      updated[index] = item;
      return updated;
    });
  };

  const handleSyncJpToForm = () => {
    const newTotalJpText = `${totalJpCalculated} JP / Tahun (${jpGanjil} JP Sem 1, ${jpGenap} JP Sem 2)`;
    setFormData((prev) => ({
      ...prev,
      totalJp: newTotalJpText
    }));
    notifySimpanSuccess(`Alokasi waktu total form berhasil disinkronkan menjadi ${totalJpCalculated} JP / Tahun!`);
  };

  const handleResetRme = () => {
    setRmeGanjil(DEFAULT_RME_GANJIL);
    setRmeGenap(DEFAULT_RME_GENAP);
    setAgendaSekolah(DEFAULT_AGENDA_SEKOLAH);
    setCatatanKalender(DEFAULT_CATATAN_KALENDER);
    notifySimpanSuccess("Data Rencana Minggu Efektif & Kalender Sekolah dikembalikan ke standar!");
  };

  const handleAddAgenda = () => {
    const newId = String(Date.now());
    setAgendaSekolah((prev) => [
      ...prev,
      {
        id: newId,
        kegiatan: "Kegiatan / Agenda Sekolah Baru",
        waktu: "Pekan Ke-..., Bulan ...",
        semester: "Ganjil",
        kategori: "Kurikuler"
      }
    ]);
  };

  const handleDeleteAgenda = (id: string) => {
    setAgendaSekolah((prev) => prev.filter((a) => a.id !== id));
  };

  const handleAgendaChange = (id: string, field: keyof AgendaSekolahItem, value: any) => {
    setAgendaSekolah((prev) =>
      prev.map((a) => (a.id === id ? { ...a, [field]: value } : a))
    );
  };

  const docTypeList = [
    { id: "rme", label: "0. RME & Kalender", fullTitle: "Rencana Minggu Efektif (RME / RPE) & Kalender Pendidikan", icon: CalendarDays },
    { id: "analisis_cp", label: "1. Analisis CP", fullTitle: "Analisis Capaian Pembelajaran (CP)", icon: BookOpen },
    { id: "tp", label: "2. Tujuan Pembelajaran (TP)", fullTitle: "Tujuan Pembelajaran (TP)", icon: FileCheck },
    { id: "atp", label: "3. Alur TP (ATP)", fullTitle: "Alur Tujuan Pembelajaran (ATP)", icon: Layers },
    { id: "prota", label: "4. Program Tahunan", fullTitle: "Program Tahunan (Prota)", icon: Calendar },
    { id: "prosem", label: "5. Program Semester", fullTitle: "Program Semester (Prosem)", icon: FileSpreadsheet },
    { id: "kktp", label: "6. KKTP", fullTitle: "Kriteria Ketercapaian Tujuan Pembelajaran (KKTP)", icon: Award }
  ];

  const handleFillSample = () => {
    const newSampleData = {
      school: config.Nama_Sekolah || "SMP Islam Athirah Baruga Antang",
      subject: "Matematika",
      singkatanMapel: "MTK",
      level: "Fase D / Kelas VIII",
      year: "2026/2027",
      totalJp: "114 JP / Tahun",
      jpPerMinggu: "3 JP/Minggu",
      teacher: config.Nama_Guru || "Ahmad Rifky Ridha, M.Pd.",
      nipTeacher: config.NIP_Guru || "-",
      cityDate: `${config.Tempat_Tanda_Tangan || "Makassar"}, 14 Juli 2026`,
      principal: config.Nama_Kepsek || "Dr. Suriana, S.Pd., M.Pd.",
      nipPrincipal: config.NIP_Kepsek || "-",
      cpRasional: "Pada akhir Fase D, peserta didik mampu memahami, menyelesaikan masalah, dan bernalar menggunakan pola, relasi, bentuk aljabar, geometri, serta analisis data dan peluang dalam kehidupan sehari-hari.",
      cpElemen: `Elemen 1 — Bilangan:
Peserta didik mampu membaca, menulis, membandingkan bilangan bulat, rasional, dan irasional, serta menggunakannya dalam menyelesaikan masalah kontekstual.

Elemen 2 — Aljabar:
Peserta didik mampu menyatakan situasi ke dalam bentuk aljabar, menggunakan sifat-sifat operasi untuk menghasilkan bentuk aljabar yang ekuivalen, serta menyelesaikan sistem persamaan linier.

Elemen 3 — Pengukuran & Geometri:
Peserta didik mampu menghitung luas lingkaran, volume bangun ruang sisi datar, menggunakan teorema Pythagoras, dan transformasi geometri.

Elemen 4 — Analisis Data dan Peluang:
Peserta didik mampu merumuskan pertanyaan, mengumpulkan, menyajikan, dan menganalisis data untuk menjawab pertanyaan serta menentukan peluang empiris dan teoretis.`,
      customInstructions: `Urutan Materi Semester 1:
Bab 1: Bilangan Berpangkat dan Bentuk Akar
Bab 2: Teorema Pythagoras
Bab 3: Sistem Persamaan Linear Dua Variabel (SPLDV)

Urutan Materi Semester 2:
Bab 4: Relasi dan Fungsi
Bab 5: Persamaan Garis Lurus
Bab 6: Statistika dan Analisis Peluang
Fokuskan seluruh TP dan ATP pada pemecahan masalah kontekstual dan integrasi unjuk kerja Public Speaking.`
    };
    userSelectedSubjectRef.current = true;
    userSelectedLevelRef.current = true;
    try {
      localStorage.setItem(`${perangkatCacheKey}_subject`, "matematika");
    } catch {}
    setFormData(newSampleData);
    setRmeGanjil(DEFAULT_RME_GANJIL);
    setRmeGenap(DEFAULT_RME_GENAP);
    setAgendaSekolah(DEFAULT_AGENDA_SEKOLAH);
    setCatatanKalender(DEFAULT_CATATAN_KALENDER);
    setDocGenerationMeta({});
    setGeneratedDocs((prev) => ({
      rme: prev.rme || buildInstantRmeHtml(),
      analisis_cp: "",
      tp: "",
      atp: "",
      prota: "",
      prosem: "",
      kktp: ""
    }));
    // Sinkronkan ke Modul Ajar AI bersama ringkasan RME standar
    const samplePekanGanjil = DEFAULT_RME_GANJIL.reduce((a, m) => a + m.effective, 0);
    const samplePekanGenap = DEFAULT_RME_GENAP.reduce((a, m) => a + m.effective, 0);
    const sampleJpMinggu = activeRoster.isActive ? activeRoster.totalJpPerMinggu : 3;
    savePerangkatSyncData(
      extractSyncDataFromPerangkat({
        ...newSampleData,
        rme: {
          ganjil: DEFAULT_RME_GANJIL,
          genap: DEFAULT_RME_GENAP,
          summary: {
            pekanGanjil: samplePekanGanjil,
            pekanGenap: samplePekanGenap,
            totalPekan: samplePekanGanjil + samplePekanGenap,
            jpGanjil: samplePekanGanjil * sampleJpMinggu,
            jpGenap: samplePekanGenap * sampleJpMinggu,
            totalJp: (samplePekanGanjil + samplePekanGenap) * sampleJpMinggu,
            jpIntrakurikuler: (samplePekanGanjil + samplePekanGenap) * sampleJpMinggu,
            jpPerMinggu: sampleJpMinggu,
            pertemuanPerMinggu: activeRoster.isActive ? activeRoster.pertemuanPerMinggu : undefined,
            polaJpPerPertemuan: activeRoster.isActive ? activeRoster.polaJpPerPertemuan : undefined,
            hariPertemuanList: activeRoster.isActive ? activeRoster.hariPertemuanList : undefined,
            rosterRingkasan: activeRoster.isActive ? activeRoster.ringkasanSingkat : undefined
          }
        }
      })
    );
    notifySimpanSuccess("Contoh data Matematika Kelas VIII & RME Kalender Sekolah berhasil dimuat & disinkronkan ke Modul Ajar!");
  };

  // Helper to sanitize HTML output and ensure school logo in top-left header
  const sanitizeHtmlForOutput = (rawHtml: string) => {
    if (!rawHtml) return "";
    let clean = rawHtml;
    const defaultLogoTag = `<img src="${config.Logo_Kiri || config.Logo_Kanan || 'https://lh3.googleusercontent.com/d/19TVwFRIp_t7sHTMntziM9SgZVoJAkhQU'}" alt="Logo Sekolah" class="logo-sekolah" style="max-height: 70px; width: auto; float: left; margin-right: 15px; object-fit: contain;" />`;
    
    // Replace logo placeholders with top-left header logo
    clean = clean.replace(/\[\s*LOGO[^\n\]]*\]/gi, defaultLogoTag);
    clean = clean.replace(/\[\s*Gambar Logo[^\n\]]*\]/gi, defaultLogoTag);
    // Remove print buttons/text like "🖨️ Cetak Dokumen"
    clean = clean.replace(/<button[^>]*>.*?cetak.*?<\/button>/gi, "");
    clean = clean.replace(/<a[^>]*>.*?cetak.*?<\/a>/gi, "");
    clean = clean.replace(/🖨️?\s*Cetak\s*Dokumen/gi, "");
    clean = clean.replace(/🖨️/g, "");
    return clean;
  };

  const buildInstantRmeHtml = () => {
    let totG1Weeks = 0, totG1Non = 0, totG1Eff = 0;
    let totG2Weeks = 0, totG2Non = 0, totG2Eff = 0;

    const rowsGanjil = rmeGanjil.map((r, idx) => {
      totG1Weeks += Number(r.totalWeeks || 0);
      totG1Non += Number(r.nonEffective || 0);
      totG1Eff += Number(r.effective || 0);
      return `<tr>
        <td style="text-align:center; border:1px solid #333; padding:6px 8px;">${idx + 1}</td>
        <td style="border:1px solid #333; padding:6px 8px;"><strong>${r.month}</strong></td>
        <td style="text-align:center; border:1px solid #333; padding:6px 8px;">${r.totalWeeks}</td>
        <td style="text-align:center; border:1px solid #333; padding:6px 8px;">${r.nonEffective}</td>
        <td style="text-align:center; font-weight:bold; color:#1a3a5c; border:1px solid #333; padding:6px 8px;">${r.effective}</td>
        <td style="border:1px solid #333; padding:6px 8px;">${r.note || '-'}</td>
      </tr>`;
    }).join("");

    const rowsGenap = rmeGenap.map((r, idx) => {
      totG2Weeks += Number(r.totalWeeks || 0);
      totG2Non += Number(r.nonEffective || 0);
      totG2Eff += Number(r.effective || 0);
      return `<tr>
        <td style="text-align:center; border:1px solid #333; padding:6px 8px;">${idx + 1}</td>
        <td style="border:1px solid #333; padding:6px 8px;"><strong>${r.month}</strong></td>
        <td style="text-align:center; border:1px solid #333; padding:6px 8px;">${r.totalWeeks}</td>
        <td style="text-align:center; border:1px solid #333; padding:6px 8px;">${r.nonEffective}</td>
        <td style="text-align:center; font-weight:bold; color:#1a3a5c; border:1px solid #333; padding:6px 8px;">${r.effective}</td>
        <td style="border:1px solid #333; padding:6px 8px;">${r.note || '-'}</td>
      </tr>`;
    }).join("");

    const totEffYear = totG1Eff + totG2Eff;
    const totJpYear = totEffYear * parsedJpPerMinggu;
    const jpIntra = totJpYear;

    const rowsAgenda = agendaSekolah.map((a, idx) => `
      <tr>
        <td style="text-align:center; border:1px solid #333; padding:6px 8px;">${idx + 1}</td>
        <td style="border:1px solid #333; padding:6px 8px;"><strong>${a.kegiatan}</strong></td>
        <td style="text-align:center; border:1px solid #333; padding:6px 8px;">${a.waktu}</td>
        <td style="text-align:center; border:1px solid #333; padding:6px 8px;">${a.semester || 'Ganjil'}</td>
        <td style="text-align:center; border:1px solid #333; padding:6px 8px;"><span style="padding:2px 8px; border-radius:4px; font-size:9pt; background-color:#e0f2fe; color:#0369a1;">${a.kategori || 'Kurikuler'}</span></td>
      </tr>
    `).join("");

    const isAthirah = /athirah/i.test(formData.school || "");
    const isSameAsConfigSchool =
      Boolean(config.Nama_Sekolah) &&
      (formData.school || "").trim().toLowerCase() === (config.Nama_Sekolah || "").trim().toLowerCase();
    const headerOrg = isAthirah
      ? "YAYASAN PENDIDIKAN ISLAM ATHIRAH"
      : isSameAsConfigSchool && config.Pemerintah
      ? config.Pemerintah
      : "PEMERINTAH DAERAH / DINAS PENDIDIKAN DAN KEBUDAYAAN";
    const headerAddress = isAthirah
      ? "Jl. Kajenjeng Raya Bukit Baruga Antang, Kota Makassar — Sulawesi Selatan"
      : isSameAsConfigSchool && config.Alamat_Sekolah
      ? config.Alamat_Sekolah
      : "Jalan Pendidikan Terpadu No. 01 — Akreditasi A | Email: info@sekolah.sch.id";

    return `
      <div style="font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #1e293b; line-height: 1.5; font-size: 11pt;">
        <div class="kop-surat" style="text-align:center; border-bottom:3px double #0f172a; padding-bottom:12px; margin-bottom:20px; overflow:hidden;">
          <h3 style="margin:0; font-size:11.5pt; font-weight:bold; text-transform:uppercase; color:#334155;">${headerOrg}</h3>
          <h2 style="margin:4px 0; font-size:14pt; font-weight:bold; text-transform:uppercase; color:#1a3a5c;">${formData.school.toUpperCase()}</h2>
          <p style="margin:2px 0 0; font-size:9.5pt; color:#475569;">${headerAddress}</p>
        </div>

        <div class="doc-title" style="text-align:center; font-size:14pt; font-weight:bold; color:#1a3a5c; margin-bottom:4px; text-transform:uppercase;">
          RENCANA MINGGU EFEKTIF (RME / RPE) &amp; KALENDER PENDIDIKAN
        </div>
        <div class="doc-subtitle" style="text-align:center; font-size:10pt; color:#64748b; margin-bottom:20px;">
          Analisis Pekan Efektif &amp; Distribusi Jam Pelajaran (JP) | Tahun Pelajaran ${formData.year}
        </div>

        <div class="section-title" style="font-size:11.5pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:4px; margin-top:20px; margin-bottom:10px;">
          A. IDENTITAS PROGRAM &amp; SATUAN PENDIDIKAN
        </div>
        <table class="adm-table" style="width:100%; border-collapse:collapse; margin-bottom:16px; font-size:10.5pt;">
          <tr>
            <td style="width:25%; font-weight:bold; background-color:#f1f5f9; border:1px solid #333; padding:6px 8px;">Satuan Pendidikan</td>
            <td style="border:1px solid #333; padding:6px 8px;">${formData.school}</td>
            <td style="width:25%; font-weight:bold; background-color:#f1f5f9; border:1px solid #333; padding:6px 8px;">Mata Pelajaran</td>
            <td style="border:1px solid #333; padding:6px 8px;">${formData.subject} (${formData.singkatanMapel})</td>
          </tr>
          <tr>
            <td style="font-weight:bold; background-color:#f1f5f9; border:1px solid #333; padding:6px 8px;">Fase / Kelas</td>
            <td style="border:1px solid #333; padding:6px 8px;">${formData.level}</td>
            <td style="font-weight:bold; background-color:#f1f5f9; border:1px solid #333; padding:6px 8px;">Tahun Pelajaran</td>
            <td style="border:1px solid #333; padding:6px 8px;">${formData.year}</td>
          </tr>
          <tr>
            <td style="font-weight:bold; background-color:#f1f5f9; border:1px solid #333; padding:6px 8px;">Beban Tatap Muka</td>
            <td style="border:1px solid #333; padding:6px 8px;">${
              activeRoster.isActive
                ? `${activeRoster.totalJpPerMinggu} JP/Minggu (${activeRoster.ringkasanSingkat})`
                : formData.jpPerMinggu
            }</td>
            <td style="font-weight:bold; background-color:#f1f5f9; border:1px solid #333; padding:6px 8px;">Guru Pengampu</td>
            <td style="border:1px solid #333; padding:6px 8px;">${formData.teacher}</td>
          </tr>
        </table>

        <div style="font-size:11.5pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:4px; margin-top:20px; margin-bottom:10px;">
          B. ANALISIS MINGGU EFEKTIF SEMESTER GANJIL
        </div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:16px; font-size:10pt;">
          <thead>
            <tr style="background-color:#1a3a5c; color:#ffffff;">
              <th style="width:6%; border:1px solid #333; padding:8px; text-align:center;">No</th>
              <th style="width:18%; border:1px solid #333; padding:8px;">Nama Bulan</th>
              <th style="width:14%; border:1px solid #333; padding:8px; text-align:center;">Jumlah Minggu</th>
              <th style="width:16%; border:1px solid #333; padding:8px; text-align:center;">Minggu Tdk Efektif</th>
              <th style="width:14%; border:1px solid #333; padding:8px; text-align:center;">Minggu Efektif</th>
              <th style="border:1px solid #333; padding:8px;">Keterangan / Agenda Kegiatan Sekolah</th>
            </tr>
          </thead>
          <tbody>
            ${rowsGanjil}
            <tr style="background-color:#f1f5f9; font-weight:bold;">
              <td colspan="2" style="border:1px solid #333; padding:6px 8px; text-align:center;">Jumlah Semester Ganjil</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center;">${totG1Weeks}</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center;">${totG1Non}</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; color:#1a3a5c;">${totG1Eff}</td>
              <td style="border:1px solid #333; padding:6px 8px;">Pekan Efektif Ganjil = ${totG1Eff * parsedJpPerMinggu} Jam Pelajaran (JP)</td>
            </tr>
          </tbody>
        </table>

        <div style="font-size:11.5pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:4px; margin-top:20px; margin-bottom:10px;">
          C. ANALISIS MINGGU EFEKTIF SEMESTER GENAP
        </div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:16px; font-size:10pt;">
          <thead>
            <tr style="background-color:#1a3a5c; color:#ffffff;">
              <th style="width:6%; border:1px solid #333; padding:8px; text-align:center;">No</th>
              <th style="width:18%; border:1px solid #333; padding:8px;">Nama Bulan</th>
              <th style="width:14%; border:1px solid #333; padding:8px; text-align:center;">Jumlah Minggu</th>
              <th style="width:16%; border:1px solid #333; padding:8px; text-align:center;">Minggu Tdk Efektif</th>
              <th style="width:14%; border:1px solid #333; padding:8px; text-align:center;">Minggu Efektif</th>
              <th style="border:1px solid #333; padding:8px;">Keterangan / Agenda Kegiatan Sekolah</th>
            </tr>
          </thead>
          <tbody>
            ${rowsGenap}
            <tr style="background-color:#f1f5f9; font-weight:bold;">
              <td colspan="2" style="border:1px solid #333; padding:6px 8px; text-align:center;">Jumlah Semester Genap</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center;">${totG2Weeks}</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center;">${totG2Non}</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; color:#1a3a5c;">${totG2Eff}</td>
              <td style="border:1px solid #333; padding:6px 8px;">Pekan Efektif Genap = ${totG2Eff * parsedJpPerMinggu} Jam Pelajaran (JP)</td>
            </tr>
          </tbody>
        </table>

        <div style="font-size:11.5pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:4px; margin-top:20px; margin-bottom:10px;">
          D. REKAPITULASI RENCANA PEKAN EFEKTIF (RPE) & DISTRIBUSI JAM PELAJARAN
        </div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:16px; font-size:10.5pt;">
          <thead>
            <tr style="background-color:#1a3a5c; color:#ffffff;">
              <th style="width:8%; border:1px solid #333; padding:8px; text-align:center;">No</th>
              <th style="border:1px solid #333; padding:8px;">Komponen Distribusi Jam Pembelajaran</th>
              <th style="width:22%; border:1px solid #333; padding:8px; text-align:center;">Jumlah Pekan</th>
              <th style="width:25%; border:1px solid #333; padding:8px; text-align:center;">Alokasi Jam Pelajaran (JP)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center;">1</td>
              <td style="border:1px solid #333; padding:6px 8px;">Jumlah Pekan Efektif Semester Ganjil</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; font-weight:bold;">${totG1Eff} Pekan</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; font-weight:bold;">${totG1Eff * parsedJpPerMinggu} JP</td>
            </tr>
            <tr>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center;">2</td>
              <td style="border:1px solid #333; padding:6px 8px;">Jumlah Pekan Efektif Semester Genap</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; font-weight:bold;">${totG2Eff} Pekan</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; font-weight:bold;">${totG2Eff * parsedJpPerMinggu} JP</td>
            </tr>
            <tr style="background-color:#f8fafc; font-weight:bold;">
              <td style="border:1px solid #333; padding:6px 8px; text-align:center;">3</td>
              <td style="border:1px solid #333; padding:6px 8px;"><strong>Total Pekan Efektif 1 Tahun Ajaran</strong></td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; color:#1a3a5c;">${totEffYear} Pekan</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; color:#1a3a5c;">${totJpYear} JP</td>
            </tr>
            <tr>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center;">4</td>
              <td style="border:1px solid #333; padding:6px 8px;">Alokasi Tatap Muka Intrakurikuler Penuh (100%)</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center;">${totEffYear} Pekan</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; font-weight:bold; color:#166534;">${jpIntra} JP</td>
            </tr>
          </tbody>
        </table>

        <div style="font-size:11.5pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:4px; margin-top:20px; margin-bottom:10px;">
          E. KALENDER PENDIDIKAN & AGENDA UTAMA SEKOLAH
        </div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:16px; font-size:10pt;">
          <thead>
            <tr style="background-color:#1a3a5c; color:#ffffff;">
              <th style="width:6%; border:1px solid #333; padding:8px; text-align:center;">No</th>
              <th style="border:1px solid #333; padding:8px;">Nama Agenda / Kegiatan Sekolah</th>
              <th style="width:25%; border:1px solid #333; padding:8px; text-align:center;">Rentang Waktu / Tanggal</th>
              <th style="width:12%; border:1px solid #333; padding:8px; text-align:center;">Semester</th>
              <th style="width:16%; border:1px solid #333; padding:8px; text-align:center;">Kategori</th>
            </tr>
          </thead>
          <tbody>
            ${rowsAgenda}
          </tbody>
        </table>

        <div style="background-color:#f8fafc; border-left:4px solid #1a3a5c; padding:10px 14px; margin-bottom:20px; font-size:10pt;">
          <strong>Catatan Pedoman Kalender Pendidikan:</strong><br>
          ${catatanKalender || 'Kalender Pendidikan berpedoman pada Keputusan Dinas Pendidikan dan Kalender Akademik Resmi Sekolah.'}
        </div>

        ${
          activeRoster.isActive
            ? `
        <div style="font-size:11.5pt; font-weight:bold; color:#1a3a5c; border-bottom:1.5px solid #1a3a5c; padding-bottom:4px; margin-top:20px; margin-bottom:10px;">
          F. DISTRIBUSI ROSTER PELAJARAN MINGGUAN (${activeRoster.totalJpPerMinggu} JP / ${activeRoster.pertemuanPerMinggu} PERTEMUAN PER PEKAN)
        </div>
        <table style="width:100%; border-collapse:collapse; margin-bottom:16px; font-size:10pt;">
          <thead>
            <tr style="background-color:#1a3a5c; color:#ffffff;">
              <th style="width:8%; border:1px solid #333; padding:6px; text-align:center;">Sesi</th>
              <th style="width:20%; border:1px solid #333; padding:6px;">Hari</th>
              <th style="width:24%; border:1px solid #333; padding:6px; text-align:center;">Rentang Jam / Jam Ke</th>
              <th style="width:18%; border:1px solid #333; padding:6px; text-align:center;">Alokasi JP</th>
              <th style="border:1px solid #333; padding:6px; text-align:center;">Estimasi Durasi Tatap Muka</th>
            </tr>
          </thead>
          <tbody>
            ${activeRoster.slots
              .map(
                (slot, sIdx) => `
              <tr>
                <td style="border:1px solid #333; padding:6px 8px; text-align:center; font-weight:bold;">${sIdx + 1}</td>
                <td style="border:1px solid #333; padding:6px 8px;"><strong>${slot.hari}</strong></td>
                <td style="border:1px solid #333; padding:6px 8px; text-align:center;">${slot.jam || "-"}${slot.jamKe ? ` (Jam ke-${slot.jamKe})` : ""}</td>
                <td style="border:1px solid #333; padding:6px 8px; text-align:center; font-weight:bold;">${slot.jp} JP</td>
                <td style="border:1px solid #333; padding:6px 8px; text-align:center;">${slot.jp * (slot.menitPerJp || activeRoster.menitPerJp)} Menit (@ ${slot.menitPerJp || activeRoster.menitPerJp} mnt/JP)</td>
              </tr>`
              )
              .join("")}
            <tr style="background-color:#f1f5f9; font-weight:bold;">
              <td colspan="3" style="border:1px solid #333; padding:6px 8px; text-align:right;">Total per Pekan &amp; Estimasi Tatap Muka Tahunan:</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; color:#1a3a5c;">${activeRoster.totalJpPerMinggu} JP</td>
              <td style="border:1px solid #333; padding:6px 8px; text-align:center; color:#1a3a5c;">${totalPertemuanTahunan} Pertemuan/Tahun (Ganjil ${pertemuanGanjil}, Genap ${pertemuanGenap})</td>
            </tr>
          </tbody>
        </table>`
            : ""
        }

        <table style="width:100%; border:none; margin-top:30px; font-size:10pt;">
          <tr>
            <td style="border:none; text-align:center; width:50%; vertical-align:top;">
              Mengetahui,<br>
              <strong>Kepala Satuan Pendidikan</strong><br><br><br><br><br>
              <strong><u>${formData.principal}</u></strong><br>
              NIP. ${formData.nipPrincipal}
            </td>
            <td style="border:none; text-align:center; width:50%; vertical-align:top;">
              ${formData.cityDate}<br>
              <strong>Guru Mata Pelajaran</strong><br><br><br><br><br>
              <strong><u>${formData.teacher}</u></strong><br>
              NIP. ${formData.nipTeacher}
            </td>
          </tr>
        </table>
      </div>
    `;
  };

  const currentRmeSignature = React.useMemo(
    () =>
      JSON.stringify({
        jpPerMinggu: parsedJpPerMinggu,
        pekanGanjil: totGanjilEff,
        pekanGenap: totGenapEff,
        jpGanjil,
        jpGenap,
        totalJp: totalJpCalculated,
        polaRoster: activeRoster.isActive ? activeRoster.polaJpPerPertemuan : [],
        hariRoster: activeRoster.isActive ? activeRoster.hariPertemuanList : []
      }),
    [
      parsedJpPerMinggu,
      totGanjilEff,
      totGenapEff,
      jpGanjil,
      jpGenap,
      totalJpCalculated,
      activeRoster.isActive,
      activeRoster.polaJpPerPertemuan.join(","),
      activeRoster.hariPertemuanList.join(",")
    ]
  );

  const buildCurrentDocMetaEntry = (): PerangkatDocGenerationMeta => ({
    rmeSig: currentRmeSignature,
    totalJp: totalJpCalculated,
    jpPerMinggu: parsedJpPerMinggu,
    jpGanjil,
    jpGenap,
    pekanGanjil: totGanjilEff,
    pekanGenap: totGenapEff,
    rosterRingkasan: activeRoster.isActive ? activeRoster.ringkasanSingkat : undefined,
    generatedAt: new Date().toISOString()
  });

  const getPayloadFormData = () => {
    const isAthirah = /athirah/i.test(formData.school || "");
    const isSameAsConfigSchool =
      Boolean(config.Nama_Sekolah) &&
      (formData.school || "").trim().toLowerCase() === (config.Nama_Sekolah || "").trim().toLowerCase();
    const pemerintah = isAthirah
      ? "YAYASAN PENDIDIKAN ISLAM ATHIRAH"
      : isSameAsConfigSchool && config.Pemerintah
      ? config.Pemerintah
      : "PEMERINTAH DAERAH / DINAS PENDIDIKAN DAN KEBUDAYAAN";
    const schoolAddress = isAthirah
      ? "Jl. Kajenjeng Raya Bukit Baruga Antang, Kota Makassar — Sulawesi Selatan"
      : isSameAsConfigSchool && config.Alamat_Sekolah
      ? config.Alamat_Sekolah
      : "Jalan Pendidikan Terpadu No. 01 — Akreditasi A | Email: info@sekolah.sch.id";

    const effectiveJpMingguText = activeRoster.isActive
      ? `${activeRoster.totalJpPerMinggu} JP/Minggu (${activeRoster.pertemuanPerMinggu} Pertemuan/Pekan)`
      : formData.jpPerMinggu;
    const effectiveTotalJpText =
      totalJpCalculated > 0
        ? `${totalJpCalculated} JP / Tahun (${jpGanjil} JP Sem 1, ${jpGenap} JP Sem 2)`
        : formData.totalJp;

    return {
      ...formData,
      totalJp: effectiveTotalJpText,
      jpPerMinggu: effectiveJpMingguText,
      pemerintah,
      schoolAddress,
      rme: {
        ganjil: rmeGanjil,
        genap: rmeGenap,
        agenda: agendaSekolah,
        catatanKalender,
        summary: {
          pekanGanjil: totGanjilEff,
          pekanGenap: totGenapEff,
          totalPekan: totTahunanEff,
          jpGanjil,
          jpGenap,
          totalJp: totalJpCalculated,
          jpIntrakurikuler,
          jpPerMinggu: parsedJpPerMinggu,
          pertemuanPerMinggu: activeRoster.isActive ? activeRoster.pertemuanPerMinggu : undefined,
          polaJpPerPertemuan: activeRoster.isActive ? activeRoster.polaJpPerPertemuan : undefined,
          hariPertemuanList: activeRoster.isActive ? activeRoster.hariPertemuanList : undefined,
          rosterRingkasan: activeRoster.isActive ? activeRoster.ringkasanSingkat : undefined,
          pertemuanGanjil: activeRoster.isActive ? pertemuanGanjil : undefined,
          pertemuanGenap: activeRoster.isActive ? pertemuanGenap : undefined,
          totalPertemuanTahunan: activeRoster.isActive ? totalPertemuanTahunan : undefined
        }
      }
    };
  };

  // Deteksi gabungan (isi total JP HTML + sidik jari RME/Roster) untuk dokumen hilir yang tertinggal dari RME aktif
  const staleDocReasons = React.useMemo(
    () =>
      evaluatePerangkatCacheStaleness({
        generatedDocs,
        formData: getPayloadFormData(),
        docGenerationMeta,
        currentRmeSignature,
        activeSummary: {
          totalJp: totalJpCalculated,
          jpPerMinggu: parsedJpPerMinggu,
          jpGanjil,
          jpGenap,
          rosterRingkasan: activeRoster.isActive ? activeRoster.ringkasanSingkat : undefined
        }
      }),
    [
      generatedDocs.tp,
      generatedDocs.atp,
      generatedDocs.prota,
      generatedDocs.prosem,
      generatedDocs.kktp,
      docGenerationMeta,
      currentRmeSignature,
      totalJpCalculated,
      parsedJpPerMinggu,
      jpGanjil,
      jpGenap,
      activeRoster.isActive,
      activeRoster.ringkasanSingkat,
      formData.customInstructions
    ]
  );

  const staleDocIds = React.useMemo(() => Object.keys(staleDocReasons), [staleDocReasons]);

  const handleClearStaleDocs = () => {
    if (staleDocIds.length === 0) return;
    const nextDocs = { ...generatedDocs };
    const nextMeta = { ...docGenerationMeta };
    for (const docId of staleDocIds) {
      nextDocs[docId] = "";
      delete nextMeta[docId];
    }
    setGeneratedDocs(nextDocs);
    setDocGenerationMeta(nextMeta);
    try {
      const payload = getPayloadFormData();
      savePerangkatSyncData(extractSyncDataFromPerangkat(payload, nextDocs));
    } catch (err) {
      console.warn("Gagal sinkron pasca pembersihan cache dokumen usang:", err);
    }
    notifySimpanSuccess("Cache dokumen usang dibersihkan. Silakan generate ulang sesuai RME & Roster terbaru.");
  };

  // Real-time preview & synchronization on mount and whenever formData or RME/Kalender/Roster changes
  React.useEffect(() => {
    const freshRmeHtml = sanitizeHtmlForOutput(buildInstantRmeHtml());
    setGeneratedDocs((prev) => (prev.rme === freshRmeHtml ? prev : { ...prev, rme: freshRmeHtml }));

    try {
      const payload = getPayloadFormData();
      savePerangkatSyncData(
        extractSyncDataFromPerangkat(
          payload,
          { ...generatedDocs, rme: freshRmeHtml },
          { staleDocTypes: staleDocIds }
        )
      );
    } catch (err) {
      console.warn("Auto-sync update notice:", err);
    }
  }, [
    formData.subject,
    formData.singkatanMapel,
    formData.level,
    formData.year,
    formData.school,
    formData.teacher,
    formData.nipTeacher,
    formData.cityDate,
    formData.principal,
    formData.nipPrincipal,
    formData.cpRasional,
    formData.cpElemen,
    formData.customInstructions,
    formData.jpPerMinggu,
    formData.totalJp,
    useRosterMode,
    activeRoster.isActive,
    activeRoster.ringkasanSingkat,
    activeRoster.totalJpPerMinggu,
    activeRoster.polaJpPerPertemuan.join(","),
    activeRoster.hariPertemuanList.join(","),
    rmeGanjil,
    rmeGenap,
    agendaSekolah,
    catatanKalender,
    totGanjilEff,
    totGenapEff,
    staleDocIds.join(",")
  ]);

  const handleJumpToModulAjar = () => {
    try {
      const payload = getPayloadFormData();
      savePerangkatSyncData(
        extractSyncDataFromPerangkat(payload, generatedDocs, { staleDocTypes: staleDocIds })
      );
      notifySimpanSuccess("Data Perangkat Ajar & Daftar Bab berhasil disinkronkan ke Modul Ajar AI!");
    } catch (e) {
      console.warn("Sync jump notice:", e);
    }
    if (onNavigateToModulAjar) {
      onNavigateToModulAjar();
    }
  };

  const handleGenerateDoc = async (targetType: string) => {
    setIsGenerating(true);
    const docMeta = docTypeList.find((d) => d.id === targetType);
    setGeneratingProgress(`Menyusun ${docMeta?.fullTitle || targetType}...`);

    try {
      const basePayloadFormData = getPayloadFormData();
      const upstreamReference = extractUpstreamReference(
        targetType,
        generatedDocs,
        basePayloadFormData,
        { staleDocTypes: staleDocIds }
      );
      const payloadFormData = upstreamReference
        ? { ...basePayloadFormData, upstreamReference }
        : basePayloadFormData;
      let cleanedHtml = "";
      let isFallbackUsed = false;

      // Special case: instant local RME
      if (targetType === "rme") {
        cleanedHtml = sanitizeHtmlForOutput(buildInstantRmeHtml());
      } else {
        try {
          const res = await fetch("/api/ai/generate-perangkat-ajar", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              docType: targetType,
              formData: payloadFormData
            })
          });

          const contentType = res.headers.get("content-type") || "";
          if (res.ok && contentType.includes("application/json")) {
            const data = await res.json();
            if (data.status === "success" && data.html) {
              cleanedHtml = sanitizeHtmlForOutput(data.html);
              if (data.isFallback) isFallbackUsed = true;
            } else {
              throw new Error(data.message || "Gagal menghasilkan dokumen dari AI");
            }
          } else {
            console.warn("Backend API returned non-JSON / timeout response, activating instant Kurikulum Merdeka builder");
            cleanedHtml = sanitizeHtmlForOutput(buildKurikulumMerdekaDocument(targetType, payloadFormData));
            isFallbackUsed = true;
          }
        } catch (fetchErr: any) {
          console.warn("API call failed or timed out, compiling Kurikulum Merdeka document directly:", fetchErr?.message);
          cleanedHtml = sanitizeHtmlForOutput(buildKurikulumMerdekaDocument(targetType, payloadFormData));
          isFallbackUsed = true;
        }
      }

      if (cleanedHtml) {
        // Bila dokumen hulu (mis. Analisis CP / TP / ATP / PROTA) dibuat ulang, bersihkan dokumen hilir yang kini usang
        // agar PROTA/PROSEM/KKTP dan sinkronisasi Modul Ajar tidak menarik data dari versi lama.
        const nextDocs: Record<string, string> = {
          ...generatedDocs,
          [targetType]: cleanedHtml
        };
        const nextMeta: Record<string, PerangkatDocGenerationMeta> = {
          ...docGenerationMeta,
          [targetType]: buildCurrentDocMetaEntry()
        };
        const depIdx = DOC_DEPENDENCY_ORDER.indexOf(targetType as (typeof DOC_DEPENDENCY_ORDER)[number]);
        if (depIdx >= 0) {
          for (let d = depIdx + 1; d < DOC_DEPENDENCY_ORDER.length; d++) {
            const downstreamId = DOC_DEPENDENCY_ORDER[d];
            nextDocs[downstreamId] = "";
            delete nextMeta[downstreamId];
          }
        }
        try {
          localStorage.setItem(`${perangkatCacheKey}_subject`, (formData.subject || "").trim().toLowerCase());
        } catch {}
        setGeneratedDocs(nextDocs);
        setDocGenerationMeta(nextMeta);

        const remainingStale = staleDocIds.filter(
          (id) => id !== targetType && Boolean(nextDocs[id])
        );

        // Sinkronkan data perangkat, alokasi waktu & bab ke Modul Ajar AI
        try {
          savePerangkatSyncData(
            extractSyncDataFromPerangkat(payloadFormData, nextDocs, { staleDocTypes: remainingStale })
          );
        } catch (e) {
          console.warn("Gagal sinkron perangkat pasca generasi:", e);
        }

        notifySimpanSuccess(
          isFallbackUsed
            ? `${docMeta?.fullTitle || "Dokumen"} berhasil disusun otomatis sesuai standar Kurikulum Merdeka!`
            : `${docMeta?.fullTitle || "Dokumen"} berhasil dibuat!`
        );
      }
    } catch (err: any) {
      console.error(err);
      notifySimpanError(`Gagal membuat ${docMeta?.fullTitle}: ` + (err?.message || "Terjadi kesalahan."));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateAllDocs = async () => {
    setIsGenerating(true);
    const types = ["rme", "analisis_cp", "tp", "atp", "prota", "prosem", "kktp"];
    const basePayloadFormData = getPayloadFormData();

    // Mulai dari objek bersih agar dokumen lama dari mapel/konfigurasi sebelumnya tidak mencemari rantai
    const updatedDocs: Record<string, string> = {
      rme: "",
      analisis_cp: "",
      tp: "",
      atp: "",
      prota: "",
      prosem: "",
      kktp: ""
    };
    const updatedMeta: Record<string, PerangkatDocGenerationMeta> = {};
    const currentMetaSnapshot = buildCurrentDocMetaEntry();
    try {
      localStorage.setItem(`${perangkatCacheKey}_subject`, (formData.subject || "").trim().toLowerCase());
    } catch {}
    setGeneratedDocs({ ...updatedDocs });
    setDocGenerationMeta({});

    for (let i = 0; i < types.length; i++) {
      const t = types[i];
      const docMeta = docTypeList.find((d) => d.id === t);
      setGeneratingProgress(`[${i + 1}/${types.length}] Menyusun ${docMeta?.fullTitle}...`);

      try {
        let cleanedHtml = "";

        if (t === "rme") {
          cleanedHtml = sanitizeHtmlForOutput(buildInstantRmeHtml());
        } else {
          // Teruskan referensi terstruktur dari dokumen sebelumnya (Analisis CP -> TP -> ATP -> Prota -> Prosem -> KKTP)
          const upstreamReference = extractUpstreamReference(t, updatedDocs, basePayloadFormData);
          const stepPayload = upstreamReference
            ? { ...basePayloadFormData, upstreamReference }
            : basePayloadFormData;

          try {
            const res = await fetch("/api/ai/generate-perangkat-ajar", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                docType: t,
                formData: stepPayload
              })
            });

            const contentType = res.headers.get("content-type") || "";
            if (res.ok && contentType.includes("application/json")) {
              const data = await res.json();
              if (data.status === "success" && data.html) {
                cleanedHtml = sanitizeHtmlForOutput(data.html);
              }
            }
          } catch (apiErr) {
            console.warn(`API call for ${t} timed out or failed, using instant builder:`, apiErr);
          }

          // Fallback if API didn't produce html
          if (!cleanedHtml) {
            cleanedHtml = sanitizeHtmlForOutput(buildKurikulumMerdekaDocument(t, stepPayload));
          }
        }

        if (cleanedHtml) {
          updatedDocs[t] = cleanedHtml;
          updatedMeta[t] = currentMetaSnapshot;
          setGeneratedDocs((prev) => ({
            ...prev,
            [t]: cleanedHtml
          }));
          setDocGenerationMeta((prev) => ({
            ...prev,
            [t]: currentMetaSnapshot
          }));
        }
      } catch (err) {
        console.error(`Gagal pada ${t}:`, err);
      }
    }

    // Sinkronkan seluruh data perangkat, alokasi waktu & bab ke Modul Ajar AI
    try {
      savePerangkatSyncData(extractSyncDataFromPerangkat(basePayloadFormData, updatedDocs));
    } catch (e) {
      console.warn("Gagal sinkron perangkat pasca generasi all docs:", e);
    }

    setIsGenerating(false);
    notifySimpanSuccess("Seluruh 7 Dokumen Administrasi Perangkat Ajar Berhasil Disusun & Disinkronkan ke Modul Ajar!");
  };

  // Print A4 Function
  const handlePrintA4 = () => {
    const rawHtml = generatedDocs[activeDoc];
    if (!rawHtml) {
      notifySimpanError("Belum ada dokumen yang dihasilkan untuk dicetak.");
      return;
    }

    const activeHtml = sanitizeHtmlForOutput(rawHtml);
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      notifySimpanError("Gagal membuka jendela cetak. Periksa pembatas pop-up browser Anda.");
      return;
    }

    const isLandscape = activeDoc === "atp" || activeDoc === "prosem" || activeDoc === "kktp";

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Cetak Perangkat Ajar AI - A4 Presisi</title>
          <meta charset="utf-8" />
          <style>
            @page {
              size: A4 ${isLandscape ? "landscape" : "portrait"};
              margin: 1.2cm;
            }
            body {
              font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
              color: #1e293b;
              background: #fff;
              line-height: 1.5;
              font-size: 10.5pt;
              margin: 0;
              padding: 0;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            .kop-surat {
              text-align: center;
              border-bottom: 3px double #0f172a;
              padding-bottom: 12px;
              margin-bottom: 20px;
              overflow: hidden;
            }
            .kop-surat h3 {
              margin: 0;
              font-size: 11.5pt;
              font-weight: bold;
              text-transform: uppercase;
              letter-spacing: 0.5px;
              color: #334155;
            }
            .kop-surat h2 {
              margin: 4px 0;
              font-size: 14pt;
              font-weight: bold;
              text-transform: uppercase;
              letter-spacing: 0.8px;
              color: #1a3a5c;
            }
            .kop-surat p {
              margin: 2px 0 0;
              font-size: 9.5pt;
              color: #475569;
            }
            .doc-title {
              text-align: center;
              font-size: 14pt;
              font-weight: bold;
              color: #1a3a5c;
              margin-bottom: 4px;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            }
            .doc-subtitle {
              text-align: center;
              font-size: 10pt;
              color: #64748b;
              margin-top: 0;
              margin-bottom: 20px;
            }
            .section-title {
              font-size: 11.5pt;
              font-weight: bold;
              color: #1a3a5c;
              border-bottom: 1.5px solid #1a3a5c;
              padding-bottom: 4px;
              margin-top: 20px;
              margin-bottom: 10px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 16px;
            }
            th, td {
              border: 1px solid #334155;
              padding: 6px 8px;
              font-size: 10pt;
              vertical-align: top;
            }
            th {
              background-color: #1a3a5c !important;
              color: #ffffff !important;
              font-weight: bold;
              text-align: center;
              vertical-align: middle;
            }
            tr:nth-child(even) td {
              background-color: #f8fafc;
            }
            /* Borderless signature and header tables */
            table[style*="border:none"], table[style*="border: none"], table[style*="border: 0"], table.ttd-table, table.signature-table {
              border: none !important;
              margin-top: 30px;
            }
            table[style*="border:none"] td, table[style*="border: none"] td, table[style*="border: 0"] td, table.ttd-table td, table.signature-table td {
              border: none !important;
              background-color: transparent !important;
              text-align: center;
              width: 50%;
            }
            img, .logo-sekolah, .kop-logo {
              display: inline-block !important;
              max-height: 75px;
              width: auto;
              object-fit: contain;
              vertical-align: middle;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            @media print {
              body {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              img, .logo-sekolah, .kop-logo {
                display: inline-block !important;
                visibility: visible !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
            }
          </style>
        </head>
        <body>
          ${activeHtml}
          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Download Word (.doc / .docx)
  const handleDownloadWord = () => {
    const rawHtml = generatedDocs[activeDoc];
    if (!rawHtml) {
      notifySimpanError("Belum ada dokumen yang dihasilkan untuk diunduh.");
      return;
    }

    const activeHtml = sanitizeHtmlForOutput(rawHtml);
    const orientation = activeDoc === "atp" || activeDoc === "prosem" || activeDoc === "kktp" ? "landscape" : "portrait";
    const docTitle = docTypeList.find((d) => d.id === activeDoc)?.fullTitle || "Perangkat_Ajar";
    const wordPageSize = orientation === "landscape" ? "841.9pt 595.3pt" : "595.3pt 841.9pt";

    const wordContent = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
          <meta charset="utf-8">
          <title>${docTitle}</title>
          <!--[if gte mso 9]>
          <xml>
            <w:WordDocument>
              <w:View>Print</w:View>
              <w:Zoom>100</w:Zoom>
              <w:DoNotOptimizeForCustomXSL/>
            </w:WordDocument>
          </xml>
          <![endif]-->
          <style>
            @page WordSection1 {
              size: ${wordPageSize};
              mso-page-orientation: ${orientation};
              margin: 36.0pt 36.0pt 36.0pt 36.0pt;
            }
            div.WordSection1 {
              page: WordSection1;
            }
            body {
              font-family: 'Segoe UI', 'Calibri', 'Arial', sans-serif;
              font-size: 10.5pt;
              color: #1e293b;
              line-height: 1.5;
            }
            .kop-surat {
              text-align: center;
              border-bottom: 3px double #0f172a;
              padding-bottom: 12px;
              margin-bottom: 20px;
            }
            .kop-surat h3 {
              margin: 0;
              font-size: 11.5pt;
              font-weight: bold;
              text-transform: uppercase;
              color: #334155;
            }
            .kop-surat h2 {
              margin: 4px 0;
              font-size: 14pt;
              font-weight: bold;
              text-transform: uppercase;
              color: #1a3a5c;
            }
            .kop-surat p {
              margin: 2px 0 0;
              font-size: 9.5pt;
              color: #475569;
            }
            .doc-title {
              text-align: center;
              font-size: 14pt;
              font-weight: bold;
              color: #1a3a5c;
              margin-bottom: 4px;
              text-transform: uppercase;
            }
            .doc-subtitle {
              text-align: center;
              font-size: 10pt;
              color: #64748b;
              margin-top: 0;
              margin-bottom: 20px;
            }
            .section-title {
              font-size: 11.5pt;
              font-weight: bold;
              color: #1a3a5c;
              border-bottom: 1.5px solid #1a3a5c;
              padding-bottom: 4px;
              margin-top: 20px;
              margin-bottom: 10px;
            }
            table {
              border-collapse: collapse;
              width: 100%;
              margin-bottom: 15px;
            }
            td, th {
              border: 1px solid #334155;
              padding: 6px 8px;
              vertical-align: top;
            }
            th, td.header-cell, th.bg-header {
              background-color: #1a3a5c !important;
              background: #1a3a5c !important;
              color: #ffffff !important;
              font-weight: bold;
              text-align: center;
              mso-shading: windowtext transparent;
              mso-pattern: fill #1a3a5c;
            }
            /* Invisible signature table styling for MS Word */
            table[style*="border:none"], table[style*="border: none"], table[style*="border: 0"], table[style*="border:none !important"], table.ttd-table, table.signature-table {
              border: none !important;
              mso-border-alt: none !important;
            }
            table[style*="border:none"] td, table[style*="border: none"] td, table[style*="border: 0"] td, table[style*="border:none !important"] td, table.ttd-table td, table.signature-table td {
              border: none !important;
              mso-border-alt: none !important;
              background-color: transparent !important;
            }
          </style>
        </head>
        <body>
          <div class="WordSection1">
            ${activeHtml}
          </div>
        </body>
      </html>
    `;

    const blob = new Blob(["\ufeff", wordContent], {
      type: "application/msword;charset=utf-8"
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeDoc.toUpperCase()}_${formData.subject.replace(/\s+/g, "_")}_${formData.level.replace(/[^a-zA-Z0-9]/g, "_")}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    notifyUnduhSuccess(`File Word (.doc) ${docTitle} berhasil diunduh!`);
  };

  // Unduh semua dokumen perangkat ajar yang tersedia dalam satu bundel Word (.doc)
  const handleDownloadAllWord = () => {
    const availableDocs = docTypeList.filter((d) => Boolean(generatedDocs[d.id]));
    if (availableDocs.length === 0) {
      notifySimpanError("Belum ada dokumen yang dihasilkan. Klik Generate terlebih dahulu.");
      return;
    }

    const sectionsHtml = availableDocs
      .map((docMeta, idx) => {
        const cleaned = sanitizeHtmlForOutput(generatedDocs[docMeta.id]);
        const divider =
          idx > 0
            ? `<br clear="all" style="page-break-before:always; mso-break-type:section-break" />`
            : "";
        return `${divider}<div class="bundle-section">${cleaned}</div>`;
      })
      .join("\n");

    const wordContent = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
          <meta charset="utf-8">
          <title>Bundel Perangkat Ajar - ${formData.subject}</title>
          <!--[if gte mso 9]>
          <xml>
            <w:WordDocument>
              <w:View>Print</w:View>
              <w:Zoom>100</w:Zoom>
              <w:DoNotOptimizeForCustomXSL/>
            </w:WordDocument>
          </xml>
          <![endif]-->
          <style>
            @page WordSection1 {
              size: 595.3pt 841.9pt;
              mso-page-orientation: portrait;
              margin: 36.0pt 36.0pt 36.0pt 36.0pt;
            }
            div.WordSection1 { page: WordSection1; }
            body { font-family: 'Segoe UI', 'Calibri', 'Arial', sans-serif; font-size: 10pt; color: #1e293b; line-height: 1.45; }
            .kop-surat { text-align: center; border-bottom: 3px double #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
            .kop-surat h3 { margin: 0; font-size: 11.5pt; font-weight: bold; text-transform: uppercase; color: #334155; }
            .kop-surat h2 { margin: 4px 0; font-size: 14pt; font-weight: bold; text-transform: uppercase; color: #1a3a5c; }
            .kop-surat p { margin: 2px 0 0; font-size: 9.5pt; color: #475569; }
            .doc-title { text-align: center; font-size: 14pt; font-weight: bold; color: #1a3a5c; margin-bottom: 4px; text-transform: uppercase; }
            .doc-subtitle { text-align: center; font-size: 10pt; color: #64748b; margin-top: 0; margin-bottom: 18px; }
            .section-title { font-size: 11.5pt; font-weight: bold; color: #1a3a5c; border-bottom: 1.5px solid #1a3a5c; padding-bottom: 4px; margin-top: 18px; margin-bottom: 10px; }
            table { border-collapse: collapse; width: 100%; margin-bottom: 14px; }
            td, th { border: 1px solid #334155; padding: 5px 7px; vertical-align: top; }
            th, td.header-cell, th.bg-header { background-color: #1a3a5c !important; color: #ffffff !important; font-weight: bold; text-align: center; mso-pattern: fill #1a3a5c; }
            table[style*="border:none"], table[style*="border: none"], table[style*="border: 0"], table.ttd-table, table.signature-table { border: none !important; mso-border-alt: none !important; }
            table[style*="border:none"] td, table[style*="border: none"] td, table[style*="border: 0"] td, table.ttd-table td, table.signature-table td { border: none !important; mso-border-alt: none !important; background-color: transparent !important; }
          </style>
        </head>
        <body>
          <div class="WordSection1">${sectionsHtml}</div>
        </body>
      </html>
    `;

    const blob = new Blob(["\ufeff", wordContent], { type: "application/msword;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `PAKET_PERANGKAT_AJAR_${formData.subject.replace(/\s+/g, "_")}_${formData.level.replace(/[^a-zA-Z0-9]/g, "_")}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    notifyUnduhSuccess(`Paket lengkap (${availableDocs.length} dokumen Word) berhasil diunduh!`);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="glass-card rounded-2xl p-6 md:p-7">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center space-x-2 bg-teal-50 dark:bg-teal-950/60 text-[#0d7480] dark:text-teal-300 font-semibold px-3 py-1 rounded-full text-xs border border-teal-200 dark:border-teal-800/60">
              <Sparkles className="w-3.5 h-3.5 text-[#0d7480] dark:text-teal-400" />
              <span>Kurikulum Merdeka &bull; 7 Dokumen Terpadu</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight font-display text-[#1f3038] dark:text-white">
              Generator Perangkat Ajar AI
            </h2>
            <p className="text-[#51636c] dark:text-slate-300 text-xs md:text-sm leading-relaxed">
              Susun 7 Dokumen Lengkap Administrasi Guru (RME Kalender, Analisis CP, TP, ATP, Prota, Prosem 2 Semester, dan KKTP) secara konsisten, siap cetak PDF A4, unduh paket Word (.doc), dan sinkron otomatis ke Modul Ajar.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 shrink-0 w-full lg:w-auto">
            <button
              type="button"
              onClick={handleFillSample}
              className="bg-[#ecf0f2] hover:bg-[#dfe6ea] dark:bg-white/5 dark:hover:bg-white/10 text-[#1f3038] dark:text-slate-200 font-semibold px-4 py-2.5 rounded-xl border border-[#d8e1e6] dark:border-white/10 text-xs transition-colors flex items-center justify-center space-x-2 cursor-pointer min-h-[42px]"
            >
              <RefreshCw className="w-4 h-4 text-[#0d7480] dark:text-teal-400" />
              <span>Isi Contoh Matematika</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateAllDocs}
              disabled={isGenerating}
              className="bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold px-5 py-2.5 rounded-xl shadow-xs transition-colors flex items-center justify-center space-x-2 text-xs md:text-sm cursor-pointer disabled:opacity-50 font-display min-h-[42px]"
            >
              <Sparkles className="w-4 h-4" />
              <span>Generate Semua 7 Dokumen (AI)</span>
            </button>
            <button
              type="button"
              onClick={handleJumpToModulAjar}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2.5 rounded-xl shadow-xs transition-colors flex items-center justify-center space-x-2 text-xs md:text-sm cursor-pointer font-display min-h-[42px]"
              title="Kirim dan sinkronkan hasil bab & tujuan pembelajaran ke Modul Ajar AI"
            >
              <Wand2 className="w-4 h-4" />
              <span>Susun Modul Ajar &rarr;</span>
            </button>
          </div>
        </div>
      </div>

      {/* Form Input Data Administrasi */}
      <div className="glass-card rounded-2xl p-6 border border-slate-200 dark:border-white/10 shadow-lg space-y-6">
        <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center space-x-2 border-b border-slate-200 dark:border-white/10 pb-3 font-display">
          <Building2 className="w-5 h-5 text-cyan-500" />
          <span>Data Identitas & Capaian Pembelajaran (CP)</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Satuan Pendidikan</label>
            <input
              type="text"
              value={formData.school}
              onChange={(e) => setFormData((prev) => ({ ...prev, school: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Mata Pelajaran</label>
            <input
              type="text"
              value={formData.subject}
              onChange={(e) => {
                userSelectedSubjectRef.current = true;
                const val = e.target.value;
                setFormData((prev) => ({ ...prev, subject: val }));
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
            {availableMapels.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {availableMapels.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      userSelectedSubjectRef.current = true;
                      setFormData((prev) => {
                        const isNonMtk = !/matematika|mtk/i.test(m);
                        return {
                          ...prev,
                          subject: m,
                          singkatanMapel: m.slice(0, 3).toUpperCase(),
                          cpElemen:
                            isNonMtk && prev.cpElemen === DEFAULT_MATEMATIKA_CP_ELEMEN ? "" : prev.cpElemen,
                          cpRasional:
                            isNonMtk && prev.cpRasional === DEFAULT_MATEMATIKA_CP_RASIONAL
                              ? `Pada akhir ${prev.level}, peserta didik memiliki pemahaman mendalam, keterampilan bernalar kritis, dan kemampuan komunikasi (Public Speaking) pada mata pelajaran ${m}.`
                              : prev.cpRasional
                        };
                      });
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                      formData.subject === m
                        ? "bg-[#0d7480] dark:bg-teal-600 text-white"
                        : "bg-[#ecf0f2] dark:bg-slate-800 text-[#51636c] dark:text-slate-400 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Singkatan Mapel (Kode TP)</label>
            <input
              type="text"
              value={formData.singkatanMapel}
              onChange={(e) => setFormData((prev) => ({ ...prev, singkatanMapel: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Fase / Kelas</label>
            <input
              type="text"
              value={formData.level}
              onChange={(e) => {
                userSelectedLevelRef.current = true;
                const val = e.target.value;
                setFormData((prev) => ({ ...prev, level: val }));
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
            {availableKelas.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {availableKelas.map((k) => {
                  const labelVal = `Fase D / Kelas ${k}`;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        userSelectedLevelRef.current = true;
                        setFormData((prev) => ({ ...prev, level: labelVal }));
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                        formData.level.includes(k)
                          ? "bg-[#0d7480] dark:bg-teal-600 text-white"
                          : "bg-[#ecf0f2] dark:bg-slate-800 text-[#51636c] dark:text-slate-400 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                      }`}
                    >
                      Kelas {k}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Tahun Pelajaran</label>
            <input
              type="text"
              value={formData.year}
              onChange={(e) => setFormData((prev) => ({ ...prev, year: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Alokasi Waktu Total</label>
            <input
              type="text"
              value={formData.totalJp}
              onChange={(e) => setFormData((prev) => ({ ...prev, totalJp: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Nama Guru</label>
            <input
              type="text"
              value={formData.teacher}
              onChange={(e) => setFormData((prev) => ({ ...prev, teacher: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">NIP Guru</label>
            <input
              type="text"
              value={formData.nipTeacher}
              onChange={(e) => setFormData((prev) => ({ ...prev, nipTeacher: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Kota / Tanggal TTD</label>
            <input
              type="text"
              value={formData.cityDate}
              onChange={(e) => setFormData((prev) => ({ ...prev, cityDate: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">Nama Kepala Sekolah</label>
            <input
              type="text"
              value={formData.principal}
              onChange={(e) => setFormData((prev) => ({ ...prev, principal: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">NIP Kepala Sekolah</label>
            <input
              type="text"
              value={formData.nipPrincipal}
              onChange={(e) => setFormData((prev) => ({ ...prev, nipPrincipal: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
              JP per Minggu {activeRoster.isActive && <span className="text-[10px] text-[#0d7480] dark:text-teal-400">(Sinkron Roster)</span>}
            </label>
            <input
              type="text"
              value={activeRoster.isActive ? `${activeRoster.totalJpPerMinggu} JP/Minggu` : formData.jpPerMinggu}
              disabled={activeRoster.isActive}
              onChange={(e) => setFormData((prev) => ({ ...prev, jpPerMinggu: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-semibold outline-none focus:border-cyan-500 disabled:opacity-80"
            />
          </div>
        </div>

        {/* Panel Opsional: Roster Pelajaran Mingguan */}
        <div className="rounded-xl border border-teal-200/80 dark:border-teal-800/50 bg-teal-50/40 dark:bg-teal-950/20 p-4 space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <CalendarDays className="w-4 h-4 text-[#0d7480] dark:text-teal-400" />
                <span className="font-bold text-[#1f3038] dark:text-white">
                  Roster Pelajaran Mingguan (Opsional &mdash; Tidak Wajib Diisi)
                </span>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-semibold ${
                  activeRoster.isActive
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                    : "bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700"
                }`}>
                  {activeRoster.isActive ? `Aktif: ${activeRoster.totalJpPerMinggu} JP (${activeRoster.pertemuanPerMinggu}×/Pekan)` : "Mode Standar (Tanpa Roster)"}
                </span>
              </div>
              <p className="text-[11px] text-[#51636c] dark:text-slate-400">
                {activeRoster.isActive
                  ? `Pola pertemuan aktif: ${activeRoster.ringkasanSingkat}${activeRoster.matchedKelas ? ` [Kelas ${activeRoster.matchedKelas}]` : ""}. Otomatis mengatur jumlah pertemuan & durasi tiap sesi sampai ke Modul Ajar & LKPD.`
                  : "Kosongkan saja jika memakai JP per Minggu biasa, atau atur pembagian sesi harian (mis. Selasa 3 JP + Jumat 2 JP) agar RME, Prota, Prosem, Modul Ajar, dan LKPD menyesuaikan otomatis."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {jadwalRoster.isActive && (
                <button
                  type="button"
                  onClick={() => setUseRosterMode("auto")}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                    useRosterMode === "auto"
                      ? "bg-[#0d7480] text-white border-[#0d7480]"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  Dari Jadwal ({jadwalRoster.totalJpPerMinggu} JP)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setIsRosterPanelOpen((v) => !v);
                  if (useRosterMode === "off") setUseRosterMode("custom");
                }}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-[#ecf0f2] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#0d7480] dark:text-teal-300 border border-teal-200 dark:border-teal-800 cursor-pointer"
              >
                {isRosterPanelOpen ? "Tutup Editor Sesi" : "Atur Sesi Roster"}
              </button>
              {activeRoster.isActive && (
                <button
                  type="button"
                  onClick={() => setUseRosterMode("off")}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-rose-50 dark:bg-slate-800 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Matikan
                </button>
              )}
              {onNavigateToJadwal && (
                <button
                  type="button"
                  onClick={onNavigateToJadwal}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white hover:bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  Menu Jadwal &rarr;
                </button>
              )}
            </div>
          </div>

          {isRosterPanelOpen && (
            <div className="pt-2 border-t border-teal-200/70 dark:border-teal-800/40 space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Hari</label>
                  <select
                    value={newRosterHari}
                    onChange={(e) => setNewRosterHari(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                  >
                    {HARI_SEKOLAH.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jumlah JP</label>
                  <select
                    value={newRosterJp}
                    onChange={(e) => setNewRosterJp(Number(e.target.value) || 2)}
                    className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>{n} JP</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Jam (Opsional)</label>
                  <input
                    type="text"
                    value={newRosterJam}
                    onChange={(e) => setNewRosterJam(e.target.value)}
                    placeholder="07:30 - 09:00"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddCustomRosterSlot}
                  className="px-3 py-1.5 rounded-lg bg-[#0d7480] hover:bg-[#0a5d67] text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Sesi</span>
                </button>
              </div>

              {customRosterSlots.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {customRosterSlots.map((slot, idx) => (
                    <span
                      key={slot.id || `${slot.hari}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 text-[11px] font-semibold text-[#1f3038] dark:text-slate-200"
                    >
                      <span>{slot.hari}: {slot.jp} JP</span>
                      {slot.jam && <span className="text-[10px] text-slate-400">({slot.jam})</span>}
                      <button
                        type="button"
                        onClick={() => handleRemoveCustomRosterSlot(idx)}
                        className="text-rose-500 hover:text-rose-700 cursor-pointer"
                        title="Hapus sesi"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs pt-2">
          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
              CP Umum / Rasional Mata Pelajaran
            </label>
            <textarea
              rows={4}
              value={formData.cpRasional}
              onChange={(e) => setFormData((prev) => ({ ...prev, cpRasional: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium leading-relaxed outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
              Capaian Pembelajaran (CP) Per Elemen
            </label>
            <textarea
              rows={4}
              value={formData.cpElemen}
              onChange={(e) => setFormData((prev) => ({ ...prev, cpElemen: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium leading-relaxed outline-none focus:border-cyan-500"
            />
            {(() => {
              const parsedPreview = parseCpElemen(formData.cpElemen, formData.subject);
              return (
                <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-600 dark:text-slate-400">
                  <span className="font-bold text-[#0d7480] dark:text-teal-400">
                    {parsedPreview.elemenList.length} Elemen CP utuh:
                  </span>
                  {parsedPreview.elemenList.map((el) => (
                    <span
                      key={`${el.index}-${el.kodeElemen}`}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 border border-teal-200/80 dark:border-teal-800/60 text-[#0d7480] dark:text-teal-300 font-medium"
                      title={el.desc}
                    >
                      <span className="font-mono font-bold">{el.kodeElemen}</span>
                      <span className="truncate max-w-[140px]">{el.name}</span>
                    </span>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>

        {/* Instruksi Khusus & Urutan Materi Sekolah */}
        <div className="pt-3 border-t border-slate-200 dark:border-white/10 mt-3">
          <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
            <label className="font-bold text-slate-900 dark:text-white text-xs flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-cyan-500" />
              <span>Instruksi Khusus &amp; Urutan Materi Sekolah (Opsional — Sangat Dianjurkan)</span>
            </label>
            <span className="text-[10px] text-cyan-700 dark:text-cyan-300 font-bold bg-cyan-500/10 px-2.5 py-0.5 rounded-full border border-cyan-500/30">
              ⚡ Prioritas Utama AI &amp; Sinkronisasi Bab Otomatis
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2 leading-relaxed">
            Jika sekolah Anda sudah memiliki silabus atau daftar urutan bab tersendiri (misal: <em>Bab 1: Eksponen, Bab 2: Barisan &amp; Deret...</em>), tuliskan di sini. AI akan menyusun TP, ATP, Prota, Prosem, dan KKTP <strong>secara ketat mengikuti urutan Anda</strong>, dan daftar urutan bab ini otomatis tersambung ke Modul Ajar dan LKPD.
          </p>
          <textarea
            rows={4}
            value={formData.customInstructions}
            onChange={(e) => setFormData((prev) => ({ ...prev, customInstructions: e.target.value }))}
            placeholder="Contoh instruksi urutan materi:&#10;Urutan Materi Semester 1:&#10;Bab 1: Bilangan Berpangkat dan Bentuk Akar&#10;Bab 2: Persamaan dan Fungsi Kuadrat&#10;&#10;Urutan Materi Semester 2:&#10;Bab 3: Transformasi Geometri&#10;Bab 4: Kekongruenan dan Kesebangunan&#10;Catatan: Fokuskan indikator asesmen pada pemecahan masalah kontekstual dan unjuk kerja Public Speaking."
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-mono text-xs leading-relaxed outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-all placeholder:text-slate-400 dark:placeholder:text-slate-600"
          />
        </div>
      </div>

      {/* Rencana Minggu Efektif (RME / RPE) & Kalender Pendidikan Card */}
      <div className="glass-card rounded-2xl p-6 border border-slate-200 dark:border-white/10 shadow-lg space-y-6">
        {/* Header with Title, Badges, and Controls */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2 flex-wrap gap-y-1">
              <CalendarDays className="w-5 h-5 text-emerald-500" />
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white font-display">
                Rencana Minggu Efektif (RME / RPE) &amp; Kalender Pendidikan
              </h3>
              <span className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                REFERENSI WAJIB PROTA &amp; PROSEM
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kalender pendidikan sekolah, rincian pekan efektif/tidak efektif per bulan, dan kalkulator distribusi JP tahunan.
            </p>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSyncJpToForm}
              className="bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 px-3 py-1.5 rounded-xl text-xs font-bold font-mono flex items-center space-x-1.5 cursor-pointer transition-all shadow-sm hover:shadow-[0_0_12px_rgba(16,185,129,0.2)]"
              title="Terapkan hasil perhitungan JP RME ke kolom Alokasi Waktu Total di form di atas"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Terapkan ke Form ({totalJpCalculated} JP)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const html = buildInstantRmeHtml();
                setGeneratedDocs((prev) => ({ ...prev, rme: html }));
                setActiveDoc("rme");
                notifySimpanSuccess("Pratinjau Dokumen RME & Kalender Pendidikan diperbarui!");
              }}
              className="bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-600 dark:text-cyan-400 border border-cyan-500/30 px-3 py-1.5 rounded-xl text-xs font-bold font-mono flex items-center space-x-1.5 cursor-pointer transition-all shadow-sm"
              title="Lihat Pratinjau Dokumen A4 RME & Kalender Pendidikan"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Pratinjau Dokumen</span>
            </button>

            <button
              type="button"
              onClick={handleResetRme}
              className="bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 px-3 py-1.5 rounded-xl text-xs font-bold font-mono flex items-center space-x-1.5 cursor-pointer transition-all"
              title="Kembalikan ke standar kalender pendidikan nasional"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reset Standar</span>
            </button>

            <button
              type="button"
              onClick={() => setIsRmeExpanded(!isRmeExpanded)}
              className="bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-600 dark:text-slate-300 p-1.5 rounded-xl border border-slate-200 dark:border-white/10 cursor-pointer"
              title={isRmeExpanded ? "Ciutkan Bagian RME" : "Buka Bagian RME"}
            >
              {isRmeExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* HUD Metric Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-50 dark:bg-slate-950/60 p-3.5 rounded-xl border border-slate-200 dark:border-white/10">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">Pekan Efektif Ganjil</span>
            <div className="text-base font-extrabold text-cyan-600 dark:text-cyan-400 font-mono">
              {totGanjilEff} Pekan <span className="text-xs font-normal text-slate-500">({jpGanjil} JP)</span>
            </div>
            <span className="text-[10px] text-slate-400">Total {totGanjilTotal} Pekan (Non: {totGanjilNon})</span>
          </div>

          <div className="bg-slate-50 dark:bg-slate-950/60 p-3.5 rounded-xl border border-slate-200 dark:border-white/10">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">Pekan Efektif Genap</span>
            <div className="text-base font-extrabold text-indigo-600 dark:text-indigo-400 font-mono">
              {totGenapEff} Pekan <span className="text-xs font-normal text-slate-500">({jpGenap} JP)</span>
            </div>
            <span className="text-[10px] text-slate-400">Total {totGenapTotal} Pekan (Non: {totGenapNon})</span>
          </div>

          <div className="bg-slate-50 dark:bg-slate-950/60 p-3.5 rounded-xl border border-slate-200 dark:border-white/10">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">Total Efektif Tahunan</span>
            <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400 font-mono">
              {totTahunanEff} Pekan <span className="text-xs font-normal text-slate-500">({totalJpCalculated} JP)</span>
            </div>
            <span className="text-[10px] text-slate-400">Dasar Pengali: {parsedJpPerMinggu} JP/Minggu</span>
          </div>

          <div className="bg-slate-50 dark:bg-slate-950/60 p-3.5 rounded-xl border border-slate-200 dark:border-white/10">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block mb-1">Alokasi Intrakurikuler</span>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200 space-y-0.5 font-mono">
              <div className="text-emerald-600 dark:text-emerald-400">Tatap Muka (100%): {jpIntrakurikuler} JP</div>
              <div className="text-slate-500 dark:text-slate-400 text-[10px]">Penuh untuk materi &amp; asesmen</div>
            </div>
          </div>
        </div>

        {isRmeExpanded && (
          <div className="space-y-4 pt-1">
            {/* Sub-tab navigation */}
            <div className="flex border-b border-slate-200 dark:border-white/10 gap-2 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveRmeTab("ganjil")}
                className={`px-4 py-2 text-xs font-bold font-mono transition-all border-b-2 cursor-pointer flex items-center space-x-2 shrink-0 ${
                  activeRmeTab === "ganjil"
                    ? "border-cyan-500 text-cyan-600 dark:text-cyan-400 bg-cyan-500/10 rounded-t-lg"
                    : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Semester Ganjil (Juli - Des)</span>
                <span className="bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                  {totGanjilEff} Pekan
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveRmeTab("genap")}
                className={`px-4 py-2 text-xs font-bold font-mono transition-all border-b-2 cursor-pointer flex items-center space-x-2 shrink-0 ${
                  activeRmeTab === "genap"
                    ? "border-indigo-500 text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 rounded-t-lg"
                    : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Semester Genap (Jan - Juni)</span>
                <span className="bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                  {totGenapEff} Pekan
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveRmeTab("agenda")}
                className={`px-4 py-2 text-xs font-bold font-mono transition-all border-b-2 cursor-pointer flex items-center space-x-2 shrink-0 ${
                  activeRmeTab === "agenda"
                    ? "border-emerald-500 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 rounded-t-lg"
                    : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Kalender Pendidikan &amp; Agenda Sekolah</span>
                <span className="bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] px-1.5 py-0.5 rounded-full font-bold">
                  {agendaSekolah.length} Event
                </span>
              </button>
            </div>

            {/* Tab 1: Semester Ganjil */}
            {activeRmeTab === "ganjil" && (
              <div className="space-y-4">
                {/* Desktop Table View (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300">
                        <th className="p-2.5 w-10 text-center font-bold">No</th>
                        <th className="p-2.5 w-32 font-bold">Bulan</th>
                        <th className="p-2.5 w-28 text-center font-bold">Jumlah Pekan</th>
                        <th className="p-2.5 w-32 text-center font-bold">Tdk Efektif</th>
                        <th className="p-2.5 w-28 text-center font-bold text-cyan-700 dark:text-cyan-400">Efektif</th>
                        <th className="p-2.5 font-bold">Keterangan / Agenda Kegiatan Sekolah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/5">
                      {rmeGanjil.map((m, idx) => (
                        <tr key={m.month} className="hover:bg-slate-50/50 dark:hover:bg-white/5 transition-colors">
                          <td className="p-2.5 text-center text-slate-500 font-mono">{idx + 1}</td>
                          <td className="p-2.5 font-bold text-slate-900 dark:text-white">{m.month}</td>
                          <td className="p-2.5 text-center">
                            <input
                              type="number"
                              min={0}
                              max={6}
                              value={m.totalWeeks}
                              onChange={(e) => handleRmeGanjilChange(idx, "totalWeeks", parseInt(e.target.value) || 0)}
                              className="w-16 px-2 py-1 text-center rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-mono font-bold outline-none focus:border-cyan-500"
                            />
                          </td>
                          <td className="p-2.5 text-center">
                            <input
                              type="number"
                              min={0}
                              max={6}
                              value={m.nonEffective}
                              onChange={(e) => handleRmeGanjilChange(idx, "nonEffective", parseInt(e.target.value) || 0)}
                              className="w-16 px-2 py-1 text-center rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-mono font-bold outline-none focus:border-red-500 text-red-500"
                            />
                          </td>
                          <td className="p-2.5 text-center font-mono font-extrabold text-cyan-700 dark:text-cyan-400 text-sm">
                            {m.effective}
                          </td>
                          <td className="p-2.5">
                            <input
                              type="text"
                              value={m.note}
                              onChange={(e) => handleRmeGanjilChange(idx, "note", e.target.value)}
                              placeholder="Contoh: MPLS, PTS, SAS, Libur Semester"
                              className="w-full px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium outline-none focus:border-cyan-500"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100/80 dark:bg-slate-900/80 font-bold border-t border-slate-300 dark:border-white/10">
                        <td colSpan={2} className="p-2.5 text-center text-slate-700 dark:text-slate-300">
                          Jumlah Semester Ganjil
                        </td>
                        <td className="p-2.5 text-center font-mono">{totGanjilTotal}</td>
                        <td className="p-2.5 text-center font-mono text-red-500">{totGanjilNon}</td>
                        <td className="p-2.5 text-center font-mono text-cyan-700 dark:text-cyan-400 text-sm font-extrabold">
                          {totGanjilEff}
                        </td>
                        <td className="p-2.5 text-xs text-slate-600 dark:text-slate-400 font-mono">
                          = {jpGanjil} Jam Pelajaran (JP) @ {parsedJpPerMinggu} JP/Minggu
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Mobile Card Deck View (< md) */}
                <div className="grid grid-cols-1 gap-3 md:hidden">
                  {rmeGanjil.map((m, idx) => (
                    <div
                      key={m.month}
                      className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white/90 dark:bg-slate-900/90 shadow-sm space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="w-6 h-6 rounded-lg bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 flex items-center justify-center font-mono font-bold text-xs">
                            {idx + 1}
                          </span>
                          <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                            {m.month}
                          </span>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-xs font-mono font-extrabold bg-cyan-100 dark:bg-cyan-950/80 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/60">
                          {m.effective} Pekan Efektif
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-white/5 space-y-1">
                          <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                            Total Pekan
                          </span>
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => handleRmeGanjilChange(idx, "totalWeeks", Math.max(0, m.totalWeeks - 1))}
                              className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center hover:bg-slate-300 active:scale-95 transition-all text-base cursor-pointer"
                            >
                              -
                            </button>
                            <span className="font-mono font-bold text-base text-slate-900 dark:text-white">
                              {m.totalWeeks}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRmeGanjilChange(idx, "totalWeeks", Math.min(6, m.totalWeeks + 1))}
                              className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center hover:bg-slate-300 active:scale-95 transition-all text-base cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-white/5 space-y-1">
                          <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                            Tidak Efektif
                          </span>
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => handleRmeGanjilChange(idx, "nonEffective", Math.max(0, m.nonEffective - 1))}
                              className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center hover:bg-slate-300 active:scale-95 transition-all text-base cursor-pointer"
                            >
                              -
                            </button>
                            <span className="font-mono font-bold text-base text-red-600 dark:text-red-400">
                              {m.nonEffective}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRmeGanjilChange(idx, "nonEffective", Math.min(6, m.nonEffective + 1))}
                              className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center hover:bg-slate-300 active:scale-95 transition-all text-base cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                          Keterangan / Agenda Kegiatan
                        </label>
                        <input
                          type="text"
                          value={m.note}
                          onChange={(e) => handleRmeGanjilChange(idx, "note", e.target.value)}
                          placeholder="Contoh: MPLS, PTS, SAS, Libur Semester"
                          className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 text-xs font-medium outline-none focus:border-cyan-500 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  ))}

                  {/* Summary Card for Mobile */}
                  <div className="p-4 rounded-xl bg-gradient-to-br from-cyan-500/10 via-slate-100 to-cyan-500/5 dark:from-cyan-950/40 dark:via-slate-900 dark:to-cyan-900/20 border border-cyan-500/30 space-y-2">
                    <h5 className="font-extrabold text-xs text-slate-900 dark:text-white uppercase tracking-wider font-mono">
                      Ringkasan Semester Ganjil
                    </h5>
                    <div className="grid grid-cols-3 gap-2 text-center pt-1">
                      <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-white/5">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Total Pekan</span>
                        <span className="font-mono font-bold text-sm text-slate-800 dark:text-slate-200">{totGanjilTotal}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-white/5">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Tdk Efektif</span>
                        <span className="font-mono font-bold text-sm text-red-600 dark:text-red-400">{totGanjilNon}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-800/80 border border-cyan-500/30">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Efektif</span>
                        <span className="font-mono font-extrabold text-sm text-cyan-700 dark:text-cyan-300">{totGanjilEff}</span>
                      </div>
                    </div>
                    <p className="text-center text-[11px] font-mono text-cyan-800 dark:text-cyan-300 font-bold pt-1">
                      = {jpGanjil} Jam Pelajaran (JP) @ {parsedJpPerMinggu} JP/Minggu
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 2: Semester Genap */}
            {activeRmeTab === "genap" && (
              <div className="space-y-4">
                {/* Desktop Table View (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300">
                        <th className="p-2.5 w-10 text-center font-bold">No</th>
                        <th className="p-2.5 w-32 font-bold">Bulan</th>
                        <th className="p-2.5 w-28 text-center font-bold">Jumlah Pekan</th>
                        <th className="p-2.5 w-32 text-center font-bold">Tdk Efektif</th>
                        <th className="p-2.5 w-28 text-center font-bold text-indigo-700 dark:text-indigo-400">Efektif</th>
                        <th className="p-2.5 font-bold">Keterangan / Agenda Kegiatan Sekolah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/5">
                      {rmeGenap.map((m, idx) => (
                        <tr key={m.month} className="hover:bg-slate-50/50 dark:hover:bg-white/5 transition-colors">
                          <td className="p-2.5 text-center text-slate-500 font-mono">{idx + 1}</td>
                          <td className="p-2.5 font-bold text-slate-900 dark:text-white">{m.month}</td>
                          <td className="p-2.5 text-center">
                            <input
                              type="number"
                              min={0}
                              max={6}
                              value={m.totalWeeks}
                              onChange={(e) => handleRmeGenapChange(idx, "totalWeeks", parseInt(e.target.value) || 0)}
                              className="w-16 px-2 py-1 text-center rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-mono font-bold outline-none focus:border-indigo-500"
                            />
                          </td>
                          <td className="p-2.5 text-center">
                            <input
                              type="number"
                              min={0}
                              max={6}
                              value={m.nonEffective}
                              onChange={(e) => handleRmeGenapChange(idx, "nonEffective", parseInt(e.target.value) || 0)}
                              className="w-16 px-2 py-1 text-center rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-mono font-bold outline-none focus:border-red-500 text-red-500"
                            />
                          </td>
                          <td className="p-2.5 text-center font-mono font-extrabold text-indigo-700 dark:text-indigo-400 text-sm">
                            {m.effective}
                          </td>
                          <td className="p-2.5">
                            <input
                              type="text"
                              value={m.note}
                              onChange={(e) => handleRmeGenapChange(idx, "note", e.target.value)}
                              placeholder="Contoh: Libur Ramadhan, PTS Genap, SAT, Libur Kenaikan"
                              className="w-full px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium outline-none focus:border-indigo-500"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100/80 dark:bg-slate-900/80 font-bold border-t border-slate-300 dark:border-white/10">
                        <td colSpan={2} className="p-2.5 text-center text-slate-700 dark:text-slate-300">
                          Jumlah Semester Genap
                        </td>
                        <td className="p-2.5 text-center font-mono">{totGenapTotal}</td>
                        <td className="p-2.5 text-center font-mono text-red-500">{totGenapNon}</td>
                        <td className="p-2.5 text-center font-mono text-indigo-700 dark:text-indigo-400 text-sm font-extrabold">
                          {totGenapEff}
                        </td>
                        <td className="p-2.5 text-xs text-slate-600 dark:text-slate-400 font-mono">
                          = {jpGenap} Jam Pelajaran (JP) @ {parsedJpPerMinggu} JP/Minggu
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Mobile Card Deck View (< md) */}
                <div className="grid grid-cols-1 gap-3 md:hidden">
                  {rmeGenap.map((m, idx) => (
                    <div
                      key={m.month}
                      className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white/90 dark:bg-slate-900/90 shadow-sm space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <span className="w-6 h-6 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-mono font-bold text-xs">
                            {idx + 1}
                          </span>
                          <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                            {m.month}
                          </span>
                        </div>
                        <span className="px-2.5 py-1 rounded-full text-xs font-mono font-extrabold bg-indigo-100 dark:bg-indigo-950/80 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60">
                          {m.effective} Pekan Efektif
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-white/5 space-y-1">
                          <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                            Total Pekan
                          </span>
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => handleRmeGenapChange(idx, "totalWeeks", Math.max(0, m.totalWeeks - 1))}
                              className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center hover:bg-slate-300 active:scale-95 transition-all text-base cursor-pointer"
                            >
                              -
                            </button>
                            <span className="font-mono font-bold text-base text-slate-900 dark:text-white">
                              {m.totalWeeks}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRmeGenapChange(idx, "totalWeeks", Math.min(6, m.totalWeeks + 1))}
                              className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center hover:bg-slate-300 active:scale-95 transition-all text-base cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-white/5 space-y-1">
                          <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                            Tidak Efektif
                          </span>
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => handleRmeGenapChange(idx, "nonEffective", Math.max(0, m.nonEffective - 1))}
                              className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center hover:bg-slate-300 active:scale-95 transition-all text-base cursor-pointer"
                            >
                              -
                            </button>
                            <span className="font-mono font-bold text-base text-red-600 dark:text-red-400">
                              {m.nonEffective}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRmeGenapChange(idx, "nonEffective", Math.min(6, m.nonEffective + 1))}
                              className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold flex items-center justify-center hover:bg-slate-300 active:scale-95 transition-all text-base cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                          Keterangan / Agenda Kegiatan
                        </label>
                        <input
                          type="text"
                          value={m.note}
                          onChange={(e) => handleRmeGenapChange(idx, "note", e.target.value)}
                          placeholder="Contoh: Libur Ramadhan, PTS Genap, SAT, Libur Kenaikan"
                          className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 text-xs font-medium outline-none focus:border-indigo-500 text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>
                  ))}

                  {/* Summary Card for Mobile */}
                  <div className="p-4 rounded-xl bg-gradient-to-br from-indigo-500/10 via-slate-100 to-indigo-500/5 dark:from-indigo-950/40 dark:via-slate-900 dark:to-indigo-900/20 border border-indigo-500/30 space-y-2">
                    <h5 className="font-extrabold text-xs text-slate-900 dark:text-white uppercase tracking-wider font-mono">
                      Ringkasan Semester Genap
                    </h5>
                    <div className="grid grid-cols-3 gap-2 text-center pt-1">
                      <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-white/5">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Total Pekan</span>
                        <span className="font-mono font-bold text-sm text-slate-800 dark:text-slate-200">{totGenapTotal}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-800/80 border border-slate-200 dark:border-white/5">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Tdk Efektif</span>
                        <span className="font-mono font-bold text-sm text-red-600 dark:text-red-400">{totGenapNon}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-white/80 dark:bg-slate-800/80 border border-indigo-500/30">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Efektif</span>
                        <span className="font-mono font-extrabold text-sm text-indigo-700 dark:text-indigo-300">{totGenapEff}</span>
                      </div>
                    </div>
                    <p className="text-center text-[11px] font-mono text-indigo-800 dark:text-indigo-300 font-bold pt-1">
                      = {jpGenap} Jam Pelajaran (JP) @ {parsedJpPerMinggu} JP/Minggu
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Kalender Pendidikan & Agenda Sekolah */}
            {activeRmeTab === "agenda" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="font-bold text-slate-700 dark:text-slate-300 text-xs">
                    Daftar Agenda Kegiatan &amp; Libur Resmi Sekolah (Tahun Pelajaran {formData.year})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddAgenda}
                    className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1.5 cursor-pointer transition-all font-mono shadow-sm"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Agenda Kegiatan</span>
                  </button>
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300">
                        <th className="p-2.5 w-10 text-center font-bold">No</th>
                        <th className="p-2.5 font-bold">Nama Agenda / Kegiatan Sekolah</th>
                        <th className="p-2.5 w-48 font-bold">Rentang Waktu / Tanggal</th>
                        <th className="p-2.5 w-28 text-center font-bold">Semester</th>
                        <th className="p-2.5 w-32 text-center font-bold">Kategori</th>
                        <th className="p-2.5 w-12 text-center font-bold">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-white/5">
                      {agendaSekolah.map((item, idx) => (
                        <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-white/5 transition-colors">
                          <td className="p-2.5 text-center text-slate-500 font-mono">{idx + 1}</td>
                          <td className="p-2.5">
                            <input
                              type="text"
                              value={item.kegiatan}
                              onChange={(e) => handleAgendaChange(item.id, "kegiatan", e.target.value)}
                              className="w-full px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium outline-none focus:border-emerald-500"
                            />
                          </td>
                          <td className="p-2.5">
                            <input
                              type="text"
                              value={item.waktu}
                              onChange={(e) => handleAgendaChange(item.id, "waktu", e.target.value)}
                              className="w-full px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-mono outline-none focus:border-emerald-500"
                            />
                          </td>
                          <td className="p-2.5 text-center">
                            <select
                              value={item.semester}
                              onChange={(e) => handleAgendaChange(item.id, "semester", e.target.value as any)}
                              className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium outline-none text-slate-800 dark:text-slate-200"
                            >
                              <option value="Ganjil">Ganjil</option>
                              <option value="Genap">Genap</option>
                              <option value="Semua">Semua</option>
                            </select>
                          </td>
                          <td className="p-2.5 text-center">
                            <select
                              value={item.kategori}
                              onChange={(e) => handleAgendaChange(item.id, "kategori", e.target.value as any)}
                              className="px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium outline-none text-slate-800 dark:text-slate-200"
                            >
                              <option value="Kurikuler">Kurikuler</option>
                              <option value="Asesmen">Asesmen</option>
                              <option value="Libur">Libur</option>
                              <option value="Karakter">Pembinaan Karakter</option>
                            </select>
                          </td>
                          <td className="p-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleDeleteAgenda(item.id)}
                              className="text-slate-400 hover:text-red-500 p-1 transition-colors cursor-pointer"
                              title="Hapus Agenda"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Card Deck (< md) */}
                <div className="grid grid-cols-1 gap-3 md:hidden">
                  {agendaSekolah.map((item, idx) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white/90 dark:bg-slate-900/90 shadow-sm space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-1.5">
                          <span className="w-5 h-5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-mono text-[10px] font-bold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                            {item.semester}
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-semibold">
                            {item.kategori}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteAgenda(item.id)}
                          className="text-slate-400 hover:text-red-500 p-1.5 transition-colors cursor-pointer rounded-lg hover:bg-red-50 dark:hover:bg-red-950/30"
                          title="Hapus Agenda"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                          Nama Kegiatan / Agenda
                        </label>
                        <input
                          type="text"
                          value={item.kegiatan}
                          onChange={(e) => handleAgendaChange(item.id, "kegiatan", e.target.value)}
                          placeholder="Nama kegiatan..."
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium text-xs outline-none focus:border-emerald-500 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                          Rentang Waktu / Tanggal
                        </label>
                        <input
                          type="text"
                          value={item.waktu}
                          onChange={(e) => handleAgendaChange(item.id, "waktu", e.target.value)}
                          placeholder="Contoh: 13 - 24 Juli 2026"
                          className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-mono text-xs outline-none focus:border-emerald-500 text-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block mb-0.5">
                            Semester
                          </label>
                          <select
                            value={item.semester}
                            onChange={(e) => handleAgendaChange(item.id, "semester", e.target.value as any)}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium text-xs outline-none text-slate-800 dark:text-slate-200"
                          >
                            <option value="Ganjil">Ganjil</option>
                            <option value="Genap">Genap</option>
                            <option value="Semua">Semua</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block mb-0.5">
                            Kategori
                          </label>
                          <select
                            value={item.kategori}
                            onChange={(e) => handleAgendaChange(item.id, "kategori", e.target.value as any)}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium text-xs outline-none text-slate-800 dark:text-slate-200"
                          >
                            <option value="Kurikuler">Kurikuler</option>
                            <option value="Asesmen">Asesmen</option>
                            <option value="Libur">Libur</option>
                            <option value="Karakter">Pembinaan Karakter</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <label className="font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    Catatan Pedoman Kalender Pendidikan Sekolah (Kebijakan Dinas / Yayasan):
                  </label>
                  <textarea
                    rows={2}
                    value={catatanKalender}
                    onChange={(e) => setCatatanKalender(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-white/10 font-medium outline-none focus:border-emerald-500 text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Document Tab Navigation */}
      <div className="glass-card rounded-2xl p-4 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3 border-b border-[#d8e1e6] dark:border-white/10 pb-3">
          <div className="flex items-center space-x-2">
            <UserCheck className="w-5 h-5 text-[#0d7480] dark:text-teal-400" />
            <h3 className="font-bold text-[#1f3038] dark:text-white text-sm md:text-base font-display">
              Pilih Dokumen Administrasi Guru
            </h3>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => handleGenerateDoc(activeDoc)}
              disabled={isGenerating}
              className="bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold px-4 py-2 rounded-xl text-xs transition-colors flex items-center space-x-2 cursor-pointer disabled:opacity-50"
            >
              {isGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>Generate {docTypeList.find((d) => d.id === activeDoc)?.label}</span>
            </button>
          </div>
        </div>

        {/* Peringatan Dokumen Hilir Usang saat RME / JP per Minggu / Roster berubah */}
        {staleDocIds.length > 0 && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/30 p-3.5 text-xs space-y-2.5">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 flex-1 min-w-0">
                <p className="font-bold text-amber-900 dark:text-amber-200">
                  Perubahan RME / JP per Minggu / Roster terdeteksi ({totalJpCalculated} JP/Tahun &bull; {parsedJpPerMinggu} JP/Minggu{activeRoster.isActive ? ` • ${activeRoster.ringkasanSingkat}` : ""})
                </p>
                <p className="text-[11px] text-amber-800 dark:text-amber-300/90 leading-relaxed">
                  {staleDocIds.length} dokumen tersimpan (
                  <strong>
                    {staleDocIds
                      .map((id) => docTypeList.find((d) => d.id === id)?.label || id.toUpperCase())
                      .join(", ")}
                  </strong>
                  ) masih memakai konfigurasi RME/JP lama. Sinkronisasi alokasi bab ke Modul Ajar sudah otomatis menyesuaikan ke RME terbaru ({totalJpCalculated} JP), namun dokumen di atas perlu di-generate ulang agar hasil cetak/Word ikut selaras.
                </p>
                {staleDocReasons[activeDoc] && (
                  <p className="text-[11px] font-medium text-amber-900 dark:text-amber-200">
                    Tab aktif: {staleDocReasons[activeDoc]}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-6">
              <button
                type="button"
                onClick={handleGenerateAllDocs}
                disabled={isGenerating}
                className="bg-amber-600 hover:bg-amber-700 text-white font-semibold px-3 py-1.5 rounded-lg text-[11px] transition-colors flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Generate Ulang Semua (7 Dokumen)</span>
              </button>
              {staleDocReasons[activeDoc] && (
                <button
                  type="button"
                  onClick={() => handleGenerateDoc(activeDoc)}
                  disabled={isGenerating}
                  className="bg-white hover:bg-amber-100/80 dark:bg-slate-900 dark:hover:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-semibold px-3 py-1.5 rounded-lg text-[11px] transition-colors flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Perbarui {docTypeList.find((d) => d.id === activeDoc)?.label}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleClearStaleDocs}
                disabled={isGenerating}
                className="bg-white hover:bg-rose-50 dark:bg-slate-900 dark:hover:bg-rose-950/40 text-slate-700 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300 border border-slate-300 dark:border-white/10 font-semibold px-3 py-1.5 rounded-lg text-[11px] transition-colors flex items-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Bersihkan Cache Lama</span>
              </button>
            </div>
          </div>
        )}

        {/* Tab Buttons */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2">
          {docTypeList.map((doc) => {
            const Icon = doc.icon;
            const isTabActive = activeDoc === doc.id;
            const isDone = Boolean(generatedDocs[doc.id]);
            const isStale = Boolean(staleDocReasons[doc.id]);

            return (
              <button
                type="button"
                key={doc.id}
                onClick={() => setActiveDoc(doc.id as any)}
                title={isStale ? staleDocReasons[doc.id] : doc.fullTitle}
                className={`flex flex-col items-center text-center p-3 rounded-xl border text-xs font-semibold transition-colors relative cursor-pointer ${
                  isTabActive
                    ? "bg-[#0d7480] dark:bg-teal-600 text-white border-[#0d7480] dark:border-teal-500 shadow-xs"
                    : isStale
                    ? "bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700/70 hover:bg-amber-100/70 dark:hover:bg-amber-950/50"
                    : isDone
                    ? "bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/40"
                    : "bg-[#f7f9fa] dark:bg-white/5 text-[#1f3038] dark:text-slate-300 border-[#d8e1e6] dark:border-white/10 hover:bg-[#ecf0f2] dark:hover:bg-white/10"
                }`}
              >
                <Icon
                  className={`w-5 h-5 mb-1.5 ${
                    isTabActive
                      ? "text-white"
                      : isStale
                      ? "text-amber-600 dark:text-amber-400"
                      : isDone
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-[#51636c] dark:text-slate-400"
                  }`}
                />
                <span className="truncate w-full">{doc.label}</span>
                {isStale && (
                  <AlertTriangle
                    className={`w-3.5 h-3.5 absolute top-1.5 right-1.5 ${
                      isTabActive ? "text-amber-200" : "text-amber-600 dark:text-amber-400"
                    }`}
                  />
                )}
                {isDone && !isStale && !isTabActive && (
                  <CheckCircle2 className="w-3.5 h-3.5 absolute top-1.5 right-1.5 text-emerald-600 dark:text-emerald-400" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Multi-Stage AI Progress Stepper during generation */}
      {isGenerating && (
        <AiProgressStepper 
          overallProgress={generatingProgress || "Sedang memproses AI Perangkat Ajar..."} 
          estimatedSeconds={30} 
        />
      )}

      {/* Output Document Display & Action Bar */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="p-4 bg-[#f7f9fa] dark:bg-slate-900/80 text-[#1f3038] dark:text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-[#d8e1e6] dark:border-white/10">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-50 dark:bg-teal-950/50 border border-teal-200/80 dark:border-teal-800 flex items-center justify-center text-[#0d7480] dark:text-teal-400 shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <span className="font-bold text-sm md:text-base text-[#1f3038] dark:text-white font-display">
              {docTypeList.find((d) => d.id === activeDoc)?.fullTitle}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintA4}
              disabled={!generatedDocs[activeDoc]}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-3.5 py-2 rounded-xl text-xs transition-colors flex items-center space-x-1.5 disabled:opacity-40 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak PDF (A4)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadWord}
              disabled={!generatedDocs[activeDoc]}
              className="bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold px-3.5 py-2 rounded-xl text-xs transition-colors flex items-center space-x-1.5 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Word (.doc)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadAllWord}
              disabled={!Object.values(generatedDocs).some((v) => Boolean(v))}
              className="bg-white hover:bg-[#ecf0f2] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#1f3038] dark:text-slate-100 border border-[#d8e1e6] dark:border-slate-700 font-semibold px-3.5 py-2 rounded-xl text-xs transition-colors flex items-center space-x-1.5 disabled:opacity-40 cursor-pointer"
              title="Gabungkan seluruh dokumen yang sudah ter-generate ke 1 file Word"
            >
              <Layers className="w-3.5 h-3.5 text-[#0d7480] dark:text-teal-400" />
              <span>Paket Lengkap (.doc)</span>
            </button>
            <button
              type="button"
              onClick={handleJumpToModulAjar}
              className="bg-[#1f3038] hover:bg-slate-800 dark:bg-white/10 dark:hover:bg-white/15 text-white font-semibold px-3.5 py-2 rounded-xl text-xs transition-colors flex items-center space-x-1.5 cursor-pointer font-display"
              title="Kirim bab & tujuan pembelajaran dokumen ini ke Modul Ajar AI"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Susun Modul Ajar &rarr;</span>
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 overflow-x-auto min-h-[500px] bg-slate-100/80 dark:bg-[#090d16]">
          {generatedDocs[activeDoc] ? (
            <div
              className={`document-preview-sheet bg-white text-slate-900 p-6 sm:p-10 rounded-xl shadow-2xl border border-slate-300 mx-auto font-sans leading-relaxed text-sm transition-all ${
                activeDoc === "atp" || activeDoc === "prosem" || activeDoc === "kktp"
                  ? "max-w-6xl"
                  : "max-w-4xl"
              }`}
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(generatedDocs[activeDoc]) }}
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
              <div className="w-14 h-14 bg-teal-50 dark:bg-teal-950/50 text-[#0d7480] dark:text-teal-400 rounded-2xl flex items-center justify-center border border-teal-200/80 dark:border-teal-800">
                <Sparkles className="w-7 h-7" />
              </div>
              <h4 className="font-bold text-[#1f3038] dark:text-slate-100 text-lg font-display">
                Belum ada dokumen {docTypeList.find((d) => d.id === activeDoc)?.label}
              </h4>
              <p className="text-xs text-[#51636c] dark:text-slate-400 max-w-md">
                Klik tombol "Generate {docTypeList.find((d) => d.id === activeDoc)?.label}" di atas untuk menghasilkan dokumen secara otomatis menggunakan AI.
              </p>
              <button
                type="button"
                onClick={() => handleGenerateDoc(activeDoc)}
                disabled={isGenerating}
                className="bg-[#0d7480] hover:bg-[#0a5d67] dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold px-6 py-3 rounded-xl text-xs shadow-xs transition-colors flex items-center space-x-2 cursor-pointer font-display min-h-[44px]"
              >
                <Sparkles className="w-4 h-4" />
                <span>Mulai Generate {docTypeList.find((d) => d.id === activeDoc)?.label}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
