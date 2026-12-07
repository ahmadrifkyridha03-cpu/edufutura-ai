/**
 * Visual & Content Engine untuk LKPD Profesional EduFutura AI
 * - 4 palet corak edukatif siap cetak & hemat mata (tanpa AI slop)
 * - Diagram & ilustrasi vektor SVG kontekstual adaptif terhadap Bab + Pertemuan ke-p
 * - Konversi SVG -> PNG Data URI (2x) saat ekspor Word (.DOC)
 * - Tetap menjaga KOP ISO 015-LKPD Sekolah Islam Athirah & Program Khas Public Speaking
 */

export type LkpdVisualThemeId =
  | "athirah_emerald"
  | "editorial_ocean"
  | "botanical_fresh"
  | "minimalist_monochrome";

export interface LkpdVisualThemeConfig {
  id: LkpdVisualThemeId;
  name: string;
  subtitle: string;
  primary: string;
  dark: string;
  accent: string;
  softTint: string;
  softAccentTint: string;
  border: string;
  headerBg: string;
  headerText: string;
  isMonochrome?: boolean;
}

export const LKPD_VISUAL_THEMES: LkpdVisualThemeConfig[] = [
  {
    id: "athirah_emerald",
    name: "Athirah Geometris",
    subtitle: "Teal khas Athirah & aksen emas dengan ornamen bintang geometris",
    primary: "#0d5c63",
    dark: "#094349",
    accent: "#b45309",
    softTint: "#f0fdfa",
    softAccentTint: "#fffbeb",
    border: "#99f6e4",
    headerBg: "#0d5c63",
    headerText: "#ffffff"
  },
  {
    id: "editorial_ocean",
    name: "Akademik Blueprint",
    subtitle: "Navy & biru teknis dengan kisi kisi blueprint presisi",
    primary: "#1e3a5f",
    dark: "#0f2542",
    accent: "#0369a1",
    softTint: "#f0f9ff",
    softAccentTint: "#eff6ff",
    border: "#bae6fd",
    headerBg: "#1e3a5f",
    headerText: "#ffffff"
  },
  {
    id: "botanical_fresh",
    name: "Eksplorasi Organik",
    subtitle: "Hijau botani segar & terakota hangat yang ramah siswa",
    primary: "#166534",
    dark: "#14532d",
    accent: "#c2410c",
    softTint: "#f0fdf4",
    softAccentTint: "#fff7ed",
    border: "#bbf7d0",
    headerBg: "#166534",
    headerText: "#ffffff"
  },
  {
    id: "minimalist_monochrome",
    name: "Hemat Tinta Cetak",
    subtitle: "Monokrom tajam berkontras tinggi khusus fotokopi hitam-putih",
    primary: "#1e293b",
    dark: "#0f172a",
    accent: "#475569",
    softTint: "#f8fafc",
    softAccentTint: "#f1f5f9",
    border: "#cbd5e1",
    headerBg: "#1e293b",
    headerText: "#ffffff",
    isMonochrome: true
  }
];

export function getLkpdThemeConfig(themeId?: string): LkpdVisualThemeConfig {
  return LKPD_VISUAL_THEMES.find((t) => t.id === themeId) || LKPD_VISUAL_THEMES[0];
}

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildCornerMotifSvg(theme: LkpdVisualThemeConfig): string {
  if (theme.id === "athirah_emerald") {
    return `
      <svg width="86" height="86" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g opacity="0.22" fill="none" stroke="#ffffff" stroke-width="1.6">
          <rect x="20" y="20" width="60" height="60" rx="3" />
          <rect x="20" y="20" width="60" height="60" rx="3" transform="rotate(45 50 50)" />
          <circle cx="50" cy="50" r="18" />
          <circle cx="50" cy="50" r="6" fill="#fde68a" stroke="none" />
          <path d="M50 8 L56 26 L50 32 L44 26 Z" fill="#ffffff" stroke="none" />
          <path d="M50 92 L56 74 L50 68 L44 74 Z" fill="#ffffff" stroke="none" />
          <path d="M8 50 L26 44 L32 50 L26 56 Z" fill="#ffffff" stroke="none" />
          <path d="M92 50 L74 44 L68 50 L74 56 Z" fill="#ffffff" stroke="none" />
        </g>
      </svg>`;
  }
  if (theme.id === "editorial_ocean") {
    return `
      <svg width="86" height="86" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g opacity="0.24" stroke="#ffffff" fill="none" stroke-width="1.5">
          <circle cx="72" cy="28" r="32" stroke-dasharray="4 3" />
          <circle cx="72" cy="28" r="18" />
          <line x1="16" y1="82" x2="88" y2="10" />
          <polygon points="22,78 46,78 22,54" fill="#bae6fd" fill-opacity="0.35" stroke="#ffffff" />
          <circle cx="24" cy="24" r="2.5" fill="#ffffff" />
          <circle cx="40" cy="24" r="2.5" fill="#ffffff" />
          <circle cx="24" cy="40" r="2.5" fill="#ffffff" />
        </g>
      </svg>`;
  }
  if (theme.id === "botanical_fresh") {
    return `
      <svg width="86" height="86" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <g opacity="0.25" fill="none" stroke="#ffffff" stroke-width="1.8">
          <path d="M18 82 C25 46, 52 24, 86 16 C78 52, 54 78, 18 82 Z" fill="#bbf7d0" fill-opacity="0.25" />
          <path d="M18 82 L78 22" />
          <path d="M36 64 L54 62 M48 52 L66 48 M60 40 L74 36" />
          <circle cx="26" cy="26" r="10" stroke-dasharray="3 3" />
        </g>
      </svg>`;
  }
  return `
    <svg width="86" height="86" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <g opacity="0.22" stroke="#ffffff" fill="none" stroke-width="1.5">
        <rect x="14" y="14" width="72" height="72" />
        <rect x="24" y="24" width="52" height="52" stroke-dasharray="4 4" />
        <line x1="14" y1="50" x2="86" y2="50" />
        <line x1="50" y1="14" x2="50" y2="86" />
      </g>
    </svg>`;
}

function buildStepIconSvg(step: 1 | 2 | 3, color: string): string {
  if (step === 1) {
    return `
      <svg width="20" height="20" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="11" cy="11" r="7" fill="none" stroke="${color}" stroke-width="2" />
        <line x1="16.5" y1="16.5" x2="21" y2="21" stroke="${color}" stroke-width="2.2" stroke-linecap="round" />
      </svg>`;
  }
  if (step === 2) {
    return `
      <svg width="20" height="20" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="${color}" stroke-width="2" />
        <path d="M8 12 L11 15 L16 9" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>`;
  }
  return `
    <svg width="20" height="20" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M12 3 C9.5 3 8 5 8 7.5 L8 11.5 C8 14 9.5 16 12 16 C14.5 16 16 14 16 11.5 L16 7.5 C16 5 14.5 3 12 3 Z" fill="none" stroke="${color}" stroke-width="2" />
      <path d="M5 11.5 C5 15.5 8 18.5 12 18.5 C16 18.5 19 15.5 19 11.5" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" />
      <line x1="12" y1="18.5" x2="12" y2="21.5" stroke="${color}" stroke-width="2" stroke-linecap="round" />
    </svg>`;
}

interface LkpdTopicContentPack {
  figureTitle: string;
  figureCaption: string;
  svgHtml: string;
  stimulusStory: string;
  memahamiQuestions: [string, string];
  aplikasiPrompt: string;
  aplikasiTableHeaders: string[];
  aplikasiStarterRows: string[][];
  latihanMandiri: [string, string];
}

function buildPlsvBalanceSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const soft = theme.softTint;
  const softA = theme.softAccentTint;
  const ink = "#0f172a";
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ilustrasi Neraca Kesetimbangan PLSV">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="28" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">MODEL NERACA KESETIMBANGAN:  2x + 3 = 11</text>
      <text x="20" y="45" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Timbangan setimbang apabila beban ruas kiri tepat sama berat dengan ruas kanan.</text>

      <!-- Fulcrum & Beam -->
      <polygon points="320,136 292,188 348,188" fill="${pCol}" />
      <rect x="272" y="188" width="96" height="8" rx="3" fill="${theme.dark}" />
      <line x1="145" y1="84" x2="495" y2="84" stroke="${ink}" stroke-width="4" stroke-linecap="round" />
      <circle cx="320" cy="84" r="6" fill="${aCol}" stroke="#ffffff" stroke-width="2" />
      <line x1="320" y1="84" x2="320" y2="136" stroke="${ink}" stroke-width="3" />

      <!-- Left Pan -->
      <line x1="145" y1="84" x2="102" y2="152" stroke="#64748b" stroke-width="1.5" />
      <line x1="145" y1="84" x2="188" y2="152" stroke="#64748b" stroke-width="1.5" />
      <rect x="64" y="152" width="162" height="10" rx="4" fill="${pCol}" />
      <!-- 2x boxes -->
      <rect x="74" y="114" width="38" height="36" rx="5" fill="${soft}" stroke="${pCol}" stroke-width="2" />
      <text x="93" y="137" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="${pCol}">x</text>
      <rect x="116" y="114" width="38" height="36" rx="5" fill="${soft}" stroke="${pCol}" stroke-width="2" />
      <text x="135" y="137" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="${pCol}">x</text>
      <!-- 3 unit blocks -->
      <rect x="160" y="128" width="18" height="22" rx="3" fill="${softA}" stroke="${aCol}" stroke-width="1.5" />
      <text x="169" y="143" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="${aCol}">1</text>
      <rect x="181" y="128" width="18" height="22" rx="3" fill="${softA}" stroke="${aCol}" stroke-width="1.5" />
      <text x="190" y="143" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="${aCol}">1</text>
      <rect x="202" y="128" width="18" height="22" rx="3" fill="${softA}" stroke="${aCol}" stroke-width="1.5" />
      <text x="211" y="143" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="${aCol}">1</text>
      <text x="145" y="182" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${ink}">Ruas Kiri: 2x + 3 kg</text>

      <!-- Right Pan -->
      <line x1="495" y1="84" x2="452" y2="152" stroke="#64748b" stroke-width="1.5" />
      <line x1="495" y1="84" x2="538" y2="152" stroke="#64748b" stroke-width="1.5" />
      <rect x="414" y="152" width="162" height="10" rx="4" fill="${pCol}" />
      <rect x="455" y="106" width="80" height="44" rx="6" fill="${softA}" stroke="${aCol}" stroke-width="2" />
      <text x="495" y="133" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="${aCol}">11 kg</text>
      <text x="495" y="182" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${ink}">Ruas Kanan: 11 kg</text>
    </svg>`;
}

function buildPtlsvNumberLineSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const ticks = [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8];
  const xPos = (v: number) => 60 + (v + 2) * 52;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Garis Bilangan PtLSV">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="28" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">GARIS BILANGAN HIMPUNAN PENYELESAIAN PtLSV</text>

      <!-- Line 1: x > 2 -->
      <text x="20" y="58" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">1) x &gt; 2  (Bulatan Kosong: angka 2 tidak ikut)</text>
      <line x1="42" y1="86" x2="598" y2="86" stroke="#94a3b8" stroke-width="2" />
      <rect x="${xPos(2)}" y="81" width="${592 - xPos(2)}" height="10" rx="3" fill="${pCol}" fill-opacity="0.25" />
      <line x1="${xPos(2)}" y1="86" x2="594" y2="86" stroke="${pCol}" stroke-width="3.5" />
      <polygon points="602,86 590,80 590,92" fill="${pCol}" />
      ${ticks
        .map(
          (v) => `
          <line x1="${xPos(v)}" y1="80" x2="${xPos(v)}" y2="92" stroke="#475569" stroke-width="1.4" />
          <text x="${xPos(v)}" y="106" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">${v}</text>
        `
        )
        .join("")}
      <circle cx="${xPos(2)}" cy="86" r="6" fill="#ffffff" stroke="${pCol}" stroke-width="2.5" />

      <!-- Line 2: x <= 5 -->
      <text x="20" y="136" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${aCol}">2) x &#8804; 5  (Bulatan Penuh: angka 5 ikut himpunan penyelesaian)</text>
      <line x1="42" y1="164" x2="598" y2="164" stroke="#94a3b8" stroke-width="2" />
      <rect x="48" y="159" width="${xPos(5) - 48}" height="10" rx="3" fill="${aCol}" fill-opacity="0.22" />
      <line x1="48" y1="164" x2="${xPos(5)}" y2="164" stroke="${aCol}" stroke-width="3.5" />
      <polygon points="38,164 50,158 50,170" fill="${aCol}" />
      ${ticks
        .map(
          (v) => `
          <line x1="${xPos(v)}" y1="158" x2="${xPos(v)}" y2="170" stroke="#475569" stroke-width="1.4" />
          <text x="${xPos(v)}" y="184" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">${v}</text>
        `
        )
        .join("")}
      <circle cx="${xPos(5)}" cy="164" r="6" fill="${aCol}" stroke="#ffffff" stroke-width="1.5" />
    </svg>`;
}

function buildLinearRatioSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const ox = 88;
  const oy = 175;
  const pts = [
    { x: 1, y: 15 },
    { x: 2, y: 30 },
    { x: 3, y: 45 },
    { x: 4, y: 60 }
  ];
  const sx = (v: number) => ox + v * 92;
  const sy = (v: number) => oy - v * 2;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Grafik Perbandingan Senilai">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">GRAFIK PERBANDINGAN SENILAI (JARAK TEMPUH vs BBM)</text>
      <!-- Grid & Y Labels -->
      ${[15, 30, 45, 60]
        .map(
          (yVal) => `
          <line x1="${ox}" y1="${sy(yVal)}" x2="480" y2="${sy(yVal)}" stroke="#e2e8f0" stroke-width="1" />
          <text x="${ox - 10}" y="${sy(yVal) + 4}" text-anchor="end" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">${yVal} km</text>
        `
        )
        .join("")}
      <!-- Axes -->
      <line x1="${ox}" y1="42" x2="${ox}" y2="${oy}" stroke="#334155" stroke-width="2" />
      <line x1="${ox}" y1="${oy}" x2="495" y2="${oy}" stroke="#334155" stroke-width="2" />
      <text x="${ox - 8}" y="${oy + 15}" text-anchor="end" font-family="Arial, sans-serif" font-size="10" fill="#475569">0</text>
      ${pts
        .map(
          (pt) => `
          <line x1="${sx(pt.x)}" y1="${oy}" x2="${sx(pt.x)}" y2="${sy(pt.y)}" stroke="#cbd5e1" stroke-dasharray="3 3" />
          <text x="${sx(pt.x)}" y="${oy + 16}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">${pt.x} L</text>
        `
        )
        .join("")}
      <!-- Straight Line through origin -->
      <line x1="${ox}" y1="${oy}" x2="${sx(4)}" y2="${sy(60)}" stroke="${pCol}" stroke-width="3" />
      ${pts
        .map(
          (pt) => `
          <circle cx="${sx(pt.x)}" cy="${sy(pt.y)}" r="5" fill="${aCol}" stroke="#ffffff" stroke-width="1.5" />
          <text x="${sx(pt.x) + 8}" y="${sy(pt.y) - 6}" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="${pCol}">(${pt.x}, ${pt.y})</text>
        `
        )
        .join("")}
      <!-- Formula Card -->
      <rect x="498" y="54" width="126" height="118" rx="8" fill="${theme.softTint}" stroke="${theme.border}" stroke-width="1.5" />
      <text x="561" y="76" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${pCol}">RASIO KONSTAN</text>
      <text x="561" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${aCol}">y / x = k</text>
      <text x="561" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#334155">15/1 = 30/2</text>
      <text x="561" y="142" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#334155">= 45/3 = 60/4</text>
      <text x="561" y="162" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">k = 15 km/L</text>
    </svg>`;
}

function buildInverseRatioSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const ox = 84;
  const oy = 175;
  const pts = [
    { x: 2, y: 12 },
    { x: 4, y: 6 },
    { x: 6, y: 4 },
    { x: 8, y: 3 }
  ];
  const sx = (v: number) => ox + v * 46;
  const sy = (v: number) => oy - v * 10;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Kurva Perbandingan Berbalik Nilai">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">KURVA PERBANDINGAN BERBALIK NILAI (PEKERJA vs HARI)</text>
      ${[3, 6, 9, 12]
        .map(
          (yVal) => `
          <line x1="${ox}" y1="${sy(yVal)}" x2="475" y2="${sy(yVal)}" stroke="#e2e8f0" stroke-width="1" />
          <text x="${ox - 10}" y="${sy(yVal) + 4}" text-anchor="end" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">${yVal} hr</text>
        `
        )
        .join("")}
      <line x1="${ox}" y1="42" x2="${ox}" y2="${oy}" stroke="#334155" stroke-width="2" />
      <line x1="${ox}" y1="${oy}" x2="490" y2="${oy}" stroke="#334155" stroke-width="2" />
      ${pts
        .map(
          (pt) => `
          <text x="${sx(pt.x)}" y="${oy + 16}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">${pt.x} org</text>
        `
        )
        .join("")}
      <path d="M ${sx(2)} ${sy(12)} Q ${sx(3.4)} ${sy(7.2)} ${sx(4)} ${sy(6)} T ${sx(6)} ${sy(4)} T ${sx(8)} ${sy(3)}" fill="none" stroke="${pCol}" stroke-width="3" />
      ${pts
        .map(
          (pt) => `
          <circle cx="${sx(pt.x)}" cy="${sy(pt.y)}" r="5" fill="${aCol}" stroke="#ffffff" stroke-width="1.5" />
          <text x="${sx(pt.x) + 7}" y="${sy(pt.y) - 6}" font-family="Arial, sans-serif" font-size="10" font-weight="bold" fill="${pCol}">(${pt.x}, ${pt.y})</text>
        `
        )
        .join("")}
      <rect x="498" y="54" width="126" height="118" rx="8" fill="${theme.softAccentTint}" stroke="${theme.border}" stroke-width="1.5" />
      <text x="561" y="76" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">HASIL KALI TETAP</text>
      <text x="561" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">x &#215; y = k</text>
      <text x="561" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#334155">2&#215;12 = 4&#215;6</text>
      <text x="561" y="142" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#334155">= 6&#215;4 = 8&#215;3</text>
      <text x="561" y="162" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${aCol}">k = 24 hari-orang</text>
    </svg>`;
}

function buildBarChartSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const bars = [
    { label: "Pramuka", val: 18, col: pCol },
    { label: "Futsal", val: 24, col: aCol },
    { label: "Robotik", val: 15, col: pCol },
    { label: "Public Spk.", val: 27, col: theme.dark },
    { label: "Seni Rupa", val: 12, col: aCol }
  ];
  const baseY = 175;
  const scaleY = 4; // 30 -> 120px
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram Batang Survei Ekstrakurikuler">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">DIAGRAM BATANG: MINAT EKSTRAKURIKULER KELAS VII (N = 96 SISWA)</text>
      ${[0, 10, 20, 30]
        .map((tick) => {
          const y = baseY - tick * scaleY;
          return `
            <line x1="65" y1="${y}" x2="605" y2="${y}" stroke="${tick === 0 ? "#334155" : "#e2e8f0"}" stroke-width="${tick === 0 ? 1.8 : 1}" />
            <text x="56" y="${y + 4}" text-anchor="end" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">${tick}</text>
          `;
        })
        .join("")}
      <line x1="65" y1="45" x2="65" y2="${baseY}" stroke="#334155" stroke-width="1.8" />
      ${bars
        .map((b, i) => {
          const bx = 95 + i * 102;
          const bh = b.val * scaleY;
          const by = baseY - bh;
          return `
            <rect x="${bx}" y="${by}" width="54" height="${bh}" rx="4" fill="${b.col}" />
            <text x="${bx + 27}" y="${by - 6}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#0f172a">${b.val}</text>
            <text x="${bx + 27}" y="${baseY + 17}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="#334155">${b.label}</text>
          `;
        })
        .join("")}
    </svg>`;
}

function buildPieChartSvg(theme: LkpdVisualThemeConfig): string {
  const slices = [
    { label: "Matematika (30%)", deg: 108, col: theme.primary },
    { label: "Sains / IPA (25%)", deg: 90, col: theme.accent },
    { label: "Bahasa (20%)", deg: 72, col: theme.dark },
    { label: "Public Speaking (15%)", deg: 54, col: "#0284c7" },
    { label: "Seni & Olahraga (10%)", deg: 36, col: "#64748b" }
  ];
  const cx = 148;
  const cy = 122;
  const r = 74;
  let angleDeg = -90;
  const paths = slices
    .map((s) => {
      const a1 = (angleDeg * Math.PI) / 180;
      const a2 = ((angleDeg + s.deg) * Math.PI) / 180;
      const x1 = cx + r * Math.cos(a1);
      const y1 = cy + r * Math.sin(a1);
      const x2 = cx + r * Math.cos(a2);
      const y2 = cy + r * Math.sin(a2);
      const largeArc = s.deg > 180 ? 1 : 0;
      const midA = ((angleDeg + s.deg / 2) * Math.PI) / 180;
      const lx = cx + (r * 0.62) * Math.cos(midA);
      const ly = cy + (r * 0.62) * Math.sin(midA);
      angleDeg += s.deg;
      return `
        <path d="M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${s.col}" stroke="#ffffff" stroke-width="2" />
        <text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="#ffffff">${s.deg}&#176;</text>
      `;
    })
    .join("");
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram Lingkaran Alokasi Belajar">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${theme.primary}">DIAGRAM LINGKARAN: DISTRIBUSI WAKTU BELAJAR MINGGUAN (360&#176;)</text>
      ${paths}
      <rect x="275" y="44" width="340" height="152" rx="8" fill="${theme.softTint}" stroke="${theme.border}" stroke-width="1" />
      <text x="292" y="64" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${theme.primary}">KETERANGAN SEKTOR (SUDUT PUSAT = % &#215; 360&#176;):</text>
      ${slices
        .map((s, idx) => {
          const ly = 86 + idx * 23;
          return `
            <rect x="292" y="${ly - 10}" width="13" height="13" rx="3" fill="${s.col}" />
            <text x="313" y="${ly}" font-family="Arial, sans-serif" font-size="11" fill="#1e293b">${s.label} — Sudut ${s.deg}&#176;</text>
          `;
        })
        .join("")}
    </svg>`;
}

function buildParallelTransversalSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Garis Sejajar Dipotong Garis Transversal">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">HUBUNGAN SUDUT: GARIS SEJAJAR k // l DIPOTONG TRANSVERSAL t</text>
      <!-- Parallel lines k & l -->
      <line x1="48" y1="80" x2="400" y2="80" stroke="#1e293b" stroke-width="2.6" />
      <line x1="48" y1="152" x2="400" y2="152" stroke="#1e293b" stroke-width="2.6" />
      <text x="32" y="84" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">k</text>
      <text x="32" y="156" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">l</text>
      <!-- Parallel arrows >> -->
      <polyline points="82,74 90,80 82,86" fill="none" stroke="${pCol}" stroke-width="2" />
      <polyline points="90,74 98,80 90,86" fill="none" stroke="${pCol}" stroke-width="2" />
      <polyline points="82,146 90,152 82,158" fill="none" stroke="${pCol}" stroke-width="2" />
      <polyline points="90,146 98,152 90,158" fill="none" stroke="${pCol}" stroke-width="2" />
      <!-- Transversal line t -->
      <line x1="295" y1="36" x2="155" y2="196" stroke="${aCol}" stroke-width="2.8" />
      <text x="303" y="46" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${aCol}">t</text>
      <!-- Angle Highlights -->
      <path d="M 256 80 L 236 80 A 20 20 0 0 1 269 65 Z" fill="${pCol}" fill-opacity="0.24" stroke="${pCol}" stroke-width="1.5" />
      <text x="206" y="68" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">A1 = 125&#176;</text>
      <text x="278" y="68" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">A2 = x&#176;</text>
      <text x="270" y="100" font-family="Arial, sans-serif" font-size="11" fill="#334155">A4 = y&#176;</text>
      <path d="M 193 152 L 173 152 A 20 20 0 0 1 206 137 Z" fill="${pCol}" fill-opacity="0.24" stroke="${pCol}" stroke-width="1.5" />
      <text x="142" y="140" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">B1</text>
      <text x="218" y="140" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">B2 = z&#176;</text>
      <text x="212" y="172" font-family="Arial, sans-serif" font-size="11" fill="#334155">B4</text>
      <!-- Right Concept Box -->
      <rect x="422" y="48" width="200" height="142" rx="8" fill="${theme.softTint}" stroke="${theme.border}" stroke-width="1.5" />
      <text x="436" y="70" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">SIFAT PASANGAN SUDUT:</text>
      <text x="436" y="92" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">&bull; Berpelurus: A1 + A2 = 180&#176;</text>
      <text x="436" y="114" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">&bull; Sehadap: &#8736;B1 = &#8736;A1</text>
      <text x="436" y="136" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">&bull; Berseberangan: &#8736;B1 = &#8736;A4</text>
      <text x="436" y="158" font-family="Arial, sans-serif" font-size="10.5" fill="#1e293b">&bull; Bertolak Belakang: &#8736;A1 = &#8736;A4</text>
      <text x="436" y="179" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="${aCol}">Hitung nilai x, y, dan z!</text>
    </svg>`;
}

function buildComplementarySupplementarySvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Sudut Berpenyiku dan Berpelurus">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <!-- Left: Berpenyiku 90 -->
      <rect x="18" y="20" width="290" height="176" rx="8" fill="${theme.softTint}" stroke="${theme.border}" stroke-width="1.2" />
      <text x="34" y="42" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">1) SUDUT BERPENYIKU (90&#176;)</text>
      <line x1="68" y1="62" x2="68" y2="168" stroke="#1e293b" stroke-width="2.5" />
      <line x1="68" y1="168" x2="210" y2="168" stroke="#1e293b" stroke-width="2.5" />
      <rect x="68" y="152" width="16" height="16" fill="none" stroke="${pCol}" stroke-width="1.8" />
      <line x1="68" y1="168" x2="188" y2="90" stroke="${aCol}" stroke-width="2.5" />
      <text x="95" y="114" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">3x&#176;</text>
      <text x="148" y="156" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${aCol}">2x&#176;</text>
      <text x="34" y="188" font-family="Arial, sans-serif" font-size="10.5" fill="#334155">Persamaan: 3x + 2x = 90&#176;</text>

      <!-- Right: Berpelurus 180 -->
      <rect x="330" y="20" width="290" height="176" rx="8" fill="${theme.softAccentTint}" stroke="${theme.border}" stroke-width="1.2" />
      <text x="346" y="42" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${aCol}">2) SUDUT BERPELURUS (180&#176;)</text>
      <line x1="358" y1="156" x2="592" y2="156" stroke="#1e293b" stroke-width="2.5" />
      <line x1="475" y1="156" x2="545" y2="76" stroke="${pCol}" stroke-width="2.5" />
      <path d="M 442 156 A 33 33 0 0 1 497 131" fill="none" stroke="${pCol}" stroke-width="1.8" />
      <path d="M 497 131 A 33 33 0 0 1 508 156" fill="none" stroke="${aCol}" stroke-width="1.8" />
      <text x="394" y="122" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">(2a + 10)&#176;</text>
      <text x="518" y="138" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${aCol}">70&#176;</text>
      <text x="346" y="188" font-family="Arial, sans-serif" font-size="10.5" fill="#334155">Persamaan: (2a + 10) + 70 = 180&#176;</text>
    </svg>`;
}

function buildAlgebraTilesSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Ubin Aljabar Penjumlahan Bentuk Aljabar">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">UBIN ALJABAR: PENJUMLAHAN SUKU SEJENIS (2x + 3) + (x + 2) = 3x + 5</text>

      <!-- Group 1: 2x + 3 -->
      <rect x="20" y="44" width="185" height="145" rx="8" fill="${theme.softTint}" stroke="${theme.border}" />
      <text x="112" y="64" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">Bentuk A: 2x + 3</text>
      <rect x="36" y="78" width="28" height="82" rx="4" fill="${pCol}" />
      <text x="50" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#ffffff">x</text>
      <rect x="70" y="78" width="28" height="82" rx="4" fill="${pCol}" />
      <text x="84" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#ffffff">x</text>
      <rect x="114" y="86" width="26" height="26" rx="3" fill="${aCol}" />
      <text x="127" y="104" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">1</text>
      <rect x="146" y="86" width="26" height="26" rx="3" fill="${aCol}" />
      <text x="159" y="104" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">1</text>
      <rect x="114" y="118" width="26" height="26" rx="3" fill="${aCol}" />
      <text x="127" y="136" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">1</text>

      <text x="220" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#334155">+</text>

      <!-- Group 2: x + 2 -->
      <rect x="236" y="44" width="128" height="145" rx="8" fill="${theme.softAccentTint}" stroke="${theme.border}" />
      <text x="300" y="64" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${aCol}">Bentuk B: x + 2</text>
      <rect x="252" y="78" width="28" height="82" rx="4" fill="${pCol}" />
      <text x="266" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="#ffffff">x</text>
      <rect x="294" y="86" width="26" height="26" rx="3" fill="${aCol}" />
      <text x="307" y="104" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">1</text>
      <rect x="294" y="118" width="26" height="26" rx="3" fill="${aCol}" />
      <text x="307" y="136" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">1</text>

      <text x="380" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="bold" fill="#334155">=</text>

      <!-- Result: 3x + 5 -->
      <rect x="396" y="44" width="224" height="145" rx="8" fill="#ffffff" stroke="${pCol}" stroke-width="2" />
      <text x="508" y="64" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">Gabungan Sejenis: 3x + 5</text>
      <rect x="412" y="78" width="26" height="82" rx="4" fill="${pCol}" />
      <text x="425" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">x</text>
      <rect x="442" y="78" width="26" height="82" rx="4" fill="${pCol}" />
      <text x="455" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">x</text>
      <rect x="472" y="78" width="26" height="82" rx="4" fill="${pCol}" />
      <text x="485" y="124" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">x</text>
      <rect x="514" y="84" width="24" height="24" rx="3" fill="${aCol}" /><text x="526" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">1</text>
      <rect x="543" y="84" width="24" height="24" rx="3" fill="${aCol}" /><text x="555" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">1</text>
      <rect x="572" y="84" width="24" height="24" rx="3" fill="${aCol}" /><text x="584" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">1</text>
      <rect x="514" y="115" width="24" height="24" rx="3" fill="${aCol}" /><text x="526" y="131" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">1</text>
      <rect x="543" y="115" width="24" height="24" rx="3" fill="${aCol}" /><text x="555" y="131" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">1</text>
    </svg>`;
}

function buildAlgebraDistributiveSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Model Luas Sifat Distributif Aljabar">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">MODEL LUAS SIFAT DISTRIBUTIF:  3(x + 4) = 3x + 12</text>

      <!-- Left: Area rectangle -->
      <text x="52" y="126" text-anchor="middle" font-family="Arial, sans-serif" font-size="14" font-weight="bold" fill="${pCol}">3</text>
      <text x="150" y="60" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">x</text>
      <text x="266" y="60" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${aCol}">+ 4</text>
      <rect x="74" y="70" width="152" height="104" fill="${theme.softTint}" stroke="${pCol}" stroke-width="2" />
      <rect x="226" y="70" width="84" height="104" fill="${theme.softAccentTint}" stroke="${aCol}" stroke-width="2" />
      <text x="150" y="126" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="${pCol}">3x</text>
      <text x="268" y="126" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="${aCol}">+ 12</text>

      <!-- Right: Anatomy Card -->
      <rect x="340" y="54" width="276" height="134" rx="8" fill="#f8fafc" stroke="${theme.border}" stroke-width="1.5" />
      <text x="358" y="78" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${pCol}">ANATOMI UNSUR BENTUK ALJABAR:</text>
      <text x="358" y="102" font-family="Arial, sans-serif" font-size="11" fill="#1e293b">&bull; <tspan font-weight="bold" fill="${pCol}">Koefisien (3)</tspan>: bilangan pengali variabel</text>
      <text x="358" y="124" font-family="Arial, sans-serif" font-size="11" fill="#1e293b">&bull; <tspan font-weight="bold" fill="${pCol}">Variabel (x)</tspan>: huruf pengganti nilai tak tentu</text>
      <text x="358" y="146" font-family="Arial, sans-serif" font-size="11" fill="#1e293b">&bull; <tspan font-weight="bold" fill="${aCol}">Konstanta (12)</tspan>: suku tetap tanpa variabel</text>
      <text x="358" y="170" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">Gabungan: Suku Sejenis disederhanakan</text>
    </svg>`;
}

function buildIntegerThermometerSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const nums = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
  const nx = (n: number) => 222 + (n + 6) * 31;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Termometer Suhu dan Garis Bilangan Bulat">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">FENOMENA KONTEKSTUAL BILANGAN BULAT: SUHU &amp; GARIS BILANGAN</text>

      <!-- Left: Vertical Thermometer -->
      <rect x="20" y="42" width="160" height="156" rx="8" fill="${theme.softTint}" stroke="${theme.border}" />
      <rect x="48" y="54" width="16" height="114" rx="8" fill="#ffffff" stroke="#334155" stroke-width="1.6" />
      <circle cx="56" cy="176" r="12" fill="${aCol}" />
      <rect x="52" y="108" width="8" height="62" fill="${aCol}" />
      <text x="76" y="68" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="${pCol}">+18&#176;C (Makassar)</text>
      <line x1="66" y1="114" x2="74" y2="114" stroke="#334155" stroke-width="1.5" />
      <text x="78" y="118" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="#334155">0&#176;C (Titik Beku)</text>
      <text x="76" y="160" font-family="Arial, sans-serif" font-size="10.5" font-weight="bold" fill="#dc2626">-12&#176;C (Pendingin)</text>

      <!-- Right: Number Line Jump -3 + 7 = +4 -->
      <rect x="196" y="42" width="424" height="156" rx="8" fill="#ffffff" stroke="${theme.border}" />
      <text x="214" y="64" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">Lompatan Operasi Garis Bilangan:  (-3) + 7 = +4</text>
      <line x1="210" y1="138" x2="608" y2="138" stroke="#334155" stroke-width="2.2" />
      ${nums
        .map(
          (n) => `
          <line x1="${nx(n)}" y1="132" x2="${nx(n)}" y2="144" stroke="#334155" stroke-width="1.4" />
          <text x="${nx(n)}" y="160" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" font-weight="${n === -3 || n === 4 ? "bold" : "normal"}" fill="${n < 0 ? "#dc2626" : n === 4 ? pCol : "#1e293b"}">${n}</text>
        `
        )
        .join("")}
      <path d="M ${nx(-3)} 130 Q ${(nx(-3) + nx(4)) / 2} 72 ${nx(4)} 130" fill="none" stroke="${aCol}" stroke-width="2.5" stroke-dasharray="5 3" />
      <circle cx="${nx(-3)}" cy="138" r="5" fill="#dc2626" />
      <circle cx="${nx(4)}" cy="138" r="5.5" fill="${pCol}" />
      <rect x="${(nx(-3) + nx(4)) / 2 - 44}" y="76" width="88" height="22" rx="4" fill="${theme.softAccentTint}" stroke="${aCol}" />
      <text x="${(nx(-3) + nx(4)) / 2}" y="91" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">+7 Langkah Kanan</text>
      <text x="214" y="184" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Selisih suhu Makassar (+18&#176;C) &amp; Pendingin (-12&#176;C) = 18 - (-12) = 30&#176;C</text>
    </svg>`;
}

function buildFractionBarsSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const bars = [
    { label: "1 Utuh (100%)", filled: 1, denom: 1, col: theme.dark, eq: "= 1,00" },
    { label: "1 / 2 Bagian", filled: 1, denom: 2, col: pCol, eq: "= 0,50 (50%)" },
    { label: "3 / 4 Bagian", filled: 3, denom: 4, col: aCol, eq: "= 0,75 (75%)" },
    { label: "2 / 5 Bagian", filled: 2, denom: 5, col: "#0284c7", eq: "= 0,40 (40%)" }
  ];
  const barX = 148;
  const barW = 340;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Model Batang Pecahan Desimal dan Persen">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">EKUIVALENSI BILANGAN RASIONAL: PECAHAN, DESIMAL &amp; PERSEN</text>
      ${bars
        .map((b, rIdx) => {
          const y = 44 + rIdx * 40;
          const segW = barW / b.denom;
          const cells = Array.from({ length: b.denom }, (_, sIdx) => {
            const isFill = sIdx < b.filled;
            return `<rect x="${barX + sIdx * segW}" y="${y}" width="${segW}" height="26" fill="${isFill ? b.col : "#f1f5f9"}" stroke="#ffffff" stroke-width="1.5" />`;
          }).join("");
          return `
            <text x="20" y="${y + 17}" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#1e293b">${b.label}</text>
            ${cells}
            <rect x="${barX}" y="${y}" width="${barW}" height="26" fill="none" stroke="#334155" stroke-width="1.2" />
            <text x="${barX + barW + 12}" y="${y + 17}" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${b.col}">${b.eq}</text>
          `;
        })
        .join("")}
    </svg>`;
}

function buildFactorTreeSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Pohon Faktor KPK dan FPB">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="25" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">POHON FAKTOR PRIMA: MENENTUKAN FPB &amp; KPK (36 DAN 48)</text>
      <!-- Tree 36 -->
      <rect x="18" y="38" width="286" height="162" rx="8" fill="${theme.softTint}" stroke="${theme.border}" />
      <line x1="150" y1="62" x2="100" y2="96" stroke="#334155" stroke-width="1.8" />
      <line x1="150" y1="62" x2="200" y2="96" stroke="#334155" stroke-width="1.8" />
      <line x1="200" y1="96" x2="155" y2="132" stroke="#334155" stroke-width="1.8" />
      <line x1="200" y1="96" x2="245" y2="132" stroke="#334155" stroke-width="1.8" />
      <line x1="245" y1="132" x2="215" y2="164" stroke="#334155" stroke-width="1.8" />
      <line x1="245" y1="132" x2="275" y2="164" stroke="#334155" stroke-width="1.8" />
      <circle cx="150" cy="58" r="14" fill="#ffffff" stroke="#334155" stroke-width="1.8" /><text x="150" y="62" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#0f172a">36</text>
      <circle cx="100" cy="96" r="13" fill="${pCol}" /><text x="100" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff">2</text>
      <circle cx="200" cy="96" r="13" fill="#ffffff" stroke="#334155" stroke-width="1.5" /><text x="200" y="100" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#0f172a">18</text>
      <circle cx="155" cy="132" r="13" fill="${pCol}" /><text x="155" y="136" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff">2</text>
      <circle cx="245" cy="132" r="13" fill="#ffffff" stroke="#334155" stroke-width="1.5" /><text x="245" y="136" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#0f172a">9</text>
      <circle cx="215" cy="164" r="13" fill="${aCol}" /><text x="215" y="168" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff">3</text>
      <circle cx="275" cy="164" r="13" fill="${aCol}" /><text x="275" y="168" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff">3</text>
      <text x="160" y="191" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">36 = 2&#178; &#215; 3&#178;</text>

      <!-- Tree 48 + Comparison Card -->
      <rect x="320" y="38" width="300" height="162" rx="8" fill="${theme.softAccentTint}" stroke="${theme.border}" />
      <text x="470" y="62" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${aCol}">FAKTORISASI PRIMA 48 &amp; HASIL</text>
      <text x="340" y="90" font-family="Arial, sans-serif" font-size="11.5" fill="#1e293b">&bull; 48 = 2 &#215; 24 = 2 &#215; 2 &#215; 12 = 2&#8308; &#215; 3</text>
      <text x="340" y="118" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${pCol}">&bull; FPB(36, 48) = 2&#178; &#215; 3 = 12</text>
      <text x="340" y="144" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="${aCol}">&bull; KPK(36, 48) = 2&#8308; &#215; 3&#178; = 144</text>
      <text x="340" y="176" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Lingkaran berwarna menunjukkan faktor prima.</text>
    </svg>`;
}

