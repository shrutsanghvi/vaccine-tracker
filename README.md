# 💉 VaxTrack India — Immunization Dashboard

A multi-role vaccination tracker built on **India's National Immunization Schedule (UIP, MoHFW)**.

**Live demo:** https://shrutsanghvi.github.io/vaccine-tracker/

## Demo logins

| Role | Username | Password | What they can do |
|------|----------|----------|------------------|
| 🛡️ Admin | `admin` | `admin123` | Coverage overview, manage logins, all patients, call list, activity log, export CSV, reset demo |
| 🩺 Doctor | `doctor` | `doctor123` | Register patients, record vaccines given (batch no., date), edit / undo, see who is due today |
| 📞 Staff | `staff` | `staff123` | Today's call list (due + overdue), log call outcomes, reschedule visits, WhatsApp reminders, add/edit patients |
| 👨‍👩‍👧 Parent | `VT-1001` | `9876543210` | Parent / Patient tab → view & print the child's vaccination card |

## Features
- Full UIP schedule auto-generated from the child's date of birth (BCG, OPV, Hep B, Pentavalent, Rotavirus, fIPV, PCV, MR, JE, Vitamin A, DPT boosters, Td).
- Live status per dose: **Given / Due today / Overdue / Due soon / Scheduled / Age limit passed** — recalculated every day.
- Staff call list automatically updates when a doctor marks a dose as given or a call is rescheduled.
- 36 dummy patients generated relative to today's date so there is always realistic due/overdue data.

> **Note:** This is a trial/demo build. Data is stored in the browser (localStorage), so each device/browser has its own copy. Admin → *Reset demo data* restores the sample patients. For production use, connect it to a backend database.

## Run locally
Just open `index.html` in a browser — no build step required.
