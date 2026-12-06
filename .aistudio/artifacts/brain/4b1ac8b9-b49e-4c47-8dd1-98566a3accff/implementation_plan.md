# EduDrive K-12 — Accessible Grade 1–12 PDF Library & Teaching Portal

A responsive educational platform where students freely browse and open Grade 1–12 study PDFs in Google Drive with zero login friction, teachers self-register public accounts to publish Drive-backed PDFs, administrators govern every user and resource, and learners navigate hands-free using real-time voice, hand gesture, and eye-tracking controls.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> Your Phase 1 preferences are locked in below. During implementation, you will be prompted to approve two standard platform setup cards: **Firebase Provisioning** (for the Firestore database and Google Authentication) and **Google Workspace OAuth** (for teachers to pick or upload PDFs in Google Drive).

- **Confirmed Database & Auth Strategy**: **Firebase Firestore + Firebase Authentication (Google Sign-In)** with hardened role-based security rules, providing real-time cross-device sync, instant public teacher registration, and zero-trust Admin enforcement.
- **Confirmed Google Drive Integration**: **Hybrid Drive Workflow** — teachers can browse their Drive via Google Picker, upload local PDFs directly to Google Drive, or paste existing Drive share links; students can preview inline or open directly in Google Drive without an account.
- **Confirmed Visual Aesthetic & CSS Direction**: **Editorial Academic Light** (with an optional calibrated Dark Mode toggle), built with fluid CSS container queries, responsive mobile-first layouts tested across phone, tablet, and desktop viewports, and zero-pill typographic clarity.
- **Confirmed Accessibility Suite**: **Real Webcam Hand & Eye Tracking + Web Speech Voice Control**, featuring live on-device landmark tracking, 5-point gaze calibration, virtual cursor feedback, and automatic keyboard/touch fallback when camera or microphone permissions are unavailable.

---

### 1. Overview & Core Concept

- **What It Does**:
  - **Public Student Library (No Account Required)**: Anyone can open the site, jump directly to any grade from **Grade 1 to Grade 12**, filter by subject or search query, preview PDFs in an embedded Drive reader, or launch them directly in Google Drive.
  - **Public Teacher Portal**: Any educator can sign in with Google and immediately activate a public Teacher Account (with display name, specialization subjects, and assigned grade range) to publish, organize, update, or remove Grade 1–12 PDFs backed by Google Drive.
  - **Full Admin Command Center**: A bootstrapped Admin account (and any promoted Admins) can manage every account on the platform—activating, suspending, restoring, promoting to Admin, demoting, or removing teacher accounts—as well as moderating any Grade 1–12 PDF.
  - **Multimodal Hands-Free Control Hub**: Students and teachers can toggle Voice Commands, Hand Gesture Control, and Eye Gaze/Blink Control independently or together via a non-intrusive floating HUD.
- **Target Audience**:
  - **Students (Grades 1–12)**: Quick, distraction-free, mobile-friendly access to teacher-curated notes, worksheets, and exam papers without creating passwords or accounts.
  - **Teachers / Sirs**: Frictionless publishing straight from Google Drive or local PDFs into grade-organized collections.
  - **Platform Administrators**: Complete oversight over teacher accounts, moderation, and platform health.
- **Key Value**: Combines instant public accessibility for K-12 learners with enterprise-grade database governance, native Google Drive file ownership, and genuinely usable hands-free assistive navigation.

---

