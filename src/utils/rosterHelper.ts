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

export const MAX_MEETINGS_PER_BAB = 24;

/**
 * Mengembalikan pola JP per pertemuan mingguan standar berdasarkan total JP per minggu
 * (digunakan ketika Roster tidak diaktifkan secara eksplisit).
 */
export function getDefaultWeeklyPattern(jpPerMinggu: number): number[] {
  const safeJp = Math.max(1, Math.round(Number(jpPerMinggu) || 3));
  if (safeJp <= 3) return [safeJp];
  if (safeJp === 4) return [2, 2];
  if (safeJp === 5) return [3, 2];
  if (safeJp === 6) return [3, 3];
  const pattern: number[] = [];
  let remaining = safeJp;
  while (remaining > 0) {
    if (remaining === 4) {
      pattern.push(2, 2);
      break;
    }
    if (remaining === 2 || remaining === 1) {
      pattern.push(remaining);
      break;
    }
    pattern.push(3);
    remaining -= 3;
  }
  return pattern;
}

/**
 * Membagi total JP secara merata ke sejumlah pertemuan sehingga jumlah elemen selalu tepat = totalJp.
 */
export function distributeJpAcrossMeetings(totalJp: number, meetings: number): number[] {
  const safeMeetings = Math.max(1, Math.round(meetings));
  const safeTotal = Math.max(safeMeetings, Math.round(totalJp));
  const base = Math.floor(safeTotal / safeMeetings);
  const remainder = safeTotal - base * safeMeetings;
  return Array.from({ length: safeMeetings }, (_, idx) => base + (idx < remainder ? 1 : 0));
}

/**
 * Mengekstrak total JP dari teks alokasi waktu (misal:
 * - "12 JP (4 Pertemuan × 3 JP @ 40 Menit)" -> 12
 * - "4 x 45 JP" -> 4 (45 adalah menit per JP)
 * - "3 Pertemuan × 2 JP" -> 6
 * - "8 JP" -> 8
 * )
 */
export function parseTotalJpFromWaktu(waktu?: string): number | null {
  const raw = String(waktu || "").trim();
  if (!raw) return null;

  // Format: "12 JP (...)" atau "12 JP" di awal
  const leadingJp = raw.match(/^\s*(\d{1,3})\s*(?:JP|Jam\s+Pelajaran)\b/i);
  if (leadingJp) {
    const v = parseInt(leadingJp[1], 10);
    if (v >= 1 && v <= 200) return v;
  }

  // Format: "3 Pertemuan × 2 JP" -> 3 * 2 = 6 JP
  const meetTimesJp = raw.match(/(\d{1,2})\s*Pertemuan\s*[×x]\s*(\d{1,2})\s*JP\b/i);
  if (meetTimesJp) {
    const m = parseInt(meetTimesJp[1], 10);
    const j = parseInt(meetTimesJp[2], 10);
    if (m >= 1 && j >= 1) return m * j;
  }

  // Format: "4 x 45 JP" atau "4 × 40 Menit" (angka kedua >= 25 adalah menit per JP)
  const timesFormat = raw.match(/(\d{1,2})\s*[×x]\s*(\d{1,3})\s*(?:JP|Menit|Mnt)/i);
  if (timesFormat) {
    const a = parseInt(timesFormat[1], 10);
    const b = parseInt(timesFormat[2], 10);
    if (b >= 25) return a;
    if (a >= 1 && b >= 1 && b <= 8) return a * b;
  }

  // Fallback: cari angka diikuti "JP" di mana saja (bukan "/Minggu" atau "/Tahun")
  const anyJp = raw.match(/\b(\d{1,3})\s*JP\b(?!\s*\/)/i);
  if (anyJp) {
    const v = parseInt(anyJp[1], 10);
    if (v >= 1 && v <= 200) return v;
  }

  return null;
}

