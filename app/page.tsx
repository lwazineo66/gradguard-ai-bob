"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ClipboardCopy,
  FileUp,
  MessageCircle,
  Moon,
  Pencil,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  UserCheck,
  X,
} from "lucide-react";
import sampleAthlete from "../data/sample_athlete.json";
import sampleFinanceSophomore from "../data/sample_finance_sophomore.json";
import samplePremed from "../data/sample_premed.json";
import sampleRetakeStudent from "../data/sample_retake_student.json";
import { generateSchedulePlan, MODE_LIMITS } from "../lib/scheduler";
import { playWelcomeSound } from "../lib/welcomeSound";
import { Course, SemesterMode, StudentPlan } from "../lib/types";
import { GradGuardLogo } from "./components/GradGuardLogo";

type ActiveStage = "onboarding" | "presets" | "own_data";
type TopNavItem = "home" | "presets" | "upload" | "roadmap" | "about_support";
type TopNavMenu = "home" | "about_support" | null;
type SupportPanel =
  | "mission"
  | "about-ai"
  | "contact"
  | "rate"
  | "bug"
  | "suggestion"
  | "story"
  | null;
type SupportMode = "bug" | "suggestion" | "story";
type ChatMessage = { role: "user" | "assistant"; content: string };
type ChatContextLabel = string | null;
type ChatScreenContext = {
  stage: ActiveStage;
  engineUsed: string;
  mode: SemesterMode;
  studentProfile: {
    currentTerm: string;
    targetGraduation: string;
    completedCredits: number;
    requiredTotalCredits: number;
    completedCourses: string[];
    inProgressCourses: string[];
    cumulativeGpa?: number;
    isChairEligible?: boolean;
  };
  semesters: Array<{
    term: string;
    totalCredits: number;
    highWorkloadCount: number;
    courses: Array<{
      courseCode: string;
      title: string;
      workload: string;
      prerequisites: string[];
      offeredTerms: string[];
      pinned: boolean;
      downstreamDependents: string[];
    }>;
  }>;
  warnings: Array<{
    courseCode: string;
    severity: string;
    reason: string;
    recommendedFix: string;
  }>;
  pinnedTerms: Record<string, string>;
};

const supportInputClass = (darkMode: boolean) =>
  `block w-full rounded-xl border px-3 py-2 text-sm outline-none transition focus:ring-2 focus:ring-purple-500/60 ${
    darkMode
      ? "border-zinc-700 bg-zinc-900/80 text-zinc-100 placeholder:text-zinc-500"
      : "border-slate-300 bg-white/80 text-slate-900 placeholder:text-slate-400"
  }`;

const UNSCHEDULED_TERM = "__UNSCHEDULED__";
const ONBOARDING_CONTENT_TOP_GAP = 48;

function isOfferedInTerm(offeredTerms: string[] | undefined, term: string) {
  const season = term.toLowerCase().startsWith("fall") ? "fall" : "spring";
  return (offeredTerms?.length ? offeredTerms : ["Fall", "Spring"]).some((offeredTerm) =>
    offeredTerm.toLowerCase().includes(season)
  );
}

function FormDeliveryNotice({ darkMode }: { darkMode: boolean }) {
  return (
    <div
      className={`rounded-xl border p-3 ${
        darkMode
          ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
          : "border-amber-500/40 bg-amber-50 text-amber-900"
      }`}
    >
      <p className="text-xs leading-relaxed">
        Form delivery isn&apos;t configured yet. Your entries won&apos;t be sent or saved.
      </p>
      <button
        type="button"
        disabled
        className="mt-3 cursor-not-allowed rounded-full bg-slate-500/50 px-4 py-2 text-xs font-semibold text-white/80"
      >
        Submit unavailable
      </button>
    </div>
  );
}

function DelayedNextPill({
  ariaLabel,
  onClick,
}: {
  ariaLabel: string;
  onClick: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [isRevealed, setIsRevealed] = useState(false);

  useEffect(() => {
    const button = buttonRef.current;
    if (!button) return;

    let revealTimer: ReturnType<typeof setTimeout> | null = null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || revealTimer) return;
        observer.unobserve(button);
        revealTimer = setTimeout(() => setIsRevealed(true), 2000);
      },
      { threshold: 0.25 }
    );

    observer.observe(button);
    return () => {
      observer.disconnect();
      if (revealTimer) clearTimeout(revealTimer);
    };
  }, []);

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={ariaLabel}
      disabled={!isRevealed}
      onClick={onClick}
      className={`gg-onboarding-next inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-xs font-semibold backdrop-blur-xl ${
        isRevealed ? "gg-smooth-reveal cursor-pointer" : "gg-onboarding-next-pending"
      }`}
    >
      <span>Next</span>
      <ChevronDown className="h-3.5 w-3.5" />
    </button>
  );
}

function animateWindowScrollTo(
  targetY: number,
  duration: number,
  cancelRef: { current: (() => void) | null },
  onComplete?: () => void
) {
  cancelRef.current?.();
  const startY = window.scrollY;
  const boundedTarget = Math.max(
    0,
    Math.min(targetY, document.documentElement.scrollHeight - window.innerHeight)
  );

  if (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    Math.abs(boundedTarget - startY) < 1
  ) {
    window.scrollTo({ top: boundedTarget, behavior: "auto" });
    onComplete?.();
    return;
  }

  let animationFrame = 0;
  let startTime: number | null = null;
  let cancelled = false;
  let cancel = () => {};
  const cleanup = () => {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    window.removeEventListener("wheel", cancel, true);
    window.removeEventListener("touchstart", cancel, true);
    window.removeEventListener("pointerdown", cancel, true);
    window.removeEventListener("keydown", cancel, true);
    if (cancelRef.current === cancel) cancelRef.current = null;
  };
  cancel = () => {
    cancelled = true;
    cleanup();
  };
  const step = (time: number) => {
    if (cancelled) return;
    if (startTime === null) startTime = time;

    const progress = Math.min((time - startTime) / duration, 1);
    const eased =
      progress < 0.5
        ? 8 * progress ** 4
        : 1 - Math.pow(-2 * progress + 2, 4) / 2;
    const nextY = startY + (boundedTarget - startY) * eased;
    window.scrollTo({ top: nextY, behavior: "auto" });

    if (progress < 1) {
      animationFrame = requestAnimationFrame(step);
      return;
    }

    cleanup();
    onComplete?.();
  };

  window.addEventListener("wheel", cancel, { capture: true, passive: true });
  window.addEventListener("touchstart", cancel, { capture: true, passive: true });
  window.addEventListener("pointerdown", cancel, true);
  window.addEventListener("keydown", cancel, true);
  cancelRef.current = cancel;
  animationFrame = requestAnimationFrame(step);
}

