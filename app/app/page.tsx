"use client";

import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import { flushSync } from "react-dom";
import type { Blueprint } from "@/fixtures/blueprints";
import { BLUEPRINTS, getBlueprintById } from "@/fixtures/blueprints";
import FindingCard from "@/app/components/FindingCard";
import ReviewerDashboard from "@/app/components/ReviewerDashboard";
import ApprovalReadinessGauge, { calculateReadinessScore } from "@/app/components/ApprovalReadinessGauge";
import BlueprintViewer from "@/app/components/BlueprintViewer";
import EvidenceChain from "@/app/components/EvidenceChain";
import JurisdictionMemoryPanel from "@/app/components/JurisdictionMemoryPanel";
import RegulationConflictCard from "@/app/components/RegulationConflictCard";
import Footer from "@/app/components/Footer";
import { WHAT_IFS } from "@/lib/what-if";
import { detectRegulationConflicts } from "@/lib/conflict-detector";
import { logAuditEvent } from "@/lib/audit-trail";
import { rippleEffectSource, type RippleEffectResult } from "@/lib/ripple-effect";
import type { ComplianceFinding, ComplianceResult } from "@/lib/schemas";

type Tab = "applicant" | "reviewer";

const SIGN_IN = `/login?redirect=${encodeURIComponent("/app?tab=reviewer")}`;
const SIGN_IN_CHANGED = "praxis-sign-in-changed";

function subscribeToSignIn(onChange: () => void) {
  const events = ["storage", SIGN_IN_CHANGED]; // another tab, or the sign-out button here
  events.forEach((event) => window.addEventListener(event, onChange));
  return () => events.forEach((event) => window.removeEventListener(event, onChange));
}

/** The email of the demo sign-in, or false when signed out. */
const readSignIn = () =>
  localStorage.getItem("crossbeam-auth") === "true" && (localStorage.getItem("crossbeam-email") ?? "");

const TABS: { id: Tab; label: string }[] = [
  { id: "applicant", label: "Plans" },
  { id: "reviewer", label: "Applications" },
];

// Only downloaded once someone picks a drawing.
const BlueprintUploadMap = dynamic(() => import("@/app/components/BlueprintUploadMap"));

interface BlueprintClassification {
  projectType: string;
  scope: "minor" | "moderate" | "major";
  detectedRooms: string[];
  estimatedArea: string;
  likelyIssues: string[];
  confidence: number;
}

/** The sample that matches a file name, for example basement-bedroom.pdf. */
function sampleForFileName(name: string): Blueprint {
  const lower = name.toLowerCase();
  const has = (...words: string[]) => words.some((word) => lower.includes(word));
  // Clear problems first, so "non-compliant" doesn't count as compliant.
  const isBasement = has("blocking", "violation", "egress", "basement", "blueprint-b", "non-compliant", "noncompliant");
  const isSide = has("advisory", "setback", "kitchen", "side", "blueprint-c");
  const isClean = has("clean", "pass", "compliant", "blueprint-a");
  const id = isBasement ? "bp-blocking" : isSide ? "bp-advisory" : isClean ? "bp-clean" : "bp-blocking";
  return getBlueprintById(id)!;
}

interface ClassificationResponse {
  recognized: boolean;
  classification?: BlueprintClassification;
  usedFallback?: boolean;
}

const formatFileSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const formatCheckedAt = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" });

function AppContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  // The address says which tab is open, so links and the back button work.
  const activeTab: Tab = searchParams.get("tab") === "reviewer" ? "reviewer" : "applicant";
  const signedInAs = useSyncExternalStore(subscribeToSignIn, readSignIn, () => null);
  const [selectedBlueprint, setSelectedBlueprint] = useState<Blueprint | null>(null);
  const [result, setResult] = useState<(ComplianceResult & { usedFallback?: boolean; checkedAt?: string }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  // The drawing on the map. It stays when a sample blueprint is picked for the check.
  const [mapFile, setMapFile] = useState<File | null>(null);
  const [uploadCount, setUploadCount] = useState(0);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const drawingRef = useRef<HTMLDivElement>(null);
  const evidenceRef = useRef<HTMLDivElement>(null);
  const nameGuess = useRef<AbortController | null>(null); // the running file-name request, if any
  const [classificationResponse, setClassificationResponse] = useState<ClassificationResponse | null>(null);
  const [classifying, setClassifying] = useState(false);

  // Ripple effect simulation state
  const [isRechecking, setIsRechecking] = useState(false);
  const [hasAppliedRipple, setHasAppliedRipple] = useState(false);
  const [initialFindings, setInitialFindings] = useState<ComplianceFinding[] | null>(null);
  const [currentScore, setCurrentScore] = useState<number | null>(null);
  const [previousScore, setPreviousScore] = useState<number | null>(null);
  const [scoreStatusNote, setScoreStatusNote] = useState<string | null>(null);

  // Interactive Visual Evidence & Graph states
  const [highlightedElementId, setHighlightedElementId] = useState<string | null>(null);
  const [selectedFindingForGraph, setSelectedFindingForGraph] = useState<ComplianceFinding | null>(null);
  const [lastRippleResult, setLastRippleResult] = useState<RippleEffectResult | null>(null);

  // The reviewer tab needs the demo sign-in.
  const isSigningOut = useRef(false);
  useEffect(() => {
    if (activeTab === "applicant") isSigningOut.current = false;
    else if (signedInAs === false && !isSigningOut.current) router.replace(SIGN_IN);
  }, [activeTab, signedInAs, router]);

  const handleTabChange = (tab: Tab) => router.replace(`/app?tab=${tab}`, { scroll: false });

  // A file dropped next to the box must not open in the browser and leave the app.
  useEffect(() => {
    const keepPage = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    window.addEventListener("dragover", keepPage);
    window.addEventListener("drop", keepPage);
    return () => {
      window.removeEventListener("dragover", keepPage);
      window.removeEventListener("drop", keepPage);
    };
  }, []);

  const handleFile = async (file: File) => {
    nameGuess.current?.abort(); // a late reply must not describe the wrong file
    const controller = new AbortController();
    nameGuess.current = controller;
    const { signal } = controller;

    setMapFile(file);
    setUploadCount((n) => n + 1);
    setClassificationResponse(null);
    setClassifying(true);

    try {
      // Only the file's details are sent here. BlueprintUploadMap handles the drawing itself.
      const res = await fetch("/api/blueprint-classifier", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: file.name, type: file.type, size: file.size }),
        signal,
      });
      const data: ClassificationResponse = await res.json();
      if (signal.aborted) return;
      setClassificationResponse(data);
      if (data.recognized) setSelectedBlueprint(sampleForFileName(file.name));
    } catch (err) {
      if (signal.aborted) return;
      console.error("Classification failed:", err);
      setClassificationResponse({ recognized: false });
    } finally {
      if (!signal.aborted) setClassifying(false);
    }
  };

  async function checkCompliance() {
    if (!selectedBlueprint) return;
    const blueprintId = selectedBlueprint.id;
    setLoading(true);
    setCheckError(null);
    setResult(null);
    setHighlightedElementId(null);
    setSelectedFindingForGraph(null);
    setLastRippleResult(null);

    try {
      const res = await fetch("/api/compliance-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blueprintId }),
      });

      if (!res.ok) throw new Error(`The check answered ${res.status}`);
      const data = await res.json();
      setResult(data);
      setInitialFindings(data.findings || []);
      setHasAppliedRipple(false);
      setIsRechecking(false);
      setPreviousScore(null);
      setScoreStatusNote(null);
      const blockingCount = (data.findings || []).filter((f: ComplianceFinding) => f.severity === "blocking").length;
      const advisoryCount = (data.findings || []).filter((f: ComplianceFinding) => f.severity === "advisory").length;
      setCurrentScore(calculateReadinessScore(blockingCount, advisoryCount));

      const exactCount = (data.findings || []).filter((f: ComplianceFinding) => f.checkedInCode).length;

      logAuditEvent(
        "compliance_check_run",
        "Applicant",
        blueprintId,
        `${data.checkedAt ? `Showed an AI result (checked ${formatCheckedAt(data.checkedAt)}) for` : "Showed a saved sample result for"} ${blueprintId}: ${data.findings?.length || 0} findings, ${exactCount} of them from exact checks in code.`
      );
    } catch (err) {
      console.error("Compliance check failed:", err);
      setCheckError("The check didn't work. Try again.");
    } finally {
      setLoading(false);
    }
  }

  // Ripple effect simulation handler: calls swappable RippleEffectSource provider abstraction
  async function handleWhatIf() {
    const whatIf = result && WHAT_IFS[result.blueprintId];
    if (!whatIf) return;
    setIsRechecking(true);

    try {
      // Calls the generalized provider abstraction
      const rippleRes = await rippleEffectSource.runSimulatedChange(result.blueprintId, whatIf.change, result.findings);
      setLastRippleResult(rippleRes);

      // Update findings: mark resolved findings, append newly surfaced findings
      const updatedFindings = result.findings.map((f) =>
        rippleRes.resolvedFindingIds.includes(f.id)
          ? { ...f, resolved: true }
          : f
      );

      const allFindings = [...updatedFindings, ...rippleRes.newFindings];

      setResult({
        ...result,
        findings: allFindings,
      });

      setPreviousScore(currentScore);
      setCurrentScore(rippleRes.updatedReadinessScore);
      setHasAppliedRipple(true);
      const effects = [
        rippleRes.resolvedFindingIds.length > 0 && "The side setback problem goes away.",
        rippleRes.newFindings.length > 0 && `New: ${rippleRes.newFindings.map((f) => f.issue).join("; ")}.`,
      ].filter(Boolean);
      const simulationNote = `${whatIf.summary} ${effects.join(" ") || "Nothing else changes."}`;
      setScoreStatusNote(simulationNote);

      logAuditEvent(
        "ripple_simulation_run",
        "Applicant",
        result.blueprintId,
        simulationNote
      );
    } catch (err) {
      console.error("Ripple effect recheck failed:", err);
      setScoreStatusNote("The simulation didn't work. Try again.");
    } finally {
      setIsRechecking(false);
    }
  }

  function handleResetRipple() {
    if (!result || !initialFindings) return;
    setResult({
      ...result,
      findings: initialFindings,
    });
    setHasAppliedRipple(false);
    setIsRechecking(false);
    setPreviousScore(null);
    setScoreStatusNote(null);
    setLastRippleResult(null);
    const blockingCount = initialFindings.filter((f) => f.severity === "blocking").length;
    const advisoryCount = initialFindings.filter((f) => f.severity === "advisory").length;
    setCurrentScore(calculateReadinessScore(blockingCount, advisoryCount));

    logAuditEvent(
      "plan_reset",
      "Applicant",
      result.blueprintId,
      "Reset simulated modifications back to original baseline geometry."
    );
  }

  const handleSignOut = () => {
    isSigningOut.current = activeTab === "reviewer"; // go back to the plans, not to the sign-in page
    for (const key of ["crossbeam-auth", "crossbeam-role", "crossbeam-email"]) localStorage.removeItem(key);
    window.dispatchEvent(new Event(SIGN_IN_CHANGED));
    handleTabChange("applicant");
  };

  const resultBlueprint = result && getBlueprintById(result.blueprintId);
  const open = (severity: ComplianceFinding["severity"]) =>
    result?.findings.filter((finding) => finding.severity === severity && !finding.resolved).length ?? 0;
  const whatIf = result ? WHAT_IFS[result.blueprintId] : undefined;
  const conflicts = detectRegulationConflicts(resultBlueprint || undefined);
  const guess = classificationResponse?.recognized ? classificationResponse.classification : undefined;

  return (
    <div className="flex min-h-screen flex-col justify-between">
      <div>
        <header className="flex flex-wrap items-center justify-between gap-x-10 gap-y-1 px-5 pt-3 text-base sm:px-10 sm:pt-6 lg:px-14">
          <Link href="/" className="py-2 text-lg font-semibold tracking-tight">
            PraxisCompliance
          </Link>
          <nav aria-label="Main" className="flex flex-wrap items-center gap-x-7">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-current={activeTab === tab.id ? "page" : undefined}
                onClick={() => handleTabChange(tab.id)}
                className={`min-h-11 cursor-pointer decoration-accent decoration-2 underline-offset-[0.4em] ${
                  activeTab === tab.id ? "font-semibold underline" : "text-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
            {signedInAs === null ? null : signedInAs !== false ? (
              <button
                type="button"
                onClick={handleSignOut}
                title={signedInAs ? `Signed in as ${signedInAs}` : undefined}
                className="min-h-11 cursor-pointer text-muted hover:text-foreground"
              >
                Sign out
              </button>
            ) : (
              <Link href={SIGN_IN} className="py-2.5 text-muted hover:text-foreground">
                Sign in
              </Link>
            )}
          </nav>
        </header>

        {/* Hidden instead of removed, so an uploaded map is still there when you come back. */}
        <main hidden={activeTab !== "applicant"} className="px-5 sm:px-10 lg:px-14">
          <section className="pt-10 sm:pt-16">
            <h1 className="text-5xl font-light leading-[0.95] tracking-[-0.045em] sm:text-7xl lg:text-8xl">
              {mapFile ? "Your floor plan" : "Open a floor plan"}
            </h1>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDraggingFile(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                const file = e.dataTransfer.files[0];
                if (file) handleFile(file);
              }}
            >
              <input
                type="file"
                accept=".pdf,image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = ""; // so the same file can be picked again
                  if (file) handleFile(file);
                }}
                className="peer sr-only"
                id="blueprint-upload"
                aria-describedby="upload-privacy"
              />
              {mapFile ? (
                <label
                  htmlFor="blueprint-upload"
                  className="mt-4 flex min-h-11 w-fit max-w-full cursor-pointer flex-wrap items-center gap-x-6 text-base peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-accent"
                >
                  <span className="max-w-full truncate text-muted">
                    {mapFile.name}, {formatFileSize(mapFile.size)}
                  </span>
                  <span className="font-semibold text-accent underline-offset-4 hover:underline">
                    {isDraggingFile ? "Drop it here" : "Choose another plan"}
                  </span>
                </label>
              ) : (
                <label
                  htmlFor="blueprint-upload"
                  className={`daylit-opening -mr-5 mt-8 flex h-[52svh] max-h-144 min-h-80 cursor-pointer flex-col p-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-accent sm:-mr-10 sm:mt-12 sm:p-10 lg:-mr-14 ${
                    isDraggingFile ? "is-lit" : ""
                  }`}
                >
                  <span className="max-w-xl text-3xl font-medium leading-tight tracking-tight sm:text-4xl">
                    {isDraggingFile ? "Let go to open it." : "Drop a plan here, or choose a file."}
                  </span>
                  <span className="mt-3 text-base">PDF, PNG, JPG or WebP. AI finds the rooms, doors and windows.</span>
                </label>
              )}
              <p id="upload-privacy" className="mt-5 max-w-2xl text-base text-muted">
                An image of your drawing is sent to Google Gemini. Google can use it to improve its products, and people
                may see it, so don&apos;t upload a private drawing.{" "}
                <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">
                  Privacy details
                </Link>
              </p>
            </div>

            {mapFile && <BlueprintUploadMap key={uploadCount} file={mapFile} />}
          </section>

          <section id="check" className="scroll-mt-8 pt-28 sm:pt-40">
            <h2 className="text-5xl font-light leading-[0.95] tracking-[-0.045em] sm:text-7xl lg:text-8xl">
              Check a sample plan
            </h2>
            <p className="mt-6 max-w-2xl text-lg">
              Three made-up plans, checked against sample NBC 2016 clauses. This does not check the drawing you uploaded.
            </p>

            <fieldset className="mt-10 space-y-1">
              <legend className="sr-only">Sample plan</legend>
              {BLUEPRINTS.map((blueprint) => {
                const [name, project] = blueprint.label.split(" — ");
                const isChosen = selectedBlueprint?.id === blueprint.id;
                return (
                  <label key={blueprint.id} className="block w-fit cursor-pointer">
                    <input
                      type="radio"
                      name="sample-plan"
                      checked={isChosen}
                      onChange={() => {
                        setSelectedBlueprint(blueprint);
                        setClassificationResponse(null);
                        nameGuess.current?.abort();
                        setClassifying(false);
                      }}
                      className="peer sr-only"
                    />
                    <span
                      className={`flex min-h-13 flex-wrap items-baseline gap-x-4 px-4 py-2 -ml-4 text-2xl leading-tight tracking-tight peer-focus-visible:outline-2 peer-focus-visible:outline-accent sm:text-3xl ${
                        isChosen ? "bg-daylight text-daylight-ink" : "hover:text-accent"
                      }`}
                    >
                      <span className="font-medium">{project}</span>
                      <span className={`text-base tracking-normal ${isChosen ? "" : "text-muted"}`}>{name}</span>
                    </span>
                  </label>
                );
              })}
            </fieldset>

            <p role="status" className="mt-4 max-w-2xl text-base text-muted empty:hidden">
              {classifying && "Seeing whether your file name matches a sample…"}
              {guess && `Picked from your file name, which suggests a ${guess.projectType.toLowerCase()}.`}
            </p>

            <button
              type="button"
              onClick={checkCompliance}
              disabled={loading || isRechecking || !selectedBlueprint}
              className="mt-8 h-13 cursor-pointer bg-daylight px-7 text-base font-semibold text-daylight-ink transition-colors hover:bg-foreground hover:text-background disabled:cursor-not-allowed disabled:bg-beige-100 disabled:text-muted"
            >
              {loading ? "Checking…" : selectedBlueprint ? "Check this plan" : "Choose a plan to check"}
            </button>
            {checkError && (
              <p role="alert" className="mt-4 text-base text-alert">
                {checkError}
              </p>
            )}
          </section>

          {result && resultBlueprint && (
            <section aria-label="Results" className="pt-20 sm:pt-28">
              {/* On wide screens the drawing stays beside the findings while you read them. */}
              <div className="grid items-start gap-x-16 gap-y-16 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
                <div>
                  <ApprovalReadinessGauge
                    score={currentScore ?? calculateReadinessScore(open("blocking"), open("advisory"))}
                    blockingCount={open("blocking")}
                    advisoryCount={open("advisory")}
                    previousScore={previousScore}
                    statusNote={scoreStatusNote}
                  />
                  <p className="mt-6 max-w-md text-base text-muted">
                    {resultBlueprint.label}.{" "}
                    {result.checkedAt && (
                      <>
                        AI result checked on{" "}
                        <time dateTime={result.checkedAt}>{formatCheckedAt(result.checkedAt)}</time>.
                      </>
                    )}
                  </p>
                  {result.usedFallback === true && (
                    <p role="status" className="mt-4 w-fit bg-daylight px-4 py-2 text-base font-semibold text-daylight-ink">
                      Showing a saved sample result
                    </p>
                  )}
                </div>

                <aside
                  aria-label="Drawing and evidence"
                  className="space-y-10 lg:sticky lg:top-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100svh-4rem)] lg:overflow-y-auto"
                >
                  <div ref={drawingRef}>
                    <BlueprintViewer
                      blueprint={resultBlueprint}
                      highlightedElementId={highlightedElementId}
                      onElementClick={setHighlightedElementId}
                      change={hasAppliedRipple ? whatIf?.drawing : undefined}
                      isRechecking={isRechecking}
                    />
                  </div>

                  {whatIf && (
                    <div className="max-w-xl text-base">
                      <p>{whatIf.question}</p>
                      <p className="mt-1 text-muted">
                        Fixed rules judge the change, not the AI. The score updates from the findings shown here.
                      </p>
                      <button
                        type="button"
                        id="move-window-btn"
                        onClick={hasAppliedRipple ? handleResetRipple : handleWhatIf}
                        disabled={isRechecking}
                        className="min-h-11 cursor-pointer font-semibold text-accent underline-offset-4 hover:underline disabled:opacity-60"
                      >
                        {isRechecking ? "Trying it…" : hasAppliedRipple ? whatIf.undo : whatIf.action}
                      </button>
                    </div>
                  )}

                  <div ref={evidenceRef}>
                    {(selectedFindingForGraph || lastRippleResult) && (
                      <EvidenceChain
                        key={selectedFindingForGraph?.id ?? "move"}
                        finding={selectedFindingForGraph}
                        rippleResult={lastRippleResult}
                        blueprint={resultBlueprint}
                        onClose={() => setSelectedFindingForGraph(null)}
                      />
                    )}
                  </div>
                </aside>

                <div className="lg:col-start-1">
                  <h3 className="sr-only">Findings</h3>
                  {result.findings.length === 0 ? (
                    <p className="text-2xl font-medium leading-tight tracking-tight">No findings in this check.</p>
                  ) : (
                    <div className="space-y-14">
                      {result.findings.map((finding) => (
                        <FindingCard
                          key={finding.id}
                          finding={finding}
                          isSelected={Boolean(finding.elementId) && highlightedElementId === finding.elementId}
                          hasVisualEvidence={resultBlueprint.spatialMetadata?.elements.some(
                            (element) => element.elementId === finding.elementId
                          )}
                          onSelect={() => {
                            setHighlightedElementId(finding.elementId || null);
                            drawingRef.current?.scrollIntoView({ block: "nearest" });
                          }}
                          onViewEvidenceChain={() => {
                            flushSync(() => setSelectedFindingForGraph(finding));
                            evidenceRef.current?.scrollIntoView({ block: "nearest" });
                          }}
                        />
                      ))}
                    </div>
                  )}
                  <p className="mt-14 max-w-2xl text-base text-muted">{result.governanceNote}</p>

                  <details className="mt-10 max-w-2xl">
                    <summary className="text-lg font-medium underline-offset-4 hover:underline">
                      How the AI got there
                    </summary>
                    <p className="mt-2 whitespace-pre-wrap pl-5 text-base leading-relaxed">{result.agentReasoning}</p>
                  </details>
                  {conflicts.length > 0 && (
                    <div className="mt-10 space-y-3">
                      <p className="max-w-2xl text-base text-muted">
                        Hand-written sample conflicts, where two clauses pull in different directions:
                      </p>
                      {conflicts.map((conflict) => (
                        <RegulationConflictCard key={conflict.id} conflict={conflict} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          <details className="pt-28 sm:pt-40">
            <summary className="w-fit cursor-pointer text-2xl font-medium tracking-tight underline-offset-4 hover:underline">
              Sample reviewer patterns
            </summary>
            <div className="mt-6">
              <JurisdictionMemoryPanel />
            </div>
          </details>
        </main>

        {/* Also hidden instead of removed, so the reviewer's decisions last for the session. */}
        {signedInAs !== null && signedInAs !== false && (
          <div hidden={activeTab !== "reviewer"}>
            <ReviewerDashboard />
          </div>
        )}
      </div>
      <Footer />
    </div>
  );
}

export default function AppPage() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <AppContent />
    </Suspense>
  );
}