### 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Student Discovery & Drive Launch (Zero-State to Open)**:
     - Visitor lands on the Grade 1–12 Academic Library with an uncluttered top bar (Brand wordmark, 4 concise nav links: *Library*, *Grades 1–12*, *Hands-Free*, *Teacher Portal*, and 1 primary action button: *Teacher Sign In* or *Dashboard*).
     - Below the compact hero intro, an interactive Grade 1–12 Ribbon (grouped cleanly into Primary 1–5, Middle 6–8, High 9–12) lets students pick a grade in one tap/click, voice command, or gaze dwell.
     - Selecting a grade displays subject filters, live search, and a responsive CSS Container-Query grid of PDF cards showing title, subject, grade, teacher attribution, page/view metadata (separated by clean `·` dividers, never pill badges), and two clear actions: **Preview** and **Open in Drive**.
  2. **Teacher Public Registration & PDF Publishing**:
     - Clicking *Teacher Sign In* authenticates via Google Sign-In popup. First-time users immediately complete a 1-step public Teacher Registration drawer (Full Name, Subject Focus, Primary Grades 1–12, short bio) and become active immediately—unless suspended later by an Admin.
     - Inside the Teacher Studio, teachers click **Add Grade PDF** and choose between: *Pick from Google Drive*, *Upload PDF to Drive* (uploads to their Drive and optionally sets link-sharing to anyone-with-link after confirmation), or *Paste Drive PDF Link*. They assign Grade (1–12), Subject, Chapter/Topic, and Description, then publish straight to Firestore.
  3. **Admin Account & Content Governance**:
     - Admins access a dedicated **Admin Console** tab with real-time KPIs (tabular numerals: Total PDFs, Active Teachers, Suspended Accounts, Total Drive Opens).
     - In the **Accounts Directory**, Admins inspect every registered Teacher and Admin, search/filter by status, and perform one-click actions (with confirmation dialogs for destructive changes): *Suspend / Restore*, *Promote to Admin / Demote to Teacher*, *Edit Profile/Grades*, or *Delete Account*.
     - In the **All PDFs Moderation Table**, Admins can filter across all 12 grades, reassign grades, feature key materials, or remove invalid/inappropriate PDFs.
  4. **Hands-Free Accessibility Flow (Voice + Hand + Eye)**:
     - Clicking **Hands-Free Mode** opens a compact, mobile-safe dock (respecting the $\le 15\%$ sticky viewport budget) with three independent switches: **Voice**, **Hand Gestures**, and **Eye Gaze**.
     - Enabling Hand or Eye opens a live mini camera preview badge with skeleton/iris feedback and a quick **5-Point Eye Calibration** overlay when Eye mode is activated.
     - Gaze or index-finger movement smoothly drives a high-visibility accessibility cursor across the page; dwelling (900ms progress ring), pinching thumb-to-index, double-blinking, or speaking `"Open first PDF"` / `"Select Grade 10"` triggers real DOM actions.

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: **Editorial Academic Light** (default) with a calibrated **Slate Night** dark mode toggle (`@custom-variant dark` in Tailwind CSS v4). Crisp archival clarity—reminiscent of modern academic publishing and precision educational tools—free of generic neon gradients, pill-badge clutter, or thick left accent borders.
  - *Color Palette & 60-30-10 Budget*:
    - **60% Dominant Neutral Canvas**: Soft warm-tinted paper off-white (`--background: #F8FAFC`) in Light Mode; deep slate (`#0B1120`) in Dark Mode.
    - **30% Structural Surfaces**: Crisp elevated paper (`--surface: #FFFFFF` / `#131C31`) with subtle 1px hairline borders (`#E2E8F0` / `#1E293B`).
    - **10% High-Intent Accent**: Deep Academic Cobalt (`#1D4ED8` / `#3B82F6` dark) for primary CTAs and active grade states; semantic indicators paired with explicit text/icons—Emerald (`#059669`) for Active/Nominal, Amber (`#D97706`) for Warning/Pending, Crimson (`#DC2626`) for Suspended/Destructive.
  - *Typography & Hierarchy (2+1 Font Rule)*:
    - **Display & Headings**: `Plus Jakarta Sans` (SemiBold/Bold, fluid `clamp(1.75rem, 3.5vw, 3rem)`, `text-wrap: balance`).
    - **Body & Controls**: `DM Sans` (Regular/Medium, 15px–16px, 1.6 line-height).
    - **Tabular Metrics & Grade Indices**: `JetBrains Mono` with `font-variant-numeric: tabular-nums` for grade numbers (`01`–`12`), view counters, timestamps, and calibration coordinates.
  - *Next-Level CSS & Responsive Architecture*:
    - **CSS Container Queries (`@container`)**: PDF cards adapt automatically based on their own grid column width (compact horizontal row on narrow containers, rich multi-line layout on wide columns).
    - **Fluid Viewport Scaling**: CSS custom properties for spacing, fluid `clamp()` type scale, dynamic viewport units (`100dvh`), and `env(safe-area-inset-bottom)` padding for notched mobile devices.
    - **Device Breakpoint Strategy & Mobile Testing**:
      - *320px–639px (Mobile)*: Single-column card stack, horizontal scrollable Grade 1–12 selector with snap points, compact sticky top bar + bottom 4-tab thumb-zone bar (aggregate sticky height $\le 15\%$ of viewport), minimum $44 \times 44\text{px}$ touch targets, slide-up bottom sheets for PDF preview & filters.
      - *640px–1023px (Tablet)*: 2-column adaptive grid, collapsible filter rail, touch-friendly Drive modal.
      - *1024px–1440px+ (Desktop)*: Full 3-column PDF grid or split sidebar Teacher/Admin workspace (`260px` sidebar + fluid main stage), full keyboard and pointer/gaze hover states.
  - *Interactive Feedback & Motion*:
    - GPU-composited transitions (`transform`, `opacity`) settling within 150–200ms (`cubic-bezier(0.16, 1, 0.3, 1)`), full `@media (prefers-reduced-motion: reduce)` respect, skeleton loading rows matching final geometry, empty states with clear recovery actions, and non-blocking toast notifications.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1: Zero-Account Student Experience vs. Mandatory Student Login**
  - *Chosen Approach*: Keep all Grade 1–12 browsing, filtering, previewing, and Drive launching 100% public without requiring student authentication.
  - *Why*: Directly satisfies the "no student account" requirement, eliminates friction on school/shared devices, and lets younger students (Grades 1–5) access materials instantly.
  - *Alternatives Considered*: Anonymous Firebase auth tokens for students—unnecessary read overhead and potential rate-limit issues when public read rules on published PDFs are cleaner and faster.

