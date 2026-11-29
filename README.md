# MinSU-ROTC Office Personnel & Confidential Student Officer Evaluation System (MinSU-ROTC OPMS)

An installable **React Progressive Web App (PWA)** designed for **Mindoro State University (MinSU) – ROTC Unit** (multi-campus ready: Main/Victoria, Calapan, and Bongabong) to digitize office personnel management, QR/manual attendance, automatic duty-hour computation, task accomplishment & merit/demerit logging, digital approvals, confidential student officer evaluations, and end-of-semester office clearance in compliance with **RA 10173 (Data Privacy Act of 2012)**.

---

## Documentation

- **System Blueprint**: [MinSU_ROTC_OPMS_System_Blueprint-v3.docx](./MinSU_ROTC_OPMS_System_Blueprint-v3.docx)
- **Implementation Plan**: [docs/IMPLEMENTATION_PLAN.md](./docs/IMPLEMENTATION_PLAN.md)
- **Database Design**: [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md)

---

## Core Capabilities

1. **Multi-Campus & Cadet Profile Management** — Supports Main/Victoria, Calapan, and Bongabong campuses, Cadet Rank (`C/2LT`, `C/CPT`, `SGT`, etc.), Designated Office Position, Course/Year/Section, and Student ID/Serial Number.
2. **Role-Based Access Control (RBAC)** — Enforces strict separation of duties across 6 roles:
   - Commandant / Head Officer
   - Tactical Officer / Instructor
   - ROTC Admin / S1 Personnel
   - Office Supervisor
   - Student Office Personnel (Student OP)
   - System Administrator *(no automatic access to confidential evaluation contents)*
3. **QR & Offline-Capable Attendance (PWA)** — Rotating/session-specific QR attendance via device camera (`MediaDevices` API), manual attendance with reason/verification, plus IndexedDB offline draft queuing and Service Worker background sync (`Pending Sync / Late Entry`).
4. **Automatic Duty-Hour Engine** — Computes provisional vs. officially verified hours (daily, weekly, monthly, midterm, finals, semester) with overlap prevention.
5. **Tasks, Merit/Demerit & Digital Approvals** — Office task presets (`Commandant`, `S1`, `S2`, `S3`, `S4`, `S7`), merit/demerit encoding, individual and batch approval preserving per-record approver identity and timestamp.
6. **Confidential Evaluation & Anti-Shoulder-Surfing Privacy** — 5-point weighted evaluation scale, multiple independent evaluators, submission locking, Commandant-controlled release, numeric score masking (`***` toggle), 2–3 minute inactivity auto-lock, and mobile-first evaluator UI.
7. **End-of-Semester Clearance & Official Reporting** — Consolidated clearance status (`Cleared`, `Pending Hours`, `For Remedial`), QR-verified printable A4 MinSU-DMST DTRs and Clearance Certificates, and PDF/Excel exports.

---

## Proposed Technology Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React (Vite + TypeScript), React Router, Tailwind CSS |
| **PWA & Offline** | Web App Manifest (`manifest.json`), Service Worker (Workbox), IndexedDB (`idb`) |
| **QR Generation & Scanning** | `qrcode.react` (server-issued dynamic token) + `html5-qrcode` / `jsQR` |
| **Backend API** | Node.js + Express (REST API) with JWT/Session Auth & RBAC Middleware |
| **Database** | MySQL or PostgreSQL |
| **Reports & Exports** | `jsPDF` / `@react-pdf/renderer`, SheetJS (`xlsx`) |
| **Hosting** | HTTPS-enabled Cloud or University Server (SSL/TLS required for Service Worker & Camera API) |

---

## Development Roadmap

See [docs/IMPLEMENTATION_PLAN.md](./docs/IMPLEMENTATION_PLAN.md) for the full 6-phase implementation plan, module specifications, security controls, and testing checklist.
