# OGWAMA Insider — prototype

Frontend-only prototype of the agency-side ("insider") platform for the Ogun State Waste Management Agency,
built from `../Ogun Waste Digitization Project Brief and Requirements Specification.pdf`. Same stack and design
language as the OGPDPA dashboard prototype, recoloured with the OGWAMA mark: sun yellow primary (dark text on yellow), leaf green for headline cards and success, ember red reserved for alerts and pins.

## Run

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # production build / type check
```

First load generates ~5½ months of simulated operations (1 Jul 2026 pilot → today) in the browser and stores
it in IndexedDB (`ogwama-insider`). Every action after that persists.

## What's simulated

One engine (`src/lib/sim.ts`) produces both history and the live feed. It steps the clock forward and:
issues monthly bills as wards go live (pilot: Ibara I + Sango, then LGA waves Sep–Dec), takes payments by channel
with e-service charge + provider fee and exact kobo split, runs PSP settlement every 2 working days, schedules and
resolves pickup rounds (on-time / late / missed → SLA breach), logs dump-site gate entries (with tonnage leakage for
weak PSPs), routes complaints with SLA timers and escalation, moves enforcement cases to a final outcome, uploads
field-collection batches with remittance windows (and blocks repeat offenders), raises reconciliation exceptions,
manifests and outreach.

Seeded scenarios: a suspended PSP (wards flagged for reassignment), licences expiring/in grace, a PSP blocked for
overdue remittances, 2 new registrations + 1 renewal, a pending reassignment override, a pending tariff and split
change awaiting dual approval, coverage gaps, duplicates in the merge queue.

## Prototype controls (bottom-right)

- **Active role** — 12 roles from §3.2; pick the second user of a role for dual approval, or an officer to change ward scope.
- **Run live** — streams payments, webhooks, pickups, gate entries, complaints, cases (5 min – 3 h of sim time per tick).
- **+1 day / +7 days** — time travel; dashboards, SLAs, settlements and licence states follow.
- **Open a QR premises page** — the resident side (`/qr/<property-id>`): pay with fee disclosure, confirm/dispute pickup, complain (EN / Yorùbá / Pidgin).
- **Reset data / Export JSON.** Hide the panel with `NEXT_PUBLIC_DEV_TOOLS=false`.

`window.__ogwama` exposes the store for scripted demos.

## Modules → pages

| Page | Requirements |
| --- | --- |
| Overview | M15 executive dashboard, ward drill-down, §1.5 success measures, live feed |
| Service map | M04 allocation by PSP/category, no-overlap block, director override, scenario tool, gap alerts, history |
| PSPs & fleet | M02 registry, verification checklist → director approval (SoD), renewals with last 4 scorecards, vehicle registry |
| Premises register | M05 register, enumeration with occupant + owner/landlord capture (name, phone, email, who gets billed) and map pin picker (zoom to street level, simulated device GPS fix, neighbours within the duplicate radius highlighted), enumeration progress, duplicate merge queue, estates/CDCs, QR stickers |
| Pickups | M07 today's rounds, SLA breaches, disputes, published schedules |
| Complaints | M09 intake, routing, SLA, escalation, timeline |
| Dump sites | M10 gate log (registry check), tonnage reconciliation, scavengers |
| Collections & settlement | M06 money flow, payments + webhook replay, settlement calendar, reconciliation, field batches, arrears, refunds |
| Enforcement | M11 case workflow to single final outcome, ward-limited officers |
| Industry & recycling | M03/M13 designated vendors, two-party manifests, flags, recycling centres, **enlist industry**, enlistment requests, vendor licence applications |
| PSP performance | M14 scorecards and league table |
| Reports | §3.7 report catalogue, CSV export, print/PDF |
| Configuration / Audit | M16 tariffs & splits (two approvers), e-service charge & waivers, SLAs/timers, staff, audit log |

## Partner portal & self-registration (FR-003)

Sign in at `/login` → **Partners & companies** (or switch from the prototype controls). One entry point, `/portal`;
what you see depends on the company type and the account role (admin / staff user / driver / gatekeeper).

| Partner | Portal |
| --- | --- |
| PSP admin / staff | Overview with service-area map and scorecard, pickups (driver app), publish schedules (FR-070), register vehicles (FR-011, no double registration), settlement statements and field remittances, dispute evidence (FR-074), licence renewal with online fee (FR-013/014), team |
| PSP driver | Today's route only; confirm with served count, weight, photo; outside the window needs a reason code (FR-072) |
| Waste vendor | Manifests to confirm / record purchases, designated industries, compliance flags, licence renewal |
| Industry admin | Invoices with fee disclosure and payment (FR-062), recyclables handovers (non-designated vendor → flag, FR-021), designated vendors, disposal pickups |
| Estate / CDC / market | Member premises (link by property ID, one parent at a time, dated — FR-043), bulk payment allocated oldest-first with remainder to Finance review (FR-057), resident notices (FR-122) |
| Dump-site gatekeeper | Gate entry by plate / tag (unregistered refused, FR-101), today's log with linked corrections (FR-102), scavenger registry (FR-105) |

Every company admin can add/remove sub-users. `/register` lets PSPs, vendors, industries and estates/CDCs/markets apply
online (mandatory documents block submission). Applications land in the staff queues — PSPs → PSPs & fleet ›
Applications, vendors and industries → Industry & recycling, estates/CDCs → Premises register › Estates, CDCs & markets —
and the applicant sees progress in the portal meanwhile. One pending application of each kind is seeded.

## Notes & assumptions

- **Map**: LGA boundaries are real (geoBoundaries NGA ADM2, CC BY 4.0). **Ward polygons are illustrative** — each LGA is
  split into its ward count with relaxed Voronoi cells (`scripts/build-wards.mjs`). Swap in the official ward GIS layer (INT-05).
- Tariffs (₦2,000 residential / ₦10,000 commercial / ₦3,000 market stall / ₦15,000 institutional / ₦150,000 industrial per unit
  per month), splits (80/20 … 60/40), e-service 1% capped ₦2,000, Paystack-style provider fee — all placeholders from the brief.
- Premises volumes are pilot-scale; all names (staff, PSPs, vendors, industries, residents) are fictional.