function formatAlokasiWaktuLabel(
  totalJp: number,
  polaBab: number[],
  menitPerJp: number,
  cyclePattern?: number[]
): string {
  const jumlahPertemuan = polaBab.length;
  const isUniform = polaBab.length > 0 && polaBab.every((v) => v === polaBab[0]);
  if (isUniform) {
    return `${totalJp} JP (${jumlahPertemuan} Pertemuan × ${polaBab[0]} JP @ ${menitPerJp} Menit)`;
  }

  // Cek apakah polaBab mengikuti siklus cyclePattern secara utuh tanpa penyesuaian
  if (cyclePattern && cyclePattern.length > 1) {
    const isExactCycle = cyclePattern.some((_, offset) =>
      polaBab.every((val, k) => val === cyclePattern[(offset + k) % cyclePattern.length])
    );
    if (isExactCycle) {
      return `${totalJp} JP (${jumlahPertemuan} Pertemuan — Pola ${cyclePattern.join("+")} JP @ ${menitPerJp} Menit)`;
    }
  }

  const patternDisplay =
    polaBab.length <= 8
      ? polaBab.join("+")
      : `${polaBab.slice(0, 4).join("+")}+…`;
  return `${totalJp} JP (${jumlahPertemuan} Pertemuan: ${patternDisplay} JP @ ${menitPerJp} Menit)`;
}

/**
 * Menghitung jumlah pertemuan & pola JP per pertemuan suatu Bab berdasarkan total JP Bab
 * dan pola Roster mingguan (misal [3, 2] untuk 3 JP + 2 JP per pekan).
 * Menjamin invarian matematis: sum(polaBab) === totalJpBab.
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
    let jpEach = Math.max(1, Math.round(fallbackJpPerPertemuan));
    // Jika total JP tidak habis dibagi jpEach default, pilih pembagi alami 2 atau 3 JP bila habis dibagi
    if (safeTotalJp % jpEach !== 0) {
      if (jpEach === 3 && safeTotalJp >= 4 && safeTotalJp % 2 === 0 && safeTotalJp / 2 <= 10) {
        jpEach = 2;
      } else if (jpEach === 2 && safeTotalJp >= 3 && safeTotalJp % 3 === 0 && safeTotalJp / 3 <= 10) {
        jpEach = 3;
      }
    }

    const rawMeetings = safeTotalJp % jpEach === 0
      ? safeTotalJp / jpEach
      : Math.max(1, Math.round(safeTotalJp / jpEach));
    const jumlahPertemuan = Math.min(MAX_MEETINGS_PER_BAB, Math.min(safeTotalJp, Math.max(1, rawMeetings)));
    const polaBab =
      jumlahPertemuan * jpEach === safeTotalJp
        ? Array.from({ length: jumlahPertemuan }, () => jpEach)
        : distributeJpAcrossMeetings(safeTotalJp, jumlahPertemuan);

    return {
      jumlahPertemuan,
      polaBab,
      hariBab: [],
      alokasiWaktu: formatAlokasiWaktuLabel(safeTotalJp, polaBab, menitPerJp),
      jpPertemuanUtama: polaBab[0] || jpEach,
      nextSlotIndex: 0
    };
  }

  const cleanPattern = polaJp.map((v) => Math.max(1, Math.round(Number(v) || 2)));
  const isUniform = cleanPattern.every((v) => v === cleanPattern[0]);

  if (isUniform) {
    const jpEach = cleanPattern[0];
    const rawMeetings = safeTotalJp % jpEach === 0
      ? safeTotalJp / jpEach
      : Math.max(1, Math.round(safeTotalJp / jpEach));
    const jumlahPertemuan = Math.min(MAX_MEETINGS_PER_BAB, Math.min(safeTotalJp, Math.max(1, rawMeetings)));
    const polaBab =
      jumlahPertemuan * jpEach === safeTotalJp
        ? Array.from({ length: jumlahPertemuan }, () => jpEach)
        : distributeJpAcrossMeetings(safeTotalJp, jumlahPertemuan);
    const hariBab =
      hariList && hariList.length > 0
        ? Array.from({ length: jumlahPertemuan }, (_, i) => hariList[(startSlotIndex + i) % hariList.length])
        : [];
    return {
      jumlahPertemuan,
      polaBab,
      hariBab,
      alokasiWaktu: formatAlokasiWaktuLabel(safeTotalJp, polaBab, menitPerJp),
      jpPertemuanUtama: polaBab[0] || jpEach,
      nextSlotIndex: hariList && hariList.length > 0 ? (startSlotIndex + jumlahPertemuan) % hariList.length : 0
    };
  }

  // Pola bervariasi (mis. [3, 2]): cari jumlah pertemuan m ∈ [1..MAX_MEETINGS_PER_BAB] dengan selisih total JP terkecil
  let bestM = 1;
  let bestDiff = Infinity;
  let bestSum = cleanPattern[0];

  let runningSum = 0;
  const maxTry = Math.min(MAX_MEETINGS_PER_BAB, safeTotalJp);
  for (let m = 1; m <= maxTry; m++) {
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

  // Jamin sum(polaBab) === safeTotalJp agar total JP dan rincian pertemuan tidak pernah bertentangan
  let delta = safeTotalJp - polaBab.reduce((acc, v) => acc + v, 0);
  if (delta !== 0) {
    let safety = 0;
    while (delta > 0 && safety < 64) {
      const idx = (bestM - 1 - (safety % bestM) + bestM) % bestM;
      if (polaBab[idx] < 8) {
        polaBab[idx] += 1;
        delta -= 1;
      }
      safety += 1;
    }
    safety = 0;
    while (delta < 0 && safety < 64) {
      const idx = (bestM - 1 - (safety % bestM) + bestM) % bestM;
      if (polaBab[idx] > 1) {
        polaBab[idx] -= 1;
        delta += 1;
      }
      safety += 1;
    }
  }

  const hariBab =
    hariList && hariList.length > 0
      ? Array.from({ length: bestM }, (_, i) => hariList[(startSlotIndex + i) % hariList.length])
      : [];

  return {
    jumlahPertemuan: bestM,
    polaBab,
    hariBab,
    alokasiWaktu: formatAlokasiWaktuLabel(safeTotalJp, polaBab, menitPerJp, cleanPattern),
    jpPertemuanUtama: polaBab[0] || cleanPattern[0],
    nextSlotIndex: (startSlotIndex + bestM) % cleanPattern.length
  };
}

/**
 * Menghitung ulang Total JP, pola pertemuan, dan teks alokasi waktu saat guru mengubah Jumlah Pertemuan secara manual.
 */