export default function Home() {
  const [stage, setStage] = useState<ActiveStage>("onboarding");
  const [activeNav, setActiveNav] = useState<TopNavItem>("home");
  const [openNavMenu, setOpenNavMenu] = useState<TopNavMenu>(null);
  const [supportPanel, setSupportPanel] = useState<SupportPanel>(null);
  const [supportMode, setSupportMode] = useState<SupportMode>("bug");
  const [supportSubmitted, setSupportSubmitted] = useState(false);
  const [topNavVisible, setTopNavVisible] = useState(false);
  const [introScrollStep, setIntroScrollStep] = useState<"welcome" | "about" | null>(
    "welcome"
  );
  const [introStep, setIntroStep] = useState(0);
  const [showStartPrompt, setShowStartPrompt] = useState(false);
  const [chooserAnimation, setChooserAnimation] = useState(false);
  const [autoScrollModeOptions, setAutoScrollModeOptions] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [isAuditOpen, setIsAuditOpen] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatContextLabel, setChatContextLabel] = useState<ChatContextLabel>(null);
  const [flowCourse, setFlowCourse] = useState<string | null>(null);
  const [flowAnchor, setFlowAnchor] = useState<{ x: number; y: number } | null>(null);
  const [petitionCopied, setPetitionCopied] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const onboardingScrollCancelRef = useRef<(() => void) | null>(null);
  const welcomeRef = useRef<HTMLElement | null>(null);
  const aboutRef = useRef<HTMLElement | null>(null);
  const whyRef = useRef<HTMLElement | null>(null);
  const investmentRef = useRef<HTMLElement | null>(null);
  const chooseRef = useRef<HTMLElement | null>(null);
  const logoRef = useRef<HTMLDivElement | null>(null);
  const topNavRef = useRef<HTMLDivElement | null>(null);
  const roadmapRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(
    () => () => onboardingScrollCancelRef.current?.(),
    []
  );

  useEffect(() => {
    setIntroStep(1);
    const logoTimer = setTimeout(() => setIntroStep(2), 2000);
    const sloganTimer = setTimeout(() => setIntroStep(3), 4000);
    const promptTimer = setTimeout(() => setShowStartPrompt(true), 5000);
    return () => {
      clearTimeout(logoTimer);
      clearTimeout(sloganTimer);
      clearTimeout(promptTimer);
    };
  }, []);

  useEffect(() => {
    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    window.scrollTo(0, 0);

    return () => {
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, []);

  useEffect(() => {
    if (!autoScrollModeOptions || stage !== "onboarding") return;

    let userInteracted = false;
    const markUserInteraction = () => {
      userInteracted = true;
    };
    const options = { passive: true };
    window.addEventListener("wheel", markUserInteraction, options);
    window.addEventListener("touchstart", markUserInteraction, options);
    window.addEventListener("pointerdown", markUserInteraction);
    window.addEventListener("keydown", markUserInteraction);

    const timer = setTimeout(() => {
      if (!userInteracted) {
        const optionCards =
          chooseRef.current?.querySelectorAll<HTMLButtonElement>("[data-mode-option]");
        if (optionCards?.length) {
          const bottom = Math.max(
            ...Array.from(optionCards, (card) => window.scrollY + card.getBoundingClientRect().bottom)
          );
          animateWindowScrollTo(
            bottom - window.innerHeight + 24,
            1050,
            onboardingScrollCancelRef,
            () => {
              optionCards.forEach((card) => {
                card.classList.remove("gg-mode-option-arrival");
                void card.offsetWidth;
                card.classList.add("gg-mode-option-arrival");
                card.addEventListener(
                  "animationend",
                  () => card.classList.remove("gg-mode-option-arrival"),
                  { once: true }
                );
              });
            }
          );
        }
      }
      setAutoScrollModeOptions(false);
    }, 450);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("wheel", markUserInteraction);
      window.removeEventListener("touchstart", markUserInteraction);
      window.removeEventListener("pointerdown", markUserInteraction);
      window.removeEventListener("keydown", markUserInteraction);
    };
  }, [autoScrollModeOptions, stage]);

  useEffect(() => {
    if (introScrollStep !== "welcome") return;

    const root = document.documentElement;
    const body = document.body;
    const previousRootOverflow = root.style.overflowY;
    const previousBodyOverflow = body.style.overflowY;

    root.style.overflowY = "hidden";
    body.style.overflowY = "hidden";

    return () => {
      root.style.overflowY = previousRootOverflow;
      body.style.overflowY = previousBodyOverflow;
    };
  }, [introScrollStep]);

  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const clearHideTimer = () => {
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
    };

    const handleMouseMove = (event: MouseEvent) => {
      const rect = logoRef.current?.getBoundingClientRect();
      const rectIsVisible = rect && rect.bottom > 0 && rect.top < window.innerHeight;
      const midY = rectIsVisible ? rect.top + rect.height / 2 : 145;
      const isOverNav = topNavRef.current?.contains(event.target as Node) ?? false;

      if (isOverNav || event.clientY <= midY) {
        clearHideTimer();
        setTopNavVisible(true);
      } else if (event.clientY > midY + 45) {
        clearHideTimer();
        hideTimer = setTimeout(() => setTopNavVisible(false), 250);
      } else {
        clearHideTimer();
      }
    };

    const handleDocumentLeave = () => {
      clearHideTimer();
      setTopNavVisible(false);
    };

    window.addEventListener("mousemove", handleMouseMove);
    document.documentElement.addEventListener("mouseleave", handleDocumentLeave);

    return () => {
      clearHideTimer();
      window.removeEventListener("mousemove", handleMouseMove);
      document.documentElement.removeEventListener("mouseleave", handleDocumentLeave);
    };
  }, []);

  const [plan, setPlan] = useState<StudentPlan>(sampleAthlete as StudentPlan);
  const [mode, setMode] = useState<SemesterMode>(
    (sampleAthlete as StudentPlan).student_profile.semester_mode || "in_season_athlete"
  );
  const [avoidHeavyFirstTerm, setAvoidHeavyFirstTerm] = useState(false);

  const [balanceSheetFile, setBalanceSheetFile] = useState<File | null>(null);
  const [transcriptFile, setTranscriptFile] = useState<File | null>(null);
  const [autoParseTrigger, setAutoParseTrigger] = useState(0);

  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [engineUsed, setEngineUsed] = useState("");
  const [planReady, setPlanReady] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [pinnedTerms, setPinnedTerms] = useState<Record<string, string>>({});
  const [currentTermEditorOpen, setCurrentTermEditorOpen] = useState(false);
  const [editorSelectedCourseCodes, setEditorSelectedCourseCodes] = useState<string[]>([]);
  const [pendingCustomCourses, setPendingCustomCourses] = useState<Course[]>([]);
  const [customCourseCode, setCustomCourseCode] = useState("");
  const [customCourseTitle, setCustomCourseTitle] = useState("");
  const [customCourseCredits, setCustomCourseCredits] = useState("3");
  const [customCourseWorkload, setCustomCourseWorkload] =
    useState<Course["workload"]>("Medium");
  const [customCourseTerms, setCustomCourseTerms] = useState<"Fall" | "Spring" | "both">(
    "both"
  );
  const [currentTermEditorError, setCurrentTermEditorError] = useState<string | null>(null);
  const pointerDragRef = useRef<{
    courseCode: string;
    startX: number;
    startY: number;
    started: boolean;
    targetTerm: string | null;
  } | null>(null);
  const pointerDropHandlerRef = useRef<
    ((targetTerm: string, courseCode: string) => void) | null
  >(null);
  const [dragOverTerm, setDragOverTerm] = useState<string | null>(null);
  const [dragConflict,setDragConflict] = useState<{
    courseCode: string;
    targetTerm: string;
    offeredTerms: string[];
  } | null>(null);
  const [openTermMenuCode, setOpenTermMenuCode] = useState<string | null>(null);
  const [termMenuPosition, setTermMenuPosition] = useState<{ top: number; left: number } | null>(null);

  const schedule = useMemo(
    () =>
      generateSchedulePlan(
        plan.courses,
        plan.student_profile.current_term,
        plan.student_profile.target_graduation,
        mode,
        avoidHeavyFirstTerm,
        pinnedTerms
      ),
    [plan, mode, avoidHeavyFirstTerm, pinnedTerms]
  );

  useEffect(() => {
    if (!openTermMenuCode) return;

    const closeMenu = () => {
      setOpenTermMenuCode(null);
      setTermMenuPosition(null);
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-course-term-menu]")
      ) {
        return;
      }
      closeMenu();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", closeMenu, true);
    window.addEventListener("resize", closeMenu);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", closeMenu, true);
      window.removeEventListener("resize", closeMenu);
    };
  }, [openTermMenuCode]);

  const chatScreenContext = useMemo<ChatScreenContext>(() => {
    // Build a map of course_code -> which courses depend on it (downstream dependents)
    const dependentsMap: Record<string, string[]> = {};
    for (const course of plan.courses) {
      for (const prereq of course.prerequisites || []) {
        const normPrereq = prereq.replace(/[^A-Z0-9]/gi, "").toUpperCase();
        if (!dependentsMap[normPrereq]) dependentsMap[normPrereq] = [];
        dependentsMap[normPrereq].push(course.course_code);
      }
    }

    return {
      stage,
      engineUsed,
      mode,
      studentProfile: {
        currentTerm: plan.student_profile.current_term,
        targetGraduation: plan.student_profile.target_graduation,
        completedCredits: plan.student_profile.completed_credits,
        requiredTotalCredits: plan.student_profile.required_total_credits,
        completedCourses: plan.courses
          .filter((course) => course.status === "completed" || course.status === "in_progress")
          .map((course) => course.course_code),
        inProgressCourses: plan.courses
          .filter((course) => course.status === "in_progress")
          .map((course) => course.course_code),
        cumulativeGpa: plan.student_profile.cumulative_gpa,
        isChairEligible:
          typeof plan.student_profile.cumulative_gpa === "number" &&
          plan.student_profile.cumulative_gpa >= 3.0,
      },
      semesters: schedule.semesters.map((semester) => ({
        term: semester.term,
        totalCredits: semester.totalCredits,
        highWorkloadCount: semester.highWorkloadCount,
        courses: semester.courses.map((course) => {
          const normCode = course.course_code.replace(/[^A-Z0-9]/gi, "").toUpperCase();
          return {
            courseCode: course.course_code,
            title: course.title,
            workload: course.workload,
            prerequisites: course.prerequisites || [],
            offeredTerms: course.offered_terms || ["Fall", "Spring"],
            pinned: Boolean(pinnedTerms[course.course_code]),
            downstreamDependents: dependentsMap[normCode] || [],
          };
        }),
      })),
      warnings: schedule.alerts.map((warning) => ({
        courseCode: warning.courseCode,
        severity: warning.severity,
        reason: warning.reason,
        recommendedFix: warning.recommendedFix,
      })),
      pinnedTerms: { ...pinnedTerms },
    };
  }, [stage, engineUsed, mode, plan, schedule, pinnedTerms]);

  useEffect(() => {
    if (chatOpen && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [chatMessages, chatOpen, chatSending]);

  // Dismiss flow popover on Escape or outside click
  useEffect(() => {
    if (!flowCourse) return;
    const dismiss = () => { setFlowCourse(null); setFlowAnchor(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") dismiss(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [flowCourse]);

  const sendChatMessage = async (prompt: string) => {
    const content = prompt.trim();
    if (!content || chatSending) return;

    const nextMessages = [...chatMessages, { role: "user" as const, content }].slice(-12);
    setChatMessages(nextMessages);
    setChatInput("");
    setChatError(null);
    setChatSending(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages, screenContext: chatScreenContext }),
      });
      const result = (await response.json()) as { reply?: unknown; error?: unknown };
      if (!response.ok) {
        throw new Error(
          typeof result.error === "string" ? result.error : "The guide could not answer right now."
        );
      }
      if (typeof result.reply !== "string") {
        throw new Error("The guide returned an invalid response.");
      }
      const reply = result.reply;
      setChatMessages((current) =>
        [...current, { role: "assistant" as const, content: reply }].slice(-12)
      );
    } catch (error) {
      setChatError(
        error instanceof Error ? error.message : "The guide could not answer right now."
      );
    } finally {
      setChatSending(false);
    }
  };

  const askAboutCourse = (courseCode: string) => {
    setChatContextLabel(courseCode);
    setChatOpen(true);
    void sendChatMessage(
      `Explain why ${courseCode} is placed or flagged this way in my roadmap, including any downstream courses that depend on it and how delaying it could impact my graduation timeline.`
    );
  };

  const askAboutWarnings = () => {
    setChatContextLabel("Active Warnings");
    setChatOpen(true);
    void sendChatMessage(
      "Explain the current active warnings and flags on my roadmap, and suggest 1–2 concrete fixes for the most critical ones."
    );
  };

  const resetChatContext = () => {
    setChatMessages([]);
    setChatContextLabel(null);
    setChatError(null);
    setChatInput("");
  };

  const progressPercent = useMemo(() => {
    const req = plan.student_profile.required_total_credits || 120;
    const comp = plan.student_profile.completed_credits || 0;
    return Math.min(100, Math.round((comp / req) * 100));
  }, [plan]);

  const loadPreset = (preset: StudentPlan, label: string) => {
    setPinnedTerms({});
    setCurrentTermEditorOpen(false);
    setPendingCustomCourses([]);
    setParseError(null);
    setPlan(preset);
    setMode(preset.student_profile.semester_mode || "standard");
    setEngineUsed(label);
    setPlanReady(true);
  };

  const runPdfAudit = async (bFile: File | null, tFile: File | null) => {
    if (!bFile && !tFile) return;
    setParseError(null);
    setIsParsing(true);
    try {
      const fd = new FormData();
      if (bFile) fd.append("balanceSheet", bFile);
      if (tFile) fd.append("transcript", tFile);
      const res = await fetch("/api/parse", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setParseError(data.error || "Failed to parse academic record.");
        setIsParsing(false);
        return;
      }
      const resolved = data.plan || data.data;
      if (resolved) {
        setPinnedTerms({});
        setCurrentTermEditorOpen(false);
        setPendingCustomCourses([]);
        setPlan(resolved);
        if (resolved?.student_profile?.semester_mode) {
          setMode(resolved.student_profile.semester_mode);
        }
        setEngineUsed(data.engineUsed || "AI Degree Auditor");
        setPlanReady(true);
      }
    } catch {
      setParseError("Network error while analyzing PDF documents.");
    } finally {
      setIsParsing(false);
    }
  };

  useEffect(() => {
    if (autoParseTrigger > 0 && (balanceSheetFile || transcriptFile)) {
      runPdfAudit(balanceSheetFile, transcriptFile);
    }
  }, [autoParseTrigger, balanceSheetFile, transcriptFile]);

  const setCourseOfferedTerms = (courseCode: string, nextTerms: string[]) => {
    setPlan((prev) => ({
      ...prev,
      courses: prev.courses.map((c) =>
        c.course_code === courseCode ? { ...c, offered_terms: nextTerms } : c
      ),
    }));
    setOpenTermMenuCode(null);
    setTermMenuPosition(null);
  };const cycleCourseTerm = (courseCode: string) =>
    setPlan((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => {
        if (c.course_code !== courseCode) return c;
        const t = c.offered_terms || ["Fall", "Spring"];
        const next =
          t.length >= 2
            ? ["Fall"]
            : t.length === 1 && t[0].toLowerCase().includes("fall")
            ? ["Spring"]
            : ["Fall", "Spring"];
        return { ...c, offered_terms: next };
      }),
    }));

  const handleDropCourseToTerm = (targetTerm: string, courseCode: string) => {
    const courseObj = plan.courses.find((c) => c.course_code === courseCode);
    if (
      courseObj?.status === "in_progress" ||
      (plan.courses.some((course) => course.status === "in_progress") &&
        targetTerm === plan.student_profile.current_term)
    ) {
      setDragOverTerm(null);
      return;
    }
    const season = targetTerm.startsWith("Fall") ? "Fall" : "Spring";
    const terms = courseObj?.offered_terms || ["Fall", "Spring"];
    if (
      terms.length > 0 &&
      !terms.some((t) => t.toLowerCase().includes(season.toLowerCase()))
    ) {
      setDragConflict({ courseCode, targetTerm, offeredTerms: terms });
      setDragOverTerm(null);
      return;
    }
    setPinnedTerms((prev) => ({ ...prev, [courseCode]: targetTerm }));
    setDragOverTerm(null);
  };

  pointerDropHandlerRef.current = handleDropCourseToTerm;

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const drag = pointerDragRef.current;
      if (!drag) return;
      if (!drag.started && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 8) {
        return;
      }

      drag.started = true;
      const target = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>("[data-semester-term]");
      drag.targetTerm = target?.dataset.semesterTerm || null;
      setDragOverTerm(drag.targetTerm);
      event.preventDefault();
    };

    const handlePointerUp = (event: PointerEvent) => {
      const drag = pointerDragRef.current;
      if (!drag) return;
      if (drag.started) {
        const target = document
          .elementFromPoint(event.clientX, event.clientY)
          ?.closest<HTMLElement>("[data-semester-term]");
        const targetTerm = target?.dataset.semesterTerm || drag.targetTerm;
        if (targetTerm) pointerDropHandlerRef.current?.(targetTerm, drag.courseCode);
      }
      pointerDragRef.current = null;
      setDragOverTerm(null);
    };

    const handlePointerCancel = () => {
      pointerDragRef.current = null;
      setDragOverTerm(null);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
    };
  }, []);

  const handleConfirmChangeRequirement = () => {
    if (!dragConflict) return;
    setPlan((prev) => ({
      ...prev,
      courses: prev.courses.map((c) =>
        c.course_code === dragConflict.courseCode
          ? { ...c, offered_terms: ["Fall", "Spring"] }
          : c
      ),
    }));
    setPinnedTerms((prev) => ({
      ...prev,
      [dragConflict.courseCode]: dragConflict.targetTerm,
    }));
    setDragConflict(null);
  };

  const handleCopyPetition = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const openCurrentTermEditor = (courses: Course[]) => {
    setEditorSelectedCourseCodes(
      courses
        .filter((course) => course.status === "remaining")
        .map((course) => course.course_code)
    );
    setPendingCustomCourses([]);
    setCustomCourseCode("");
    setCustomCourseTitle("");
    setCustomCourseCredits("3");
    setCustomCourseWorkload("Medium");
    setCustomCourseTerms("both");
    setCurrentTermEditorError(null);
    setCurrentTermEditorOpen(true);
  };

  const addCustomCourseDraft = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCurrentTermEditorError(null);

    const hasInProgressCourses = plan.courses.some((course) => course.status === "in_progress");
    const courseCode = customCourseCode.trim().toUpperCase();
    const credits = Number(customCourseCredits);
    const offeredTerms =
      customCourseTerms === "both"
        ? ["Fall", "Spring"]
        : [customCourseTerms];
    const normalizedCode = courseCode.replace(/[^A-Z0-9]/g, "");
    const codeAlreadyExists = [...plan.courses, ...pendingCustomCourses].some(
      (course) => course.course_code.replace(/[^A-Z0-9]/gi, "").toUpperCase() === normalizedCode
    );

    if (!courseCode || !customCourseTitle.trim() || !Number.isFinite(credits) || credits <= 0) {
      setCurrentTermEditorError("Enter a course code, title, and positive credit value.");
      return;
    }
    if (codeAlreadyExists) {
      setCurrentTermEditorError("That course code is already in this plan.");
      return;
    }
    if (
      !hasInProgressCourses &&
      !isOfferedInTerm(offeredTerms, plan.student_profile.current_term)
    ) {
      setCurrentTermEditorError(
        `${courseCode} is not marked as offered in ${plan.student_profile.current_term}.`
      );
      return;
    }

    const course: Course = {
      course_code: courseCode,
      title: customCourseTitle.trim(),
      credits,
      category: "elective",
      status: "remaining",
      prerequisites: [],
      offered_terms: offeredTerms,
      workload: customCourseWorkload,
    };
    setPendingCustomCourses((previous) => [...previous, course]);
    setEditorSelectedCourseCodes((previous) =>
      previous.includes(courseCode) ? previous : [...previous, courseCode]
    );
    setCustomCourseCode("");
    setCustomCourseTitle("");
    setCustomCourseCredits("3");
  };

  const saveCurrentTermChanges = () => {
    const currentTerm = plan.student_profile.current_term;
    const hasInProgressCourses = plan.courses.some(
      (course) => course.status === "in_progress"
    );

    // Auto-add custom course if fields are populated
    let extraPending: Course[] = [...pendingCustomCourses];
    if (
      customCourseCode.trim() &&
      customCourseTitle.trim()
    ) {
      const autoCode = customCourseCode.trim().toUpperCase();
      const autoCredits = Number(customCourseCredits);
      const autoTerms = customCourseTerms === "both" ? ["Fall", "Spring"] : [customCourseTerms];
      const normalizedAuto = autoCode.replace(/[^A-Z0-9]/g, "");
      const alreadyExists = [...plan.courses, ...extraPending].some(
        (c) => c.course_code.replace(/[^A-Z0-9]/gi, "").toUpperCase() === normalizedAuto
      );
      if (!alreadyExists && Number.isFinite(autoCredits) && autoCredits > 0) {
        const autoCourse: Course = {
          course_code: autoCode,
          title: customCourseTitle.trim(),
          credits: autoCredits,
          category: "elective",
          status: "remaining",
          prerequisites: [],
          offered_terms: autoTerms,
          workload: customCourseWorkload,
        };
        extraPending = [...extraPending, autoCourse];
      }
    }

    // Build selected set including any auto-added custom course codes
    const autoAddedCodes = extraPending.map((c) => c.course_code);
    const currentTermCourses = new Set(
      schedule.semesters
        .find((semester) => semester.term === currentTerm)
        ?.courses.filter((course) => course.status === "remaining")
        .map((course) => course.course_code) ?? []
    );
    const selectedCourses = new Set([...editorSelectedCourseCodes, ...autoAddedCodes]);
    const pendingCourses = new Set(extraPending.map((course) => course.course_code));

    setPinnedTerms((previous) => {
      const next = { ...previous };
      for (const courseCode of currentTermCourses) {
        if (!selectedCourses.has(courseCode)) next[courseCode] = UNSCHEDULED_TERM;
      }
      for (const courseCode of selectedCourses) {
        if (pendingCourses.has(courseCode) && hasInProgressCourses) {
          delete next[courseCode];
          continue;
        }
        if (!currentTermCourses.has(courseCode) || pendingCourses.has(courseCode)) {
          next[courseCode] = currentTerm;
        }
      }
      for (const courseCode of pendingCourses) {
        if (!selectedCourses.has(courseCode)) next[courseCode] = UNSCHEDULED_TERM;
      }
      return next;
    });

    if (extraPending.length > 0) {
      setPlan((previous) => ({
        ...previous,
        courses: [...previous.courses, ...extraPending],
      }));
    }
    setCurrentTermEditorOpen(false);
    setPendingCustomCourses([]);
    setCustomCourseCode("");
    setCustomCourseTitle("");
    setCustomCourseCredits("3");
  };

  const revealOnboardingArrival = (section: HTMLElement) => {
    section.classList.remove("gg-onboarding-arrival");
    void section.offsetHeight;
    section.classList.add("gg-onboarding-arrival");
  };

  const scrollToOnboardingContent = (
    section: HTMLElement | null,
    onComplete?: () => void
  ) => {
    if (!section) return;
    const content = section.firstElementChild ?? section;
    const targetTop =
      window.scrollY + content.getBoundingClientRect().top - ONBOARDING_CONTENT_TOP_GAP;
    animateWindowScrollTo(targetTop, 1100, onboardingScrollCancelRef, () => {
      revealOnboardingArrival(section);
      onComplete?.();
    });
  };

  const openPresets = () => {
    setActiveNav("presets");
    setIntroScrollStep(null);
    // Reset so workspace stays hidden until a preset card is clicked
    setEngineUsed("");
    setPlanReady(false);
    setPinnedTerms({});
    setParseError(null);
    setStage("presets");
    animateWindowScrollTo(0, 900, onboardingScrollCancelRef);
  };

  const openOwnData = () => {
    setActiveNav("upload");
    setIntroScrollStep(null);
    // Reset so workspace stays hidden until a file is uploaded
    setBalanceSheetFile(null);
    setTranscriptFile(null);
    setEngineUsed("");
    setPlanReady(false);
    setPinnedTerms({});
    setParseError(null);
    setStage("own_data");
    animateWindowScrollTo(0, 900, onboardingScrollCancelRef);
  };

  const backToChoose = () => {
    setActiveNav("home");
    setIntroScrollStep(null);
    // Reset both views when going back
    setEngineUsed("");
    setPlanReady(false);
    setBalanceSheetFile(null);
    setTranscriptFile(null);
    setPinnedTerms({});
    setParseError(null);
    setStage("onboarding");
    setTimeout(
      () => scrollToOnboardingContent(chooseRef.current, () => setAutoScrollModeOptions(true)),
      60
    );
  };

  const openSupportPanel = (panel: Exclude<SupportPanel, null>) => {
    setActiveNav("about_support");
    setOpenNavMenu(null);
    setSupportSubmitted(false);
    if (panel === "story") setSupportMode("story");
    else if (panel === "suggestion") setSupportMode("suggestion");
    else if (panel === "bug") setSupportMode("bug");
    setSupportPanel(panel);
  };

  const submitSupportForm = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSupportSubmitted(true);
  };

  const openRoadmap = () => {
    setActiveNav("roadmap");
    if (stage === "onboarding") {
      loadPreset(sampleAthlete as StudentPlan, "D1 CS Athlete Preset");
      setIntroScrollStep(null);
      setStage("presets");
      setTimeout(
        () => roadmapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
        60
      );
      return;
    }

    roadmapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const gpa = plan.student_profile.cumulative_gpa;
  const isChairEligible = typeof gpa === "number" && gpa >= 3.0;
  const profileDetails = plan.student_profile as StudentPlan["student_profile"] & {
    major?: string;
    class_standing?: string;
  };
  const glassCard = darkMode
    ? "border-zinc-800/80 bg-zinc-900/55 backdrop-blur-2xl shadow-xl transition-colors duration-700 ease-in-out"
    : "border-white/70 bg-white/65 backdrop-blur-2xl shadow-lg transition-colors duration-700 ease-in-out";
  const innerGlassCard = darkMode
    ? "border-zinc-800/80 bg-zinc-900/55 backdrop-blur-xl transition-colors duration-700 ease-in-out"
    : "border-slate-200/80 bg-white/70 backdrop-blur-xl transition-colors duration-700 ease-in-out";
  const openTermCourse = plan.courses.find(
    (course) => course.course_code === openTermMenuCode
  );
  const renderTermAvailabilityMenu = () => {
    if (!openTermCourse || !termMenuPosition) return null;

    return (
      <div
        role="menu"
        aria-label={`Set ${openTermCourse.course_code} availability`}
        data-course-term-menu
        style={{
          top: termMenuPosition.top,
          left: termMenuPosition.left,
        }}
        className={`fixed z-[70] w-44 rounded-xl border p-1.5 shadow-2xl backdrop-blur-2xl ${
          darkMode
            ? "border-zinc-700/80 bg-zinc-900/95 text-zinc-100"
            : "border-slate-200 bg-white/95 text-slate-900"
        }`}
      >
        {[
          { label: "Fall only", terms: ["Fall"] },
          { label: "Spring only", terms: ["Spring"] },
          { label: "Fall & Spring", terms: ["Fall", "Spring"] },
        ].map((option) => {
          const selected =
            option.terms.length === openTermCourse.offered_terms.length &&
            option.terms.every((term) => openTermCourse.offered_terms.includes(term));
          return (
            <button
              key={option.label}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              onClick={() =>
                setCourseOfferedTerms(openTermCourse.course_code, option.terms)
              }
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                selected
                  ? "bg-gradient-to-r from-purple-600/15 to-emerald-500/15 font-semibold"
                  : darkMode
                  ? "hover:bg-zinc-800"
                  : "hover:bg-slate-100"
              }`}
            >
              {option.label}
              {selected && (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              )}
            </button>
          );
        })}
      </div>
    );
  };

  const renderWorkspace = (showPill: boolean) => {
    const currentTerm = plan.student_profile.current_term;
    const currentTermHasInProgress = plan.courses.some(
      (course) => course.status === "in_progress"
    );
    const visibleSemesters = schedule.semesters.some(
      (semester) => semester.term === currentTerm
    )
      ? schedule.semesters
      : [
          {
            term: currentTerm,
            courses: [] as Course[],
            totalCredits: 0,
            highWorkloadCount: 0,
            requiresOverloadPetition: false,
          },
          ...schedule.semesters,
        ];

    return (
    <div ref={roadmapRef} className="space-y-6">
      <section
        className={`rounded-2xl border p-5 sm:p-6 space-y-5 transition-colors ${glassCard}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <UserCheck className="w-4 h-4 text-amber-500" />
              <h2 className="text-base font-bold">{plan.student_profile.name}</h2>
              {plan.student_profile.sport && (
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full border ${
                    darkMode
                      ? "bg-sky-500/20 text-sky-300 border-sky-500/40"
                      : "bg-blue-500/15 text-blue-700 border-blue-400/40"
                  }`}
                >
                  {plan.student_profile.sport}
                </span>
              )}
            </div>
            <p className={`text-xs ${darkMode ? "text-zinc-300" : "text-slate-600"}`}>
              Current Term: <strong>{plan.student_profile.current_term}</strong> | Target:{" "}
              <strong>{plan.student_profile.target_graduation}</strong> | Projected:{" "}
              <strong className={schedule.isDelayed ? "text-red-400" : "text-emerald-400"}>
                {schedule.projectedGraduation}
              </strong>
            </p>
            {(profileDetails.class_standing || profileDetails.major) && (
              <p className={`text-xs ${darkMode ? "text-zinc-300" : "text-slate-600"}`}>
                {profileDetails.class_standing}
                {profileDetails.class_standing && profileDetails.major ? " · " : ""}
                {profileDetails.major}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(MODE_LIMITS) as SemesterMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`text-[10px] sm:text-[11px] px-3 py-1.5 rounded-full border font-semibold cursor-pointer transition ${
                  mode === m
                    ? "bg-gradient-to-r from-purple-600 to-blue-600 text-white border-purple-400"
                    : darkMode
                    ? "bg-zinc-900/70 text-zinc-300 border-zinc-700 hover:border-purple-500/60"
                    : "bg-white/70 text-slate-700 border-slate-300 hover:border-purple-400"
                }`}
                title={MODE_LIMITS[m].label}
              >
                {MODE_LIMITS[m].label.split(" (")[0]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className={`rounded-xl border p-3 ${darkMode ? "border-zinc-800 bg-zinc-950/40" : "border-slate-200 bg-white/50"}`}>
            <p className="text-[10px] uppercase tracking-wider opacity-70">Completed</p>
            <p className="text-sm font-bold">{plan.student_profile.completed_credits} cr</p>
          </div>
          <div className={`rounded-xl border p-3 ${darkMode ? "border-zinc-800 bg-zinc-950/40" : "border-slate-200 bg-white/50"}`}>
            <p className="text-[10px] uppercase tracking-wider opacity-70">Required</p>
            <p className="text-sm font-bold">{plan.student_profile.required_total_credits} cr</p>
          </div>
          <div className={`rounded-xl border p-3 ${darkMode ? "border-zinc-800 bg-zinc-950/40" : "border-slate-200 bg-white/50"}`}>
            <p className="text-[10px] uppercase tracking-wider opacity-70">Remaining</p>
            <p className="text-sm font-bold">{Math.max(0, plan.student_profile.required_total_credits - plan.student_profile.completed_credits)} cr</p>
          </div>
          <div className={`rounded-xl border p-3 ${darkMode ? "border-zinc-800 bg-zinc-950/40" : "border-slate-200 bg-white/50"}`}>
            <p className="text-[10px] uppercase tracking-wider opacity-70">GPA</p>
            <p className="text-sm font-bold">{typeof gpa === "number" ? gpa.toFixed(2) : "N/A"}</p>
            <p className={`mt-1 text-[10px] font-medium ${
              typeof gpa !== "number"
                ? darkMode ? "text-zinc-400" : "text-slate-500"
                : isChairEligible
                ? "text-emerald-500"
                : "text-amber-500"
            }`}>
              {typeof gpa !== "number"
                ? "Chair petition eligibility unknown"
                : isChairEligible
                ? "3.0+ Chair Petition eligible"
                : "Below 3.0 Chair Petition threshold"}
            </p>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-[10px] mb-1.5 opacity-80">
            <span>Degree progress</span>
            <span>{progressPercent}%</span>
          </div>
          <div className={`h-2 rounded-full overflow-hidden ${darkMode ? "bg-zinc-800" : "bg-slate-200"}`}>
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 via-purple-500 to-emerald-500 transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none">
          <input
            type="checkbox"
            checked={avoidHeavyFirstTerm}
            onChange={(e) => setAvoidHeavyFirstTerm(e.target.checked)}
            className="accent-purple-600"
          />
          Avoid heavy courses in the first term
        </label>
      </section>

      {/* ── Recommended vs Actual Semester Hours ── */}
      {(() => {
        // Build data points: completed terms (by term_taken), current IP term, and scheduled future terms
        const termCreditMap: Record<string, { actual: number; type: "completed" | "current" | "projected" }> = {};

        // Group completed courses by term_taken (failed = 0 earned)
        for (const c of plan.courses) {
          if (c.status === "completed" && c.term_taken) {
            if (!termCreditMap[c.term_taken]) termCreditMap[c.term_taken] = { actual: 0, type: "completed" };
            termCreditMap[c.term_taken].actual += c.credits;
          }
          if (c.is_retake && c.term_taken) {
            // A previously failed attempt earns 0 credits — show the dip
            if (!termCreditMap[c.term_taken]) termCreditMap[c.term_taken] = { actual: 0, type: "completed" };
            // credits already 0 since we don't add for retakes
          }
        }

        // Current term (IP courses)
        const ipCreditsChart = plan.courses.filter((c) => c.status === "in_progress").reduce((s, c) => s + c.credits, 0);
        if (ipCreditsChart > 0) {
          termCreditMap[plan.student_profile.current_term] = { actual: ipCreditsChart, type: "current" };
        }

        // Projected future semesters from schedule
        for (const sem of schedule.semesters) {
          if (sem.term !== plan.student_profile.current_term && sem.totalCredits > 0) {
            if (!termCreditMap[sem.term]) {
              termCreditMap[sem.term] = { actual: sem.totalCredits, type: "projected" };
            }
          }
        }

        // Sort terms chronologically
        const termOrder = (t: string) => {
          const [season, yr] = t.split(" ");
          return (Number(yr) || 0) * 2 + (season?.toLowerCase().includes("spring") ? 1 : 0);
        };
        const points = Object.entries(termCreditMap)
          .sort(([a], [b]) => termOrder(a) - termOrder(b))
          .map(([term, { actual, type }]) => ({ term, actual, type }));

        if (points.length < 2) return null;

        const RECOMMENDED = 15;
        const W = 560;
        const H = 160;
        const PAD = { top: 16, right: 24, bottom: 36, left: 36 };
        const chartW = W - PAD.left - PAD.right;
        const chartH = H - PAD.top - PAD.bottom;
        const maxCredits = Math.max(RECOMMENDED, ...points.map((p) => p.actual)) + 2;
        const xStep = chartW / (points.length - 1);
        const yScale = (v: number) => chartH - (v / maxCredits) * chartH;

        const polylineActual = points
          .map((p, i) => `${PAD.left + i * xStep},${PAD.top + yScale(p.actual)}`)
          .join(" ");
        const polylineRef = [
          `${PAD.left},${PAD.top + yScale(RECOMMENDED)}`,
          `${PAD.left + (points.length - 1) * xStep},${PAD.top + yScale(RECOMMENDED)}`,
        ].join(" ");

        return (
          <section className={`rounded-2xl border p-5 space-y-3 ${glassCard}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className={`text-sm font-bold ${darkMode ? "text-zinc-100" : "text-slate-900"}`}>
                  Recommended vs Actual Semester Hours
                </h2>
                <p className={`text-[11px] mt-0.5 ${darkMode ? "text-zinc-400" : "text-slate-500"}`}>
                  Hover over any node to see term details
                </p>
              </div>
              <div className="flex items-center gap-4 text-[11px]">
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-6 bg-emerald-400" style={{ borderTop: "2px dashed" }} />
                  <span className={darkMode ? "text-zinc-300" : "text-slate-600"}>Recommended (15 cr)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block h-0.5 w-6 rounded-full bg-gradient-to-r from-blue-500 to-purple-500" />
                  <span className={darkMode ? "text-zinc-300" : "text-slate-600"}>Actual / Projected</span>
                </span>
              </div>
            </div>

            <div className="relative overflow-x-auto">
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="w-full"
                style={{ minWidth: "320px", height: "auto" }}
                aria-label="Semester credit hours chart"
              >
                {/* Grid lines */}
                {[0, 6, 12, 18].filter((v) => v <= maxCredits).map((v) => (
                  <g key={v}>
                    <line
                      x1={PAD.left} y1={PAD.top + yScale(v)}
                      x2={W - PAD.right} y2={PAD.top + yScale(v)}
                      stroke={darkMode ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)"}
                      strokeWidth="1"
                    />
                    <text
                      x={PAD.left - 4} y={PAD.top + yScale(v) + 4}
                      textAnchor="end" fontSize="9"
                      fill={darkMode ? "rgba(255,255,255,0.4)" : "rgba(0,0,0,0.4)"}
                    >{v}</text>
                  </g>
                ))}

                {/* Recommended dashed line */}
                <polyline
                  points={polylineRef}
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="1.5"
                  strokeDasharray="5 3"
                  opacity="0.7"
                />

                {/* Actual line with gradient */}
                <defs>
                  <linearGradient id="gg-chart-grad" x1="0" x2="1" y1="0" y2="0">
                    <stop offset="0%" stopColor="#3b82f6" />
                    <stop offset="100%" stopColor="#a855f7" />
                  </linearGradient>
                </defs>
                <polyline
                  points={polylineActual}
                  fill="none"
                  stroke="url(#gg-chart-grad)"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />

                {/* Nodes */}
                {points.map((p, i) => {
                  const cx = PAD.left + i * xStep;
                  const cy = PAD.top + yScale(p.actual);
                  const isHovered = hoveredIdx === i;
                  const nodeColor = p.type === "current" ? "#f59e0b" : p.type === "projected" ? "#a855f7" : "#3b82f6";
                  return (
                    <g key={p.term}
                      onMouseEnter={() => setHoveredIdx(i)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      style={{ cursor: "pointer" }}
                    >
                      <circle cx={cx} cy={cy} r={isHovered ? 7 : 5} fill={nodeColor} opacity={isHovered ? 1 : 0.85} />
                      {isHovered && (
                        <g>
                          <rect
                            x={Math.min(cx - 48, W - PAD.right - 100)} y={cy - 52}
                            width="104" height="46" rx="6"
                            fill={darkMode ? "rgba(24,24,27,0.95)" : "rgba(255,255,255,0.97)"}
                            stroke={darkMode ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.1)"}
                            strokeWidth="1"
                          />
                          <text x={Math.min(cx, W - PAD.right - 48)} y={cy - 38} textAnchor="middle" fontSize="9" fontWeight="bold" fill={nodeColor}>{p.term}</text>
                          <text x={Math.min(cx, W - PAD.right - 48)} y={cy - 26} textAnchor="middle" fontSize="9" fill={darkMode ? "#d4d4d8" : "#334155"}>Actual: {p.actual} cr</text>
                          <text x={Math.min(cx, W - PAD.right - 48)} y={cy - 15} textAnchor="middle" fontSize="9" fill={darkMode ? "#d4d4d8" : "#334155"}>Rec: {RECOMMENDED} cr  Δ {p.actual - RECOMMENDED > 0 ? "+" : ""}{p.actual - RECOMMENDED}</text>
                        </g>
                      )}
                      {/* Term label */}
                      <text
                        x={cx} y={H - 4}
                        textAnchor="middle" fontSize="8"
                        fill={darkMode ? "rgba(255,255,255,0.45)" : "rgba(0,0,0,0.45)"}
                        transform={`rotate(-35,${cx},${H - 4})`}
                      >
                        {p.term.length > 10 ? p.term.replace("Spring","Spr").replace("Fall","Fal") : p.term}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </section>
        );
      })()}

      {/* ── Course Audit ── */}
      {(() => {
        const deduplicateCourses = (courses: Course[]) => {
          const seen = new Set<string>();
          return courses.filter((course) => {
            if (seen.has(course.course_code)) return false;
            seen.add(course.course_code);
            return true;
          });
        };
        const inProgressCourses = deduplicateCourses(
          plan.courses.filter((course) => course.status === "in_progress")
        );
        const remainingCourses = deduplicateCourses(
          plan.courses.filter((course) => course.status === "remaining")
        );
        const doneCourses = deduplicateCourses(
          plan.courses.filter((course) => course.status === "completed")
        );

        // Map course_code → scheduled semester term for the remaining courses
        const semesterOf: Record<string, string> = {};
        for (const sem of schedule.semesters) {
          for (const c of sem.courses) {
            if (c.status === "remaining") semesterOf[c.course_code] = sem.term;
          }
        }

        return (
          <section className={`rounded-2xl border overflow-hidden ${glassCard}`}>
            <button
              type="button"
              aria-expanded={isAuditOpen}
              onClick={() => setIsAuditOpen((open) => !open)}
              className={`flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition-colors ${
                darkMode ? "hover:bg-zinc-800/40" : "hover:bg-slate-50/60"
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <span>
                  <span className={`block text-base font-bold ${darkMode ? "text-zinc-100" : "text-slate-900"}`}>
                    Course Audit
                  </span>
                  <span className={`block text-[11px] mt-0.5 ${darkMode ? "text-zinc-400" : "text-slate-500"}`}>
                    {plan.courses.length} courses
                  </span>
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                  darkMode ? "border-sky-500/30 bg-sky-500/10 text-sky-300" : "border-sky-200 bg-sky-50 text-sky-700"
                }`}>In Progress {inProgressCourses.length}</span>
                <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                  darkMode ? "border-purple-500/30 bg-purple-500/10 text-purple-300" : "border-purple-200 bg-purple-50 text-purple-700"
                }`}>Remaining {remainingCourses.length}</span>
                <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                  darkMode ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}>Completed {doneCourses.length}</span>
                <ChevronDown className={`h-4 w-4 shrink-0 transition-transform duration-300 ${
                  isAuditOpen ? "rotate-180" : ""
                } ${darkMode ? "text-zinc-400" : "text-slate-400"}`} />
              </span>
            </button>

            {isAuditOpen && (
              <div className={`border-t p-4 ${darkMode ? "border-zinc-700/60" : "border-slate-200/70"}`}>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <details open className={`group overflow-hidden rounded-2xl border ${innerGlassCard}`}>
                    <summary className={`flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 ${
                      darkMode ? "hover:bg-zinc-800/40" : "hover:bg-slate-50/60"
                    }`}>
                      <span className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                        <span className={`text-sm font-bold ${darkMode ? "text-zinc-100" : "text-slate-800"}`}>In Progress</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] ${darkMode ? "bg-zinc-900 text-zinc-300" : "bg-slate-100 text-slate-600"}`}>{inProgressCourses.length}</span>
                      </span>
                      <ChevronDown className={`h-4 w-4 transition-transform group-open:rotate-180 ${darkMode ? "text-zinc-400" : "text-slate-400"}`} />
                    </summary>
                    <div className="p-4 pt-1">
                      <div className="flex flex-wrap gap-2">
                        {inProgressCourses.map((course, idx) => (
                          <span key={`${course.course_code}-${course.status}-${idx}`} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                            darkMode ? "border-sky-500/25 bg-sky-950/30 text-sky-300" : "border-sky-200/70 bg-sky-50/70 text-sky-800"
                          }`}>
                            <span className="font-semibold">{course.course_code}</span>
                            <span>({course.credits} cr)</span>
                          </span>
                        ))}
                        {inProgressCourses.length === 0 && (
                          <p className={`text-xs ${darkMode ? "text-zinc-500" : "text-slate-400"}`}>No courses are currently in progress.</p>
                        )}
                      </div>
                    </div>
                  </details>

                  <details open className={`group overflow-hidden rounded-2xl border ${innerGlassCard}`}>
                    <summary className={`flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 ${
                      darkMode ? "hover:bg-zinc-800/40" : "hover:bg-slate-50/60"
                    }`}>
                      <span className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-purple-400" />
                        <span className={`text-sm font-bold ${darkMode ? "text-zinc-100" : "text-slate-800"}`}>Remaining</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] ${darkMode ? "bg-zinc-900 text-zinc-300" : "bg-slate-100 text-slate-600"}`}>{remainingCourses.length}</span>
                      </span>
                      <ChevronDown className={`h-4 w-4 transition-transform group-open:rotate-180 ${darkMode ? "text-zinc-400" : "text-slate-400"}`} />
                    </summary>
                    <div className="p-4 pt-1">
                      <div className="flex flex-wrap gap-2">
                        {remainingCourses.map((course, idx) => {
                          const assignedTerm = semesterOf[course.course_code] || "Queued";
                          return (
                            <span key={`${course.course_code}-${course.status}-${idx}`} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                              darkMode ? "border-purple-500/25 bg-purple-950/30 text-purple-300" : "border-purple-200/70 bg-purple-50/70 text-purple-800"
                            }`}>
                              <span className="font-semibold">{course.course_code}</span>
                              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                                darkMode ? "bg-zinc-900/80 text-zinc-300" : "bg-white/80 text-slate-600"
                              }`}>{assignedTerm}</span>
                            </span>
                          );
                        })}
                        {remainingCourses.length === 0 && (
                          <p className={`text-xs ${darkMode ? "text-zinc-500" : "text-slate-400"}`}>No remaining courses.</p>
                        )}
                      </div>
                    </div>
                  </details>

                  <details open className={`group overflow-hidden rounded-2xl border ${innerGlassCard}`}>
                    <summary className={`flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 ${
                      darkMode ? "hover:bg-zinc-800/40" : "hover:bg-slate-50/60"
                    }`}>
                      <span className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                        <span className={`text-sm font-bold ${darkMode ? "text-zinc-100" : "text-slate-800"}`}>Completed</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] ${darkMode ? "bg-zinc-900 text-zinc-300" : "bg-slate-100 text-slate-600"}`}>{doneCourses.length}</span>
                      </span>
                      <ChevronDown className={`h-4 w-4 transition-transform group-open:rotate-180 ${darkMode ? "text-zinc-400" : "text-slate-400"}`} />
                    </summary>
                    <div className="p-4 pt-1">
                      <div className="flex flex-wrap gap-2">
                        {doneCourses.map((course, idx) => (
                          <span key={`${course.course_code}-${course.status}-${idx}`} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${
                            darkMode ? "border-emerald-500/25 bg-emerald-950/30 text-emerald-300" : "border-emerald-200/70 bg-emerald-50/70 text-emerald-800"
                          }`}>
                            <span className="font-semibold">{course.course_code}</span>
                            <span>({course.credits} cr)</span>
                          </span>
                        ))}
                        {doneCourses.length === 0 && (
                          <p className={`text-xs ${darkMode ? "text-zinc-500" : "text-slate-400"}`}>
                            {plan.student_profile.completed_credits} prior credits logged
                          </p>
                        )}
                      </div>
                    </div>
                  </details>
                </div>
              </div>
            )}
          </section>
        );
      })()}

      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold tracking-tight">
          Generated Semester Roadmap
        </h2>
        <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
          schedule.isDelayed
            ? "border-red-500/40 bg-red-500/15 text-red-400"
            : "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
        }`}>
          {schedule.isDelayed ? "Delayed" : "On Track"}
        </span>
        <span className={`text-[10px] font-medium px-2.5 py-1 rounded-full border ${
          darkMode ? "border-zinc-700 bg-zinc-900/60 text-zinc-400" : "border-slate-200 bg-slate-50 text-slate-500"
        }`}>
          NB: Right click any class to view its prerequisite and next course flow
        </span>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {visibleSemesters.map((sem) => {
          const isCurrentTerm = sem.term === currentTerm;
          const strain =
            sem.highWorkloadCount >= 3 || sem.totalCredits > 18
              ? "Heavy Strain"
              : sem.highWorkloadCount === 2 || sem.totalCredits >= 16
              ? "Balanced Strain"
              : "Manageable Strain";
          const strainPill =
            strain === "Heavy Strain"
              ? "gg-load-heavy bg-gradient-to-r from-red-600 to-rose-600 text-white"
              : strain === "Balanced Strain"
              ? "gg-load-balanced bg-gradient-to-r from-blue-600 to-blue-500 text-white"
              : "gg-load-manageable bg-gradient-to-r from-emerald-600 to-emerald-500 text-white";

          return (
            <div
              key={sem.term}
              data-semester-term={
                currentTermHasInProgress &&
                isCurrentTerm
                  ? undefined
                  : sem.term
              }
              className={`rounded-2xl border p-5 space-y-4 transition ${
                dragOverTerm === sem.term
                  ? "border-amber-400 bg-amber-500/20 ring-2 ring-amber-400/50 backdrop-blur-2xl"
                  : glassCard
              }`}
            >
              <div className="flex items-center justify-between border-b pb-3 border-slate-400/25">
                <div>
                  <h3 className="text-base font-bold">{sem.term}</h3>
                  <p className={`text-[11px] ${darkMode ? "text-zinc-300" : "text-slate-600"}`}>
                    {sem.totalCredits} Credits | {sem.highWorkloadCount} High Workload
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {isCurrentTerm && (
                    <div className="group relative">
                      <button
                        type="button"
                        title="Add and Drop Classes"
                        aria-label={`Add or drop classes for ${currentTerm}`}
                        onClick={() => openCurrentTermEditor(sem.courses)}
                        className={`grid h-8 w-8 place-items-center rounded-full border transition ${
                          darkMode
                            ? "border-zinc-700 bg-zinc-800/80 text-zinc-200 hover:border-purple-400 hover:text-white"
                            : "border-slate-300 bg-white/70 text-slate-700 hover:border-purple-400 hover:text-purple-700"
                        }`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <span
                        role="tooltip"
                        className={`pointer-events-none absolute right-0 top-full z-20 mt-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-semibold opacity-0 shadow-lg transition group-hover:opacity-100 group-focus-within:opacity-100 ${
                          darkMode
                            ? "bg-zinc-800 text-zinc-100"
                            : "bg-slate-900 text-white"
                        }`}
                      >
                        Add and Drop Classes
                      </span>
                    </div>
                  )}
                  <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${strainPill}`}>
                    {strain}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                {sem.courses.length === 0 && (
                  <p className={`rounded-xl border border-dashed p-4 text-xs ${
                    darkMode
                      ? "border-zinc-700 text-zinc-400"
                      : "border-slate-300 text-slate-500"
                  }`}>
                    No classes are currently scheduled for this term.
                  </p>
                )}
                {sem.courses.map((course, idx) => {
                  const offeredTerms =
                    course.offered_terms?.length > 0
                      ? course.offered_terms
                      : ["Fall", "Spring"];
                  const isInProgress = course.status === "in_progress";
                  const isSingle = offeredTerms.length === 1;
                  const isSpring = isSingle && offeredTerms[0].toLowerCase().includes("spring");
                  const termPill = !isSingle
                    ? "gg-pill-both bg-gradient-to-r from-purple-600 via-teal-500 to-emerald-500 text-white"
                    : isSpring
                    ? "gg-pill-spring bg-gradient-to-r from-blue-600 via-teal-500 to-emerald-500 text-white"
                    : "gg-pill-fall bg-gradient-to-r from-amber-600 to-orange-600 text-white";
                  const loadColor =
                    course.workload === "High"
                      ? "text-red-400 font-semibold"
                      : course.workload === "Medium"
                      ? "text-amber-400 font-medium"
                      : "text-emerald-400 font-medium";

                  return (
                    <div
                      key={`${course.course_code}-${course.status}-${idx}`}
                      draggable={false}
                      title="Right click to view prerequisite flow"
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setFlowCourse(course.course_code);
                        setFlowAnchor({ x: e.clientX, y: e.clientY });
                      }}
                      onPointerDown={(event) => {
                        if (
                          isInProgress ||
                          event.button !== 0 ||
                          (event.target as HTMLElement).closest("button")
                        ) {
                          return;
                        }
                        pointerDragRef.current = {
                          courseCode: course.course_code,
                          startX: event.clientX,
                          startY: event.clientY,
                          started: false,
                          targetTerm: null,
                        };
                      }}
                      className={`p-3.5 rounded-xl border transition select-none ${
                        isInProgress ? "cursor-not-allowed" : "cursor-grab"
                      } ${
                        pinnedTerms[course.course_code]
                          ? "border-amber-400/80 bg-amber-500/10 backdrop-blur-xl"
                          : innerGlassCard
                      }`}
                    >
                      <div className="relative flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold">
                              {course.course_code} ({course.credits} cr)
                            </span>
                            {pinnedTerms[course.course_code] && (
                              <span className="gg-ncaa-pill bg-gradient-to-r from-blue-600 to-purple-600 text-white text-[10px] px-2 py-0.5 rounded-full font-semibold">
                                Pinned
                              </span>
                            )}
                            {isInProgress && (
                              <span className="gg-pill-spring rounded-full border px-2 py-0.5 text-[10px] font-semibold">
                                In Progress · Current Term
                              </span>
                            )}
                          </div>
                          <p className={`text-xs mt-0.5 ${darkMode ? "text-zinc-200" : "text-slate-700"}`}>
                            {course.title}
                          </p>
                        </div>

                        {isInProgress ? (
                          <span className={`rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold ${
                            darkMode ? "text-emerald-300" : "text-emerald-700"
                          }`}>
                            Term locked
                          </span>
                        ) : (
                          <div
                            className="relative flex shrink-0 items-center gap-1"
                            data-course-term-menu
                            draggable={false}
                            onMouseDown={(event) => event.stopPropagation()}
                            onClick={(event) => event.stopPropagation()}
                          >
                            <button
                              type="button"
                              draggable={false}
                              onClick={(event) => {
                                event.stopPropagation();
                                cycleCourseTerm(course.course_code);
                              }}
                              title="Click to cycle semester availability"
                              aria-label={`Cycle ${course.course_code} semester availability`}
                              className={`text-[10px] font-semibold px-2.5 py-1 rounded-full border cursor-pointer hover:scale-105 transition select-none ${termPill}`}
                            >
                              {isSingle ? `${offeredTerms[0]} Only` : "Fall & Spring"}
                            </button>
                            <button
                              type="button"
                              draggable={false}
                              aria-label={`Choose ${course.course_code} semester availability`}
                              aria-haspopup="menu"
                              aria-expanded={openTermMenuCode === course.course_code}
                              onClick={(event) => {
                                event.stopPropagation();
                                const rect = event.currentTarget.getBoundingClientRect();
                                if (openTermMenuCode === course.course_code) {
                                  setOpenTermMenuCode(null);
                                  setTermMenuPosition(null);
                                  return;
                                }
                                const menuWidth = 176;
                                const menuHeight = 132;
                                const left = Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8));
                                const preferredTop = rect.bottom + 6;
                                const top = preferredTop + menuHeight <= window.innerHeight - 8
                                  ? preferredTop
                                  : Math.max(8, rect.top - menuHeight - 6);
                                setTermMenuPosition({ top, left });
                                setOpenTermMenuCode(course.course_code);
                              }}
                              title="Choose semester availability"
                              className={`rounded-full border px-2 py-1 text-[10px] font-semibold cursor-pointer transition ${termPill}`}
                            >
                              ▾
                            </button>
                          </div>
                        )}
                      </div>

                      <div className={`mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] ${darkMode ? "text-zinc-400" : "text-slate-500"}`}>
                        <span>
                          Prereqs:{" "}
                          <strong>
                            {course.prerequisites.length > 0
                              ? course.prerequisites.join(", ")
                              : "None"}
                          </strong>
                        </span>
                        <div className="flex items-center gap-2">
                          <span className={loadColor}>{course.workload} Load</span>
                          <button
                            type="button"
                            draggable={false}
                            onMouseDown={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              event.stopPropagation();
                              askAboutCourse(course.course_code);
                            }}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 font-semibold transition ${
                              darkMode
                                ? "text-emerald-300 hover:bg-emerald-400/10"
                                : "text-emerald-700 hover:bg-emerald-500/10"
                            }`}
                            title={`Ask AI about ${course.course_code}`}
                          >
                            <MessageCircle className="h-3 w-3" />
                            Ask AI
                          </button>
                        </div>
                      </div>
                    </div>
                    );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {schedule.alerts.length > 0 && (
        <section className={`rounded-2xl border p-5 space-y-3 ${glassCard}`} aria-label="Roadmap warnings">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            Roadmap warnings
          </h3>
          {schedule.alerts.map((warning, index) => (
            <article
              key={`${warning.courseCode}-${index}`}
              className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border p-3 ${
                warning.severity === "critical"
                  ? darkMode
                    ? "border-red-400/40 bg-red-950/45 text-red-100"
                    : "border-red-300 bg-red-50/80 text-red-950"
                  : darkMode
                  ? "border-amber-400/40 bg-amber-950/40 text-amber-100"
                  : "border-amber-300 bg-amber-50/80 text-amber-950"
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-semibold">{warning.courseCode}</p>
                <p className="text-xs leading-relaxed">{warning.reason}</p>
                <p className="text-[11px] leading-relaxed opacity-85">
                  Suggested next step: {warning.recommendedFix}
                </p>
              </div>
              <button
                type="button"
                onClick={() => askAboutCourse(warning.courseCode)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition hover:bg-black/10 dark:hover:bg-white/10"
              >
                <MessageCircle className="h-3 w-3" />
                Ask AI
              </button>
            </article>
          ))}
        </section>
      )}

      {showPill && (
        <div className="pt-8 pb-4 flex justify-center">
          <button
            type="button"
            onClick={openOwnData}
            className="inline-flex items-center gap-3 px-8 py-4 rounded-full bg-gradient-to-r from-emerald-500 via-teal-500 to-purple-600 text-white font-bold text-sm sm:text-base shadow-xl shadow-purple-500/30 hover:scale-[1.03] transition-all cursor-pointer"
          >
            <Sparkles className="w-5 h-5" />
            <span>don&apos;t wait get your own today!!!</span>
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
    );
  };

  const topNavButtonClass = (item: TopNavItem) =>
    `inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-3 py-2 text-xs font-semibold transition-colors duration-200 ${
      activeNav === item
        ? "gg-pill-both shadow-md"
        : darkMode
        ? "border-transparent text-zinc-300 hover:bg-zinc-800/80 hover:text-white"
        : "border-transparent text-slate-700 hover:bg-slate-100 hover:text-slate-950"
    }`;

  return (
    <main
      className={`gg-wave-bg relative min-h-screen overflow-x-hidden transition-colors duration-700 ease-in-out ${
        darkMode ? "text-zinc-100" : "gg-wave-bg-light text-slate-900"
      } ${chatOpen ? "xl:pr-[420px] transition-[padding] duration-300" : ""}`}
    >
      <div
        ref={topNavRef}
        aria-label="GradGuard primary navigation"
        aria-hidden={!topNavVisible}
        onMouseEnter={() => setTopNavVisible(true)}
        className={`fixed left-1/2 top-5 z-50 flex w-[calc(100vw-1rem)] max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-1.5 rounded-full border px-2 py-2 shadow-2xl backdrop-blur-2xl transition-all duration-300 ease-out sm:w-max sm:gap-2 sm:px-3 ${
          darkMode
            ? "border-zinc-700/70 bg-zinc-900/80 text-zinc-100"
            : "border-slate-200/80 bg-white/85 text-slate-900"
        } ${
          topNavVisible
            ? "pointer-events-auto translate-y-0 scale-100 opacity-100"
            : "pointer-events-none -translate-y-3 scale-95 opacity-0"
        }`}
      >
        <button
          type="button"
          onClick={backToChoose}
          aria-label="GradGuard AI home"
          tabIndex={topNavVisible ? 0 : -1}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-1.5 py-1 text-xs font-bold transition-colors hover:bg-black/5 dark:hover:bg-white/10"
        >
          <GradGuardLogo theme={darkMode ? "dark" : "light"} size={24} elevated />
          <span className="whitespace-nowrap">GradGuard AI</span>
        </button>

        <div
          className="relative flex min-w-0 flex-1 items-center justify-center sm:flex-none"
          onMouseLeave={() => setOpenNavMenu(null)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpenNavMenu(null);
          }}
        >
        <nav className="flex min-w-0 items-center justify-center gap-0.5 overflow-x-auto sm:flex-none sm:gap-1" aria-label="Main navigation">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={openNavMenu === "home"}
            onMouseEnter={() => setOpenNavMenu("home")}
            onFocus={() => setOpenNavMenu("home")}
            onClick={() => setOpenNavMenu("home")}
            tabIndex={topNavVisible ? 0 : -1}
            className={topNavButtonClass("home")}
          >
            Home <ChevronDown className="ml-1 h-3 w-3" />
          </button>
          <button type="button" onMouseEnter={() => setOpenNavMenu(null)} onClick={openPresets} tabIndex={topNavVisible ? 0 : -1} className={topNavButtonClass("presets")}>
            Presets
          </button>
          <button type="button" onMouseEnter={() => setOpenNavMenu(null)} onClick={openOwnData} tabIndex={topNavVisible ? 0 : -1} className={topNavButtonClass("upload")}>
            Upload PDFs
          </button>
          <button
            type="button"
            onMouseEnter={() => setOpenNavMenu(null)}
            onClick={openRoadmap}
            tabIndex={topNavVisible ? 0 : -1}
            className={topNavButtonClass("roadmap")}
          >
            Roadmap
          </button>
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={openNavMenu === "about_support"}
            onMouseEnter={() => setOpenNavMenu("about_support")}
            onFocus={() => setOpenNavMenu("about_support")}
            onClick={() => setOpenNavMenu("about_support")}
            tabIndex={topNavVisible ? 0 : -1}
            className={topNavButtonClass("about_support")}
          >
            About &amp; Support <ChevronDown className="ml-1 h-3 w-3" />
          </button>
        </nav>
          {openNavMenu && (
            <div
              role="menu"
              aria-label={
                openNavMenu === "home"
                  ? "Home shortcuts"
                  : "About and Support"
              }
              className={`absolute top-full z-[60] w-60 rounded-2xl border p-2 shadow-2xl backdrop-blur-2xl ${
                darkMode
                  ? "border-zinc-700/70 bg-zinc-900/95 text-zinc-100"
                  : "border-slate-200/80 bg-white/95 text-slate-900"
              } ${openNavMenu === "home" ? "left-0" : "right-0"}`}
            >
              {openNavMenu === "home" ? (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenNavMenu(null);
                      openOwnData();
                    }}
                    className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-purple-500/10"
                  >
                    Upload PDFs / Transcript
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenNavMenu(null);
                      openPresets();
                    }}
                    className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-emerald-500/10"
                  >
                    Load Preset Scenarios
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenNavMenu(null);
                      openRoadmap();
                    }}
                    className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-blue-500/10"
                  >
                    Roadmap
                  </button>
                </>
              ) : (
                <>
                  <button type="button" role="menuitem" onClick={() => openSupportPanel("mission")} className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-blue-500/10">
                    Mission Statement
                  </button>
                  <button type="button" role="menuitem" onClick={() => openSupportPanel("about-ai")} className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-purple-500/10">
                    About the AI
                  </button>
                  <button type="button" role="menuitem" onClick={() => openSupportPanel("contact")} className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-blue-500/10">
                    Contact / Support
                  </button>
                  <button type="button" role="menuitem" onClick={() => openSupportPanel("story")} className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-purple-500/10">
                    Share Your Story
                  </button>
                  <button type="button" role="menuitem" onClick={() => openSupportPanel("bug")} className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-amber-500/10">
                    Report an Issue
                  </button>
                  <button type="button" role="menuitem" onClick={() => openSupportPanel("suggestion")} className="block w-full rounded-xl px-3 py-2.5 text-left text-sm font-medium transition hover:bg-emerald-500/10">
                    Suggestion
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setDarkMode((previous) => !previous)}
          tabIndex={topNavVisible ? 0 : -1}
          aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-2 text-xs font-semibold transition-colors duration-700 ease-in-out sm:px-3 ${
            darkMode
              ? "border-zinc-700/80 bg-zinc-800/80 text-amber-300 hover:bg-zinc-700"
              : "border-slate-300/80 bg-white/75 text-slate-800 hover:bg-white"
          }`}
        >
          {darkMode ? (
            <>
              <Sun className="h-3.5 w-3.5 text-amber-400" />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5 text-purple-600" />
              <span>Dark Mode</span>
            </>
          )}
        </button>
      </div>

      <button
        type="button"
        onClick={() => setDarkMode((previous) => !previous)}
        aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
        className={`fixed bottom-5 left-5 z-50 inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-semibold shadow-xl backdrop-blur-2xl transition-colors duration-500 ${
          darkMode
            ? "border-zinc-700/80 bg-zinc-900/80 text-amber-300 hover:bg-zinc-800"
            : "border-slate-300/80 bg-white/80 text-slate-800 hover:bg-white"
        }`}
      >
        {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        {darkMode ? "Light Mode" : "Dark Mode"}
      </button>

      <div className="gg-wave-content relative z-10">
        {stage === "onboarding" && (
          <div className="w-full">
            <section ref={welcomeRef} className="relative isolate min-h-screen flex flex-col items-center justify-center px-6 text-center">
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-4 rounded-[2rem] border backdrop-blur-3xl sm:inset-8 ${
                  darkMode
                    ? "border-zinc-700/50 bg-zinc-950/20"
                    : "border-white/50 bg-white/20"
                }`}
              />
              <div className="relative z-10 max-w-3xl mx-auto flex flex-col items-center space-y-6">
                <div
                  ref={logoRef}
                  className={`flex justify-center ${
                    introStep >= 1 ? "gg-intro-fade-in" : "opacity-0"
                  }`}
                >
                  <GradGuardLogo
                    theme={darkMode ? "dark" : "light"}
                    size={220}
                    elevated
                    showTagline={false}
                  />
                </div>
                <p
                  className={`text-base sm:text-xl font-medium tracking-wide ${
                    darkMode ? "text-zinc-300" : "text-slate-600"
                  } ${introStep >= 3 ? "gg-intro-fade-in" : "opacity-0"}`}
                >
                  Graduate on Time, Every Time.
                </p>
                <h1
                  className={`text-3xl sm:text-5xl font-extrabold tracking-tight ${
                    introStep >= 2 ? "gg-intro-fade-in" : "opacity-0"
                  }`}
                >
                  Welcome to{" "}
                  <span className="bg-gradient-to-r from-[#2563EB] via-[#7C3AED] to-[#10B981] bg-clip-text text-transparent">
                    GradGuard AI
                  </span>
                </h1>
                <div className="h-14 flex items-center justify-center pt-2">
                  {showStartPrompt && (
                    <button
                      type="button"
                      onClick={() => {
                        setIntroScrollStep("about");
                        setActiveNav("about_support");
                        scrollToOnboardingContent(aboutRef.current);
                      }}
                      className={`gg-smooth-reveal inline-flex items-center gap-2 text-sm font-medium tracking-wider lowercase cursor-pointer transition ${
                        darkMode
                          ? "text-zinc-300 hover:text-emerald-400"
                          : "text-slate-700 hover:text-purple-700"
                      }`}
                    >
                      <span>let&apos;s get started</span>
                      <ChevronDown className="w-4 h-4 text-purple-400" />
                    </button>
                  )}
                </div>
              </div>
            </section>

            <section
              ref={aboutRef}
              className="min-h-screen flex flex-col justify-between max-w-6xl mx-auto px-6 py-20 gg-smooth-reveal"
            >
              <div className="space-y-10 my-auto">
                <div className="max-w-3xl mx-auto text-center space-y-4">
                  <span className="gg-load-balanced inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-semibold border">
                    <Sparkles className="w-3.5 h-3.5" />
                    About GradGuard AI
                  </span>
                  <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">
                    Proactive Degree Intelligence Built to Prevent Surprise Delays
                  </h2>
                  <p
                    className={`text-sm sm:text-base leading-relaxed ${
                      darkMode ? "text-zinc-300" : "text-slate-600"
                    }`}
                  >
                    GradGuard AI audits your academic balance sheet and transcript against
                    university prerequisite chains, Fall-only and Spring-only course locks, and
                    credit load caps.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div
                    className={`group gg-about-photo-frame gg-about-photo-primary relative h-56 overflow-hidden border shadow-lg backdrop-blur-2xl sm:h-64 ${
                      darkMode ? "border-zinc-700/70" : "border-white/80"
                    }`}
                  >
                    <Image
                      src="/images/graduation-ceremony-4k.webp"
                      alt="Graduates celebrating together at commencement"
                      fill
                      sizes="(min-width: 768px) 50vw, 100vw"
                      className="object-cover object-[center_35%] transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-zinc-950/65 via-zinc-950/10 to-transparent" />
                    <span className="absolute bottom-4 left-4 rounded-full border border-white/30 bg-zinc-950/45 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-xl">
                      Every milestone matters
                    </span>
                  </div>
                  <div
                    className={`group gg-about-photo-frame gg-about-photo-secondary relative h-56 overflow-hidden border shadow-lg backdrop-blur-2xl sm:h-64 ${
                      darkMode ? "border-zinc-700/70" : "border-white/80"
                    }`}
                  >
                    <Image
                      src="/images/graduation-ceremony-4k.webp"
                      alt="A graduating class celebrating with family and supporters"
                      fill
                      sizes="(min-width: 768px) 50vw, 100vw"
                      className="object-cover object-[center_68%] transition-transform duration-500 group-hover:scale-105"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-zinc-950/65 via-zinc-950/10 to-transparent" />
                    <span className="absolute bottom-4 left-4 rounded-full border border-white/30 bg-zinc-950/45 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-xl">
                      A future worth protecting
                    </span>
                  </div>
                </div>
              </div>
              <div className="pt-10 flex justify-center">
                <DelayedNextPill
                  ariaLabel="Next: Why students use GradGuard AI"
                  onClick={() => {
                    setIntroScrollStep(null);
                    setActiveNav("home");
                    scrollToOnboardingContent(whyRef.current);
                  }}
                />
              </div>
            </section>

            <section
              ref={whyRef}
              className="relative min-h-screen flex flex-col justify-between max-w-6xl mx-auto px-6 py-16 sm:py-20 gg-smooth-reveal"
            >
              <div className="my-auto grid w-full items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
                <div className="space-y-6">
                  <span className="gg-load-balanced inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-semibold">
                    <Sparkles className="h-3.5 w-3.5" />
                    Why students use GradGuard AI
                  </span>
                  <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                    A degree audit is a checklist. Your path to graduation needs a guardrail.
                  </h2>
                  <p className={`text-sm leading-relaxed sm:text-base ${darkMode ? "text-zinc-300" : "text-slate-600"}`}>
                    A static audit can show what remains, but not always what could delay you.
                    GradGuard AI maps the sequence ahead so you can spot problems before
                    registration closes.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className={`${innerGlassCard} rounded-2xl border p-4`}>
                      <BookOpen className="mb-3 h-5 w-5 text-blue-400" />
                      <h3 className="text-sm font-bold">Prerequisites</h3>
                      <p className={`mt-1 text-xs leading-relaxed ${darkMode ? "text-zinc-400" : "text-slate-600"}`}>
                        See course chains that can block later classes.
                      </p>
                    </div>
                    <div className={`${innerGlassCard} rounded-2xl border p-4`}>
                      <Calendar className="mb-3 h-5 w-5 text-emerald-400" />
                      <h3 className="text-sm font-bold">Term locks</h3>
                      <p className={`mt-1 text-xs leading-relaxed ${darkMode ? "text-zinc-400" : "text-slate-600"}`}>
                        Flag Fall Only and Spring Only timing traps.
                      </p>
                    </div>
                    <div className={`${innerGlassCard} rounded-2xl border p-4`}>
                      <ShieldAlert className="mb-3 h-5 w-5 text-purple-400" />
                      <h3 className="text-sm font-bold">Workload strain</h3>
                      <p className={`mt-1 text-xs leading-relaxed ${darkMode ? "text-zinc-400" : "text-slate-600"}`}>
                        Catch overloaded semesters before you enroll.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="relative mx-auto h-[350px] w-full max-w-[500px] sm:h-[430px]">
                  <div aria-hidden="true" className="gg-marketing-glow gg-marketing-glow-ai" />
                  <figure className="gg-marketing-cutout gg-marketing-ai-primary">
                    <Image
                      src="/images/studies-college-4k.webp"
                      alt="Students studying together at a college"
                      fill
                      sizes="(min-width: 1024px) 38vw, 90vw"
                      className="object-cover"
                    />
                  </figure>
                  <figure className="gg-marketing-cutout gg-marketing-ai-secondary">
                    <Image
                      src="/images/campus-students-4k.webp"
                      alt="Students talking together on campus"
                      fill
                      sizes="(min-width: 1024px) 25vw, 60vw"
                      className="object-cover"
                    />
                  </figure>
                  <div className={`gg-marketing-float absolute right-0 top-[9%] z-10 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold shadow-xl backdrop-blur-2xl ${darkMode ? "border-zinc-700 bg-zinc-900/80 text-zinc-100" : "border-white/80 bg-white/85 text-slate-800"}`}>
                    Prerequisite bottlenecks
                  </div>
                  <div className={`gg-marketing-float gg-marketing-float-delay absolute bottom-[4%] left-0 z-10 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold shadow-xl backdrop-blur-2xl ${darkMode ? "border-zinc-700 bg-zinc-900/80 text-zinc-100" : "border-white/80 bg-white/85 text-slate-800"}`}>
                    Term locks and strain, surfaced early
                  </div>
                </div>
              </div>
              <div className="flex justify-center pt-10">
                <DelayedNextPill
                  ariaLabel="Next: Protect your investment"
                  onClick={() => {
                    setActiveNav("home");
                    scrollToOnboardingContent(investmentRef.current);
                  }}
                />
              </div>
            </section>

            <section
              ref={investmentRef}
              className="relative min-h-screen flex flex-col justify-between max-w-6xl mx-auto px-6 py-16 sm:py-20 gg-smooth-reveal"
            >
              <div className="my-auto grid w-full items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
                <div className="space-y-6">
                  <span className="gg-pill-fall inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-semibold">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Protect your investment
                  </span>
                  <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                    University is expensive. A missed course can cost another semester.
                  </h2>
                  <p className={`text-sm leading-relaxed sm:text-base ${darkMode ? "text-zinc-300" : "text-slate-600"}`}>
                    One missed prerequisite can push a required course to its next offering,
                    adding thousands in tuition, fees, and living costs. An overloaded schedule
                    can also increase stress, burnout, and the risk of leaving school before
                    graduation.
                  </p>
                  <div className={`rounded-3xl border p-5 backdrop-blur-2xl ${darkMode ? "border-emerald-400/25 bg-zinc-900/60" : "border-emerald-200/80 bg-white/65"}`}>
                    <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${darkMode ? "text-emerald-300" : "text-emerald-700"}`}>
                      Our mission
                    </p>
                    <p className="mt-2 text-xl font-bold tracking-tight sm:text-2xl">
                      Building proud families, one graduate at a time.
                    </p>
                    <p className={`mt-2 text-sm leading-relaxed ${darkMode ? "text-zinc-300" : "text-slate-600"}`}>
                      A clearer plan can help students and families make informed decisions
                      before a small scheduling issue becomes a bigger setback.
                    </p>
                  </div>
                </div>

                <div className="relative mx-auto h-[350px] w-full max-w-[500px] sm:h-[430px]">
                  <div aria-hidden="true" className="gg-marketing-glow gg-marketing-glow-family" />
                  <figure className="gg-marketing-cutout gg-marketing-family-primary">
                    <Image
                      src="/images/graduation-family-4k.webp"
                      alt="A Black graduate in cap and gown embracing a child, with family beside her"
                      fill
                      sizes="(min-width: 1024px) 38vw, 90vw"
                      className="object-cover"
                    />
                  </figure>
                  <figure className="gg-marketing-cutout gg-marketing-family-secondary">
                    <Image
                      src="/images/graduation-family-community-4k.webp"
                      alt="Two Black graduates celebrating alongside an older family member"
                      fill
                      sizes="(min-width: 1024px) 25vw, 55vw"
                      className="object-cover"
                    />
                  </figure>
                  <div className={`gg-marketing-float absolute right-0 top-[8%] z-10 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold shadow-xl backdrop-blur-2xl ${darkMode ? "border-amber-400/40 bg-zinc-900/85 text-amber-100" : "border-amber-200 bg-white/90 text-amber-900"}`}>
                    Protect time and tuition
                  </div>
                  <div className={`gg-marketing-float gg-marketing-float-delay absolute bottom-[3%] left-0 z-10 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold shadow-xl backdrop-blur-2xl ${darkMode ? "border-emerald-400/35 bg-zinc-900/85 text-emerald-100" : "border-emerald-200 bg-white/90 text-emerald-900"}`}>
                    Plan toward graduation
                  </div>
                </div>
              </div>
              <div className="flex justify-center pt-10">
                <DelayedNextPill
                  ariaLabel="Next: Choose how to explore GradGuard AI"
                  onClick={() => {
                    setActiveNav("home");
                    setChooserAnimation(true);
                    scrollToOnboardingContent(chooseRef.current, () =>
                      setAutoScrollModeOptions(true)
                    );
                  }}
                />
              </div>
            </section>

            <section
              ref={chooseRef}
              className="min-h-screen flex flex-col items-center justify-between max-w-5xl mx-auto px-6 py-12"
            >
              <div className="pt-2 flex justify-center">
                <GradGuardLogo
                  theme={darkMode ? "dark" : "light"}
                  size={160}
                  elevated
                  showTagline
                />
              </div>
              <div className="w-full my-auto py-12 space-y-8">
                <div className="text-center space-y-2">
                  <h2 className="text-2xl sm:text-3xl font-bold">
                    Choose How You Want to Explore GradGuard AI
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-4xl mx-auto">
                  <button
                    type="button"
                    data-mode-option
                    onClick={openPresets}
                    className={`${chooserAnimation ? "gg-slide-left" : ""} group text-left rounded-3xl border p-8 transition-all hover:-translate-y-1 cursor-pointer space-y-4 ${glassCard}`}
                  >
                    <span className="gg-load-manageable inline-flex px-3 py-1 rounded-full text-[11px] font-semibold border">
                      Instant Demo Scenarios
                    </span>
                    <div aria-hidden="true" className="gg-mode-illustration gg-mode-presets">
                      <div className={`gg-mode-preset-card gg-mode-preset-back ${darkMode ? "border-zinc-700 bg-zinc-900/90 text-zinc-100" : "border-white/90 bg-white/90 text-slate-800"}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold">Finance pathway</span>
                          <Calendar className="h-4 w-4 text-emerald-400" />
                        </div>
                        <div className="mt-4 flex gap-1.5">
                          <span className="gg-mode-mini-bar w-1/3 bg-emerald-400/80" />
                          <span className="gg-mode-mini-bar w-1/2 bg-purple-400/70" />
                        </div>
                      </div>
                      <div className={`gg-mode-preset-card gg-mode-preset-front ${darkMode ? "border-zinc-700 bg-zinc-900/90 text-zinc-100" : "border-white/90 bg-white/90 text-slate-800"}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold">CS Student-Athlete</span>
                          <BookOpen className="h-4 w-4 text-blue-400" />
                        </div>
                        <div className="mt-4 flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-blue-400" />
                          <span className="gg-mode-mini-bar flex-1 bg-blue-400/40" />
                          <span className="h-2 w-2 rounded-full bg-purple-400" />
                          <span className="gg-mode-mini-bar flex-1 bg-purple-400/40" />
                          <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        </div>
                      </div>
                      <span className="gg-mode-orbit-chip"><Sparkles className="h-4 w-4" /></span>
                    </div>
                    <h3 className="text-2xl font-bold">Load Presets</h3>
                    <p className={`text-xs sm:text-sm ${darkMode ? "text-zinc-300" : "text-slate-600"}`}>
                      Explore sample Student-Athlete and Pre-Med scenarios with remaining classes
                      and semester roadmaps.
                    </p>
                    <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-400">
                      <ArrowLeft className="w-4 h-4" />
                      <span>Open Preset Scenarios</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    data-mode-option
                    onClick={openOwnData}
                    className={`${chooserAnimation ? "gg-slide-right" : ""} group text-left rounded-3xl border p-8 transition-all hover:-translate-y-1 cursor-pointer space-y-4 ${glassCard}`}
                  >
                    <span className="gg-ncaa-pill inline-flex px-3 py-1 rounded-full text-[11px] font-semibold border">
                      Personalized AI Audit
                    </span>
                    <div aria-hidden="true" className="gg-mode-illustration gg-mode-upload">
                      <div className={`gg-mode-document gg-mode-document-audit ${darkMode ? "border-zinc-700 bg-zinc-900/90 text-zinc-100" : "border-white/90 bg-white/90 text-slate-800"}`}>
                        <span className="gg-mode-file-icon bg-purple-500/15 text-purple-400"><FileUp className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1">
                          <strong className="block truncate text-[10px]">Degree audit</strong>
                          <small className="block text-[9px] opacity-60">Balance sheet PDF</small>
                        </span>
                        <span className="text-[9px] font-bold text-purple-400">PDF</span>
                      </div>
                      <div className={`gg-mode-document gg-mode-document-transcript ${darkMode ? "border-zinc-700 bg-zinc-900/90 text-zinc-100" : "border-white/90 bg-white/90 text-slate-800"}`}>
                        <span className="gg-mode-file-icon bg-blue-500/15 text-blue-400"><FileUp className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1">
                          <strong className="block truncate text-[10px]">Transcript</strong>
                          <small className="block text-[9px] opacity-60">Unofficial PDF</small>
                        </span>
                        <span className="text-[9px] font-bold text-blue-400">PDF</span>
                      </div>
                      <span className="gg-mode-upload-check"><CheckCircle2 className="h-5 w-5" /></span>
                      <span className="gg-mode-upload-spark"><Sparkles className="h-4 w-4" /></span>
                    </div>
                    <h3 className="text-2xl font-bold">Load Own Data</h3>
                    <p className={`text-xs sm:text-sm ${darkMode ? "text-zinc-300" : "text-slate-600"}`}>
                      Upload your Balance Sheet PDF and/or Transcript PDF to auto-populate your
                      personalized roadmap.
                    </p>
                    <div className="inline-flex items-center gap-2 text-xs font-bold text-purple-400">
                      <span>Upload Academic PDFs</span>
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </button>
                </div>
              </div>
              <div className="h-4" />
            </section>
          </div>
        )}

        {stage === "presets" && (
          <div className="gg-stage-blur-fade min-h-screen max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-20 space-y-6">
            <div className="grid grid-cols-1 items-center gap-4 pr-28 md:grid-cols-[minmax(0,1fr)_160px_minmax(0,1fr)]">
              <div className="flex min-w-0 items-center gap-4">
                <button
                  type="button"
                  onClick={backToChoose}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border backdrop-blur-xl cursor-pointer ${
                    darkMode
                      ? "bg-zinc-900/65 border-zinc-700 text-zinc-200"
                      : "bg-white/75 border-slate-300 text-slate-700"
                  }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <h1 className="whitespace-nowrap bg-gradient-to-r from-[#2563EB] via-[#7C3AED] to-[#10B981] bg-clip-text text-2xl font-extrabold tracking-tight text-transparent sm:text-3xl xl:text-5xl">
                  GradGuard AI
                </h1>
              </div>
              <div className="flex justify-center">
                <GradGuardLogo theme={darkMode ? "dark" : "light"} size={160} elevated />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 md:justify-end">
                <button
                  type="button"
                  onClick={() =>
                    loadPreset(sampleAthlete as StudentPlan, "D1 CS Athlete Preset")
                  }
                  className={`text-xs px-3.5 py-2 rounded-full font-semibold border cursor-pointer ${
                    engineUsed === "D1 CS Athlete Preset"
                      ? "bg-emerald-500 text-white border-emerald-400 shadow-md"
                      : darkMode
                      ? "bg-zinc-900/65 border-zinc-700"
                      : "bg-white/75 border-slate-300"
                  }`}
                >
                  CS Student-Athlete
                </button>
                <button
                  type="button"
                  onClick={() =>
                    loadPreset(samplePremed as StudentPlan, "Pre-Med Biology Preset")
                  }
                  className={`text-xs px-3.5 py-2 rounded-full font-semibold border cursor-pointer ${
                    engineUsed === "Pre-Med Biology Preset"
                      ? "bg-purple-600 text-white border-purple-500 shadow-md"
                      : darkMode
                      ? "bg-zinc-900/65 border-zinc-700"
                      : "bg-white/75 border-slate-300"
                  }`}
                >
                  Pre-Med Track
                </button>
                <button
                  type="button"
                  onClick={() =>
                    loadPreset(
                      sampleFinanceSophomore as StudentPlan,
                      "Sophomore Finance Preset"
                    )
                  }
                  className={`text-xs px-3.5 py-2 rounded-full font-semibold border cursor-pointer ${
                    engineUsed === "Sophomore Finance Preset"
                      ? "bg-indigo-600 text-white border-indigo-500 shadow-md"
                      : darkMode
                      ? "bg-zinc-900/65 border-zinc-700"
                      : "bg-white/75 border-slate-300"
                  }`}
                >
                  Sophomore Finance
                </button>
                <button
                  type="button"
                  onClick={() =>
                    loadPreset(
                      sampleRetakeStudent as StudentPlan,
                      "Civil Engineering Retake Preset"
                    )
                  }
                  className={`text-xs px-3.5 py-2 rounded-full font-semibold border cursor-pointer ${
                    engineUsed === "Civil Engineering Retake Preset"
                      ? "bg-rose-600 text-white border-rose-500 shadow-md"
                      : darkMode
                      ? "bg-zinc-900/65 border-zinc-700"
                      : "bg-white/75 border-slate-300"
                  }`}
                >
                  Civil Eng. Retake
                </button>
              </div>
            </div>
            {planReady && renderWorkspace(true)}
          </div>
        )}

        {stage === "own_data" && (
          <div className="gg-stage-blur-fade min-h-screen max-w-7xl mx-auto px-4 sm:px-6 pt-6 pb-20 space-y-6">
            <div className="grid grid-cols-1 items-center gap-4 pr-28 md:grid-cols-[minmax(0,1fr)_160px_minmax(0,1fr)]">
              <div className="flex min-w-0 items-center gap-4">
                <button
                  type="button"
                  onClick={backToChoose}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border backdrop-blur-xl cursor-pointer ${
                    darkMode
                      ? "bg-zinc-900/65 border-zinc-700 text-zinc-200"
                      : "bg-white/75 border-slate-300 text-slate-700"
                  }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
                <h1 className="whitespace-nowrap bg-gradient-to-r from-[#2563EB] via-[#7C3AED] to-[#10B981] bg-clip-text text-2xl font-extrabold tracking-tight text-transparent sm:text-3xl xl:text-5xl">
                  GradGuard AI
                </h1>
              </div>
              <div className="flex justify-center">
                <GradGuardLogo theme={darkMode ? "dark" : "light"} size={160} elevated />
              </div>
              <div className="flex justify-center md:justify-end">
                <button
                  type="button"
                  onClick={openPresets}
                  className={`text-xs px-3.5 py-2 rounded-full font-semibold border backdrop-blur-xl cursor-pointer ${
                    darkMode
                      ? "bg-zinc-900/65 border-zinc-700 text-emerald-400"
                      : "bg-white/75 border-slate-300 text-emerald-700"
                  }`}
                >
                  View Sample Presets
                </button>
              </div>
            </div>
            <section className={`rounded-2xl border p-5 sm:p-6 space-y-4 ${glassCard}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-purple-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Upload Balance Sheet &amp; Transcript PDFs
                </h2>
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border ${
                  isParsing
                    ? "border-purple-500/60 bg-purple-500/10 gg-pill-wave"
                    : "bg-purple-500/20 text-purple-400 border-purple-500/40"
                }`}>
                  {isParsing ? (
                    <>
                      <span
                        style={{ animationDelay: "0ms", animationDuration: "0.9s" }}
                        className="inline-block h-1.5 w-1.5 rounded-full bg-current animate-bounce"
                      />
                      <span
                        style={{ animationDelay: "160ms", animationDuration: "0.9s" }}
                        className="inline-block h-1.5 w-1.5 rounded-full bg-current animate-bounce"
                      />
                      <span
                        style={{ animationDelay: "320ms", animationDuration: "0.9s" }}
                        className="inline-block h-1.5 w-1.5 rounded-full bg-current animate-bounce"
                      />
                      <span>Analyzing</span>
                    </>
                  ) : balanceSheetFile || transcriptFile ? (
                    "Synced"
                  ) : (
                    "Ready"
                  )}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className={`flex flex-col justify-between p-4 rounded-xl border-2 border-dashed backdrop-blur-xl ${
                    darkMode
                      ? "border-purple-500/40 bg-zinc-950/55"
                      : "border-purple-400/60 bg-purple-50/50"
                  }`}>
                  <label className="cursor-pointer">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold">
                      <FileUp className="w-4 h-4 text-purple-400" />
                      1. Balance Sheet / Degree Audit (PDF)
                    </span>
                    <p className="text-[11px] mt-2 truncate opacity-80">
                      {balanceSheetFile
                        ? balanceSheetFile.name
                        : "Click to upload Balance Sheet PDF"}
                    </p>
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setBalanceSheetFile(f);
                        if (f) setAutoParseTrigger((n) => n + 1);
                      }}
                    />
                  </label>
                  {balanceSheetFile && (
                    <button
                      type="button"
                      onClick={() => setBalanceSheetFile(null)}
                      className={`mt-2 self-start inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
                        darkMode
                          ? "border-zinc-700 text-zinc-400 hover:border-red-500/60 hover:text-red-400"
                          : "border-slate-300 text-slate-500 hover:border-red-400 hover:text-red-600"
                      }`}
                    >
                      <X className="w-3 h-3" /> Clear
                    </button>
                  )}
                </div>
                <div className={`flex flex-col justify-between p-4 rounded-xl border-2 border-dashed backdrop-blur-xl ${
                    darkMode
                      ? "border-emerald-500/40 bg-zinc-950/55"
                      : "border-emerald-400/60 bg-emerald-50/50"
                  }`}>
                  <label className="cursor-pointer">
                    <span className="inline-flex items-center gap-2 text-xs font-semibold">
                      <FileUp className="w-4 h-4 text-emerald-400" />
                      2. Unofficial Transcript (PDF)
                    </span>
                    <p className="text-[11px] mt-2 truncate opacity-80">
                      {transcriptFile
                        ? transcriptFile.name
                        : "Click to upload Transcript PDF"}
                    </p>
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setTranscriptFile(f);
                        if (f) setAutoParseTrigger((n) => n + 1);
                      }}
                    />
                  </label>
                  {transcriptFile && (
                    <button
                      type="button"
                      onClick={() => setTranscriptFile(null)}
                      className={`mt-2 self-start inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
                        darkMode
                          ? "border-zinc-700 text-zinc-400 hover:border-red-500/60 hover:text-red-400"
                          : "border-slate-300 text-slate-500 hover:border-red-400 hover:text-red-600"
                      }`}
                    >
                      <X className="w-3 h-3" /> Clear
                    </button>
                  )}
                </div>
              </div>
              {parseError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-3 text-xs text-red-400">
                  {parseError}
                </div>
              )}
            </section>
            {planReady && renderWorkspace(false)}
          </div>
        )}
      </div>

      {renderTermAvailabilityMenu()}

      {currentTermEditorOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setCurrentTermEditorOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="current-term-editor-title"
            onKeyDown={(event) => {
              if (event.key === "Escape") setCurrentTermEditorOpen(false);
            }}
            className={`max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-3xl border p-5 shadow-2xl backdrop-blur-3xl sm:p-7 ${
              darkMode
                ? "border-zinc-700/80 bg-zinc-950/95 text-zinc-100"
                : "border-slate-200/90 bg-white/95 text-slate-900"
            }`}
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="current-term-editor-title" className="text-lg font-bold">
                  Add and Drop Classes for Current Term
                </h2>
                <p className={`mt-1 text-sm ${darkMode ? "text-zinc-300" : "text-slate-600"}`}>
                  {plan.student_profile.current_term}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close class editor"
                onClick={() => setCurrentTermEditorOpen(false)}
                className={`rounded-full p-2 ${
                  darkMode ? "hover:bg-zinc-800" : "hover:bg-slate-100"
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-5">
              <section className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold">Current-term classes</h3>
                  <p className={`mt-1 text-xs ${darkMode ? "text-zinc-400" : "text-slate-500"}`}>
                    Uncheck a scheduled class to leave it unscheduled. Select another offered
                    class to add it to this term.
                  </p>
                </div>
                {plan.courses.some((course) => course.status === "in_progress") && (
                  <p
                    role="note"
                    className={`rounded-xl border p-3 text-xs leading-relaxed ${
                      darkMode
                        ? "border-amber-500/40 bg-amber-950/40 text-amber-100"
                        : "border-amber-300 bg-amber-50 text-amber-950"
                    }`}
                  >
                    In-progress classes are locked to this term. To preserve that lock, remaining
                    classes cannot be added here.
                  </p>
                )}
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {[...plan.courses.filter((course) => course.status === "remaining"), ...pendingCustomCourses].map((course, idx) => {
                    const selected = editorSelectedCourseCodes.includes(course.course_code);
                    const offeredThisTerm = isOfferedInTerm(
                      course.offered_terms,
                      plan.student_profile.current_term
                    );
                    const isPending = pendingCustomCourses.some(
                      (pending) => pending.course_code === course.course_code
                    );
                    return (
                      <label
                        key={`${course.course_code}-${course.status}-${idx}`}
                        className={`flex items-start gap-3 rounded-xl border p-3 transition ${
                          darkMode
                            ? "border-zinc-700 bg-zinc-900/55"
                            : "border-slate-200 bg-white/60"
                        } ${!offeredThisTerm && !selected ? "opacity-55" : "cursor-pointer"}`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={
                            plan.courses.some((item) => item.status === "in_progress") ||
                            (!offeredThisTerm && !selected)
                          }
                          onChange={(event) =>
                            setEditorSelectedCourseCodes((previous) =>
                              event.target.checked
                                ? [...new Set([...previous, course.course_code])]
                                : previous.filter((code) => code !== course.course_code)
                            )
                          }
                          className="mt-1 accent-purple-600"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                            {course.course_code} · {course.title}
                            {isPending && (
                              <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[10px] text-purple-500">
                                Custom
                              </span>
                            )}
                          </span>
                          <span className={`mt-1 block text-[11px] ${darkMode ? "text-zinc-400" : "text-slate-500"}`}>
                            {course.credits} credits · {course.workload} workload ·{" "}
                            {course.offered_terms.join(" / ")}
                            {course.prerequisites.length > 0
                              ? ` · Prerequisites: ${course.prerequisites.join(", ")}`
                              : " · No listed prerequisites"}
                          </span>
                          {!offeredThisTerm && (
                            <span className="mt-1 block text-[11px] font-medium text-amber-600 dark:text-amber-300">
                              Not offered in {plan.student_profile.current_term}
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                  {plan.courses.filter((course) => course.status === "in_progress").map((course, idx) => (
                    <div
                      key={`${course.course_code}-${course.status}-${idx}`}
                      className={`flex items-center justify-between rounded-xl border p-3 text-xs ${
                        darkMode
                          ? "border-emerald-500/30 bg-emerald-950/30 text-emerald-100"
                          : "border-emerald-300 bg-emerald-50 text-emerald-950"
                      }`}
                    >
                      <span>{course.course_code} · {course.title}</span>
                      <span className="font-semibold">In progress · locked</span>
                    </div>
                  ))}
                </div>
              </section>

              <form
                onSubmit={addCustomCourseDraft}
                className={`space-y-3 rounded-2xl border p-4 ${
                  darkMode
                    ? "border-zinc-700 bg-zinc-900/45"
                    : "border-slate-200 bg-white/45"
                }`}
              >
                <div>
                  <h3 className="text-sm font-semibold">Quick custom course</h3>
                  <p className={`mt-1 text-xs ${darkMode ? "text-zinc-400" : "text-slate-500"}`}>
                    The class is added to the roadmap when you apply your changes.
                  </p>
                </div>
                <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-medium">
                    Course code
                    <input
                      required
                      value={customCourseCode}
                      onChange={(event) => setCustomCourseCode(event.target.value)}
                      className={supportInputClass(darkMode)}
                      placeholder="FIN 315"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium">
                    Course title
                    <input
                      required
                      value={customCourseTitle}
                      onChange={(event) => setCustomCourseTitle(event.target.value)}
                      className={supportInputClass(darkMode)}
                      placeholder="Financial Planning"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium">
                    Credits
                    <input
                      required
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={customCourseCredits}
                      onChange={(event) => setCustomCourseCredits(event.target.value)}
                      className={supportInputClass(darkMode)}
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium">
                    Workload
                    <select
                      value={customCourseWorkload}
                      onChange={(event) =>
                        setCustomCourseWorkload(event.target.value as Course["workload"])
                      }
                      className={supportInputClass(darkMode)}
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs font-medium sm:col-span-2">
                    Offered terms
                    <select
                      value={customCourseTerms}
                      onChange={(event) =>
                        setCustomCourseTerms(event.target.value as "Fall" | "Spring" | "both")
                      }
                      className={supportInputClass(darkMode)}
                    >
                      <option value="both">Fall &amp; Spring</option>
                      <option value="Fall">Fall Only</option>
                      <option value="Spring">Spring Only</option>
                    </select>
                  </label>
                </fieldset>
                {currentTermEditorError && (
                  <p role="alert" className="text-xs font-medium text-red-500">
                    {currentTermEditorError}
                  </p>
                )}
                <button
                  type="submit"
                  className="rounded-full bg-gradient-to-r from-blue-600 to-purple-600 px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
                >
                  Add to draft
                </button>
              </form>

              <div className="flex justify-end gap-2 border-t pt-4">
                <button
                  type="button"
                  onClick={() => setCurrentTermEditorOpen(false)}
                  className={`rounded-full border px-4 py-2 text-xs font-semibold ${
                    darkMode
                      ? "border-zinc-700 hover:bg-zinc-800"
                      : "border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveCurrentTermChanges}
                  className="rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110"
                >
                  Apply changes
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {stage !== "onboarding" && (
        <>
          <div
            aria-hidden="true"
            className={`gg-scroll-blur-band gg-scroll-blur-top ${
              darkMode ? "gg-scroll-blur-dark" : "gg-scroll-blur-light"
            }`}
          />
          <div
            aria-hidden="true"
            className={`gg-scroll-blur-band gg-scroll-blur-bottom ${
              darkMode ? "gg-scroll-blur-dark" : "gg-scroll-blur-light"
            }`}
          />
        </>
      )}

      {/* ── Prereq Flow Popover ── */}
      {flowCourse && flowAnchor && (() => {
        const course = plan.courses.find((c) => c.course_code === flowCourse);
        if (!course) return null;

        const prereqs = course.prerequisites ?? [];
        const unlocks = plan.courses.filter((c) =>
          (c.prerequisites ?? []).some(
            (p) => p.replace(/\s/g,"").toUpperCase() === flowCourse.replace(/\s/g,"").toUpperCase()
          )
        );
        const semOf = (code: string) => {
          for (const sem of schedule.semesters) {
            if (sem.courses.some((c) => c.course_code === code)) return sem.term;
          }
          return null;
        };
        const prereqLines = prereqs.length > 0
          ? prereqs.map((p, i) => {
              const s = semOf(p);
              const prefix = i === prereqs.length - 1 ? "└──▶" : "├──▶";
              return `  ${prefix} ${p}${s ? ` (${s})` : ""}`;
            }).join("\n")
          : "  └──▶ (no prerequisites)";
        const unlockLines = unlocks.length > 0
          ? unlocks.map((u, i) => {
              const s = semOf(u.course_code);
              const prefix = i === unlocks.length - 1 ? "└──▶" : "├──▶";
              return `  ${prefix} ${u.course_code}${s ? ` (${s})` : ""}`;
            }).join("\n")
          : "  └──▶ (no dependents)";
        const terms = course.offered_terms?.length > 0 ? course.offered_terms.join(" and ") : "Fall and Spring";
        const diagram =
`┌────────────────────────────┐
│ Prerequisites (Upstream)   │
└────────────┬───────────────┘
${prereqLines}
             │
             ▼
┌────────────────────────────┐
│ ■ ${(course.course_code + " · " + course.title).slice(0, 25).padEnd(25)} │
│   ${course.credits} cr · ${terms.slice(0,18).padEnd(18)}  │
└────────────┬───────────────┘
             │
┌────────────▼───────────────┐
│ Next Courses (Downstream)  │
└────────────────────────────┘
${unlockLines}`;

        // Position: anchor near click, but keep inside viewport
        const left = Math.min(flowAnchor.x, (typeof window !== "undefined" ? window.innerWidth : 800) - 360);
        const top = Math.min(flowAnchor.y + 12, (typeof window !== "undefined" ? window.innerHeight : 700) - 420);

        return (
          <div
            role="dialog"
            aria-label={`Prerequisite flow for ${flowCourse}`}
            style={{ position: "fixed", top, left, zIndex: 80 }}
            className={`w-[340px] max-h-[400px] overflow-y-auto rounded-2xl border shadow-2xl backdrop-blur-2xl ${
              darkMode ? "border-zinc-700/80 bg-zinc-900/95 text-zinc-100" : "border-slate-200 bg-white/97 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={`flex items-center justify-between px-4 py-3 border-b ${darkMode ? "border-zinc-700/60" : "border-slate-200"}`}>
              <span className="text-xs font-bold">Prerequisite Flow: {flowCourse}</span>
              <button type="button" onClick={() => { setFlowCourse(null); setFlowAnchor(null); }}
                className={`rounded-full p-1 transition ${darkMode ? "hover:bg-zinc-800" : "hover:bg-slate-100"}`}>
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <pre className={`px-4 py-3 font-mono text-[11px] leading-[1.6] whitespace-pre overflow-x-auto ${darkMode ? "text-zinc-200" : "text-slate-800"}`}>
              {diagram}
            </pre>
            <div className={`flex flex-wrap gap-2 px-4 pb-4 pt-1 border-t ${darkMode ? "border-zinc-800" : "border-slate-100"}`}>
              {prereqs.map((p, idx) => {
                const c = plan.courses.find((x) => x.course_code === p);
                return c ? (
                  <button key={`${p}-${idx}`} type="button"
                    onClick={() => setFlowCourse(p)}
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${darkMode ? "border-zinc-700 bg-zinc-800 hover:border-purple-500" : "border-slate-200 bg-slate-50 hover:border-purple-400"}`}>
                    ◀ {p}
                  </button>
                ) : null;
              })}
              {unlocks.map((u, idx) => (
                <button key={`${u.course_code}-${idx}`} type="button"
                  onClick={() => setFlowCourse(u.course_code)}
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${darkMode ? "border-zinc-700 bg-zinc-800 hover:border-emerald-500" : "border-slate-200 bg-slate-50 hover:border-emerald-400"}`}>
                  {u.course_code} ▶
                </button>
              ))}
            </div>
          </div>
        );
      })()}

      {chatOpen && (
        <section
          role="dialog"
          aria-label="GradGuard AI On-Screen Guide"
          className={`fixed bottom-20 right-5 z-40 flex h-[min(520px,calc(100vh-7rem))] max-h-[520px] w-[min(360px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-2xl sm:w-[400px] ${
            darkMode
              ? "border-zinc-700/70 bg-zinc-900/85 text-zinc-100"
              : "border-slate-200/80 bg-white/90 text-slate-900"
          }`}
        >
          <div className={`flex items-center justify-between border-b px-4 py-3 ${
              darkMode ? "border-zinc-700/70" : "border-slate-200/80"
            }`}>
              <div className="flex items-center gap-2">
                <Image
                  src={
                    darkMode
                      ? "/images/gradguard-ai-chatbot.jpg"
                      : "/images/gradguard-ai-chatbot-light.png"
                  }
                  alt=""
                  width={40}
                  height={40}
                  className="h-10 w-10 rounded-lg object-cover ring-2 ring-emerald-400/70"
                />
                <div>
                  <h2 className="text-sm font-bold">GradGuard AI Guide</h2>
                  <p className={`text-[10px] ${darkMode ? "text-zinc-400" : "text-slate-500"}`}>
                    Answers about this screen
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                aria-label="Close chat"
                className={`rounded-full p-2 transition ${
                  darkMode ? "hover:bg-zinc-800" : "hover:bg-slate-100"
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
  
            {chatContextLabel && (
              <div className={`flex items-center justify-between gap-2 border-b px-4 py-2 ${
                darkMode ? "border-zinc-700/50" : "border-slate-200/60"
              }`}>
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                  darkMode
                    ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-300"
                    : "border-emerald-300 bg-emerald-50 text-emerald-800"
                }`}>
                  Context: {chatContextLabel}
                </span>
                <button
                  type="button"
                  onClick={resetChatContext}
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
                    darkMode
                      ? "border-zinc-700 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                      : "border-slate-300 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  }`}
                >
                  New Topic
                </button>
              </div>
            )}
  
            <div ref={chatScrollRef} className="flex-1 space-y-3 overflow-y-auto p-4">
              {chatMessages.length === 0 ? (
                <div className="space-y-3">
                  <div className={`max-w-[95%] rounded-2xl rounded-tl-sm p-3 text-xs leading-relaxed ${
                    darkMode ? "bg-zinc-800/90 text-zinc-200" : "bg-slate-100 text-slate-700"
                  }`}>
                    I can explain the courses, warnings, and workload shown on your current screen.
                    My guidance reflects the loaded plan, not official university policy.
                  </div>
                  <div className="space-y-2 pt-1">
                    {[
                      "Explain what's on my screen right now",
                      "Why are certain classes flagged or locked?",
                      "How can I balance my heaviest semester?",
                    ].map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        disabled={chatSending}
                        onClick={() => {
                          setChatContextLabel(starter.length > 30 ? starter.slice(0, 30) + "…" : starter);
                          void sendChatMessage(starter);
                        }}
                        className={`block w-full rounded-xl border px-3 py-2 text-left text-xs transition disabled:opacity-50 ${
                          darkMode
                            ? "border-zinc-700 text-zinc-300 hover:border-purple-500/60 hover:bg-purple-500/10"
                            : "border-slate-200 text-slate-700 hover:border-purple-400/70 hover:bg-purple-50"
                        }`}
                      >
                        {starter}
                      </button>
                    ))}
                    {schedule.alerts.length > 0 && (
                      <button
                        type="button"
                        disabled={chatSending}
                        onClick={askAboutWarnings}
                        className={`block w-full rounded-xl border px-3 py-2 text-left text-xs transition disabled:opacity-50 ${
                          darkMode
                            ? "border-amber-700/60 text-amber-300 hover:border-amber-500/60 hover:bg-amber-500/10"
                            : "border-amber-300 text-amber-800 hover:border-amber-400 hover:bg-amber-50"
                        }`}
                      >
                        Explain my {schedule.alerts.length} active warning{schedule.alerts.length !== 1 ? "s" : ""}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={chatSending}
                      onClick={() => {
                        setChatContextLabel("Override Petition");
                        void sendChatMessage(
                          `Draft a plaintext override petition letter I can send to the Department Chair and Academic Advising Office to request an enrollment exception or prerequisite waiver for the most critical bottleneck in my roadmap. Pre-fill it with my student details and GPA eligibility from the loaded plan.`
                        );
                      }}
                      className={`block w-full rounded-xl border px-3 py-2 text-left text-xs font-semibold transition disabled:opacity-50 ${
                        darkMode
                          ? "border-purple-700/60 text-purple-300 hover:border-purple-500/60 hover:bg-purple-500/10"
                          : "border-purple-300 text-purple-800 hover:border-purple-400 hover:bg-purple-50"
                      }`}
                    >
                      📄 Draft plaintext override petition
                    </button>
                  </div>
                </div>
              ) : (
              chatMessages.map((message, index) => (
                <div
                  key={`${message.role}-${index}`}
                  className={`flex items-end gap-2 ${
                    message.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  {message.role === "assistant" && (
                    <Image
                      src={
                        darkMode
                          ? "/images/gradguard-ai-chatbot.jpg"
                          : "/images/gradguard-ai-chatbot-light.png"
                      }
                      alt=""
                      width={28}
                      height={28}
                      className="mb-1 h-7 w-7 shrink-0 rounded-md object-cover ring-1 ring-emerald-400/60"
                    />
                  )}
                  <div className="flex flex-col gap-1 max-w-[84%]">
                    <div
                      className={`whitespace-pre-wrap rounded-2xl p-3 text-xs leading-relaxed ${
                        message.role === "user"
                          ? "rounded-tr-sm bg-gradient-to-r from-emerald-600 to-purple-600 text-white"
                          : darkMode
                          ? "rounded-tl-sm bg-zinc-800/90 text-zinc-200"
                          : "rounded-tl-sm bg-slate-100 text-slate-700"
                      }`}
                    >
                      {message.content}
                    </div>
                    {message.role === "assistant" && (
                      message.content.includes("Dear Department Chair") ||
                      message.content.includes("Dear Advisor") ||
                      message.content.toLowerCase().includes("subject:")
                    ) && (
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(message.content).then(() => {
                            setPetitionCopied(true);
                            setTimeout(() => setPetitionCopied(false), 2500);
                          });
                        }}
                        className={`self-start inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold transition ${
                          petitionCopied
                            ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-400"
                            : darkMode
                            ? "border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-purple-500 hover:text-purple-300"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:border-purple-400 hover:text-purple-700"
                        }`}
                      >
                        <ClipboardCopy className="h-3 w-3" />
                        {petitionCopied ? "Copied!" : "Copy Plaintext"}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
            {chatSending && (
              <div className={`max-w-[92%] rounded-2xl rounded-tl-sm p-3 text-xs ${
                darkMode ? "bg-zinc-800/90 text-zinc-400" : "bg-slate-100 text-slate-500"
              }`}>
                Checking the current screen…
              </div>
            )}
            {chatError && (
              <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-500">
                {chatError}
              </p>
            )}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void sendChatMessage(chatInput);
            }}
            className={`flex items-center gap-2 border-t p-3 ${
              darkMode ? "border-zinc-700/70" : "border-slate-200/80"
            }`}
          >
            <input
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value)}
              placeholder="Ask about this screen…"
              aria-label="Ask GradGuard AI"
              className={`min-w-0 flex-1 rounded-full border px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-purple-500/50 ${
                darkMode
                  ? "border-zinc-700 bg-zinc-950/70 text-zinc-100 placeholder:text-zinc-500"
                  : "border-slate-200 bg-white/80 text-slate-900 placeholder:text-slate-400"
              }`}
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || chatSending}
              aria-label="Send question"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-500 to-purple-600 text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      )}

      <div className="group fixed bottom-5 right-5 z-50">
        {!chatOpen && (
          <span
            role="tooltip"
            className={`pointer-events-none absolute bottom-full right-0 mb-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium opacity-0 shadow-xl transition group-hover:opacity-100 group-focus-within:opacity-100 ${
              darkMode ? "bg-zinc-800 text-zinc-100" : "bg-slate-900 text-white"
            }`}
          >
            Ask GradGuard AI about this screen
          </span>
        )}
        <button
          type="button"
          onClick={() => setChatOpen((open) => !open)}
          aria-label={chatOpen ? "Close GradGuard AI chat" : "Ask GradGuard AI about this screen"}
          aria-expanded={chatOpen}
          className={`grid h-14 w-14 place-items-center overflow-hidden rounded-xl ring-2 ring-emerald-400/70 shadow-xl shadow-purple-500/40 transition hover:scale-105 ${
            darkMode ? "bg-zinc-950 text-emerald-300" : "bg-white text-purple-700"
          }`}
        >
          {chatOpen ? (
            <X className="h-5 w-5" />
          ) : (
            <Image
              src={
                darkMode
                  ? "/images/gradguard-ai-chatbot.jpg"
                  : "/images/gradguard-ai-chatbot-light.png"
              }
              alt=""
              width={56}
              height={56}
              loading="eager"
              className="h-full w-full object-cover"
            />
          )}
        </button>
      </div>

      {supportPanel && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-md"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSupportPanel(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="support-panel-title"
            onKeyDown={(event) => {
              if (event.key === "Escape") setSupportPanel(null);
            }}
            className={`relative isolate max-h-[min(85vh,48rem)] w-full max-w-xl overflow-y-auto rounded-3xl border p-6 shadow-2xl backdrop-blur-2xl ${
              darkMode
                ? "border-zinc-700/80 bg-zinc-950/95 text-zinc-100"
                : "border-slate-200 bg-white/95 text-slate-900"
            }`}
          >
            {["contact", "rate", "bug", "suggestion", "story"].includes(supportPanel) && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 z-0 h-96 w-96 -translate-x-1/2 -translate-y-1/2 opacity-[0.07]"
                style={{
                  backgroundImage: "url('/images/gradguard-logo-1.png')",
                  backgroundPosition: "center",
                  backgroundRepeat: "no-repeat",
                  backgroundSize: "contain",
                }}
              />
            )}
            <div className="relative z-10 mb-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <GradGuardLogo theme={darkMode ? "dark" : "light"} size={32} elevated />
                <div className="flex flex-col items-start">
                  <span className="whitespace-nowrap bg-gradient-to-r from-[#2563EB] via-[#7C3AED] to-[#10B981] bg-clip-text text-xl font-bold tracking-tight text-transparent">
                    GradGuard AI
                  </span>
                  <span
                    aria-hidden="true"
                    className="mt-0.5 h-[3px] w-full rounded-full bg-gradient-to-r from-[#2563EB] via-[#7C3AED] to-[#10B981]"
                  />
                  <span
                    aria-hidden="true"
                    className="mt-0.5 h-[3px] w-full rounded-full bg-gradient-to-r from-[#2563EB] via-[#7C3AED] to-[#10B981]"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSupportPanel(null)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  darkMode
                    ? "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                    : "border-slate-300 text-slate-700 hover:bg-slate-100"
                }`}
              >
                Close
              </button>
            </div>
            <h2 id="support-panel-title" className="relative z-10 mb-4 text-xl font-bold">
              {{
                mission: "Mission Statement",
                "about-ai": "About GradGuard AI",
                contact: "Contact Us",
                rate: "Rate Us",
                bug: "Report an Issue",
                suggestion: "Suggestion",
                story: "Share Your Story",
              }[supportPanel]}
            </h2>

            {supportPanel === "mission" && (
              <div className="relative z-10 space-y-4 text-sm leading-relaxed opacity-90">
                <p>
                  GradGuard AI helps students plan confidently by surfacing prerequisite,
                  course-availability, and credit-load roadblocks early—so they can make
                  informed decisions and stay on track toward graduation.
                </p>
                <p>
                  <strong>PDF privacy:</strong> Uploaded records are sent to the configured AI
                  provider for parsing. This prototype does not save a GradGuard account copy;
                  review the provider&apos;s privacy terms and upload only documents you are
                  comfortable processing.
                </p>
              </div>
            )}
            {supportPanel === "about-ai" && (
              <div className="relative z-10 space-y-4 text-sm leading-relaxed opacity-90">
                <p>
                  GradGuard AI reviews degree-audit and transcript information, then maps
                  remaining courses into a semester roadmap using prerequisites, Fall/Spring
                  availability, and workload constraints. Students can explore sample plans or
                  upload PDFs for a personalized roadmap.
                </p>
                <p>
                  <strong>PDF privacy:</strong> Uploaded records are sent to the configured AI
                  provider for parsing. This prototype does not save a GradGuard account copy;
                  review the provider&apos;s privacy terms before uploading.
                </p>
              </div>
            )}

            {supportPanel === "contact" && (
              <div className="relative z-10 space-y-3 text-sm leading-relaxed">
                <p>
                  This is a demo support form. Submissions show a simulated confirmation and
                  are not emailed or saved.
                </p>
                <p>
                  For official degree requirements or enrollment decisions, contact your
                  university&apos;s academic advisor or registrar.
                </p>
              </div>
            )}
            {supportPanel === "rate" && (
              <form onSubmit={(event) => event.preventDefault()} className="relative z-10 space-y-4">
                <label className="block space-y-1.5 text-sm font-medium">
                  Your rating
                  <select name="rating" defaultValue="" required className={supportInputClass(darkMode)}>
                    <option value="" disabled>Select a rating</option>
                    <option value="5">5 - Excellent</option>
                    <option value="4">4 - Good</option>
                    <option value="3">3 - Okay</option>
                    <option value="2">2 - Needs improvement</option>
                    <option value="1">1 - Poor</option>
                  </select>
                </label>
                <label className="block space-y-1.5 text-sm font-medium">
                  What could we improve?
                  <textarea name="feedback" rows={4} className={supportInputClass(darkMode)} />
                </label>
                <FormDeliveryNotice darkMode={darkMode} />
              </form>
            )}
            {["bug", "suggestion", "story"].includes(supportPanel) && (
              <form onSubmit={submitSupportForm} className="relative z-10 space-y-4">
                {supportSubmitted ? (
                  <div className="space-y-4">
                    <p
                      role="status"
                      className={`rounded-xl border p-4 text-sm font-semibold leading-relaxed ${
                        darkMode
                          ? "border-emerald-500/40 bg-emerald-950/50 text-emerald-100"
                          : "border-emerald-300 bg-emerald-50 text-emerald-950"
                      }`}
                    >
                      Demo confirmation: Feedback was sent successfully, thank you for your
                      time. No email was sent or saved.
                    </p>
                    <p className="text-sm font-medium">Would you like to send another response?</p>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSupportSubmitted(false);
                        }}
                        className={`rounded-full border px-4 py-2 text-xs font-semibold ${
                          darkMode
                            ? "border-zinc-700 hover:bg-zinc-800"
                            : "border-slate-300 hover:bg-slate-100"
                        }`}
                      >
                        Yes, another response
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSupportPanel(null);
                          setSupportSubmitted(false);
                        }}
                        className="rounded-full bg-gradient-to-r from-emerald-500 to-purple-600 px-4 py-2 text-xs font-semibold text-white"
                      >
                        No, I&apos;m done
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Feedback type">
                      {([
                        ["bug", "Report an Issue"],
                        ["suggestion", "Suggestion"],
                        ["story", "Share Your Story"],
                      ] as const).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={supportMode === value}
                          onClick={() => {
                            setSupportMode(value);
                            setSupportPanel(value);
                          }}
                          className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                            supportMode === value
                              ? "bg-gradient-to-r from-emerald-500 to-purple-600 text-white border-transparent"
                              : darkMode
                              ? "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                              : "border-slate-300 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {supportMode === "bug" && (
                      <>
                        <label className="block space-y-1.5 text-sm font-medium">
                          What went wrong?
                          <input required name="summary" className={supportInputClass(darkMode)} />
                        </label>
                        <label className="block space-y-1.5 text-sm font-medium">
                          Details or steps to reproduce
                          <textarea required name="details" rows={4} className={supportInputClass(darkMode)} />
                        </label>
                      </>
                    )}
                    {supportMode === "suggestion" && (
                      <label className="block space-y-1.5 text-sm font-medium">
                        What would you like to see?
                        <textarea required name="suggestion" rows={5} className={supportInputClass(darkMode)} />
                      </label>
                    )}
                    {supportMode === "story" && (
                      <>
                        <p className="text-sm leading-relaxed opacity-90">
                          Share your experience with academic planning, including bad advising
                          or an advisor who was difficult to reach.
                        </p>
                        <label className="block space-y-1.5 text-sm font-medium">
                          Your story
                          <textarea required name="story" rows={5} className={supportInputClass(darkMode)} />
                        </label>
                        <label className="block space-y-1.5 text-sm font-medium">
                          Display name (optional)
                          <input name="displayName" autoComplete="name" className={supportInputClass(darkMode)} />
                        </label>
                        <label className="flex items-start gap-2 text-sm">
                          <input type="checkbox" name="anonymous" defaultChecked className="mt-1 accent-purple-600" />
                          <span>Share anonymously; omit my display name.</span>
                        </label>
                        <label className="flex items-start gap-2 text-sm">
                          <input type="checkbox" name="consent" required className="mt-1 accent-purple-600" />
                          <span>I consent to my story being considered for a GradGuard testimonial.</span>
                        </label>
                      </>
                    )}
                    {supportMode !== "story" && (
                      <label className="block space-y-1.5 text-sm font-medium">
                        Email (optional)
                        <input name="email" type="email" autoComplete="email" className={supportInputClass(darkMode)} />
                      </label>
                    )}
                    <button
                      type="submit"
                      className="rounded-full bg-gradient-to-r from-emerald-500 to-purple-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
                    >
                      Submit feedback
                    </button>
                  </>
                )}
              </form>
            )}
          </section>
        </div>
      )}

      {dragConflict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-4">
          <div className={`max-w-md w-full rounded-2xl border p-6 space-y-4 shadow-2xl ${glassCard}`}>
            <h3 className="text-sm font-bold text-red-400">
              The action you attempted can not be completed
            </h3>
            <p className="text-xs opacity-85">
              {dragConflict.courseCode} is currently restricted to{" "}
              <strong>{dragConflict.offeredTerms.join(" / ")} Only</strong> and cannot be
              scheduled into <strong>{dragConflict.targetTerm}</strong>.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDragConflict(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold border cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmChangeRequirement}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 text-zinc-950 cursor-pointer"
              >
                Change Semester Requirement
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}