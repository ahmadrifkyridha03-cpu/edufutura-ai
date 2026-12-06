/**
 * Roster Pelajaran Helper (Opsional)
 * Menghitung distribusi JP mingguan, pola tatap muka per pertemuan, dan jadwal hari mengajar
 * dari daftar Jadwal Mengajar atau kustomisasi Roster agar seluruh perangkat ajar & modul
 * menyesuaikan jam pelajaran serta jumlah pertemuan secara komprehensif.
 */
import type { Jadwal, RosterSlot } from "../types";

export const HARI_SEKOLAH = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"] as const;

export interface RosterSummary {
  isActive: boolean;
  matchedKelas?: string;
  slots: RosterSlot[];
  totalJpPerMinggu: number;
  pertemuanPerMinggu: number;
  polaJpPerPertemuan: number[];
  hariPertemuanList: string[];
  menitPerJp: number;
  isUniformJp: boolean;
  ringkasanSingkat: string;
}

export interface PatternMeetingAllocation {
  jumlahPertemuan: number;
  polaBab: number[];
  hariBab: string[];
  alokasiWaktu: string;
  jpPertemuanUtama: number;
  nextSlotIndex: number;
}

function getHariOrder(hari: string): number {
  const idx = HARI_SEKOLAH.findIndex((h) => h.toLowerCase() === (hari || "").trim().toLowerCase());
  return idx >= 0 ? idx : 99;
}

/**
 * Menentukan durasi menit per 1 JP berdasarkan jenjang / fase / tingkat kelas.
 */
export function inferMenitPerJp(levelOrJenjang?: string, explicitMenit?: number): number {
  if (typeof explicitMenit === "number" && Number.isFinite(explicitMenit) && explicitMenit >= 25 && explicitMenit <= 60) {
    return Math.round(explicitMenit);
  }
  const s = (levelOrJenjang || "").toLowerCase();
  if (
    s.includes("fase a") ||
    s.includes("fase b") ||
    s.includes("fase c") ||
    /\bsd\b|\bmi\b|kelas\s*[1-6]\b/i.test(s)
  ) {
    return 35;
  }
  if (
    s.includes("fase d") ||
    /\bsmp\b|\bmts\b|vii|viii|\bix\b|kelas\s*[7-9]\b/i.test(s)
  ) {
    return 40;
  }
  return 45;
}

/**
 * Mengestimasi jumlah JP dari teks rentang waktu (misal "07:30 - 09:30") bila `jumlahJp` eksplisit tidak diisi.
 */
export function inferJpFromJamRange(jam?: string, menitPerJp: number = 40, explicitJp?: number): number {
  if (typeof explicitJp === "number" && Number.isFinite(explicitJp) && explicitJp > 0) {
    return Math.min(8, Math.max(1, Math.round(explicitJp)));
  }

  const m = String(jam || "").match(/(\d{1,2})[:.](\d{2})\s*[-–—]+\s*(\d{1,2})[:.](\d{2})/);
  if (m) {
    const startMin = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    const endMin = parseInt(m[3], 10) * 60 + parseInt(m[4], 10);
    const diff = endMin - startMin;
    if (diff >= 25 && diff <= 360) {
      return Math.min(6, Math.max(1, Math.round(diff / Math.max(25, menitPerJp))));
    }
  }

  return 2;
}

