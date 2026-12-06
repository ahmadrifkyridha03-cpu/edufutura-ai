# Graph Report - APLIKASIKU  (2026-11-27)

## Corpus Check
- 69 files · ~151,040 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: .example 1, (none) 1, .lock 1)

## Summary
- 443 nodes · 1329 edges · 22 communities (19 shown, 3 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 16 edges (avg confidence: 0.89)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Teacher Analytics & Export Views
- App Shell & Navigation
- Firebase Auth & Class Views
- Release Changelog & Security Hardening
- AI Perangkat, Modul & LKPD Views
- Architecture & Engineering Guides
- Runtime Package Dependencies
- Athirah ISO 015/017 Builders
- Vercel Serverless Bundle (api/index.js)
- Package Manifest Metadata
- TypeScript Compiler Config
- Express AI Proxy & Fallbacks
- Dev Build Dependencies
- Vercel Deployment Config
- Athirah Institutional Branding
- Vite Dev & Chunk Bundling
- Backend API Reference Docs
- NPM Lifecycle Scripts
- QR Scanner Type Declarations
- Vite Environment Types
- Graphify Query Memory
- Render Deployment Config

## God Nodes (most connected - your core abstractions)
1. `Siswa` - 43 edges
2. `Mapel` - 36 edges
3. `App()` - 35 edges
4. `react` - 32 edges
5. `Pengaturan` - 31 edges
6. `lucide-react` - 30 edges
7. `Release [Unreleased]` - 25 edges
8. `notifySimpanSuccess()` - 23 edges
9. `notifySimpanError()` - 22 edges
10. `DataNilai` - 21 edges

## Surprising Connections (you probably didn't know these)
- `Aturan Emas EduFutura AI` --semantically_similar_to--> `Nilai Akhir Formula & Penilaian Invariants`  [INFERRED] [semantically similar]
  AGENTS.md → docs/DATA_MODEL.md
- `CI Build and Test Workflow` --implements--> `AGENTS.md Contributor & AI Agent Guide`  [INFERRED]
  .github/workflows/ci.yml → AGENTS.md
- `Window Fetch Setter Shim` --conceptually_related_to--> `Security Hardening & Firestore Rules`  [INFERRED]
  index.html → docs/SECURITY.md
- `createApiApp()` --calls--> `buildCompleteModulAjarHtml()`  [EXTRACTED]
  server.ts → src/utils/athirahModulBuilder.ts
- `createApiApp()` --calls--> `buildPerMeetingLkpdHtml()`  [EXTRACTED]
  server.ts → src/utils/athirahModulBuilder.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **EduFutura AI Single Data Chain (Firestore -> Nilai -> Perangkat -> Modul/LKPD)** — docs_prd_single_data_chain, docs_data_model_firestore_schema, docs_data_model_nilai_akhir_formula, docs_architecture_perangkat_sync_chain [EXTRACTED 1.00]
- **Production Security Hardening & Automated CI Gate** — docs_security_hardening, index_fetch_setter_shim, github_workflows_ci_build_and_test [INFERRED 0.85]
- **Deterministic Athirah ISO 015/017 & LKPD Document Suite** — docs_template_dokumen_athirah_iso, docs_template_dokumen_format1_iso, docs_template_dokumen_format2_iso, docs_template_dokumen_lampiran_017, docs_template_dokumen_lkpd_per_meeting [EXTRACTED 1.00]
- **Defense-in-Depth Security Hardening** — docs_changelog_firestore_rules_hardening, docs_changelog_default_credential_removal, docs_changelog_api_auth_interceptor_and_rate_limit, docs_changelog_dompurify_xss_sanitization, docs_changelog_academic_logic_and_superadmin_auth [EXTRACTED 1.00]
- **Athirah Pedagogical Document Pipeline** — docs_changelog_perangkat_sync_helper, docs_changelog_modul_ajar_per_meeting_structure, docs_changelog_numbered_opening_activities_pm, docs_changelog_athirah_iso_015_017_templates, docs_changelog_print_preview_parity [INFERRED 0.95]
- **Multi-Teacher AI Request & Persistence Pipeline** — docs_changelog_byok_gemini_api_key, docs_changelog_ai_smart_queue_load_balancing, docs_changelog_api_auth_interceptor_and_rate_limit, docs_changelog_work_readiness_and_ai_persistence [INFERRED 0.85]

## Communities (22 total, 3 thin omitted)

### Community 0 - "Teacher Analytics & Export Views"
Cohesion: 0.10
Nodes (57): jspdf, jspdf-autotable, lucide-react, react, xlsx, AgendaMengajarViewProps, AnalisisPerkembanganSiswa(), AnalisisPerkembanganSiswaProps (+49 more)

### Community 1 - "App Shell & Navigation"
Cohesion: 0.06
Nodes (60): react-dom, sweetalert2, AgendaMengajarView, AI_TOOLS_ITEMS, AKADEMIK_ITEMS, App(), AsistenGuruAIView, BimbinganWaliView (+52 more)

### Community 2 - "Firebase Auth & Class Views"
Cohesion: 0.13
Nodes (49): AgendaMengajarView(), BackupPenilaianModal(), BimbinganWaliView(), InputAbsensiView(), InputPenilaianView(), JadwalMengajarView(), KelolaMapelView(), KelolaSiswaView() (+41 more)

### Community 3 - "Release Changelog & Security Hardening"
Cohesion: 0.12
Nodes (16): Athirah ISO 015/017 Templates & Public Speaking Integration, EduFutura AI Changelog, Firebase Project edufutura-e4312, Firestore Auto-Fill & namaMapel Property Alignment, GitHub Actions CI Workflow (.github/workflows/ci.yml), Global Command Palette (Ctrl+K), Keep a Changelog 1.1.0, Per-Meeting Modul Ajar Operational Structure (+8 more)

### Community 4 - "AI Perangkat, Modul & LKPD Views"
Cohesion: 0.18
Nodes (22): AiProgressStepper(), AiProgressStepperProps, DEFAULT_STEPS, StepItem, GeneratorLkpdAIView(), DEFAULT_AGENDA_SEKOLAH, DEFAULT_RME_GANJIL, DEFAULT_RME_GENAP (+14 more)

### Community 5 - "Architecture & Engineering Guides"
Cohesion: 0.14
Nodes (20): AGENTS.md Contributor & AI Agent Guide, Perangkat Ajar -> Modul Ajar -> LKPD Sync Chain, EduFutura AI System Architecture, Per-Teacher Firestore Schema (users/{uid}), Local Storage State & Guest Mode Scope, Multi-Target Deployment Guide, PRD EduFutura AI, Program Khas Public Speaking (+12 more)

### Community 6 - "Runtime Package Dependencies"
Cohesion: 0.11
Nodes (19): dependencies, dompurify, dotenv, express, firebase, @google/genai, jsbarcode, jspdf (+11 more)

### Community 7 - "Athirah ISO 015/017 Builders"
Cohesion: 0.26
Nodes (16): ATHIRAH_LOGO_BASE64, AthirahModulInput, buildAthirahIsoKopTable(), buildCompleteModulAjarHtml(), buildDetailedMeetingPlan(), buildExactAthirahFormat2Html(), buildExactAthirahModulHtml(), buildPerMeetingLkpdHtml() (+8 more)

### Community 8 - "Vercel Serverless Bundle (api/index.js)"
Cohesion: 0.32
Nodes (16): buildAthirahIsoKopTable(), buildCompleteModulAjarHtml(), buildDetailedMeetingPlan(), buildExactAthirahFormat2Html(), buildExactAthirahModulHtml(), buildKurikulumMerdekaDocument(), buildPerMeetingLkpdHtml(), createApiApp() (+8 more)

### Community 9 - "Package Manifest Metadata"
Cohesion: 0.12
Nodes (16): name, private, type, version, dompurify, esbuild, firebase, jsbarcode (+8 more)

### Community 10 - "TypeScript Compiler Config"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+7 more)

### Community 11 - "Express AI Proxy & Fallbacks"
Cohesion: 0.18
Nodes (11): dotenv, express, @google/genai, createApiApp(), isDirectExecution, isServerless, app, buildKurikulumMerdekaDocument() (+3 more)

### Community 12 - "Dev Build Dependencies"
Cohesion: 0.22
Nodes (9): devDependencies, esbuild, tailwindcss, tsx, @types/express, @types/node, @types/qrcode, typescript (+1 more)

### Community 13 - "Vercel Deployment Config"
Cohesion: 0.22
Nodes (8): maxDuration, memory, buildCommand, functions, api/index.js, outputDirectory, rewrites, version

### Community 14 - "Athirah Institutional Branding"
Cohesion: 0.38
Nodes (7): Golden-Orange Intersecting Atomic Orbital Rings Motif, Athirah Visual Brand System (Green, Amber-Orange, Forest Green Serif and Geometric Typography), Green Mosque Dome and Golden Spire Finial Motif, Sekolah Islam Athirah Official Logo (logo-athirah.png), EduFutura AI Athirah ISO 015 and ISO 017 Document Header Branding, Kalla Group Affiliation (A PART OF KALLA), Sekolah Islam Athirah Institutional Identity

### Community 15 - "Vite Dev & Chunk Bundling"
Cohesion: 0.29
Nodes (4): @tailwindcss/vite, vite, @vitejs/plugin-react, startServer()

### Community 16 - "Backend API Reference Docs"
Cohesion: 0.33
Nodes (6): POST /api/ai/chat-asisten, POST /api/ai/generate-lkpd, POST /api/ai/generate-modul, POST /api/ai/generate-perangkat-ajar, GET /api/health, Referensi API server.ts

### Community 17 - "NPM Lifecycle Scripts"
Cohesion: 0.33
Nodes (6): scripts, build, clean, dev, lint, start

### Community 18 - "QR Scanner Type Declarations"
Cohesion: 0.50
Nodes (3): jsqr, Options, QRCode

## Knowledge Gaps
- **20 isolated node(s):** `@types/express`, `@types/node`, `@types/qrcode`, `esbuild`, `tailwindcss` (+15 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 126 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Teacher Analytics & Export Views` to `Package Manifest Metadata`, `Firebase Auth & Class Views`, `AI Perangkat, Modul & LKPD Views`, `App Shell & Navigation`?**
  _High betweenness centrality (0.080) - this node is a cross-community bridge._
- **What connects `@types/express`, `@types/node`, `@types/qrcode` to the rest of the system?**
  _20 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Teacher Analytics & Export Views` be split into smaller, more focused modules?**
  _Cohesion score 0.09974424552429667 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `Teacher Analytics & Export Views` to `Package Manifest Metadata`, `Firebase Auth & Class Views`, `AI Perangkat, Modul & LKPD Views`, `App Shell & Navigation`?**
  _High betweenness centrality (0.073) - this node is a cross-community bridge._
- **Should `App Shell & Navigation` be split into smaller, more focused modules?**
  _Cohesion score 0.05839727195225917 - nodes in this community are weakly interconnected._
- **Why does `dependencies` connect `Runtime Package Dependencies` to `Package Manifest Metadata`?**
  _High betweenness centrality (0.061) - this node is a cross-community bridge._
- **Should `Firebase Auth & Class Views` be split into smaller, more focused modules?**
  _Cohesion score 0.13221153846153846 - nodes in this community are weakly interconnected._