- **Decision 2: Database & RBAC Enforcement (Firebase Firestore + Auth)**
  - *Chosen Approach*: Use Firestore with strict Eight-Pillar `firestore.rules`, a separate `/admins/{uid}` privilege collection, `/users/{uid}` public/private account state, and `/pdfs/{pdfId}` grade-indexed documents.
  - *Why*: Real-time updates when teachers upload or admins suspend accounts, atomic view counters via `increment(1)`, server-timestamp integrity (`request.time`), and security rules that cannot be bypassed even if client code is tampered with.
  - *Alternatives Considered*: Local SQLite or `localStorage`—rejected because multi-teacher public accounts, cross-device mobile testing, and real-time admin control require a real cloud database.

- **Decision 3: Google Drive Integration Without Server Redirect Loops**
  - *Chosen Approach*: Client-side Google Workspace OAuth (`signInWithPopup` + in-memory access token) paired with Google Picker API and Drive v3 REST API for PDF uploads and link-sharing.
  - *Why*: Dynamic preview URLs break server-side OAuth redirect URIs; client-side token auth works reliably in iframe/cloud environments while keeping teachers in full ownership of their PDFs in Google Drive.
  - *Alternatives Considered*: Storing raw PDF binary blobs inside Firestore—violates the 1MB document limit and misses the Google Drive opening requirement.

- **Decision 4: On-Device Webcam Tracking vs. External Tracking Servers**
  - *Chosen Approach*: Run MediaPipe HandLandmarker & FaceLandmarker locally in-browser via WebAssembly/WebGL alongside native Web Speech API (`SpeechRecognition`).
  - *Why*: Zero video frames ever leave the user's device (privacy-first for K-12), low latency (~30fps cursor smoothing), and zero backend compute cost.
  - *Alternatives Considered*: Streaming webcam frames to a backend API—too slow for real-time cursor/gaze control and raises unnecessary privacy concerns.

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

- **Architecture & Component Diagram**:

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                        Responsive Client Application                         │
│  (Fluid CSS Grid + @container Queries + Light/Dark Tokens + 44px Touch UI)   │
├──────────────────────┬──────────────────────────┬────────────────────────────┤
│  Public Student View │  Teacher Studio          │  Admin Command Center      │
│  • Grade 1–12 Ribbon │  • Public Self-Signup    │  • Account Directory       │
│  • Subject & Search  │  • Drive Picker & Upload │  • Suspend/Activate/Role   │
│  • PDF Preview Modal │  • Drive Link Validator  │  • All-Grade PDF Moderator │
│  • Open in Drive CTA │  • Manage Own PDFs       │  • Live Platform Metrics   │
└──────────┬───────────┴────────────┬─────────────┴─────────────┬──────────────┘
           │                        │                           │
           ▼                        ▼                           ▼
