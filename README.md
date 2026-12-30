# PraxisCompliance

**Student Prototype: Building Permit Pre-Submission Checks on Sample Data**

PraxisCompliance checks three sample blueprints against sample NBC 2016 clauses and shows the findings. The blueprints, clauses, reviewer patterns, applications and correction letters are all **sample data** in `fixtures/`. Do not rely on them for a real project.

**Uploaded drawings get a map, not a compliance check.** The app shows the rooms, doors and windows Google Gemini finds in your drawing. The compliance check always uses one of the three sample blueprints.

> [!IMPORTANT]
> **Governance Notice**: PraxisCompliance calculates an **Approval Readiness Score** and highlights potential code violations for pre-submission remediation. **The system does not approve applications or issue building permits.** Final permit determinations and approvals are made exclusively by authorized human municipal building officials and plans examiners.

---

## Core Capabilities

### Interactive Map of Your Drawing
Upload a floor plan (PDF, PNG, JPG or WebP) to pan, zoom and select its rooms, doors and windows.
1. The browser turns the page into an image (`lib/blueprint-file.ts`).
2. Gemini returns the rooms, doors and windows it sees (`app/api/blueprint-map/route.ts`).
3. The browser lines the rooms up with the walls in the drawing (`lib/snap-to-walls.ts`).
4. It checks the doors and windows against the gaps drawn in those walls (`lib/wall-openings.ts`). It adds ones the AI missed and drops ones drawn as solid wall. Where the drawing is unclear, the AI's answer stays.
5. If the rooms don't fit the drawn walls (`lib/wall-fit.ts`), a second Gemini model reads the page too, and the better fit is used.
6. It shows the map (`app/components/BlueprintMap.tsx`).

The map is an AI reading and can be wrong. If the AI can't read a drawing, the app says so and never shows a made-up map. Each page uses one Gemini request, or up to four if a request fails or the rooms don't fit the walls. On Gemini's free tier, Google can use the image to improve its products and people may see it, so do not upload private drawings.

### 1. Blueprint Evidence on Findings
Each finding cites a sample clause and can show the measurement behind it:
- **Citation**: The sample NBC 2016 clause (e.g. `NBC 2016 Part 4, Clause 4.10 & Part 8 Sec 1, Clause 9.11.2 — Minimum clear opening width: 500 mm / 20 inches`).
- **Evidence**: The preset element and dimensions from the sample blueprint (e.g. Window W2, basement bedroom, south wall: 16" × 22" net clear opening).

### 2. The Ripple Effect Simulation (Modular Provider Abstraction)
Each sample blueprint has one change to try (`lib/what-if.ts`): moving a window on Blueprints A and B, which adds a side setback finding, and narrowing the addition on Blueprint C, which removes one.
- The simulation is rule-based and does not call the AI. It changes the sample blueprint, reruns egress and setback rules, and updates the score from the findings on screen.
- `MockRippleEffectSource` is the version in use, behind the `RippleEffectSource` provider abstraction.
- `LiveRippleEffectSource` is unfinished and switched off (`USE_LIVE_RIPPLE = false`).

### 3. Approval Readiness Score
A simple score based on the number of findings:
- Formula: `100 × 0.8^blocking_count × 0.95^advisory_count`, rounded. Each finding takes a share of what is left, so one more problem always lowers the score.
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
Set `GEMINI_API_KEY` in `.env.local` to get live AI results. Without it, or if the AI can't answer, the compliance check uses saved samples and logs the reason on the server. The map has no saved sample, so it needs the key.

The main model is `gemini-3.5-flash-lite`. If it fails, `gemini-3.1-flash-lite` gets one try. When the request limit is reached (error 429), there is no second try.

Each successful check of a sample blueprint is saved for about 24 hours and reused. The results page shows when it was checked.

### Exact Checks
The AI tends to miss some measurements, so code checks four of them on every run: escape window height, exit door width, hallway width and rear setback. These findings are marked "Exact check, not AI" and are also added to saved sample results. For these four, the exact check always decides: the AI's own findings about them are dropped. The rules are in `lib/measurement-checks.ts`.

### Design
The landing page is window W2 of sample Blueprint B: 16 inches wide, in a basement wall, when the sample code needs 20. Drag it wider and pull its sill down until someone could climb out, and daylight comes in. Below it are three small pieces to try: a plan that lights up, a window that slides towards the property line, and a letter that writes itself (`app/components/landing/`). It is drawn in the browser (`app/components/escape-window/`), with a still picture for devices without WebGL2. The same daylight marks the upload area and whatever is selected on a drawing. Colours, type and spacing rules are in `app/globals.css`.

### Demo Workflows
- **Plans**: Access `/app` to map your own floor plan, check a sample blueprint, or move the window on Blueprint B.
- **Applications**: Access `/app?tab=reviewer` to try the sample review queue. The demo login accepts any email address and password.
