# EduPulse AI — Complete School WhatsApp Automation Suite

A production-ready, white-labelable school management & WhatsApp automation system built for private K-12 schools.

## Features Automated End-to-End

1. **24×7 Admission Inquiry Bot & Lead Capture**
   - Instant auto-replies on WhatsApp for **Fee Structure**, **Classes & Curriculum**, **Bus & Transport Routes**, **Campus Facilities**, and **Admission Process** (English + Hinglish intent recognition + optional Gemini AI fallback).
   - Step-by-step conversational lead capture (Parent Name, Student Name, Class, Transport Area, Preferred Callback/Visit Slot).
   - Automatic generation of a pre-filled **Online Admission Form** (`/apply/:token`) sent directly to parents on WhatsApp.
   - Instant WhatsApp & Dashboard notification to the school's **Admissions Department**.
2. **Daily Homework Automation**
   - Teachers upload homework with PDF/image attachments; parents of that class automatically receive WhatsApp alerts.
3. **Exam Schedules, Auto-Reminders & Exam Sheets / Worksheets**
   - Automated cron scheduler dispatches exam date, timing, room, and syllabus reminders (7 days before, 2 days before, and exam morning).
   - Teachers upload question papers, worksheets, and answer keys for instant class-wide WhatsApp sharing.
4. **Daily Diary, Notices, Holidays, PTM Schedules & Events**
   - Immediate or scheduled WhatsApp broadcasts to the entire school or specific classes.
5. **Exam Results & Personalized Digital Report Cards**
   - Subject-wise marks entry with auto-calculated totals, percentages, and grades.
   - Personalized WhatsApp marks card + printable public **Digital Report Card** (`/report-card/:token`).
6. **Fee Ledger, Receipts & Automated Fee Reminders**
   - Single or class-wide invoice generation, automated upcoming due & overdue WhatsApp reminders, and instant payment receipts.
7. **Built-In Live WhatsApp Simulator + Real Meta Cloud API / Twilio Support**
   - Test every flow immediately in the built-in Parent Phone Simulator, then switch to **Meta WhatsApp Cloud API** or **Twilio** in **School & API Setup**.

## Local Development

```bash
npm install
npm run dev
```

- Frontend runs on `http://localhost:5173`, API on `http://localhost:4000`.
- When `DATABASE_URL` is omitted locally, an embedded PostgreSQL database (`@electric-sql/pglite`) automatically persists data to `./data/pgdata` with **zero dummy data**.

## First-Time Setup & User Roles

On first launch (when no users exist), opening `/login` launches the **First-Time School Setup Wizard** to create your **Admin** account and **School Profile**.

- **Admin (`admin`)**: Principal / School Owner — full control over school fees, bus routes, facilities, WhatsApp API setup, staff creation, scheduler, and all modules.
- **Admission Desk (`admission`)**: Counselor — manages WhatsApp Bot & Inbox, Admission Leads, and student enrollment.
- **Teacher (`teacher`)**: Faculty — publishes daily homework, exam schedules, exam sheets/worksheets, daily diary/notices/PTMs, and subject-wise marks.
- **Accounts (`accounts`)**: Accountant — creates fee invoices, records fee payments (auto-sending receipts), and manages fee reminders.
- **Parents & Students**: Do **not** need app logins — they interact directly via **WhatsApp** plus public `/apply/:token` and `/report-card/:token` links.

## Production Deployment

### Render (Blueprint — 1-Click via `render.yaml`)
- Push this repo to GitHub (`main` branch).
- In Render Dashboard → **New +** → **Blueprint**, select your repo.
- Render automatically provisions both the Node.js web service (`edupulse-school-automation`) and managed PostgreSQL (`edupulse-db`), sets `DATABASE_URL` + `JWT_SECRET`, runs `npm install --include=dev && npm run build`, and starts `npm start`.

### Railway
- Build command: `npm run build`
- Start command: `npm start`
- Attach a Railway **PostgreSQL** database (`DATABASE_URL=${{Postgres.DATABASE_URL}}`) and set `JWT_SECRET`.
- Connect Meta WhatsApp Webhook URL: `https://<your-domain>/api/webhooks/whatsapp`