┌──────────────────────────────┐  ┌────────────────────────────────────────────┐
│ Hands-Free Accessibility HUD │  │ Cloud Services & Security Layer            │
│ • Web Speech Voice Engine    │  │ • Firebase Auth (Google Sign-In + Token)   │
│ • MediaPipe HandLandmarker   │  │ • Firestore DB (Eight-Pillar Rules RBAC)   │
│ • MediaPipe FaceLandmarker   │  │ • Google Drive v3 API & Picker Widget      │
│   (5-Pt Gaze + Blink Click)  │  │   (In-Memory OAuth Token, No LocalStorage) │
└──────────────────────────────┘  └────────────────────────────────────────────┘
```

- **Data Model & RBAC State**:
  - **Admin Privileges (`/admins/{uid}`)**: Trusted lookup documents confirming Admin status. Bootstrapped for the primary admin email (`coder.hacker.12.8@gmail.com`) and updatable by existing Admins when promoting/demoting users.
  - **Account Profiles (`/users/{uid}`)**: Stores `uid`, `displayName`, `email` (restricted in rules to owner + Admin via split/owner-admin read rule to protect PII), `role` (`teacher` | `admin`), `status` (`active` | `suspended`), `subjects` (bounded array $\le 8$), `gradesTaught` (bounded array of integers `1..12`), `bio`, `createdAt`, `updatedAt`. Public teacher display names for PDF attribution are stored directly on PDF records or a PII-free public summary so student browsing never exposes private user emails.
  - **Grade PDFs (`/pdfs/{pdfId}`)**: Stores `title`, `description`, `grade` (`1` to `12`), `subject`, `driveFileId`, `driveViewUrl`, `driveEmbedUrl`, `sourceType` (`drive_picker` | `drive_upload` | `drive_link`), `teacherUid`, `teacherName`, `status` (`published` | `archived`), `featured` (`boolean`), `viewCount` (`number`), `createdAt`, `updatedAt`.
  - **Security Rules Invariants**:
    - Students (unauthenticated) can `get` and `list` only `status == 'published'` PDFs, plus atomically increment `viewCount` by `+1` only (or via safe bounded update rule).
    - Publicly registered Teachers can `create`, `update`, and `delete` only their own PDFs **if and only if** their `/users/{uid}` document has `status == 'active'` (blocking suspended teachers at the database layer).
    - Users cannot self-assign `role: 'admin'` on creation (`role` must equal `'teacher'` unless verified in `/admins/{uid}`).
    - Admins have full read/write/moderation access across `/users`, `/admins`, and `/pdfs`.

- **Interactive Component & State Mapping**:
  - **Grade & Filter State**: Selecting a grade (1–12), subject pill-free segmented tab, or typing in the search bar executes a bounded Firestore query (`where('grade', '==', selectedGrade)`, `where('status', '==', 'published')`, `orderBy('createdAt', 'desc')`, `limit(24)`) with cursor-based "Load More" pagination.
  - **Drive Publishing Modal**: Switching between *Pick from Drive*, *Upload PDF*, and *Paste Link* validates OAuth token readiness (triggering Google Sign-In with Drive scopes if missing), confirms public link-sharing before changing Drive file permissions (`permissions.create` with `role: 'reader', type: 'anyone'`), and writes the validated Firestore record with loading/error states.
  - **Admin Action Handlers**: Suspending, promoting, demoting, or deleting an account opens a confirmation dialog describing the exact impact, commits atomic Firestore batch updates (e.g., updating `/users/{uid}` and `/admins/{uid}` together), and immediately updates all active views via Firestore listeners.
  - **Hands-Free Dispatch Engine**:
    - Voice transcripts, hand pinch coordinates, and calibrated iris gaze coordinates normalize into a single **Accessibility Pointer & Intent Bus**.
    - Target elements carry semantic `data-voice-cmd` and interactive focus attributes so voice commands (`"grade 8"`, `"open drive"`, `"scroll down"`, `"next"`) and virtual cursor clicks/dwells map identically to real button/card handlers without duplicating business logic.
