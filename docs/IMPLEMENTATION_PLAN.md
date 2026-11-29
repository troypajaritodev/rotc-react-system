# MinSU-ROTC OPMS — System Implementation Plan

**System Title:** MinSU ROTC Office Personnel & Confidential Student Officer Evaluation System (`MinSU-ROTC OPMS`)  
**Target Institution:** Mindoro State University (MinSU) – ROTC Unit (Main/Victoria, Calapan, Bongabong)  
**Architecture:** Installable React Progressive Web App (PWA) + RESTful Backend API + Relational Database  
**Compliance:** Data Privacy Act of 2012 (Republic Act No. 10173) & MinSU DMST Administrative Policies

---

## 1. Pre-Development Institutional Decisions (Phase 0)

Before finalizing database constraints and workflow rules, confirm the following with the MinSU ROTC Commandant / designated representative:

1. **Required Duty Hours:** Official required hours per semester, midterm, and finals period.
2. **QR Attendance Authority:** Which roles generate rotating QR sessions and supervise scanning.
3. **Batch Approval Authority:** Whether Tactical Officers/Instructors or Office Supervisors hold final approval authority.
4. **Evaluation Policy:** Authorized evaluators per Student OP, multi-evaluator aggregation formula (average vs. weighted), and final score status classifications.
5. **RA 10173 Data Privacy Approval:** Consent notices, evaluator anonymization policy, and data retention schedule.

---

## 2. Recommended Repository Structure

```text
rotc-react-system/
├── docs/
│   ├── IMPLEMENTATION_PLAN.md
│   └── DATABASE_SCHEMA.md
├── client/                     # React + Vite + TypeScript PWA
│   ├── public/
│   │   ├── manifest.json
│   │   └── icons/
│   ├── src/
│   │   ├── app/                # Router, auth context, auto-lock provider
│   │   ├── components/         # Shared UI, masked score toggle, QR scanner
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── offices/
│   │   │   ├── attendance/     # QR, manual, corrections, offline queue
│   │   │   ├── tasks/          # Daily accomplishments & merit/demerit
│   │   │   ├── approvals/      # Individual & batch approval
│   │   │   ├── evaluations/    # Masked confidential evaluation portal
│   │   │   ├── clearance/      # Semester clearance & QR certificates
│   │   │   └── reports/        # A4 DTR, PDF/Excel exports, audit logs
│   │   ├── lib/
│   │   │   ├── db/             # IndexedDB offline queue (idb)
│   │   │   └── api/            # API client with offline fallback
│   │   └── sw.ts               # Service Worker (Workbox)
│   └── package.json
├── server/                     # Node.js + Express + TypeScript API
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/         # JWT auth, RBAC, audit logger, rate limit
│   │   ├── modules/            # Domain controllers & services
│   │   ├── prisma/             # Schema & migrations (or SQL migrations)
│   │   └── utils/              # Duty-hour calculator, QR token signer
│   └── package.json
├── MinSU_ROTC_OPMS_System_Blueprint-v3.docx
└── README.md
```

---

## 3. Phased Development Plan

### Phase 1 — Foundation, RBAC & Multi-Campus Setup
**Goal:** Establish authentication, strict role-based access control, multi-campus data scoping, and office/schedule management.

- **Database & Auth:**
  - Implement tables: `campuses`, `users`, `roles`, `user_roles`, `permissions`, `role_permissions`, `offices`, `office_assignments`, `duty_schedules`, `academic_periods`.
  - Password hashing (`bcrypt`/`argon2`), JWT/HTTP-only session cookies, session expiration, and account activation/deactivation.
- **RBAC Enforcement:**
  - Backend middleware enforcing role + permission matrix.
  - Strict separation: `System Administrator` cannot access confidential evaluation endpoints or tables.
- **Features:**
  - Multi-campus management (`Main/Victoria`, `Calapan`, `Bongabong`).
  - Cadet military profile attributes (`cadet_rank`, `designated_position`, `course_year_section`, `student_id`, `serial_number`).
  - Office categories (`Commandant`, `S1`, `S2`, `S3`, `S4`, `S7`) and conflict-free active `office_assignments`.
  - Academic period configuration (academic year, semester, midterm/finals dates, `required_hours`).

**Exit Criteria:** All 6 roles can authenticate, view only permitted routes/APIs, and Admin/S1 can assign Student OPs to offices and schedules.

---

### Phase 2 — Attendance, Offline PWA & Duty-Hour Engine
**Goal:** Enable reliable attendance capture (online and offline) and accurate duty-hour calculation.

- **QR Attendance:**
  - Generate session-specific, short-lived signed QR tokens (`attendance_sessions` with `session_token_hash` and `session_expiry`).
  - Mobile camera scanning (`html5-qrcode` / `jsQR`) validating account, active session, and valid `office_assignment`.
- **Manual Attendance & Corrections:**
  - Manual time-in/time-out form requiring a reason and authorized verification.
  - `correction_requests` workflow that preserves `original_time_in` and `original_time_out` (never silently overwrites `duty_logs`).