function buildFinanceFlowSvg(theme: LkpdVisualThemeConfig): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="215" viewBox="0 0 640 215" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Infografis Alur Saldo dan Diskon Bilangan">
      <rect x="4" y="4" width="632" height="207" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">APLIKASI BILANGAN RASIONAL: ANGGARAN KEGIATAN &amp; POTONGAN DISKON</text>

      <rect x="24" y="54" width="170" height="118" rx="8" fill="${theme.softTint}" stroke="${pCol}" stroke-width="1.8" />
      <text x="109" y="78" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${pCol}">DANA KAS MASUK</text>
      <text x="109" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" font-weight="bold" fill="#0f172a">+Rp450.000</text>
      <text x="109" y="144" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Iuran 30 siswa @ Rp15.000</text>

      <text x="210" y="118" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="${aCol}">&minus;</text>

      <rect x="226" y="54" width="184" height="118" rx="8" fill="${theme.softAccentTint}" stroke="${aCol}" stroke-width="1.8" />
      <text x="318" y="78" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">BELANJA (-15% DISKON)</text>
      <text x="318" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" font-weight="bold" fill="#0f172a">Rp300.000 &#8594; Rp255.000</text>
      <text x="318" y="144" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Hemat potongan: Rp45.000</text>

      <text x="426" y="118" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="bold" fill="#334155">=</text>

      <rect x="442" y="54" width="174" height="118" rx="8" fill="${pCol}" />
      <text x="529" y="78" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">SALDO AKHIR KAS</text>
      <text x="529" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="bold" fill="#fde68a">Rp195.000</text>
      <text x="529" y="144" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#e2e8f0">43,3% dana cadangan</text>
    </svg>`;
}

function buildScienceProcessSvg(theme: LkpdVisualThemeConfig, topik: string): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const stages = [
    { no: "1", title: "Observasi", sub: "Amati gejala" },
    { no: "2", title: "Hipotesis", sub: "Dugaan awal" },
    { no: "3", title: "Eksperimen", sub: "Ukur variabel" },
    { no: "4", title: "Analisis", sub: "Olahan data" },
    { no: "5", title: "Presentasi", sub: "Public Speaking" }
  ];
  return `
    <svg width="620" height="205" viewBox="0 0 640 205" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram Alur Investigasi Ilmiah">
      <rect x="4" y="4" width="632" height="197" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">ALUR INVESTIGASI ILMIAH: ${escapeHtml(topik.slice(0, 48).toUpperCase())}</text>
      ${stages
        .map((st, idx) => {
          const sx = 20 + idx * 122;
          const col = idx % 2 === 0 ? pCol : aCol;
          return `
            <rect x="${sx}" y="58" width="108" height="96" rx="8" fill="${idx % 2 === 0 ? theme.softTint : theme.softAccentTint}" stroke="${col}" stroke-width="1.6" />
            <circle cx="${sx + 54}" cy="80" r="13" fill="${col}" />
            <text x="${sx + 54}" y="84" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="#ffffff">${st.no}</text>
            <text x="${sx + 54}" y="114" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#0f172a">${st.title}</text>
            <text x="${sx + 54}" y="134" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" fill="#475569">${st.sub}</text>
            ${idx < stages.length - 1 ? `<polygon points="${sx + 111},100 ${sx + 120},106 ${sx + 111},112" fill="${pCol}" />` : ""}
          `;
        })
        .join("")}
      <text x="20" y="182" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Catat seluruh variabel bebas, variabel terikat, dan hasil pengukuran pada tabel investigasi.</text>
    </svg>`;
}

function buildFlowchartSvg(theme: LkpdVisualThemeConfig, topik: string): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  return `
    <svg width="620" height="205" viewBox="0 0 640 205" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Diagram Alir Logika Algoritma">
      <rect x="4" y="4" width="632" height="197" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">FLOWCHART LOGIKA ALGORITMA: ${escapeHtml(topik.slice(0, 44).toUpperCase())}</text>
      <rect x="24" y="76" width="90" height="44" rx="22" fill="${pCol}" /><text x="69" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="11.5" font-weight="bold" fill="#ffffff">Mulai</text>
      <line x1="114" y1="98" x2="144" y2="98" stroke="#334155" stroke-width="2" />
      <polygon points="154,76 254,76 240,120 140,120" fill="${theme.softTint}" stroke="${pCol}" stroke-width="1.8" />
      <text x="197" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#0f172a">Input Data</text>
      <line x1="248" y1="98" x2="278" y2="98" stroke="#334155" stroke-width="2" />
      <polygon points="334,58 394,98 334,138 274,98" fill="${theme.softAccentTint}" stroke="${aCol}" stroke-width="2" />
      <text x="334" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="${aCol}">Cek Syarat?</text>
      <line x1="394" y1="98" x2="430" y2="98" stroke="#334155" stroke-width="2" />
      <rect x="430" y="76" width="100" height="44" rx="5" fill="${theme.softTint}" stroke="${pCol}" stroke-width="1.8" />
      <text x="480" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#0f172a">Proses Solusi</text>
      <line x1="530" y1="98" x2="554" y2="98" stroke="#334155" stroke-width="2" />
      <rect x="554" y="76" width="66" height="44" rx="22" fill="${theme.dark}" /><text x="587" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="bold" fill="#ffffff">Selesai</text>
      <text x="20" y="176" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Lacak alur dekomposisi masalah dari input hingga output sebelum mempresentasikan solusi.</text>
    </svg>`;
}

function buildConceptMapSvg(theme: LkpdVisualThemeConfig, topik: string): string {
  const pCol = theme.primary;
  const aCol = theme.accent;
  const boxes = [
    { title: "1. Fenomena", desc: "Amati fakta nyata" },
    { title: "2. Gagasan Pokok", desc: "Identifikasi konsep" },
    { title: "3. Analisis Bukti", desc: "Data & penalaran" },
    { title: "4. Public Speaking", desc: "Klaim + Hikmah" }
  ];
  return `
    <svg width="620" height="205" viewBox="0 0 640 205" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Peta Konsep Analisis dan Komunikasi">
      <rect x="4" y="4" width="632" height="197" rx="10" fill="#ffffff" stroke="${theme.border}" stroke-width="1.5" />
      <text x="20" y="26" font-family="Arial, sans-serif" font-size="13" font-weight="bold" fill="${pCol}">PETA KONSEP PENALARAN: ${escapeHtml(topik.slice(0, 50).toUpperCase())}</text>
      ${boxes
        .map((bx, i) => {
          const x = 22 + i * 154;
          const col = i % 2 === 0 ? pCol : aCol;
          return `
            <rect x="${x}" y="58" width="136" height="90" rx="8" fill="${i % 2 === 0 ? theme.softTint : theme.softAccentTint}" stroke="${col}" stroke-width="1.8" />
            <text x="${x + 68}" y="94" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="bold" fill="${col}">${bx.title}</text>
            <text x="${x + 68}" y="118" text-anchor="middle" font-family="Arial, sans-serif" font-size="10.5" fill="#334155">${bx.desc}</text>
            ${i < 3 ? `<line x1="${x + 136}" y1="103" x2="${x + 154}" y2="103" stroke="${pCol}" stroke-width="2.2" />` : ""}
          `;
        })
        .join("")}
      <text x="20" y="180" font-family="Arial, sans-serif" font-size="10.5" fill="#475569">Hubungkan setiap ide utama dengan bukti pendukung sebelum tampil presentasi lisan.</text>
    </svg>`;
}

export function buildLkpdTopicContentPack(
  topik: string,
  mapel: string,
  subFokus: string,
  p: number,
  theme: LkpdVisualThemeConfig
): LkpdTopicContentPack {
  const text = `${topik} ${mapel}`.toLowerCase();

  if (/plsv|ptlsv|persamaan\s+linear|pertidaksamaan/i.test(text)) {
    if (p % 2 === 1) {
      return {
        figureTitle: `Gambar ${p}.1 — Model Neraca Kesetimbangan PLSV (2x + 3 = 11)`,
        figureCaption: "Amati prinsip kesetimbangan kedua lengan neraca sebelum mengoperasikan kedua ruas persamaan.",
        svgHtml: buildPlsvBalanceSvg(theme),
        stimulusStory: `Sebuah laboratorium IPA Sekolah Islam Athirah menimbang dua kotak identik bermassa x kg bersama tiga anak timbangan 1 kg pada piringan kiri neraca. Piringan kanan menahan beban 11 kg sehingga lengan neraca sejajar sempurna.`,
        memahamiQuestions: [
          "Berdasarkan Gambar neraca di atas, mengapa mengurangi beban 3 kg di kiri mewajibkan pengurangan 3 kg pula di kanan?",
          `Tuliskan model Persamaan Linear Satu Variabel (PLSV) dan tentukan nilai x yang memenuhi sesuai konteks (${subFokus})!`
        ],
        aplikasiPrompt: "Selesaikan ketiga masalah PLSV kontekstual di bawah ini menggunakan langkah ekuivalen (menambah/mengurang/membagi kedua ruas) pada tabel kerja kelompok:",
        aplikasiTableHeaders: ["Situasi Kontekstual", "Model Matematika (PLSV)", "Langkah Ekuivalen & Nilai Variabel"],
        aplikasiStarterRows: [
          ["Contoh: 2x + 3 = 11", "2x + 3 - 3 = 11 - 3 => 2x = 8", "x = 4 kg (terverifikasi: 2(4)+3 = 11)"],
          ["3 buku + Rp6.000 = Rp42.000", "...........................................................", "..........................................................."],
          ["Keliling persegi panjang p = (x+5), l = 6 adalah 34 cm", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Tentukan penyelesaian persamaan 5(x - 2) = 3x + 8 beserta pembuktian substitusi balik ke ruas kiri dan kanan!",
          "Keliling sebuah taman berbentuk segitiga sama sisi adalah 45 m. Jika panjang sisinya (2a + 3) m, hitung nilai a dan panjang sisi sebenarnya!"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 — Garis Bilangan Himpunan Penyelesaian PtLSV`,
      figureCaption: "Perhatikan perbedaan penggunaan bulatan kosong (>) dan bulatan penuh (<=) pada garis bilangan real.",
      svgHtml: buildPtlsvNumberLineSvg(theme),
      stimulusStory: `Panitia lomba sekolah menetapkan syarat tinggi minimal tim Paskibra adalah lebih dari 155 cm (t > 155), sedangkan batas maksimal berat tas kabin pesawat adalah tidak lebih dari 7 kg (b <= 7).`,
      memahamiQuestions: [
        "Berdasarkan Gambar garis bilangan di atas, apa perbedaan makna bulatan kosong di angka 2 dengan bulatan penuh di angka 5?",
        "Mengapa tanda pertidaksamaan wajib dibalik arahnya apabila kedua ruas dikalikan atau dibagi dengan bilangan negatif?"
      ],
      aplikasiPrompt: "Ubah masalah pertidaksamaan berikut ke dalam model PtLSV, tentukan penyelesaiannya, lalu gambarkan himpunan penyelesaiannya:",
      aplikasiTableHeaders: ["Kasus Pertidaksamaan", "Model PtLSV & Operasi", "Himpunan Penyelesaian (x bulat)"],
      aplikasiStarterRows: [
        ["Contoh: 2x - 1 > 3", "2x > 4 => x > 2", "{3, 4, 5, 6, ...}"],
        ["3x + 4 <= 19", "...........................................................", "..........................................................."],
        ["-2x + 5 < 11 (ingat aturan bagi negatif!)", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        "Selesaikan pertidaksamaan 4x - 7 <= 2x + 9 untuk x bilangan bulat positif, lalu sajikan dalam notasi himpunan!",
        "Untuk lulus seleksi Public Speaking, nilai rata-rata dari 3 kali tampil minimal 80. Jika nilai dua kali pertama adalah 76 dan 81, berapa nilai minimum pada penampilan ketiga?"
      ]
    };
  }

  if (/perbandingan|rasio|skala|senilai|berbalik/i.test(text)) {
    if (p % 2 === 1) {
      return {
        figureTitle: `Gambar ${p}.1 — Grafik Garis Lurus Perbandingan Senilai (Jarak vs BBM)`,
        figureCaption: "Semakin bertambah liter BBM, jarak tempuh meningkat dengan rasio tetap k = y/x.",
        svgHtml: buildLinearRatioSvg(theme),
        stimulusStory: `Bus sekolah melakukan perjalanan edukasi antar-kota. Pencatatan konsumsi bahan bakar menunjukkan 2 liter BBM cukup untuk menempuh 30 km, dan 4 liter cukup untuk 60 km pada kecepatan stabil.`,
        memahamiQuestions: [
          "Amati grafik perbandingan senilai di atas: mengapa grafik selalu melewati titik asal (0, 0) dan membentuk garis lurus?",
          "Jika bus harus menempuh jarak 135 km menuju lokasi kunjungan belajar, prediksikan berapa liter BBM minimal yang dibutuhkan!"
        ],
        aplikasiPrompt: "Lengkapi tabel investigasi rasio senilai dan skala peta bersama kelompokmu:",
        aplikasiTableHeaders: ["Kasus Perbandingan Senilai", "Nilai Konstanta k = y/x", "Hasil Perhitungan & Satuan"],
        aplikasiStarterRows: [
          ["Contoh: 2 L = 30 km, cari jarak untuk 5 L", "k = 30 / 2 = 15 km/L", "5 x 15 = 75 km"],
          ["Harga 6 paket buku tulis Rp108.000, cari harga 15 paket", "...........................................................", "..........................................................."],
          ["Skala peta 1 : 250.000, jarak di peta 6 cm -> jarak asli (km)", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Sebuah denah aula sekolah digambar dengan skala 1 : 200. Jika panjang dan lebar aula pada denah berturut-turut 12 cm dan 8 cm, hitung luas sebenarnya aula tersebut dalam m²!",
          "Untuk membuat 15 porsi kue dibutuhkan 600 gram tepung. Jika panitia bazar ingin membuat 40 porsi, berapa kg tepung yang perlu disiapkan?"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 — Kurva Hiperbola Perbandingan Berbalik Nilai (Pekerja vs Hari)`,
      figureCaption: "Saat jumlah pekerja bertambah, waktu penyelesaian menurun sedemikian rupa sehingga hasil kali x * y tetap.",
      svgHtml: buildInverseRatioSvg(theme),
      stimulusStory: `Proyek renovasi taman literasi sekolah dapat diselesaikan oleh 4 pekerja dalam 6 hari. Kepala sekolah ingin pekerjaan rampung dalam 3 hari sebelum acara kunjungan tamu.`,
      memahamiQuestions: [
        "Bandingkan bentuk kurva pada Gambar dengan grafik senilai: mengapa hasil kali (jumlah pekerja x hari) selalu konstan?",
        "Jika 4 pekerja selesai dalam 6 hari, berapa tambahan pekerja yang diperlukan agar taman selesai dalam 3 hari?"
      ],
      aplikasiPrompt: "Selesaikan permasalahan perbandingan berbalik nilai pada tabel penyelidikan berikut:",
      aplikasiTableHeaders: ["Konteks Masalah Berbalik Nilai", "Persamaan Hasil Kali x1*y1 = x2*y2", "Simpulan Solusi"],
      aplikasiStarterRows: [
        ["Contoh: 4 pekerja = 6 hari -> target 3 hari", "4 x 6 = n x 3 => 24 = 3n", "Butuh 8 pekerja (+4 orang)"],
        ["Kecepatan 60 km/jam tiba 4 jam -> kecepatan 80 km/jam", "...........................................................", "..........................................................."],
        ["Persediaan pakan 24 ekor cukup 15 hari -> dijual 6 ekor", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        "Sebuah tim IT sekolah merencanakan pembuatan modul digital selesai dalam 18 hari oleh 6 anggota. Setelah bekerja 6 hari, 2 anggota harus ikut lomba. Berapa hari sisa waktu pekerjaan itu akan selesai?",
        "Jelaskan ciri konkret situasi sehari-hari yang termasuk perbandingan senilai versus perbandingan berbalik nilai beserta masing-masing 1 contoh nyatanya!"
      ]
    };
  }

  if (/penyajian\s+data|statistika|diagram|peluang|frekuensi|\bdata\b/i.test(text)) {
    if (p % 2 === 1) {
      return {
        figureTitle: `Gambar ${p}.1 — Diagram Batang Minat Ekstrakurikuler Kelas VII (N = 96)`,
        figureCaption: "Data kategorik hasil angket siswa Kelas VII untuk perencanaan program ekstrakurikuler.",
        svgHtml: buildBarChartSvg(theme),
        stimulusStory: `OSIS mendata minat ekstrakurikuler dari 96 siswa Kelas VII guna menentukan jumlah pembina dan alokasi ruang latihan setiap pekan.`,
        memahamiQuestions: [
          "Berdasarkan diagram batang di atas, ekstrakurikuler apa yang paling banyak diminati dan berapa selisihnya dengan peminat paling sedikit?",
          "Mengapa diagram batang memerlukan jarak antar-batang dan skala sumbu vertikal yang konsisten mulai dari angka nol?"
        ],
        aplikasiPrompt: "Olah data diagram batang OSIS di atas ke dalam tabel distribusi frekuensi & persentase bersama kelompokmu:",
        aplikasiTableHeaders: ["Nama Ekstrakurikuler", "Frekuensi (f)", "Persentase (% = f/96 x 100%)"],
        aplikasiStarterRows: [
          ["Contoh: Public Speaking", "27 siswa", "(27 / 96) x 100% = 28,1%"],
          ["Futsal", "...........................................................", "..........................................................."],
          ["Pramuka & Robotik (gabungan)", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Tentukan kapan penyajian data lebih tepat memakai diagram batang, diagram garis, atau diagram lingkaran beserta alasan ilmiahnya!",
          "Jika sekolah membuka kuota baru untuk ekstrakurikuler berpeminat di atas rata-rata kelas, tentukan rata-rata frekuensi peminat di atas lalu sebutkan ekskul mana yang lolos syarat!"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 — Diagram Lingkaran Alokasi Waktu Belajar Mingguan (360°)`,
      figureCaption: "Besar sudut pusat setiap juring sebanding dengan persentase masing-masing aktivitas belajar.",
      svgHtml: buildPieChartSvg(theme),
      stimulusStory: `Seorang siswa teladan merancang jadwal belajar mandiri 20 jam per pekan di luar jam sekolah, terbagi untuk Matematika, IPA, Bahasa, Public Speaking, serta Seni & Olahraga.`,
      memahamiQuestions: [
        "Bagaimana cara membuktikan bahwa sudut pusat juring Public Speaking sebesar 54° setara dengan 15% dari total lingkaran 360°?",
        "Jika total waktu belajar mandiri adalah 20 jam per minggu, hitung berapa jam yang dialokasikan khusus untuk Matematika dan Sains!"
      ],
      aplikasiPrompt: "Lakukan konversi data survei hobi siswa berikut ke derajat sudut pusat diagram lingkaran pada tabel kerja:",
      aplikasiTableHeaders: ["Kategori Data", "Jumlah Responden (dari 40)", "Sudut Pusat Diagram Lingkaran"],
      aplikasiStarterRows: [
        ["Contoh: Membaca", "12 siswa (30%)", "(12 / 40) x 360° = 108°"],
        ["Olahraga", "16 siswa", "..........................................................."],
        ["Desain & Coding", "8 siswa", "..........................................................."]
      ],
      latihanMandiri: [
        "Dari 120 data nilai ulangan harian, 25% mendapat nilai sangat baik (A), 90° pada diagram lingkaran mendapat nilai baik (B), dan sisanya cukup (C). Hitung banyak siswa pada masing-masing kategori!",
        "Jelaskan potensi bias atau kesalahan baca yang sering muncul pada infografis data di media sosial apabila sumbu atau total persentasenya tidak diperiksa!"
      ]
    };
  }

  if (/garis|sudut|geometri|segitiga|segiempat|lingkaran|pythagoras/i.test(text)) {
    if (p % 2 === 1) {
      return {
        figureTitle: `Gambar ${p}.1 — Dua Garis Sejajar k // l Dipotong Garis Transversal t`,
        figureCaption: "Gunakan hubungan sehadap, bertolak belakang, dan berpelurus untuk menemukan besar sudut x, y, dan z.",
        svgHtml: buildParallelTransversalSvg(theme),
        stimulusStory: `Seorang arsitek mendesain rangka tangga sekolah dengan dua palang horizontal sejajar (k // l) yang ditopang satu batang penguat miring (transversal t) dengan sudut kemiringan utama A1 = 125°.`,
        memahamiQuestions: [
          "Berdasarkan Gambar di atas, sebutkan sudut mana saja di titik potong B yang memiliki besar sudut tepat 125° dan jelaskan nama sifat hubungannya!",
          "Jika A1 dan A2 membentuk garis lurus k, hitung besar sudut x°, y°, dan z°!"
        ],
        aplikasiPrompt: "Identifikasi pasangan sudut dan hitung nilai variabelnya pada tabel investigasi geometri berikut:",
        aplikasiTableHeaders: ["Pasangan Sudut pada Gambar", "Jenis Hubungan Sudut", "Besar Sudut & Alasan Matematis"],
        aplikasiStarterRows: [
          ["Contoh: ∠A1 dan ∠B1", "Sudut Sehadap (sama besar)", "∠B1 = 125° karena k // l"],
          ["∠A1 dan ∠A2 (x°)", "...........................................................", "..........................................................."],
          ["∠A4 (y°) dan ∠B2 (z°)", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Dua garis sejajar dipotong transversal membentuk dua sudut dalam sepihak sebesar (3x + 15)° dan (2x + 25)°. Hitung nilai x dan besar masing-masing sudut!",
          "Mengapa tukang bangunan selalu memeriksa kesamaan sudut sehadap saat memasang anak tangga dan kusen jendela?"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 — Hubungan Sudut Berpenyiku (90°) dan Berpelurus (180°)`,
      figureCaption: "Bentuk persamaan dari jumlah sudut siku-siku (90°) atau sudut lurus (180°) untuk mencari variabel.",
      svgHtml: buildComplementarySupplementarySvg(theme),
      stimulusStory: `Dalam seni kaligrafi dan arsitektur masjid Sekolah Islam Athirah, pembagian sudut penyiku 90° dan sudut pelurus 180° menjadi dasar simetri ornamen.`,
      memahamiQuestions: [
        "Berdasarkan Gambar 1 (Berpenyiku), bagaimana langkah menentukan nilai x dari 3x° + 2x° = 90° dan besar sudut masing-masing?",
        "Pada Gambar 2 (Berpelurus), tentukan nilai a apabila sudut pelurus dari 70° dinyatakan sebagai (2a + 10)°!"
      ],
      aplikasiPrompt: "Pecahkan soal gabungan sudut berpenyiku dan berpelurus bersama kelompokmu pada tabel analisis:",
      aplikasiTableHeaders: ["Jenis Masalah Sudut", "Persamaan yang Dibentuk", "Nilai Variabel & Besar Sudut"],
      aplikasiStarterRows: [
        ["Contoh: Penyiku (3x)° & (2x)°", "3x + 2x = 90 => 5x = 90", "x = 18; Sudut = 54° & 36°"],
        ["Pelurus (2a + 10)° & 70°", "...........................................................", "..........................................................."],
        ["Perbandingan sudut & penyikunya 2 : 3", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        "Besar pelurus suatu sudut sama dengan 4 kali besar penyikunya. Tentukan besar sudut tersebut!",
        "Hitung besar sudut terkecil yang dibentuk oleh jarum panjang dan jarum pendek jam dinding pada pukul 03.20!"
      ]
    };
  }

  if (/aljabar|bentuk\s+aljabar|variabel|koefisien/i.test(text)) {
    if (p % 2 === 1) {
      return {
        figureTitle: `Gambar ${p}.1 — Ubin Aljabar (Algebra Tiles): (2x + 3) + (x + 2) = 3x + 5`,
        figureCaption: "Ubin persegi panjang mewakili variabel x dan persegi kecil mewakili konstanta satuan 1.",
        svgHtml: buildAlgebraTilesSvg(theme),
        stimulusStory: `Sebuah koperasi siswa mengemas alat tulis dalam kotak berisi x buah pensil ditambah pensil eceran. Kelompok pertama membawa 2 kotak dan 3 pensil (2x + 3), sedangkan kelompok kedua membawa 1 kotak dan 2 pensil (x + 2).`,
        memahamiQuestions: [
          "Berdasarkan ilustrasi Ubin Aljabar di atas, mengapa ubin x hanya dapat digabungkan dengan ubin x, dan tidak boleh dijumlahkan menjadi 8x?",
          "Sebutkan suku-suku sejenis dan suku tidak sejenis dari bentuk aljabar 5x + 3y - 2x + 7 - y!"
        ],
        aplikasiPrompt: "Sederhanakan operasi penjumlahan dan pengurangan bentuk aljabar pada tabel investigasi kelompok:",
        aplikasiTableHeaders: ["Operasi Bentuk Aljabar", "Kelompokkan Suku Sejenis", "Bentuk Paling Sederhana"],
        aplikasiStarterRows: [
          ["Contoh: (2x + 3) + (x + 2)", "(2x + x) + (3 + 2)", "3x + 5"],
          ["(6a - 4b + 5) + (2a + 7b - 3)", "...........................................................", "..........................................................."],
          ["Kurangkan (3p - 5q) dari (8p + 2q)", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Sederhanakan bentuk aljabar 4(2x - 3y) - 3(x - 5y) dan hitung nilainya jika x = 4 dan y = -1!",
          "Sebuah taman berbentuk persegi panjang memiliki panjang (3x + 4) m dan lebar (x + 2) m. Nyatakan keliling taman dalam bentuk aljabar paling sederhana!"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 — Model Luas Distributif & Anatomi Unsur Aljabar 3(x + 4)`,
      figureCaption: "Sifat distributif mengalikan faktor luar terhadap setiap suku di dalam tanda kurung.",
      svgHtml: buildAlgebraDistributiveSvg(theme),
      stimulusStory: `Panitia lomba menyiapkan 3 paket bingkisan identik. Setiap paket berisi 1 voucher belajar bernilai x ribu rupiah dan uang transportasi 4 lembar pecahan sepuluh ribuan (4).`,
      memahamiQuestions: [
        "Pada Gambar model luas di atas, mengapa 3(x + 4) menghasilkan 3x + 12 dan bukan 3x + 4?",
        "Identifikasi koefisien, variabel, konstanta, dan banyak suku dari bentuk aljabar 7m² - 4mn + 9!"
      ],
      aplikasiPrompt: "Kembangkan dan faktorkan bentuk aljabar berikut memakai model luas / sifat distributif:",
      aplikasiTableHeaders: ["Bentuk Perkalian / Pemfaktoran", "Penjabaran Distributif", "Hasil Akhir"],
      aplikasiStarterRows: [
        ["Contoh: 3(x + 4)", "(3 . x) + (3 . 4)", "3x + 12"],
        ["-2(4y - 7)", "...........................................................", "..........................................................."],
        ["(x + 5)(x + 2)", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        "Faktorkan bentuk aljabar 12x + 18 menjadi bentuk perkalian a(bx + c) dengan faktor persekutuan terbesar!",
        "Buktikan menggunakan permisalan bilangan apakah (a + b)² selalu sama dengan a² + b²!"
      ]
    };
  }

  if (/bilangan|bulat|pecahan|desimal|pangkat|aritmetika/i.test(text)) {
    const variant = ((p - 1) % 4) + 1;
    if (variant === 1) {
      return {
        figureTitle: `Gambar ${p}.1 — Termometer Suhu & Operasi Garis Bilangan Bulat`,
        figureCaption: "Penjumlahan bilangan positif melompat ke kanan, sedangkan bilangan negatif melompat ke kiri.",
        svgHtml: buildIntegerThermometerSvg(theme),
        stimulusStory: `Ruang penyimpanan vaksin di klinik bersuhu awal -3°C. Saat dilakukan pemeriksaan teknisi, suhu ruangan dinaikkan sebesar 7°C agar mencapai suhu inspeksi aman.`,
        memahamiQuestions: [
          "Berdasarkan Gambar termometer dan garis bilangan di atas, mengapa selisih suhu +18°C dengan -12°C adalah 30°C (bukan 6°C)?",
          "Jelaskan arah langkah operasi pada garis bilangan untuk (-3) + 7 dan bandingkan dengan 2 - (-4)!"
        ],
        aplikasiPrompt: "Pecahkan kasus operasi hitung campuran bilangan bulat berikut pada lembar kerja kelompok:",
        aplikasiTableHeaders: ["Masalah Kontekstual Bilangan Bulat", "Kalimat Matematika", "Hasil & Makna Kontekstual"],
        aplikasiStarterRows: [
          ["Contoh: Suhu -3°C naik 7°C", "(-3) + 7", "+4°C (4 derajat di atas nol)"],
          ["Kapal selam kedalaman -45 m naik 18 m", "...........................................................", "..........................................................."],
          ["Skor kuis: Benar(+4), Salah(-2), Kosong(0). 18 B, 5 S, 2 K", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Hitung hasil operasi campuran: (-24) : 6 + (-5) x (-3) - 12, dengan memperhatikan urutan prioritas operasi!",
          "Pada pukul 06.00 suhu puncak gunung tercatat -4°C. Setiap 2 jam suhu naik 3°C hingga pukul 12.00, lalu turun 2°C per jam sampai malam. Berapa suhu pada pukul 15.00?"
        ]
      };
    }
    if (variant === 2) {
      return {
        figureTitle: `Gambar ${p}.1 — Model Batang Ekuivalensi Pecahan, Desimal & Persen`,
        figureCaption: "Bandingkan panjang arsiran batang pecahan untuk membandingkan nilai dan mengonversi ke desimal serta persen.",
        svgHtml: buildFractionBarsSvg(theme),
        stimulusStory: `Empat kelompok siswa menyumbangkan bagian hasil kebun sekolah: kelompok A membawa 1/2 kg, kelompok B 0,75 kg, kelompok C 40% kg, dan kelompok D 5/8 kg.`,
        memahamiQuestions: [
          "Berdasarkan Gambar model batang di atas, bagaimana cara cepat mengubah pecahan berpenyebut 4 atau 5 menjadi bentuk desimal dan persen?",
          "Urutkan nilai sumbangan keempat kelompok siswa di atas dari yang terkecil hingga yang terbesar!"
        ],
        aplikasiPrompt: "Lengkapi konversi antar-representasi bilangan rasional & operasi pecahannya di bawah ini:",
        aplikasiTableHeaders: ["Bentuk Pecahan Biasa / Campuran", "Bentuk Desimal", "Persen (%) & Urutan Nilai"],
        aplikasiStarterRows: [
          ["Contoh: 3 / 4", "0,75", "75% (kedua terbesar vs 1)"],
          ["5 / 8", "...........................................................", "..........................................................."],
          ["2 2/5 + 1,35", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Pak Ahmad memanen 3,6 ton beras. Sebanyak 3/8 bagian dijual ke koperasi, 25% dibagikan kepada warga sekitar, dan sisanya disimpan. Berapa kg beras yang disimpan?",
          "Hitung hasil dari (2 1/3 - 1/2) : 11/12 dalam bentuk pecahan paling sederhana!"
        ]
      };
    }
    if (variant === 3) {
      return {
        figureTitle: `Gambar ${p}.1 — Pohon Faktor Prima: Menentukan FPB & KPK (36 dan 48)`,
        figureCaption: "FPB mengambil faktor prima sekutu pangkat terkecil; KPK mengambil semua faktor prima pangkat terbesar.",
        svgHtml: buildFactorTreeSvg(theme),
        stimulusStory: `Komunitas literasi sekolah menyiapkan 36 buku fiksi dan 48 buku sains yang akan dikemas menjadi sejumlah parsel sama banyak tanpa sisa bagi siswa berprestasi.`,
        memahamiQuestions: [
          "Berdasarkan Pohon Faktor di atas, mengapa FPB(36, 48) = 12 memakai 2² x 3 sedangkan KPK = 144 memakai 2⁴ x 3²?",
          "Berapa paket maksimal yang dapat dibuat dan berapa isi buku fiksi dan sains di setiap paketnya?"
        ],
        aplikasiPrompt: "Selesaikan soal cerita FPB dan KPK secara terstruktur bersama kelompokmu:",
        aplikasiTableHeaders: ["Kasus Kontekstual", "Pilih FPB atau KPK & Faktorisasi Prima", "Jawaban Akhir + Pembuktian"],
        aplikasiStarterRows: [
          ["Contoh: 36 fiksi & 48 sains dibagi rata", "FPB -> 2² x 3 = 12 paket", "Tiap paket: 3 fiksi + 4 sains"],
          ["Lampu A nyala tiap 12 detik, B tiap 15 detik, C tiap 20 detik", "...........................................................", "..........................................................."],
          ["60 roti, 72 susu, 84 buah dikemas rata maksimal", "...........................................................", "..........................................................."]
        ],
        latihanMandiri: [
          "Dua bus antar-sekolah berangkat bersama pukul 06.30. Bus pertama tiba kembali tiap 45 menit dan bus kedua tiap 60 menit. Pukul berapa kedua bus berangkat bersama lagi untuk kedua kalinya?",
          "Mengapa angka 1 tidak dimasukkan sebagai bilangan prima dalam pohon faktor?"
        ]
      };
    }
    return {
      figureTitle: `Gambar ${p}.1 — Infografis Pengelolaan Kas & Diskon Bilangan Rasional`,
      figureCaption: "Gunakan aturan persentase potongan harga (diskon) dan operasi campuran bilangan secara akurat.",
      svgHtml: buildFinanceFlowSvg(theme),
      stimulusStory: `Bendahara kelas mencatat uang kas Rp450.000 digunakan untuk membeli perlengkapan pameran Public Speaking seharga Rp300.000 dengan diskon promo toko sebesar 15%.`,
      memahamiQuestions: [
        "Berdasarkan infografis di atas, bagaimana cara membuktikan bahwa harga setelah diskon 15% dari Rp300.000 sama dengan 0,85 x Rp300.000 = Rp255.000?",
        "Hitung persentase sisa saldo kas Rp195.000 terhadap total uang kas mula-mula!"
      ],
      aplikasiPrompt: "Lakukan simulasi audit anggaran belanja & diskon bertingkat bersama kelompokmu:",
      aplikasiTableHeaders: ["Skenario Transaksi Keuangan", "Langkah Perhitungan Rasional", "Nilai Bersih / Persentase"],
      aplikasiStarterRows: [
        ["Contoh: Rp300.000 diskon 15%", "300.000 x (1 - 0,15) = 255.000", "Bayar Rp255.000 (hemat Rp45.000)"],
        ["Buku Rp120.000 diskon 20% + pajak 10%", "...........................................................", "..........................................................."],
        ["Tabungan Rp800.000 bunga/bagi hasil 6% setahun", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        "Sebuah toko memberi diskon 20% lalu tambahan diskon 10% dari harga setelah diskon pertama pada barang seharga Rp250.000. Apakah total potongannya sama dengan 30%? Buktikan dengan perhitungan!",
        "Tuliskan 1 masalah finansial harian di lingkungan sekolah/keluarga yang dapat diselesaikan dengan operasi pecahan atau persen!"
      ]
    };
  }

  if (/ipa|sains|biologi|fisika|kimia|zat|energi|ekosistem|sel|kalor/i.test(text)) {
    return {
      figureTitle: `Gambar ${p}.1 — Alur Metode Ilmiah & Investigasi Eksperimen`,
      figureCaption: "Terapkan langkah observasi, hipotesis, eksperimen terukur, analisis bukti, hingga paparan lisan.",
      svgHtml: buildScienceProcessSvg(theme, topik),
      stimulusStory: `Pengamatan fenomena ${topik} (${subFokus}) menuntut keteraturan pencatatan variabel bebas, variabel terikat, dan bukti pengamatan objektif.`,
      memahamiQuestions: [
        `Berdasarkan diagram Metode Ilmiah di atas, tentukan rumusan masalah dan dugaan awal (hipotesis) untuk topik ${topik}!`,
        "Sebutkan variabel bebas, variabel terikat, serta alat ukur/pengamatan yang dibutuhkan kelompokmu!"
      ],
      aplikasiPrompt: `Lengkapi lembar data hasil pengamatan dan analisis prinsip sains untuk topik ${topik}:`,
      aplikasiTableHeaders: ["Aspek / Variabel Diamati", "Data Pengamatan / Pengukuran", "Penjelasan Konsep Ilmiah"],
      aplikasiStarterRows: [
        ["Contoh: Kondisi Kontrol", "Baseline terukur pada keadaan awal", "Pembanding objektif sebelum perlakuan"],
        ["Perlakuan Uji 1", "...........................................................", "..........................................................."],
        ["Perlakuan Uji 2", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        `Jelaskan mekanisme atau konsep inti ${subFokus} pada materi ${topik} disertai contoh aplikasinya!`,
        "Mengapa kesimpulan ilmiah wajib didasarkan pada data bukti pengamatan dan tidak boleh mengandalkan asumsi semata?"
      ]
    };
  }

  if (/informatika|algoritma|komputer|coding|pemrograman|flowchart|jaringan/i.test(text)) {
    return {
      figureTitle: `Gambar ${p}.1 — Flowchart Standar Dekomposisi Algoritma`,
      figureCaption: "Simbol terminator (Mulai/Selesai), jajargenjang (Input), belah ketupat (Keputusan), dan persegi panjang (Proses).",
      svgHtml: buildFlowchartSvg(theme, topik),
      stimulusStory: `Dalam memecahkan persoalan komputasional pada topik ${topik} (${subFokus}), langkah kerja harus dipecah secara terurut dan bebas ambiguitas.`,
      memahamiQuestions: [
        `Berdasarkan Flowchart di atas, identifikasi data input, syarat percabangan logika, dan output yang diharapkan pada studi kasus ${topik}!`,
        "Mengapa simbol belah ketupat selalu membutuhkan minimal dua cabang keluaran (Ya / Tidak)?"
      ],
      aplikasiPrompt: "Rancang tabel penelusuran langkah (tracing algoritma) bersama kelompokmu:",
      aplikasiTableHeaders: ["Langkah / Tahap Dekomposisi", "Input / Kondisi", "Output / Status Proses"],
      aplikasiStarterRows: [
        ["1. Inisialisasi & Input", "Data awal masuk dari pengguna", "Variabel siap diproses"],
        ["2. Uji Kondisi / Logika", "...........................................................", "..........................................................."],
        ["3. Tampilkan Output Solusi", "...........................................................", "..........................................................."]
      ],
      latihanMandiri: [
        `Susunlah pseudocode atau urutan langkah logis 4-5 tahap untuk menyelesaikan kasus terkait ${topik}!`,
        "Mengapa pengujian kasus tepi (edge case) penting sebelum program dijalankan secara luas?"
      ]
    };
  }

  return {
    figureTitle: `Gambar ${p}.1 — Peta Alur Penalaran & Konstruksi Bukti`,
    figureCaption: "Gunakan peta penalaran 4 langkah untuk membangun argumen mendalam sekaligus naskah Public Speaking.",
    svgHtml: buildConceptMapSvg(theme, topik),
    stimulusStory: `Pembelajaran ${mapel} tentang ${topik} (${subFokus}) melatih kemampuan mengamati fakta kontekstual, menarik konsep inti, mengolah bukti, dan menyampaikan gagasan secara persuasif.`,
    memahamiQuestions: [
      `Berdasarkan peta konsep di atas, tuliskan gagasan utama dan keterkaitan ${subFokus} pada materi ${topik}!`,
      "Rumuskan 1 pertanyaan kritis yang paling penting untuk diinvestigasi kelompokmu hari ini!"
    ],
    aplikasiPrompt: `Lengkapi matriks bukti & analisis kasus nyata untuk materi ${topik}:`,
    aplikasiTableHeaders: ["Fokus Analisis / Kasus", "Fakta & Bukti Pendukung", "Makna / Solusi Kontekstual"],
    aplikasiStarterRows: [
      ["Contoh: Analisis Masalah Awal", "Temuan teks / data pengamatan faktual", "Hubungan langsung dengan kehidupan nyata"],
      ["Studi Kasus Utama Kelompok", "...........................................................", "..........................................................."],
      ["Rekomendasi Tindakan Nyata", "...........................................................", "..........................................................."]
    ],
    latihanMandiri: [
      `Jelaskan konsep inti dari ${subFokus} pada topik ${topik} menggunakan kalimat efektifmu sendiri!`,
      `Bagaimana penerapan nilai-nilai pembelajaran ${topik} ini dalam sikap dan kebiasaan baik sehari-hari?`
    ]
  };
}

export function getLkpdProPrintCss(): string {
  return `
    .lkpd-pertemuan-container {
      font-family: 'Times New Roman', Times, serif !important;
      color: #0f172a !important;
      line-height: 1.42 !important;
    }
    .lkpd-pro-hero {
      position: relative;
      border-radius: 10px;
      padding: 14px 18px;
      margin: 8px 0 12px 0;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-pill {
      display: inline-block;
      padding: 2px 9px;
      border-radius: 999px;
      font-family: Arial, Helvetica, sans-serif !important;
      font-size: 8.5pt !important;
      font-weight: 700 !important;
      letter-spacing: 0.03em;
      margin: 0 5px 4px 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-layout-table,
    .document-preview-sheet .lkpd-pro-layout-table {
      width: 100% !important;
      border-collapse: collapse !important;
      border-style: hidden !important;
      border-width: 0 !important;
      margin: 0 0 10px 0 !important;
    }
    .lkpd-pro-layout-table td,
    .document-preview-sheet .lkpd-pro-layout-table td {
      border-style: hidden !important;
      border-width: 0 !important;
      background-color: transparent !important;
      padding: 0 !important;
      vertical-align: top !important;
      text-align: left !important;
    }
    .lkpd-pro-card {
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 10px;
      background-color: #ffffff;
      page-break-inside: avoid;
      break-inside: avoid;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-section-head {
      padding: 6px 11px;
      font-family: Arial, Helvetica, sans-serif !important;
      font-size: 10pt !important;
      font-weight: 700 !important;
      border-radius: 6px 6px 0 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-table,
    .document-preview-sheet .lkpd-pertemuan-container .lkpd-pro-table {
      width: 100% !important;
      border-collapse: collapse !important;
      margin: 6px 0 8px 0 !important;
      font-family: 'Times New Roman', Times, serif !important;
      font-size: 10pt !important;
    }
    .lkpd-pro-table th,
    .document-preview-sheet .lkpd-pertemuan-container .lkpd-pro-table th {
      padding: 6px 8px !important;
      font-family: Arial, Helvetica, sans-serif !important;
      font-size: 9.2pt !important;
      font-weight: 700 !important;
      text-align: center !important;
      border: 1px solid #334155 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-table td,
    .document-preview-sheet .lkpd-pertemuan-container .lkpd-pro-table td {
      padding: 6px 8px !important;
      border: 1px solid #64748b !important;
      vertical-align: top !important;
      text-align: left !important;
      font-family: 'Times New Roman', Times, serif !important;
      font-size: 10pt !important;
      color: #0f172a !important;
      background-color: #ffffff !important;
    }
    .lkpd-pro-figure {
      border-radius: 8px;
      padding: 8px 10px;
      margin: 8px 0;
      text-align: center;
      background-color: #ffffff;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .lkpd-pro-svg-wrap svg {
      width: 100%;
      max-width: 620px;
      height: auto;
      display: block;
      margin: 0 auto;
    }
    .lkpd-pro-lines {
      min-height: 54px;
      margin: 5px 0 8px 0;
      padding: 6px 10px;
      border: 1px solid #94a3b8;
      border-radius: 6px;
      background-color: #ffffff;
      background-image: repeating-linear-gradient(
        to bottom,
        transparent 0px,
        transparent 21px,
        #cbd5e1 22px
      );
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .lkpd-pro-grid-workspace {
      min-height: 76px;
      margin: 6px 0 8px 0;
      padding: 8px 10px;
      border: 1px solid #94a3b8;
      border-radius: 6px;
      background-color: #ffffff;
      background-image: radial-gradient(#cbd5e1 1px, transparent 1px);
      background-size: 14px 14px;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
  `;
}

export interface RenderProLkpdPageOptions {
  p: number;
  totalPertemuan: number;
  kopHtml: string;
  needPageBreak: boolean;
  namaSekolah: string;
  namaGuru: string;
  mapel: string;
  kelas: string;
  fase: string;
  semester: string;
  topik: string;
  subFokus: string;
  alokasiPertemuanLabel: string;
  model: string;
  programKhas: string;
  tujuanPertemuanHtml: string;
  themeId?: LkpdVisualThemeId | string;
  sertakanGambarLkpd?: boolean;
  isStandalone?: boolean;
}

export function renderProLkpdMeetingPage(opts: RenderProLkpdPageOptions): string {
  const {
    p,
    totalPertemuan,
    kopHtml,
    needPageBreak,
    namaSekolah,
    namaGuru,
    mapel,
    kelas,
    fase,
    semester,
    topik,
    subFokus,
    alokasiPertemuanLabel,
    model,
    programKhas,
    tujuanPertemuanHtml,
    themeId,
    sertakanGambarLkpd = true,
    isStandalone = false
  } = opts;

  const theme = getLkpdThemeConfig(themeId);
  const pack = buildLkpdTopicContentPack(topik, mapel, subFokus, p, theme);
  const styleTag = isStandalone ? `<style>${getLkpdProPrintCss()}</style>` : "";

  const figureHtml = sertakanGambarLkpd
    ? `
      <div class="lkpd-pro-figure" style="border: 1.5px solid ${theme.border}; background-color: ${theme.softTint};">
        <div style="font-family: Arial, sans-serif; font-size: 9.5pt; font-weight: bold; color: ${theme.primary}; margin-bottom: 5px; text-align: left;">
          ${escapeHtml(pack.figureTitle)}
        </div>
        <div class="lkpd-pro-svg-wrap">
          ${pack.svgHtml}
        </div>
        <div style="font-family: Arial, sans-serif; font-size: 8.5pt; color: #475569; font-style: italic; margin-top: 4px; text-align: left;">
          Keterangan: ${escapeHtml(pack.figureCaption)}
        </div>
      </div>`
    : "";

  const headerCellsHtml = pack.aplikasiTableHeaders
    .map(
      (h, idx) =>
        `<th style="background-color: ${theme.headerBg}; color: ${theme.headerText}; width: ${
          idx === 0 ? "32%" : idx === 1 ? "34%" : "34%"
        };">${escapeHtml(h)}</th>`
    )
    .join("");

  const bodyRowsHtml = pack.aplikasiStarterRows
    .map(
      (row, rIdx) => `
      <tr>
        ${row
          .map(
            (cell, cIdx) => `
          <td style="${rIdx === 0 ? `background-color: ${theme.softTint}; font-style: italic;` : "height: 30px;"} font-weight: ${
            cIdx === 0 ? "bold" : "normal"
          };">${escapeHtml(cell)}</td>`
          )
          .join("")}
      </tr>`
    )
    .join("");

  return `
    ${needPageBreak ? '<div class="page-break" style="page-break-before: always; margin-top: 24px;"></div>' : ""}
    ${p === 1 || isStandalone ? styleTag : ""}
    <div class="lkpd-pertemuan-container" data-lkpd-theme="${theme.id}" style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #0f172a; line-height: 1.4;">
      ${kopHtml}

      <!-- Hero Banner Bercorak -->
      <div class="lkpd-pro-hero" style="background: linear-gradient(135deg, ${theme.primary} 0%, ${theme.dark} 100%); background-color: ${theme.primary}; color: #ffffff; border: 1.5px solid ${theme.dark};">
        <table class="lkpd-pro-layout-table" border="0" style="width: 100%; margin: 0;">
          <tr>
            <td style="width: 82%; padding: 0; vertical-align: middle; text-align: left;">
              <div style="margin-bottom: 6px;">
                <span class="lkpd-pro-pill" style="background-color: #ffffff; color: ${theme.dark};">PERTEMUAN KE-${p} DARI ${totalPertemuan}</span>
                <span class="lkpd-pro-pill" style="background-color: ${theme.accent}; color: #ffffff;">${escapeHtml(alokasiPertemuanLabel)}</span>
                <span class="lkpd-pro-pill" style="background-color: rgba(255,255,255,0.18); color: #ffffff; border: 1px solid rgba(255,255,255,0.45);">Program Khas: ${escapeHtml(programKhas)}</span>
              </div>
              <div style="font-family: Arial, Helvetica, sans-serif; font-size: 14.5pt; font-weight: bold; color: #ffffff; line-height: 1.25; margin-bottom: 3px;">
                LEMBAR KERJA PESERTA DIDIK — ${escapeHtml(topik)}
              </div>
              <div style="font-family: Arial, Helvetica, sans-serif; font-size: 9.5pt; color: #e2e8f0; line-height: 1.35;">
                Sub-Fokus Pertemuan ${p}: <strong style="color: #ffffff;">${escapeHtml(subFokus)}</strong> &bull; Model: ${escapeHtml(model)}
              </div>
            </td>
            <td style="width: 18%; padding: 0; text-align: right; vertical-align: middle;">
              ${buildCornerMotifSvg(theme)}
            </td>
          </tr>
        </table>
      </div>

      <!-- Identitas Peserta Didik & Kotak Skor -->
      <table class="lkpd-pro-layout-table" border="0" style="width: 100%; margin-bottom: 10px;">
        <tr>
          <td style="width: 78%; padding-right: 10px; text-align: left;">
            <table class="lkpd-pro-table" style="margin: 0 !important; width: 100%;">
              <tbody>
                <tr>
                  <td style="width: 24%; background-color: ${theme.softTint}; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; text-align: left;">Satuan Pendidikan</td>
                  <td style="width: 28%; text-align: left;">${escapeHtml(namaSekolah)}</td>
                  <td style="width: 24%; background-color: ${theme.softTint}; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; text-align: left;">Nama / Kelompok</td>
                  <td style="width: 24%; text-align: left;">............................................</td>
                </tr>
                <tr>
                  <td style="background-color: ${theme.softTint}; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; text-align: left;">Mata Pelajaran</td>
                  <td style="text-align: left;"><strong>${escapeHtml(mapel)}</strong></td>
                  <td style="background-color: ${theme.softTint}; font-weight: bold; font-family: Arial, sans-serif; font-size: 9pt; text-align: left;">Kelas / Semester</td>
                  <td style="text-align: left;">${escapeHtml(kelas)} / ${escapeHtml(fase)} (${escapeHtml(semester)})</td>
                </tr>
              </tbody>
            </table>
          </td>
          <td style="width: 22%; vertical-align: stretch;">
            <div style="border: 2px solid ${theme.primary}; border-radius: 8px; padding: 5px 8px; text-align: center; background-color: ${theme.softTint};">
              <div style="font-family: Arial, sans-serif; font-size: 8pt; font-weight: bold; color: ${theme.primary}; letter-spacing: 0.04em;">SKOR LKPD P-${p}</div>
              <div style="font-family: Arial, sans-serif; font-size: 14pt; font-weight: bold; color: #0f172a; margin: 4px 0;">____ / 100</div>
              <div style="font-family: Arial, sans-serif; font-size: 7.5pt; color: #475569; border-top: 1px dashed ${theme.border}; padding-top: 2px;">Paraf Guru</div>
            </div>
          </td>
        </tr>
      </table>

      <!-- Bagian A: Tujuan & Alur Deep Learning -->
      <div class="lkpd-pro-card" style="border: 1.5px solid ${theme.border}; background-color: ${theme.softTint};">
        <div style="font-family: Arial, sans-serif; font-size: 10pt; font-weight: bold; color: ${theme.primary}; margin-bottom: 4px;">
          A. TUJUAN PEMBELAJARAN &amp; ALUR BELAJAR MENDALAM
        </div>
        <div style="font-size: 10.5pt; margin-bottom: 8px; text-align: justify;">
          ${tujuanPertemuanHtml}
        </div>
        <table class="lkpd-pro-layout-table" border="0" style="width: 100%; margin: 0 !important;">
          <tr>
            <td style="width: 33.3%; padding-right: 6px !important; text-align: left;">
              <div style="border: 1px solid ${theme.border}; border-left: 3.5px solid #0070C0; border-radius: 6px; padding: 6px 8px; background-color: #ffffff;">
                <table class="lkpd-pro-layout-table" border="0" style="margin: 0 !important;">
                  <tr>
                    <td style="width: 24px; vertical-align: middle !important;">${buildStepIconSvg(1, "#0070C0")}</td>
                    <td style="padding-left: 6px !important; text-align: left;">
                      <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: #0070C0;">1. MINDFUL (MEMAHAMI)</div>
                      <div style="font-size: 8.5pt; color: #475569;">Amati visual &amp; rumuskan tanya</div>
                    </td>
                  </tr>
                </table>
              </div>
            </td>
            <td style="width: 33.3%; padding: 0 3px !important; text-align: left;">
              <div style="border: 1px solid ${theme.border}; border-left: 3.5px solid #00B050; border-radius: 6px; padding: 6px 8px; background-color: #ffffff;">
                <table class="lkpd-pro-layout-table" border="0" style="margin: 0 !important;">
                  <tr>
                    <td style="width: 24px; vertical-align: middle !important;">${buildStepIconSvg(2, "#00B050")}</td>
                    <td style="padding-left: 6px !important; text-align: left;">
                      <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: #00B050;">2. MEANINGFUL (MENGAPLIKASI)</div>
                      <div style="font-size: 8.5pt; color: #475569;">Investigasi kasus terstruktur</div>
                    </td>
                  </tr>
                </table>
              </div>
            </td>
            <td style="width: 33.3%; padding-left: 6px !important; text-align: left;">
              <div style="border: 1px solid ${theme.border}; border-left: 3.5px solid #ED7D31; border-radius: 6px; padding: 6px 8px; background-color: #ffffff;">
                <table class="lkpd-pro-layout-table" border="0" style="margin: 0 !important;">
                  <tr>
                    <td style="width: 24px; vertical-align: middle !important;">${buildStepIconSvg(3, "#ED7D31")}</td>
                    <td style="padding-left: 6px !important; text-align: left;">
                      <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: #ED7D31;">3. JOYFUL (${escapeHtml(programKhas.toUpperCase())})</div>
                      <div style="font-size: 8.5pt; color: #475569;">Paparan argumen &amp; refleksi</div>
                    </td>
                  </tr>
                </table>
              </div>
            </td>
          </tr>
        </table>
      </div>

      <!-- Bagian B: Aktivitas 1 (Memahami + Ilustrasi Visual) -->
      <div class="lkpd-pro-card" style="border: 1.5px solid ${theme.primary}; padding: 0; overflow: hidden;">
        <div class="lkpd-pro-section-head" style="background-color: ${theme.headerBg}; color: ${theme.headerText};">
          B. AKTIVITAS 1 — MEMAHAMI KONSEP &amp; EKSPLORASI VISUAL
        </div>
        <div style="padding: 10px 12px;">
          <div style="border-left: 3.5px solid ${theme.accent}; background-color: ${theme.softAccentTint}; padding: 7px 10px; border-radius: 0 6px 6px 0; margin-bottom: 8px; font-size: 10.5pt; text-align: justify;">
            <strong>Stimulus Kontekstual:</strong> ${escapeHtml(pack.stimulusStory)}
          </div>
          ${figureHtml}
          <div style="margin-top: 6px;">
            <div style="font-weight: bold; font-size: 10.5pt;">1. ${escapeHtml(pack.memahamiQuestions[0])}</div>
            <div class="lkpd-pro-lines"></div>
            <div style="font-weight: bold; font-size: 10.5pt;">2. ${escapeHtml(pack.memahamiQuestions[1])}</div>
            <div class="lkpd-pro-lines"></div>
          </div>
        </div>
      </div>

      <!-- Bagian C: Aktivitas 2 (Mengaplikasi + Tabel & Dot-Grid Workspace) -->
      <div class="lkpd-pro-card" style="border: 1.5px solid ${theme.primary}; padding: 0; overflow: hidden;">
        <div class="lkpd-pro-section-head" style="background-color: ${theme.headerBg}; color: ${theme.headerText};">
          C. AKTIVITAS 2 — MENGAPLIKASI &amp; INVESTIGASI PEMECAHAN MASALAH
        </div>
        <div style="padding: 10px 12px;">
          <div style="font-size: 10.5pt; margin-bottom: 6px;">
            ${escapeHtml(pack.aplikasiPrompt)}
          </div>
          <table class="lkpd-pro-table">
            <thead>
              <tr>${headerCellsHtml}</tr>
            </thead>
            <tbody>${bodyRowsHtml}</tbody>
          </table>
          <div style="font-family: Arial, sans-serif; font-size: 9pt; font-weight: bold; color: ${theme.primary}; margin-top: 6px;">
            Ruang Coretan Langkah Perhitungan / Sketsa Visual Kelompok:
          </div>
          <div class="lkpd-pro-grid-workspace"></div>
          <div style="border: 1px dashed ${theme.accent}; background-color: ${theme.softAccentTint}; padding: 7px 10px; border-radius: 6px; font-size: 10pt;">
            <strong>Simpulan Solusi Kelompok Pertemuan Ke-${p}:</strong> ..................................................................................................................
          </div>
        </div>
      </div>

      <!-- Bagian D: Aktivitas 3 (Panggung Program Khas: Public Speaking) -->
      <div class="lkpd-pro-card" style="border: 1.5px solid ${theme.accent}; padding: 0; overflow: hidden;">
        <div class="lkpd-pro-section-head" style="background-color: ${theme.accent}; color: #ffffff;">
          D. AKTIVITAS 3 — PANGGUNG PROGRAM KHAS: ${escapeHtml(programKhas.toUpperCase())} (PRESENTASI 2–3 MENIT)
        </div>
        <div style="padding: 10px 12px; background-color: ${theme.softAccentTint};">
          <div style="font-size: 10pt; margin-bottom: 6px;">
            Susun kerangka bicara (<em>speech outline</em>) kelompok sebelum mempresentasikan hasil kerja di depan kelas:
          </div>
          <table class="lkpd-pro-layout-table" border="0" style="width: 100%; margin: 0 0 8px 0 !important;">
            <tr>
              <td style="width: 33.3%; padding-right: 6px !important; text-align: left;">
                <div style="background-color: #ffffff; border: 1px solid ${theme.border}; border-radius: 6px; padding: 7px 8px; min-height: 54px;">
                  <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: ${theme.primary};">1. Pembuka &amp; Hook</div>
                  <div style="font-size: 9pt; color: #64748b; margin-top: 4px;">Salam + pertanyaan pemantik...</div>
                </div>
              </td>
              <td style="width: 33.3%; padding: 0 3px !important; text-align: left;">
                <div style="background-color: #ffffff; border: 1px solid ${theme.border}; border-radius: 6px; padding: 7px 8px; min-height: 54px;">
                  <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: ${theme.primary};">2. Inti Argumen &amp; Bukti</div>
                  <div style="font-size: 9pt; color: #64748b; margin-top: 4px;">Pemaparan konsep &amp; solusi...</div>
                </div>
              </td>
              <td style="width: 33.3%; padding-left: 6px !important; text-align: left;">
                <div style="background-color: #ffffff; border: 1px solid ${theme.border}; border-radius: 6px; padding: 7px 8px; min-height: 54px;">
                  <div style="font-family: Arial, sans-serif; font-size: 8.5pt; font-weight: bold; color: ${theme.primary};">3. Penutup &amp; Nilai Hikmah</div>
                  <div style="font-size: 9pt; color: #64748b; margin-top: 4px;">Simpulan &amp; refleksi nilai...</div>
                </div>
              </td>
            </tr>
          </table>
          <table class="lkpd-pro-table" style="margin: 0 !important;">
            <thead>
              <tr>
                <th style="background-color: ${theme.headerBg}; color: ${theme.headerText}; width: 65%;">Rubrik Penilaian Unjuk Kerja ${escapeHtml(programKhas)}</th>
                <th style="background-color: ${theme.headerBg}; color: ${theme.headerText}; width: 35%;">Skor Sejawat / Guru</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>1. Kejelasan artikulasi, tempo bicara, dan intonasi suara</td><td style="text-align: center;">&#9744; 1 &nbsp; &#9744; 2 &nbsp; &#9744; 3 &nbsp; &#9744; 4</td></tr>
              <tr><td>2. Keruntutan penjelasan logika &amp; ketepatan bukti materi</td><td style="text-align: center;">&#9744; 1 &nbsp; &#9744; 2 &nbsp; &#9744; 3 &nbsp; &#9744; 4</td></tr>
              <tr><td>3. Kontak mata, sikap tubuh percaya diri, &amp; kesantunan Q&amp;A</td><td style="text-align: center;">&#9744; 1 &nbsp; &#9744; 2 &nbsp; &#9744; 3 &nbsp; &#9744; 4</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Bagian E: Uji Pemahaman Mandiri & Refleksi Diri -->
      <div class="lkpd-pro-card" style="border: 1.5px solid ${theme.primary}; padding: 0; overflow: hidden;">
        <div class="lkpd-pro-section-head" style="background-color: ${theme.headerBg}; color: ${theme.headerText};">
          E. UJI PEMAHAMAN MANDIRI &amp; REFLEKSI DIRI
        </div>
        <div style="padding: 10px 12px;">
          <div style="font-size: 10.5pt;">
            <strong>1.</strong> ${escapeHtml(pack.latihanMandiri[0])}
            <div class="lkpd-pro-lines"></div>
            <strong>2.</strong> ${escapeHtml(pack.latihanMandiri[1])}
            <div class="lkpd-pro-lines"></div>
          </div>
          <div style="background-color: ${theme.softTint}; border: 1px solid ${theme.border}; border-radius: 6px; padding: 8px 10px; font-size: 9.8pt; margin-top: 6px;">
            <strong style="color: ${theme.primary};">Refleksi Peserta Didik (Mindful, Meaningful, Joyful):</strong><br/>
            &bull; Tingkat penguasaan saya pada Pertemuan Ke-${p}: &nbsp; &#9744; Sangat Paham &nbsp;&nbsp; &#9744; Cukup Paham &nbsp;&nbsp; &#9744; Perlu Bimbingan<br/>
            &bull; Hal paling bermakna yang akan saya ingat &amp; praktikkan: ...............................................................................................
          </div>
        </div>
      </div>

      <div style="font-family: Arial, sans-serif; font-size: 8pt; color: #64748b; text-align: center; border-top: 1px solid #cbd5e1; padding-top: 5px; margin-top: 6px;">
        ${escapeHtml(namaSekolah)} &bull; Guru Pengampu: ${escapeHtml(namaGuru)} &bull; LKPD Pertemuan Ke-${p} dari ${totalPertemuan} (${escapeHtml(theme.name)})
      </div>
    </div>
  `;
}

/**
 * Mengonversi semua inline <svg> menjadi <img src="data:image/png;base64,...">
 * agar gambar & ilustrasi tampil utuh ketika file .DOC dibuka di Microsoft Word.
 */
export async function convertInlineSvgsToPngDataUris(rawHtml: string): Promise<string> {
  if (!rawHtml || typeof window === "undefined" || typeof document === "undefined" || typeof DOMParser === "undefined") {
    return rawHtml;
  }
  if (!/<svg[\s>]/i.test(rawHtml)) {
    return rawHtml;
  }

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div id="__lkpd_root__">${rawHtml}</div>`, "text/html");
    const root = doc.getElementById("__lkpd_root__");
    if (!root) return rawHtml;

    const svgs = Array.from(root.querySelectorAll("svg"));
    for (const svg of svgs) {
      try {
        const viewBoxAttr = svg.getAttribute("viewBox");
        let w = parseFloat(svg.getAttribute("width") || "0");
        let h = parseFloat(svg.getAttribute("height") || "0");
        if ((!w || !h) && viewBoxAttr) {
          const parts = viewBoxAttr.trim().split(/[\s,]+/).map(Number);
          if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
            w = w || parts[2];
            h = h || parts[3];
          }
        }
        w = Math.max(20, Math.min(800, w || 620));
        h = Math.max(20, Math.min(600, h || 215));

        if (!svg.getAttribute("xmlns")) {
          svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        }
        svg.setAttribute("width", String(w));
        svg.setAttribute("height", String(h));

        const svgStr = new XMLSerializer().serializeToString(svg);
        const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`;

        const pngDataUrl = await new Promise<string>((resolve) => {
          const img = new Image();
          img.onload = () => {
            try {
              const scale = 2;
              const canvas = document.createElement("canvas");
              canvas.width = Math.round(w * scale);
              canvas.height = Math.round(h * scale);
              const ctx = canvas.getContext("2d");
              if (!ctx) {
                resolve("");
                return;
              }
              ctx.scale(scale, scale);
              ctx.drawImage(img, 0, 0, w, h);
              resolve(canvas.toDataURL("image/png"));
            } catch {
              resolve("");
            }
          };
          img.onerror = () => resolve("");
          img.src = svgDataUrl;
        });

        if (pngDataUrl) {
          const imgEl = doc.createElement("img");
          imgEl.setAttribute("src", pngDataUrl);
          imgEl.setAttribute("width", String(Math.round(w)));
          imgEl.setAttribute("height", String(Math.round(h)));
          imgEl.setAttribute("alt", svg.getAttribute("aria-label") || "Ilustrasi LKPD");
          imgEl.setAttribute("style", `width: ${Math.round(w)}px; max-width: 100%; height: auto; display: block; margin: 0 auto;`);
          svg.replaceWith(imgEl);
        }
      } catch {
        // Biarkan SVG apa adanya jika gagal render canvas individual
      }
    }

    return root.innerHTML;
  } catch {
    return rawHtml;
  }
}
