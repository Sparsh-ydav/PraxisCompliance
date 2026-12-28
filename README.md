# PraxisCompliance

**Student Prototype: Building Permit Pre-Submission Checks on Sample Data**

PraxisCompliance checks three sample blueprints against sample NBC 2016 clauses and shows the findings. The blueprints, clauses, reviewer patterns, applications and correction letters are all **sample data** in `fixtures/`. Do not rely on them for a real project.

**Uploaded drawings are not analyzed.** The server uses only the file's name, type and size. The name picks one of the three sample blueprints, and unrecognized file names cannot be checked.

> [!IMPORTANT]
> **Governance Notice**: PraxisCompliance calculates an **Approval Readiness Score** and highlights potential code violations for pre-submission remediation. **The system does not approve applications or issue building permits.** Final permit determinations and approvals are made exclusively by authorized human municipal building officials and plans examiners.

---

## Core Capabilities

### 1. Blueprint Evidence on Findings
Each finding cites a sample clause and can show the measurement behind it:
- **Citation**: The sample NBC 2016 clause (e.g. `NBC 2016 Part 4, Clause 4.10 & Part 8 Sec 1, Clause 9.11.2 — Minimum clear opening width: 500 mm / 20 inches`).
- **Evidence**: The preset element and dimensions from the sample blueprint (e.g. Window W2, basement bedroom, south wall: 16" × 22" net clear opening).

### 2. The Ripple Effect Simulation (Modular Provider Abstraction)
A change made to fix one finding can add another. The demo moves Window W2 on Blueprint B 300 mm east: the egress findings stay open, and a side setback finding is added.
- The simulation is rule-based. It changes the sample blueprint, reruns egress and setback rules, and compares the result with the saved sample findings. It does not call the AI.
- `MockRippleEffectSource` is the version in use, behind the `RippleEffectSource` provider abstraction.
- `LiveRippleEffectSource` is unfinished and switched off (`USE_LIVE_RIPPLE = false`).

### 3. Approval Readiness Score
A simple score based on the number of findings:
- Formula: `100 − (blocking_count × 20) − (advisory_count × 5)`, floored at `0`.
- Labeled in the app: *"A demo score based on the number of findings. It is not an approval decision."*

### 4. Reviewer Decision Support
- Shows a queue of sample applications, sorted by severity.
- Drafts sample letters that the reviewer can edit, sign off or reject. Nothing is sent.
- Records reviewer decisions in a session activity log, which is kept in memory and cleared on reload.

---

## Getting Started

Run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the application.

### AI Results
Set `GEMINI_API_KEY` in `.env.local` to get live AI results. Without it, or if the AI call fails, the app uses saved samples.

### Demo Workflows
- **Applicant Check**: Access `/app?tab=applicant` to check a sample blueprint or run the Ripple Effect demo on Blueprint B.
- **Reviewer Dashboard**: Access `/app?tab=reviewer` to try the sample review queue. The demo login accepts any email address and password.