- **PWA Offline Resilience:**
  - `manifest.json` + Workbox Service Worker (`Cache-First` for app shell, `Network-First` for API).
  - IndexedDB offline queue storing draft attendance/task logs during connectivity drops; auto-syncs on reconnect with a `Pending Sync / Late Entry` flag requiring supervisor verification.
- **Automatic Duty-Hour Computation:**
  - Separate **provisional hours** (pending) from **verified hours** (approved only).
  - Prevent duplicate/overlapping `duty_logs` from crediting overlapping hours.
  - Compute daily, weekly, monthly, midterm, finals, and semester totals + remaining hours and completion percentage.

**Exit Criteria:** Student OPs can log attendance via QR, manual entry, or airplane-mode offline queue; duty-hour totals update accurately only upon approval.

---

### Phase 3 — Task Accomplishments, Merit/Demerit & Approvals
**Goal:** Digitize daily office task verification, cadet merit/demerit encoding, and individual/batch approvals.

- **Task & Merit/Demerit Management:**
  - Configurable `task_presets` per office (S1, S3, S4, S7, etc.) + custom task descriptions and optional supporting attachments.
  - Supervisor verification, rejection, revision, and resubmission (`duty_tasks`, `task_verifications`).
  - Structured `merit_demerit_logs` with automatic `encoded_by` attribution and supervisor verification.
- **Individual & Batch Approval:**
  - Individual review: inspect attendance + accomplishments, approve/reject with remarks.
  - Batch approval (`approval_batches`, `approval_batch_items`): filter pending logs by student, office, or date; exclude incomplete/rejected records; record per-item `duty_approvals` preserving individual approver identity, timestamp, and status.

**Exit Criteria:** Supervisors/Instructors can verify tasks, encode merits/demerits, and batch-approve eligible duty logs with full per-record auditability.

---

### Phase 4 — Confidential Evaluation & Anti-Shoulder-Surfing Privacy
**Goal:** Deliver a secure, privacy-hardened evaluation module compliant with RA 10173.

- **Weighted Evaluation Engine:**
  - 5-point rating scale across standardized criteria:
    - Punctuality and Attendance (`20%`)
    - Task Execution and Initiative (`25%`)
    - Military Bearing and Discipline (`20%`)
    - Communication and Teamwork (`15%`)
    - Confidentiality and Integrity (`20%`)
  - Support multiple independent evaluators per Student OP (`op_evaluations`, `evaluation_scores`) without overwriting each other.
  - Submission locking (`evaluation_status = submitted/locked`); edits require authorized review + audit log entry.
  - Commandant-controlled release (`evaluation_releases`).
- **Privacy & Anti-Shoulder-Surfing Controls:**
  - Default numeric score masking (`***` toggle) in shared-PC views.
  - Automatic session quick-lock after **2–3 minutes of inactivity**.
  - Mobile-first evaluator layout for discreet smartphone rating.
  - Backend DTO filtering: Student OP endpoints return **only** final numerical score and status—never `evaluator_id` or `confidential_remarks`.

**Exit Criteria:** Instructors can submit locked evaluations discreetly; Commandant can release results; Student OPs see only final score/status; unauthorized API calls are blocked.

---

### Phase 5 — Clearance, Official Reporting, Notifications & Audit
**Goal:** Consolidate semester outputs into official MinSU-DMST documents, notifications, and immutable audit logs.

- **End-of-Semester Office Clearance:**
  - Consolidate verified duty hours, completed tasks, S4 equipment accountability, and evaluation completion into `office_clearances` (`Cleared`, `Pending Hours`, `For Remedial`).
  - Printable A4 MinSU-DMST Duty Logsheets / DTRs and Semester Clearance Certificates with tamper-evident `verification_hash` QR codes.
- **Reports, Notifications & Audit:**
  - Dashboard analytics + PDF and Excel (`.xlsx`) exports scoped by role.
  - In-app `notifications` for assignments, approvals, rejections, corrections, and score releases.
  - Immutable `audit_logs` capturing logins, attendance edits, approvals, evaluation submissions/access, exports, permission changes, and backups.
  - System Administrator backup/restore tools (`system_settings` + DB dump/restore).

**Exit Criteria:** End-to-end semester lifecycle from assignment to printable QR-verified clearance certificate works with full audit traceability.

---

### Phase 6 — Testing, Security Hardening & Production Deployment
**Goal:** Validate correctness, security, PWA behavior, and institutional readiness.

- **Functional & Data Accuracy Testing:** Verify overlap prevention, provisional vs. verified hours, weighted evaluation math, and midterm/finals summaries.
- **Security Testing:** Verify RBAC/IDOR protection on evaluation APIs, score masking, 3-minute auto-lock, password hashing, and audit log immutability.
- **PWA & Offline Testing:** Verify `Add to Home Screen` / Desktop install on Android, iOS Safari, Windows, and macOS; test airplane-mode queuing and background sync; test camera QR scanning.
- **User Acceptance Testing (UAT):** Conduct UAT with MinSU ROTC Commandant, Tactical Officers, S1 Admin, Supervisors, and Student OPs; incorporate feedback.
- **Deployment:** Deploy frontend and backend over **HTTPS (SSL/TLS)** (required for Service Workers and `MediaDevices` camera access).
