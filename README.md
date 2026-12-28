# EduPulse AI — School Automation & WhatsApp ERP

**Live Deployment:** [https://edupulse-school-automation-production.up.railway.app/](https://edupulse-school-automation-production.up.railway.app/)

EduPulse AI is a WhatsApp-first school communication and ERP automation platform for private K–12 schools. It automates parent engagement directly on WhatsApp while giving Principals, Teachers, Admissions, and Accounts staff a unified Web Portal, Installable PWA, and Android App.

## Overview

- **24×7 WhatsApp Admission Bot:** Automatically answers parent inquiries (fees, classes, bus routes, facilities, admission process), collects applicant details, and sends pre-filled online admission forms.
- **Classroom & Academic Automation:** Class-scoped distribution of daily homework (with attachments), exam reminders, worksheets, diary notes, PTM notices, and digital report cards on WhatsApp.
- **Attendance, Leave Requests & Gate Passes:** Quick daily roll call with automated absentee alerts, two-way Hinglish/English parent leave approvals, and early-pickup gate pass verification alerts.
- **Fees & Digital Receipts:** Invoice generation, automated due/overdue reminders, and shareable printable fee receipts.
- **Principal Compliance & Privacy:** Role-based access (`Admin`, `Teacher`, `Admission`, `Accounts`) with strict teacher-to-class isolation and a live daily class compliance overview.

## Tech Stack & Editions

- **Stack:** React, TypeScript, Vite, Tailwind CSS, Node.js, Express, PostgreSQL (`@electric-sql/pglite` locally), Capacitor (Android), Twilio & Meta WhatsApp APIs.
- **Branches:**
  - `main` — Single-school deployment (Railway Web/PWA + GitHub Actions Android APK).
  - `render-multi-tenant` — Multi-tenant B2B SaaS edition with a Super Admin console and Render Blueprint.

## Quick Start

```bash
npm install
npm run dev
```

Runs Vite on `http://localhost:5173` and the API server on `http://localhost:4000` (uses embedded PGlite automatically when `DATABASE_URL` is omitted).
