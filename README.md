# EduPulse AI — WhatsApp-First School Automation & ERP Platform

**Live Production Deployment (Web + PWA):**  
👉 **[https://edupulse-school-automation-production.up.railway.app/](https://edupulse-school-automation-production.up.railway.app/)**

EduPulse AI is a complete private K-12 school communication, attendance, fee billing, and WhatsApp automation system. Parents and students interact **directly on WhatsApp** (plus clean public links for admission forms, report cards, and fee receipts — no extra parent app login required), while Principals, Teachers, Admissions, and Accounts staff manage everything from a role-scoped **Web Portal, Installable PWA, and Android App**.

---

## Core Modules & Automation

### 1. 24×7 AI WhatsApp Admission Bot & Lead CRM (`/whatsapp`, `/admissions`)
- Automatically answers parent inquiries in **English & Hinglish** for **Fee Structure**, **Classes & Timings**, **Bus/Transport Routes**, **Campus Facilities**, and **Admission Process** (with optional **Google Gemini** freeform Q&A fallback).
- Captures interested leads step-by-step (Parent Name, Student Name, Applying Class, Transport Locality, Preferred Visit/Callback Slot).
- Automatically generates and sends a pre-filled **Online Admission Form** (`/apply/:token`) on WhatsApp and alerts the Admissions Desk.

### 2. Daily Class Attendance & Absentee Alerts (`/attendance`)
- **30-Second Roll Call:** Pre-filled defaults + 1-tap **Mark All Present** + `Present`, `Absent`, `Late`, `Leave` controls and notes.
- **Targeted Absentee Safety Alerts:** Sends an instant WhatsApp Attendance Alert **only when a student is marked `Absent`** (anti-spam `parent_notified` flag prevents duplicate alerts on re-saves; marking `Present` sends zero alerts).
- **Automatic Report Card Attendance Sync:** Attendance percentage is computed live from recorded attendance days (`GET /api/attendance/summary`).

### 3. Smart Hinglish Two-Way Parent Leave Requests & Audit Lock (`/attendance`)
- When a registered parent replies on WhatsApp in natural English or Hinglish (e.g., *"Leave tomorrow due to fever"*, *"Aaj chuti pr hai tabiyat kharab hai"*, *"2 days leave"*, or a casual follow-up reason within 24 hours of an absent alert), the bot logs a pending leave request directly to that student's assigned **Class Teacher** without creating false admission leads.
- Supports **Attendance Verification Alerts** if a parent replies that their child actually attended school, and **polite acknowledgments** for casual replies (*"Ok thanks"*).
- **Tamper-Proof Approved Leave Lock (`locked_leave`):** Once a parent's WhatsApp leave request is approved, both the Attendance Roll Call UI (status buttons & note field disabled with a `Locked (Parent WhatsApp Leave)` badge) and backend API (`403` on edits / `409` on re-review) prevent accidental or unauthorized modifications for audit safety.

### 4. Principal Daily Compliance Tracker (`/`)
- Live Admin dashboard table displaying every class's today status: **active students**, **attendance marking progress & absent count**, **daily homework uploads**, and **pending leave count**.

### 5. Early Pickup & Digital Gate Pass Verification (`/gate-pass`)
- Generates unique `GP-...` gate pass codes capturing the authorized escort's name, relation, phone, reason, timestamp, and verifying staff member — while sending an immediate **WhatsApp safety confirmation** to the registered parent.

### 6. Daily Homework, Exams, Worksheets & Diary Broadcasts (`/homework`, `/exams`, `/notices`)
- **Daily Homework:** Teachers upload homework with PDF/image attachments; parents of that class are notified automatically on WhatsApp.
- **Exams & Auto-Reminders:** `node-cron` scheduler automatically sends exam reminders with date, time, room, and syllabus, plus direct PDF/worksheet sharing.
- **Diary, Notices & PTM Schedules:** Immediate or scheduled WhatsApp broadcasts (`class`-scoped for Teachers, whole-school or class-wide for Admin).

### 7. Results & Shareable Digital Report Cards (`/results`, `/report-card/:token`)
- Subject-wise marks entry with auto totals, percentage, grades, auto-synced attendance percentage, WhatsApp summary dispatch, and printable public report cards.

### 8. Fee Ledger, Automated Reminders & Printable Fee Receipts (`/fees`, `/receipt/:token`)
- Single or class-wide invoice generation, automated due/overdue reminders via `node-cron`, payment logging, WhatsApp receipts, and shareable printable PDF/HTML receipts at `/receipt/:token`.

---

## Staff Roles & Class-Level Privacy (Option A Isolation)

On first launch (with an empty database), `/login` opens the **First-Time School Setup Wizard** to create the Admin account and school profile.

| Role | Access Scope |
| :--- | :--- |
| **Admin / Principal (`admin`)** | Full control: School Profile, Fee/Transport Knowledge Base, WhatsApp/Twilio/Meta API setup, Staff creation & Class Assignments, Compliance Tracker, Global WhatsApp Logs, Scheduler. |
| **Teacher (`teacher`)** | Strictly isolated to classes assigned by Admin via `teacher_classes`: can only view/manage Students, Attendance, Leave Requests, Homework, Exams, Worksheets, Class Notices, Results, and Gate Passes for their own assigned classes. |
| **Admission Desk (`admission`)** | WhatsApp Bot & Live Inbox, Admission Leads CRM, Early Pickup Gate Passes, Student Directory. |
| **Accounts (`accounts`)** | Fee Invoices, Payment Receipts, Fee Reminders, Automation Logs, Scheduler triggers (read-only student directory). |

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7, Lucide Icons
- **Backend:** Node.js (`>=22.12.0`), Express 4, Zod, JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `node-cron`
- **Database:** PostgreSQL (`pg`) in production; embedded `@electric-sql/pglite` locally when `DATABASE_URL` is omitted (persisted to `./data/pgdata`)
- **Mobile & PWA:** Capacitor 7 (`android/`, App ID `in.edupulse.schoolapp`), Web App Manifest & Service Worker (`public/manifest.webmanifest`, `public/sw.js`)
- **WhatsApp Integrations:** Twilio WhatsApp API (Sandbox & Paid Production Sender with `twilio_content_sid` + `StatusCallback` tracking), Meta WhatsApp Cloud API, Built-In Simulator, Optional Gemini (`gemini-2.0-flash`)

---

## Branches & Platform Editions

| Branch | Edition | Purpose |
| :--- | :--- | :--- |
| **`main`** | Single-Tenant Cloud App + PWA + Android APK | Dedicated instance per school — live on [Railway](https://edupulse-school-automation-production.up.railway.app/) with GitHub Actions Android APK builds (`.github/workflows/android-apk.yml`). |
| **`render-multi-tenant`** | Multi-Tenant B2B SaaS Platform | Single-server multi-school SaaS with **Super Admin** workspace manager, per-school onboarding links (`/onboard/:token`), per-school webhooks (`/api/webhooks/whatsapp/:slug`), strict `school_id` data isolation, and `render.yaml` Blueprint. |

---

## Local Development

```bash
npm install
npm run dev
```

- **Web Client:** `http://localhost:5173`
- **API Server:** `http://localhost:4000`
- Leaving `DATABASE_URL` blank automatically starts embedded PostgreSQL (`@electric-sql/pglite`) with zero dummy data.

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Run Vite dev server + Express API concurrently with hot reload |
| `npm run typecheck` | Typecheck both client (`tsconfig.json`) and server (`tsconfig.server.json`) |
| `npm run build` | Build production client (`dist/client`) and server (`dist/server`) |
| `npm start` | Start production server (`node dist/server/index.js`) |
| `npm run build:mobile` | Build web assets and sync into Capacitor Android project (`android/`) |

---

## Environment Variables

See [`.env.example`](.env.example) for all options:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `JWT_SECRET` | Yes (Prod) | Secret key for signing JWT staff auth tokens |
| `DATABASE_URL` | Yes (Prod) | PostgreSQL connection string (omit locally to use PGlite) |
| `PORT` | No | Server port (defaults to `4000`) |
| `APP_BASE_URL` | No | Public HTTPS origin (auto-detected from proxy headers if omitted) |
| `WHATSAPP_PROVIDER` | No | `simulator` (default), `twilio`, or `meta` |
| `WHATSAPP_VERIFY_TOKEN` | No | Meta webhook verification token (default `edupulse-verify-2026`) |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_WHATSAPP_NUMBER` | No | Can also be configured anytime from Admin **School & API Setup** |
| `GEMINI_API_KEY` | No | Optional Gemini key for freeform AI parent Q&A fallback |

---

## Production Setup & Webhooks

- **Live Deployment:** `https://edupulse-school-automation-production.up.railway.app/`
- **Health Check:** `GET /api/health`
- **WhatsApp Incoming & Status Webhook (`POST` / `GET`):**  
  `https://edupulse-school-automation-production.up.railway.app/api/webhooks/whatsapp`
  - **Twilio Sandbox / WhatsApp Sender:** Set **When a message comes in** and **Status callback URL** to the webhook URL above (`HTTP POST`).
  - **Meta Cloud API:** Subscribe to `messages` with your Webhook Verify Token from **School & API Setup**.
- **Android APK Build:** Pushing to `main` (or triggering **Build Android APK** manually via `workflow_dispatch`) compiles `EduPulse-School-Android.apk` in GitHub Actions artifacts (`.github/workflows/android-apk.yml`).