function extractKelasToken(levelOrKelas?: string): string {
  const raw = (levelOrKelas || "").trim();
  if (!raw) return "";
  const match = raw.match(/kelas\s+([A-Za-z0-9.\s-]+)$/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return raw;
}

/**
 * Membentuk ringkasan Roster mingguan dari daftar slot pertemuan.
 */
export function buildRosterSummaryFromSlots(
  slots: RosterSlot[],
  levelOrJenjang?: string,
  matchedKelas?: string
): RosterSummary {
  const validSlots = (slots || [])
    .filter((s) => s && (s.hari || "").trim() && Number(s.jp) > 0)
    .map((s) => ({
      ...s,
      hari: s.hari.trim(),
      jp: Math.min(8, Math.max(1, Math.round(Number(s.jp))))
    }))
    .sort((a, b) => {
      const hDiff = getHariOrder(a.hari) - getHariOrder(b.hari);
      if (hDiff !== 0) return hDiff;
      return (a.jam || "").localeCompare(b.jam || "");
    });

  const menitPerJp = inferMenitPerJp(
    levelOrJenjang,
    validSlots.find((s) => typeof s.menitPerJp === "number" && s.menitPerJp > 0)?.menitPerJp
  );

  if (validSlots.length === 0) {
    return {
      isActive: false,
      matchedKelas,
      slots: [],
      totalJpPerMinggu: 0,
      pertemuanPerMinggu: 0,
      polaJpPerPertemuan: [],
      hariPertemuanList: [],
      menitPerJp,
      isUniformJp: true,
      ringkasanSingkat: ""
    };
  }

  const totalJpPerMinggu = validSlots.reduce((acc, s) => acc + s.jp, 0);
  const pertemuanPerMinggu = validSlots.length;
  const polaJpPerPertemuan = validSlots.map((s) => s.jp);
  const hariPertemuanList = validSlots.map((s) => s.hari);
  const isUniformJp = polaJpPerPertemuan.every((jp) => jp === polaJpPerPertemuan[0]);

  const slotParts = validSlots.map((s) => `${s.hari} (${s.jp} JP)`);
  const hariJoined =
    slotParts.length > 1
      ? `${slotParts.slice(0, -1).join(", ")} & ${slotParts[slotParts.length - 1]}`
      : slotParts[0];

  const ringkasanSingkat = `${hariJoined} • ${totalJpPerMinggu} JP/Minggu (${pertemuanPerMinggu} Pertemuan/Pekan)`;

  return {
    isActive: true,
    matchedKelas,
    slots: validSlots,
    totalJpPerMinggu,
    pertemuanPerMinggu,
    polaJpPerPertemuan,
    hariPertemuanList,
    menitPerJp,
    isUniformJp,
    ringkasanSingkat
  };
}

/**
 * Mengambil dan merangkum Roster pelajaran dari `jadwalList` untuk 1 mapel & 1 kelas representatif
 * (mencegah penjumlahan ganda jika guru mengajar beberapa kelas paralel, mis. VIII A & VIII B).
 */
export function deriveRosterFromJadwal(
  jadwalList: Jadwal[] = [],
  mapel: string = "",
  levelOrKelas: string = "",
  defaultMenitPerJp?: number
): RosterSummary {
  const menitFallback = inferMenitPerJp(levelOrKelas, defaultMenitPerJp);
  const targetMapel = (mapel || "").trim().toLowerCase();
  if (!jadwalList.length || !targetMapel) {
    return buildRosterSummaryFromSlots([], levelOrKelas);
  }

  let mapelMatches = jadwalList.filter(
    (j) => (j.mapel || "").trim().toLowerCase() === targetMapel
  );
  if (mapelMatches.length === 0 && targetMapel.length >= 4) {
    mapelMatches = jadwalList.filter((j) => {
      const mLower = (j.mapel || "").trim().toLowerCase();
      return mLower.includes(targetMapel) || targetMapel.includes(mLower);
    });
  }

  if (mapelMatches.length === 0) {
    return buildRosterSummaryFromSlots([], levelOrKelas);
  }

  // Kelompokkan per kelas agar kelas paralel tidak terjumlah dua kali
  const byKelas = new Map<string, Jadwal[]>();
  for (const item of mapelMatches) {
    const kKey = (item.kelas || "Umum").trim();
    const list = byKelas.get(kKey) || [];
    list.push(item);
    byKelas.set(kKey, list);
  }

  const targetKelas = extractKelasToken(levelOrKelas).toLowerCase();
  const kelasKeys = Array.from(byKelas.keys()).sort();

  let selectedKelasKey = kelasKeys[0];
  if (targetKelas) {
    const exactMatch = kelasKeys.find((k) => k.toLowerCase() === targetKelas);
    if (exactMatch) {
      selectedKelasKey = exactMatch;
    } else {
      const prefixMatch = kelasKeys.find((k) => {
        const kLow = k.toLowerCase();
        return kLow.startsWith(`${targetKelas} `) || targetKelas.startsWith(`${kLow} `);
      });
      if (prefixMatch) {
        selectedKelasKey = prefixMatch;
      }
    }
  }

  const selectedItems = byKelas.get(selectedKelasKey) || [];
  const slots: RosterSlot[] = selectedItems.map((j) => {
    const slotMenit = inferMenitPerJp(levelOrKelas, j.menitPerJp ?? menitFallback);
    return {
      id: j.id,
      hari: j.hari,
      jam: j.jam,
      jamKe: j.jamKe,
      jp: inferJpFromJamRange(j.jam, slotMenit, j.jumlahJp),
      menitPerJp: slotMenit
    };
  });

  return buildRosterSummaryFromSlots(slots, levelOrKelas, selectedKelasKey);
}

/**
 * Mengelompokkan seluruh entri Jadwal Mengajar berdasarkan pasangan (kelas, mapel)
 * untuk ditampilkan pada tab Matriks Roster Pelajaran.
 */
export function groupJadwalIntoRosterSummaries(
  jadwalList: Jadwal[] = [],
  defaultLevelHint: string = "SMP"
): Array<{ kelas: string; mapel: string; summary: RosterSummary }> {
  const grouped = new Map<string, { kelas: string; mapel: string; items: Jadwal[] }>();

  for (const j of jadwalList) {
    const kelas = (j.kelas || "").trim() || "Umum";
    const mapel = (j.mapel || "").trim() || "Mata Pelajaran";
    const key = `${kelas.toLowerCase()}:::${mapel.toLowerCase()}`;
    const existing = grouped.get(key) || { kelas, mapel, items: [] };
    existing.items.push(j);
    grouped.set(key, existing);
  }

  return Array.from(grouped.values())
    .sort((a, b) => a.kelas.localeCompare(b.kelas) || a.mapel.localeCompare(b.mapel))
    .map(({ kelas, mapel, items }) => {
      const levelHint = `${defaultLevelHint} / Kelas ${kelas}`;
      const slots: RosterSlot[] = items.map((item) => {
        const menit = inferMenitPerJp(levelHint, item.menitPerJp);
        return {
          id: item.id,
          hari: item.hari,
          jam: item.jam,
          jamKe: item.jamKe,
          jp: inferJpFromJamRange(item.jam, menit, item.jumlahJp),
          menitPerJp: menit
        };
      });
      return {
        kelas,
        mapel,
        summary: buildRosterSummaryFromSlots(slots, levelHint, kelas)
      };
    });
}

/**
 * Menghitung jumlah pertemuan & pola JP per pertemuan suatu Bab berdasarkan total JP Bab
 * dan pola Roster mingguan (misal [3, 2] untuk 3 JP + 2 JP per pekan).
 */
export function calculateMeetingsFromPattern(
  totalJpBab: number,
  polaJp?: number[],
  hariList?: string[],
  menitPerJp: number = 40,
  fallbackJpPerPertemuan: number = 2,
  startSlotIndex: number = 0
): PatternMeetingAllocation {
  const safeTotalJp = Math.max(1, Math.round(totalJpBab));

  if (!polaJp || polaJp.length === 0) {
    const jpEach = Math.max(1, Math.round(fallbackJpPerPertemuan));
    const jumlahPertemuan = Math.min(16, Math.max(1, Math.round(safeTotalJp / jpEach)));
    const polaBab = Array.from({ length: jumlahPertemuan }, () => jpEach);
    return {
      jumlahPertemuan,
      polaBab,
      hariBab: [],
      alokasiWaktu: `${safeTotalJp} JP (${jumlahPertemuan} Pertemuan × ${jpEach} JP @ ${menitPerJp} Menit)`,
      jpPertemuanUtama: jpEach,
      nextSlotIndex: 0
    };
  }

  const cleanPattern = polaJp.map((v) => Math.max(1, Math.round(Number(v) || 2)));
  const isUniform = cleanPattern.every((v) => v === cleanPattern[0]);

  if (isUniform) {
    const jpEach = cleanPattern[0];
    const jumlahPertemuan = Math.min(16, Math.max(1, Math.round(safeTotalJp / jpEach)));
    const polaBab = Array.from({ length: jumlahPertemuan }, () => jpEach);
    const hariBab =
      hariList && hariList.length > 0
        ? Array.from({ length: jumlahPertemuan }, (_, i) => hariList[(startSlotIndex + i) % hariList.length])
        : [];
    return {
      jumlahPertemuan,
      polaBab,
      hariBab,
      alokasiWaktu: `${safeTotalJp} JP (${jumlahPertemuan} Pertemuan × ${jpEach} JP @ ${menitPerJp} Menit)`,
      jpPertemuanUtama: jpEach,
      nextSlotIndex: hariList && hariList.length > 0 ? (startSlotIndex + jumlahPertemuan) % hariList.length : 0
    };
  }

  // Pola bervariasi (mis. [3, 2]): cari jumlah pertemuan m ∈ [1..16] dengan selisih total JP terkecil
  let bestM = 1;
  let bestDiff = Infinity;
  let bestSum = cleanPattern[0];

  let runningSum = 0;
  for (let m = 1; m <= 16; m++) {
    runningSum += cleanPattern[(startSlotIndex + m - 1) % cleanPattern.length];
    const diff = Math.abs(runningSum - safeTotalJp);
    if (diff < bestDiff || (diff === bestDiff && runningSum >= safeTotalJp && bestSum < safeTotalJp)) {
      bestDiff = diff;
      bestM = m;
      bestSum = runningSum;
    }
    if (runningSum >= safeTotalJp && diff > bestDiff) {
      break;
    }
  }

  const polaBab = Array.from(
    { length: bestM },
    (_, i) => cleanPattern[(startSlotIndex + i) % cleanPattern.length]
  );
  const hariBab =
    hariList && hariList.length > 0
      ? Array.from({ length: bestM }, (_, i) => hariList[(startSlotIndex + i) % hariList.length])
      : [];

  return {
    jumlahPertemuan: bestM,
    polaBab,
    hariBab,
    alokasiWaktu: `${safeTotalJp} JP (${bestM} Pertemuan — Pola ${cleanPattern.join("+")} JP @ ${menitPerJp} Menit)`,
    jpPertemuanUtama: polaBab[0] || cleanPattern[0],
    nextSlotIndex: (startSlotIndex + bestM) % cleanPattern.length
  };
}
