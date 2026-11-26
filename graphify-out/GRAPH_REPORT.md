# Graph Report - APLIKASIKU  (2026-11-27)

## Corpus Check
- 20 files · ~149,800 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 416 nodes · 1112 edges · 22 communities (15 shown, 7 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 11 edges (avg confidence: 0.92)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Penilaian, Firebase & Manajemen Kelas
- Serverless API & Builder Dokumen Kurikulum
- Klaster firebase_applet_config, sweetalert2
- Shell Aplikasi, Navigasi & Command Palette
- Serverless API & Builder Dokumen Kurikulum
- Akademik, Absensi & Ekspor PDF/Excel
- Arsitektur Sistem & Dokumentasi Proyek
- Dependensi Produksi (package.json)
- Template Deterministik Athirah ISO 015/017
- Konfigurasi TypeScript (tsconfig)
- Dependensi Pengembangan & Build
- Konfigurasi Deploy Vercel
- Identitas Visual & Logo Athirah
- Referensi Endpoint API & Render
- Klaster Pembersihan Fitur Tumpang Tindih & Endpoint Mati, Finalisasi UI Profesional (emil-design-eng), Navigasi & Keamanan
- Deklarasi Tipe QR Scanner
- Variabel Environment Vite
- Klaster Template Format 2 & Nilai Tambah
- Klaster Perbaikan Modul Ajar & Perangkat Ajar
- Klaster Perbaikan Kegiatan Pembuka 5 Poin & Prosem 2 Semester
- Klaster Memori Kueri Arsitektur (/graphify pahami)
- Klaster Render Web Service (edufutura-ai)

## God Nodes (most connected - your core abstractions)
1. `react` - 32 edges
2. `App()` - 32 edges
3. `Siswa` - 30 edges
4. `lucide-react` - 30 edges
5. `Mapel` - 26 edges
6. `Pengaturan` - 21 edges
7. `batchSaveDocuments()` - 19 edges
8. `saveDocument()` - 18 edges
9. `deleteDocument()` - 18 edges
10. `DataNilai` - 15 edges

## Surprising Connections (you probably didn't know these)
- `Aturan Emas EduFutura AI` --semantically_similar_to--> `Nilai Akhir Formula & Penilaian Invariants`  [INFERRED] [semantically similar]
  AGENTS.md → docs/DATA_MODEL.md
- `CI Build and Test Workflow` --implements--> `AGENTS.md Contributor & AI Agent Guide`  [INFERRED]
  .github/workflows/ci.yml → AGENTS.md
- `Window Fetch Setter Shim` --conceptually_related_to--> `Security Hardening & Firestore Rules`  [INFERRED]
  index.html → docs/SECURITY.md
- `SPA Entry HTML & Typography Tokens` --implements--> `EduFutura AI Design System (Anti-AI-Slop)`  [INFERRED]
  index.html → docs/DESIGN.md
- `EduFutura AI README & Local Setup` --references--> `Documentation Index (docs/README.md)`  [EXTRACTED]
  README.md → docs/README.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Deterministic Athirah ISO 015/017 & LKPD Document Suite** — docs_template_dokumen_athirah_iso, docs_template_dokumen_format1_iso, docs_template_dokumen_format2_iso, docs_template_dokumen_lampiran_017, docs_template_dokumen_lkpd_per_meeting [EXTRACTED 1.00]
- **EduFutura AI Single Data Chain (Firestore -> Nilai -> Perangkat -> Modul/LKPD)** — docs_prd_single_data_chain, docs_data_model_firestore_schema, docs_data_model_nilai_akhir_formula, docs_architecture_perangkat_sync_chain [EXTRACTED 1.00]
- **Production Security Hardening & Automated CI Gate** — docs_security_hardening, index_fetch_setter_shim, github_workflows_ci_build_and_test [INFERRED 0.85]

## Communities (22 total, 7 thin omitted)

### Community 0 - "Penilaian, Firebase & Manajemen Kelas"
Cohesion: 0.09
Nodes (44): jsbarcode, jspdf, jspdf-autotable, lucide-react, qrcode, xlsx, AgendaMengajarViewProps, AnalisisPerkembanganSiswa() (+36 more)

### Community 1 - "Serverless API & Builder Dokumen Kurikulum"
Cohesion: 0.06
Nodes (48): buildAthirahIsoKopTable(), buildCompleteModulAjarHtml(), buildDetailedMeetingPlan(), buildExactAthirahFormat2Html(), buildExactAthirahModulHtml(), buildKurikulumMerdekaDocument(), buildPerMeetingLkpdHtml(), createApiApp() (+40 more)

### Community 2 - "Klaster firebase_applet_config, sweetalert2"
Cohesion: 0.09
Nodes (48): sweetalert2, BimbinganWaliView(), InputPenilaianView(), KelolaMapelView(), KelolaSiswaView(), LoginView(), LoginViewProps, SuperadminView() (+40 more)

### Community 3 - "Shell Aplikasi, Navigasi & Command Palette"
Cohesion: 0.07
Nodes (41): react-dom, AgendaMengajarView, AI_TOOLS_ITEMS, AKADEMIK_ITEMS, App(), AsistenGuruAIView, BimbinganWaliView, CetakKartuQRView (+33 more)

### Community 4 - "Serverless API & Builder Dokumen Kurikulum"
Cohesion: 0.09
Nodes (32): AiProgressStepper(), AiProgressStepperProps, DEFAULT_STEPS, StepItem, GeneratorLkpdAIViewProps, DEFAULT_AGENDA_SEKOLAH, DEFAULT_RME_GANJIL, DEFAULT_RME_GENAP (+24 more)

### Community 5 - "Akademik, Absensi & Ekspor PDF/Excel"
Cohesion: 0.26
Nodes (19): react, AgendaMengajarView(), InputAbsensiViewProps, JadwalMengajarView(), KelolaMapelViewProps, KelolaSiswaViewProps, ResetDatabaseView(), ResetDatabaseViewProps (+11 more)

### Community 6 - "Arsitektur Sistem & Dokumentasi Proyek"
Cohesion: 0.14
Nodes (20): AGENTS.md Contributor & AI Agent Guide, Perangkat Ajar -> Modul Ajar -> LKPD Sync Chain, EduFutura AI System Architecture, Per-Teacher Firestore Schema (users/{uid}), Local Storage State & Guest Mode Scope, Multi-Target Deployment Guide, PRD EduFutura AI, Program Khas Public Speaking (+12 more)

### Community 7 - "Dependensi Produksi (package.json)"
Cohesion: 0.11
Nodes (19): dependencies, dompurify, dotenv, express, firebase, @google/genai, jsbarcode, jspdf (+11 more)

### Community 8 - "Template Deterministik Athirah ISO 015/017"
Cohesion: 0.26
Nodes (16): ATHIRAH_LOGO_BASE64, AthirahModulInput, buildAthirahIsoKopTable(), buildCompleteModulAjarHtml(), buildDetailedMeetingPlan(), buildExactAthirahFormat2Html(), buildExactAthirahModulHtml(), buildPerMeetingLkpdHtml() (+8 more)

### Community 9 - "Konfigurasi TypeScript (tsconfig)"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+7 more)

### Community 10 - "Dependensi Pengembangan & Build"
Cohesion: 0.22
Nodes (9): devDependencies, esbuild, tailwindcss, tsx, @types/express, @types/node, @types/qrcode, typescript (+1 more)

### Community 11 - "Konfigurasi Deploy Vercel"
Cohesion: 0.22
Nodes (8): maxDuration, memory, buildCommand, functions, api/index.js, outputDirectory, rewrites, version

### Community 12 - "Identitas Visual & Logo Athirah"
Cohesion: 0.38
Nodes (7): Golden-Orange Intersecting Atomic Orbital Rings Motif, Athirah Visual Brand System (Green, Amber-Orange, Forest Green Serif and Geometric Typography), Green Mosque Dome and Golden Spire Finial Motif, Sekolah Islam Athirah Official Logo (logo-athirah.png), EduFutura AI Athirah ISO 015 and ISO 017 Document Header Branding, Kalla Group Affiliation (A PART OF KALLA), Sekolah Islam Athirah Institutional Identity

### Community 13 - "Referensi Endpoint API & Render"
Cohesion: 0.33
Nodes (6): POST /api/ai/chat-asisten, POST /api/ai/generate-lkpd, POST /api/ai/generate-modul, POST /api/ai/generate-perangkat-ajar, GET /api/health, Referensi API server.ts

### Community 15 - "Deklarasi Tipe QR Scanner"
Cohesion: 0.50
Nodes (3): jsqr, Options, QRCode

## Knowledge Gaps
- **23 isolated node(s):** `esbuild`, `tailwindcss`, `tsx`, `@types/express`, `@types/node` (+18 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 154 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Akademik, Absensi & Ekspor PDF/Excel` to `Penilaian, Firebase & Manajemen Kelas`, `Serverless API & Builder Dokumen Kurikulum`, `Klaster firebase_applet_config, sweetalert2`, `Shell Aplikasi, Navigasi & Command Palette`, `Serverless API & Builder Dokumen Kurikulum`?**
  _High betweenness centrality (0.096) - this node is a cross-community bridge._
- **What connects `esbuild`, `tailwindcss`, `tsx` to the rest of the system?**
  _23 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Penilaian, Firebase & Manajemen Kelas` be split into smaller, more focused modules?**
  _Cohesion score 0.09453551912568306 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `Penilaian, Firebase & Manajemen Kelas` to `Serverless API & Builder Dokumen Kurikulum`, `Klaster firebase_applet_config, sweetalert2`, `Shell Aplikasi, Navigasi & Command Palette`, `Serverless API & Builder Dokumen Kurikulum`, `Akademik, Absensi & Ekspor PDF/Excel`?**
  _High betweenness centrality (0.088) - this node is a cross-community bridge._
- **Should `Serverless API & Builder Dokumen Kurikulum` be split into smaller, more focused modules?**
  _Cohesion score 0.06233766233766234 - nodes in this community are weakly interconnected._
- **Why does `dependencies` connect `Dependensi Produksi (package.json)` to `Serverless API & Builder Dokumen Kurikulum`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **Should `Klaster firebase_applet_config, sweetalert2` be split into smaller, more focused modules?**
  _Cohesion score 0.09155844155844156 - nodes in this community are weakly interconnected._