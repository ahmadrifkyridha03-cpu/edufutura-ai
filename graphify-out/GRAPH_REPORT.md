# Graph Report - APLIKASIKU  (2026-11-23)

## Corpus Check
- 16 files · ~147,239 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 412 nodes · 1127 edges · 20 communities (14 shown, 6 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 9 edges (avg confidence: 0.92)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Akademik, Absensi & Ekspor PDF/Excel
- Penilaian, Firebase & Manajemen Kelas
- Serverless API & Builder Dokumen Kurikulum
- Shell Aplikasi, Navigasi & Rute Tab
- Komponen AI, Modul Ajar & LKPD
- Arsitektur Sistem & Dokumentasi Proyek
- Dependensi Produksi (package.json)
- Template Deterministik Athirah ISO 015/017
- Konfigurasi TypeScript (tsconfig)
- Dependensi Pengembangan & Build
- Konfigurasi Deploy Vercel
- Referensi Endpoint API & Changelog
- Identitas Visual & Logo Athirah
- Deklarasi Tipe QR Scanner
- Variabel Environment Vite
- Changelog: Format 2 & Nilai Tambah
- Changelog: Modul & Perangkat Ajar
- Changelog: Kegiatan Pembuka & Prosem 2 Semester
- Changelog: Security Hardening
- Changelog: Pembaruan Desain UI

## God Nodes (most connected - your core abstractions)
1. `Siswa` - 35 edges
2. `Mapel` - 31 edges
3. `react` - 31 edges
4. `lucide-react` - 29 edges
5. `Pengaturan` - 24 edges
6. `App()` - 22 edges
7. `DataNilai` - 20 edges
8. `batchSaveDocuments()` - 18 edges
9. `deleteDocument()` - 18 edges
10. `saveDocument()` - 18 edges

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

## Communities (20 total, 6 thin omitted)

### Community 0 - "Akademik, Absensi & Ekspor PDF/Excel"
Cohesion: 0.11
Nodes (61): jspdf, lucide-react, react, xlsx, AgendaMengajarView(), AgendaMengajarViewProps, AnalisisPerkembanganSiswa(), AnalisisPerkembanganSiswaProps (+53 more)

### Community 1 - "Penilaian, Firebase & Manajemen Kelas"
Cohesion: 0.08
Nodes (54): sweetalert2, BackupPenilaianModal(), BimbinganWaliView(), InputPenilaianView(), KelolaMapelView(), KelolaSiswaView(), LoginView(), LoginViewProps (+46 more)

### Community 2 - "Serverless API & Builder Dokumen Kurikulum"
Cohesion: 0.05
Nodes (54): buildAthirahIsoKopTable(), buildCompleteModulAjarHtml(), buildDetailedMeetingPlan(), buildExactAthirahFormat2Html(), buildExactAthirahModulHtml(), buildKurikulumMerdekaDocument(), buildPerMeetingLkpdHtml(), createApiApp() (+46 more)

### Community 3 - "Shell Aplikasi, Navigasi & Rute Tab"
Cohesion: 0.07
Nodes (38): react-dom, AgendaMengajarView, AI_TOOLS_ITEMS, AKADEMIK_ITEMS, App(), AsistenGuruAIView, BimbinganWaliView, CetakKartuQRView (+30 more)

### Community 4 - "Komponen AI, Modul Ajar & LKPD"
Cohesion: 0.10
Nodes (23): dompurify, AiProgressStepper(), AiProgressStepperProps, DEFAULT_STEPS, StepItem, DEFAULT_AGENDA_SEKOLAH, DEFAULT_RME_GANJIL, DEFAULT_RME_GENAP (+15 more)

### Community 5 - "Arsitektur Sistem & Dokumentasi Proyek"
Cohesion: 0.14
Nodes (20): AGENTS.md Contributor & AI Agent Guide, Perangkat Ajar -> Modul Ajar -> LKPD Sync Chain, EduFutura AI System Architecture, Per-Teacher Firestore Schema (users/{uid}), Local Storage State & Guest Mode Scope, Multi-Target Deployment Guide, PRD EduFutura AI, Program Khas Public Speaking (+12 more)

### Community 6 - "Dependensi Produksi (package.json)"
Cohesion: 0.11
Nodes (19): dependencies, dompurify, dotenv, express, firebase, @google/genai, jsbarcode, jspdf (+11 more)

### Community 7 - "Template Deterministik Athirah ISO 015/017"
Cohesion: 0.26
Nodes (16): ATHIRAH_LOGO_BASE64, AthirahModulInput, buildAthirahIsoKopTable(), buildCompleteModulAjarHtml(), buildDetailedMeetingPlan(), buildExactAthirahFormat2Html(), buildExactAthirahModulHtml(), buildPerMeetingLkpdHtml() (+8 more)

### Community 8 - "Konfigurasi TypeScript (tsconfig)"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+7 more)

### Community 9 - "Dependensi Pengembangan & Build"
Cohesion: 0.22
Nodes (9): devDependencies, esbuild, tailwindcss, tsx, @types/express, @types/node, @types/qrcode, typescript (+1 more)

### Community 10 - "Konfigurasi Deploy Vercel"
Cohesion: 0.22
Nodes (8): maxDuration, memory, buildCommand, functions, api/index.js, outputDirectory, rewrites, version

### Community 11 - "Referensi Endpoint API & Changelog"
Cohesion: 0.25
Nodes (7): POST /api/ai/chat-asisten, POST /api/ai/generate-lkpd, POST /api/ai/generate-modul, POST /api/ai/generate-perangkat-ajar, GET /api/health, Referensi API server.ts, Render Web Service (edufutura-ai)

### Community 12 - "Identitas Visual & Logo Athirah"
Cohesion: 0.38
Nodes (7): Golden-Orange Intersecting Atomic Orbital Rings Motif, Athirah Visual Brand System (Green, Amber-Orange, Forest Green Serif and Geometric Typography), Green Mosque Dome and Golden Spire Finial Motif, Sekolah Islam Athirah Official Logo (logo-athirah.png), EduFutura AI Athirah ISO 015 and ISO 017 Document Header Branding, Kalla Group Affiliation (A PART OF KALLA), Sekolah Islam Athirah Institutional Identity

### Community 13 - "Deklarasi Tipe QR Scanner"
Cohesion: 0.50
Nodes (3): jsqr, Options, QRCode

## Knowledge Gaps
- **22 isolated node(s):** `Athirah Visual Brand System (Green, Amber-Orange, Forest Green Serif and Geometric Typography)`, `EduFutura AI Athirah ISO 015 and ISO 017 Document Header Branding`, `Window Fetch Setter Shim`, `SPA Entry HTML & Typography Tokens`, `@types/express` (+17 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 141 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Akademik, Absensi & Ekspor PDF/Excel` to `Penilaian, Firebase & Manajemen Kelas`, `Serverless API & Builder Dokumen Kurikulum`, `Shell Aplikasi, Navigasi & Rute Tab`, `Komponen AI, Modul Ajar & LKPD`?**
  _High betweenness centrality (0.093) - this node is a cross-community bridge._
- **What connects `Athirah Visual Brand System (Green, Amber-Orange, Forest Green Serif and Geometric Typography)`, `EduFutura AI Athirah ISO 015 and ISO 017 Document Header Branding`, `Window Fetch Setter Shim` to the rest of the system?**
  _22 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Akademik, Absensi & Ekspor PDF/Excel` be split into smaller, more focused modules?**
  _Cohesion score 0.10728628800917958 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `Akademik, Absensi & Ekspor PDF/Excel` to `Penilaian, Firebase & Manajemen Kelas`, `Serverless API & Builder Dokumen Kurikulum`, `Shell Aplikasi, Navigasi & Rute Tab`, `Komponen AI, Modul Ajar & LKPD`?**
  _High betweenness centrality (0.085) - this node is a cross-community bridge._
- **Should `Penilaian, Firebase & Manajemen Kelas` be split into smaller, more focused modules?**
  _Cohesion score 0.0798611111111111 - nodes in this community are weakly interconnected._
- **Why does `dependencies` connect `Dependensi Produksi (package.json)` to `Serverless API & Builder Dokumen Kurikulum`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **Should `Serverless API & Builder Dokumen Kurikulum` be split into smaller, more focused modules?**
  _Cohesion score 0.05427547363031234 - nodes in this community are weakly interconnected._