export function recalculateAllocationForMeetings(
  targetMeetings: number,
  options: {
    polaRoster?: number[];
    hariRoster?: string[];
    fallbackJpPerPertemuan?: number;
    menitPerJp?: number;
    startSlotIndex?: number;
  } = {}
): PatternMeetingAllocation & { totalJp: number } {
  const safeMeetings = Math.min(MAX_MEETINGS_PER_BAB, Math.max(1, Math.round(targetMeetings || 1)));
  const menitPerJp = options.menitPerJp || 40;
  const startSlotIndex = options.startSlotIndex || 0;
  const cleanPattern =
    Array.isArray(options.polaRoster) && options.polaRoster.length > 0
      ? options.polaRoster.map((v) => Math.max(1, Math.round(Number(v) || 2)))
      : undefined;

  let polaBab: number[];
  if (cleanPattern && cleanPattern.length > 0) {
    polaBab = Array.from(
      { length: safeMeetings },
      (_, i) => cleanPattern[(startSlotIndex + i) % cleanPattern.length]
    );
  } else {
    const jpEach = Math.max(1, Math.min(6, Math.round(options.fallbackJpPerPertemuan || 2)));
    polaBab = Array.from({ length: safeMeetings }, () => jpEach);
  }

  const totalJp = polaBab.reduce((acc, v) => acc + v, 0);
  const hariBab =
    Array.isArray(options.hariRoster) && options.hariRoster.length > 0
      ? Array.from(
          { length: safeMeetings },
          (_, i) => options.hariRoster![(startSlotIndex + i) % options.hariRoster!.length]
        )
      : [];

  return {
    totalJp,
    jumlahPertemuan: safeMeetings,
    polaBab,
    hariBab,
    alokasiWaktu: formatAlokasiWaktuLabel(totalJp, polaBab, menitPerJp, cleanPattern),
    jpPertemuanUtama: polaBab[0] || 2,
    nextSlotIndex: cleanPattern ? (startSlotIndex + safeMeetings) % cleanPattern.length : 0
  };
}
