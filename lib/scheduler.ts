import { BottleneckAlert, Course, ScheduledSemester, SemesterMode } from "./types";

export interface ScheduleResult {
  semesters: ScheduledSemester[];
  projectedGraduation: string;
  isDelayed: boolean;
  alerts: BottleneckAlert[];
}

export const MODE_LIMITS: Record<
  SemesterMode,
  { label: string; minCredits: number; maxCredits: number; maxHeavy: number }
> = {
  in_season_athlete: {
    label: "In Season Athlete (15-16 cr, Max 1 Heavy)",
    minCredits: 15,
    maxCredits: 16,
    maxHeavy: 1,
  },
  standard: {
    label: "Standard Semester (15-18 cr, Max 2 Heavy)",
    minCredits: 15,
    maxCredits: 18,
    maxHeavy: 2,
  },
  off_season_catchup: {
    label: "Off Season Catch-Up (15-21 cr, Max 3 Heavy)",
    minCredits: 15,
    maxCredits: 21,
    maxHeavy: 3,
  },
};

const TERM_SEQUENCE = [
  "Spring 2026",
  "Fall 2026",
  "Spring 2027",
  "Fall 2027",
  "Spring 2028",
  "Fall 2028",
  "Spring 2029",
  "Fall 2029",
];

function normalizeCode(code: string): string {
  return (code || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
}

export function generateSchedulePlan(
  coursesInput: Course[],
  currentTerm: string,
  targetGraduation: string,
  mode: SemesterMode,
  avoidHeavyFirstTerm = false,
  pinnedTerms: Record<string, string> = {}
): ScheduleResult {
  const courses = Array.isArray(coursesInput) ? coursesInput : [];
  const limits = MODE_LIMITS[mode] || MODE_LIMITS.in_season_athlete;

  const completedSet = new Set<string>(
    courses
      .filter((c) => c.status === "completed" || c.status === "in_progress")
      .map((c) => normalizeCode(c.course_code))
  );

  const allKnownCodes = new Set<string>(courses.map((c) => normalizeCode(c.course_code)));
  const inProgressCourses = courses.filter((c) => c.status === "in_progress");
  let remainingQueue = courses.filter((c) => c.status === "remaining");
  const semesters: ScheduledSemester[] = [];
  const alerts: BottleneckAlert[] = [];

  const currentTermIndex = TERM_SEQUENCE.indexOf(currentTerm || "Fall 2026");
  const startIdx = Math.max(0, currentTermIndex);
  const firstRemainingTermIdx =
    inProgressCourses.length > 0 && currentTermIndex >= 0
      ? currentTermIndex + 1
      : startIdx;

  if (inProgressCourses.length > 0) {
    const totalCredits = inProgressCourses.reduce((sum, course) => sum + course.credits, 0);
    semesters.push({
      term: currentTerm || TERM_SEQUENCE[0],
      courses: inProgressCourses,
      totalCredits,
      highWorkloadCount: inProgressCourses.filter((course) => course.workload === "High").length,
      requiresOverloadPetition: totalCredits > 18,
    });
  }

  for (
    let i = firstRemainingTermIdx;
    i < TERM_SEQUENCE.length && remainingQueue.length > 0;
    i++
  ) {
    const termName = TERM_SEQUENCE[i];
    const season = termName.startsWith("Fall") ? "Fall" : "Spring";
    const isFirstTerm = i === firstRemainingTermIdx;

    const scheduledThisTerm: Course[] = [];
    let currentCredits = 0;
    let highWorkloadCount = 0;

    // 1. Place any courses manually dragged & pinned into this semester first
    const pinnedForThisTerm = remainingQueue.filter(
      (c) => pinnedTerms[c.course_code] === termName
    );

    for (const course of pinnedForThisTerm) {
      scheduledThisTerm.push(course);
      currentCredits += course.credits;
      if (course.workload === "High") highWorkloadCount++;

      const termOffered =
        !course.offered_terms ||
        course.offered_terms.length === 0 ||
        course.offered_terms.some((t) => t.toLowerCase().includes(season.toLowerCase()));

      if (!termOffered) {
        alerts.push({
          courseCode: course.course_code,
          severity: "critical",
          reason: `Manual Drag Conflict: ${course.course_code} is marked ${course.offered_terms.join(" / ")} Only, which conflicts with ${termName}.`,
          recommendedFix: `Double-click ${course.course_code}'s term pill if catalog availability changed, or drag it to a ${course.offered_terms[0]} semester.`,
          petitionDraft: `Dear Department Chair,\n\nI am requesting permission for an off-cycle offering or substitution for ${course.course_code} (${course.title}) in ${termName}.\n\nSincerely,`,
        });
      }

      const missingPrereqs = (course.prerequisites || []).filter((p) => {
        const normP = normalizeCode(p);
        return allKnownCodes.has(normP) && !completedSet.has(normP);
      });

      if (missingPrereqs.length > 0) {
        alerts.push({
          courseCode: course.course_code,
          severity: "warning",
          reason: `Prerequisite Override Needed: ${course.course_code} was moved to ${termName} before completing ${missingPrereqs.join(", ")}.`,
          recommendedFix: `Submit a corequisite or prerequisite waiver to the Department Chair or move ${missingPrereqs.join(", ")} earlier.`,
          petitionDraft: `Dear Department Chair,\n\nI am requesting a prerequisite waiver to enroll in ${course.course_code} (${course.title}) during ${termName} concurrently with or prior to ${missingPrereqs.join(", ")}.\n\nThank you,`,
        });
      }
    }

    const pinnedCodesPlaced = new Set(pinnedForThisTerm.map((c) => normalizeCode(c.course_code)));
    remainingQueue = remainingQueue.filter(
      (c) => !pinnedCodesPlaced.has(normalizeCode(c.course_code))
    );

    // 2. Auto-schedule unpinned eligible courses around pinned ones
    const eligible = remainingQueue.filter((course) => {
      if (pinnedTerms[course.course_code] && pinnedTerms[course.course_code] !== termName) {
        return false;
      }

      const termOffered =
        !course.offered_terms ||
        course.offered_terms.length === 0 ||
        course.offered_terms.some((t) => t.toLowerCase().includes(season.toLowerCase()));

      if (!termOffered) return false;
      if (avoidHeavyFirstTerm && isFirstTerm && course.workload === "High") return false;

      return (course.prerequisites || []).every((p) => {
        const normP = normalizeCode(p);
        if (!allKnownCodes.has(normP)) return true;
        return completedSet.has(normP);
      });
    });

    eligible.sort((a, b) => {
      const aLocked = (a.offered_terms?.length || 2) === 1 ? 0 : 1;
      const bLocked = (b.offered_terms?.length || 2) === 1 ? 0 : 1;
      return aLocked - bLocked;
    });

    const MIN_CREDITS = 12;

    for (const course of eligible) {
      if (currentCredits + course.credits > limits.maxCredits) continue;
      if (course.workload === "High" && highWorkloadCount >= limits.maxHeavy) continue;

      scheduledThisTerm.push(course);
      currentCredits += course.credits;
      if (course.workload === "High") highWorkloadCount++;
    }

    // If the term is under 12 credits, pull in additional eligible courses
    // (relaxing the maxHeavy cap) until we hit the minimum or exhaust eligible courses.
    if (currentCredits < MIN_CREDITS && remainingQueue.length > 0) {
      const alreadyScheduled = new Set(scheduledThisTerm.map((c) => normalizeCode(c.course_code)));
      const fillCandidates = remainingQueue.filter((course) => {
        if (alreadyScheduled.has(normalizeCode(course.course_code))) return false;
        if (pinnedTerms[course.course_code] && pinnedTerms[course.course_code] !== termName) return false;
        const offered =
          !course.offered_terms ||
          course.offered_terms.length === 0 ||
          course.offered_terms.some((t) => t.toLowerCase().includes(season.toLowerCase()));
        if (!offered) return false;
        return (course.prerequisites || []).every((p) => {
          const normP = normalizeCode(p);
          if (!allKnownCodes.has(normP)) return true;
          return completedSet.has(normP);
        });
      });

      for (const course of fillCandidates) {
        if (currentCredits >= MIN_CREDITS) break;
        if (currentCredits + course.credits > limits.maxCredits) continue;
        scheduledThisTerm.push(course);
        currentCredits += course.credits;
        if (course.workload === "High") highWorkloadCount++;
      }
    }

    // Fallback safety net: ensure unpinned remaining courses never deadlock permanently
    const unpinnedRemaining = remainingQueue.filter((c) => !pinnedTerms[c.course_code]);
    if (scheduledThisTerm.length === 0 && unpinnedRemaining.length > 0) {
      const fallbackCourse =
        unpinnedRemaining.find((c) =>
          (c.offered_terms || ["Fall", "Spring"]).some((t) =>
            t.toLowerCase().includes(season.toLowerCase())
          )
        ) || unpinnedRemaining[0];

      scheduledThisTerm.push(fallbackCourse);
      currentCredits += fallbackCourse.credits;
      if (fallbackCourse.workload === "High") highWorkloadCount++;

      alerts.push({
        courseCode: fallbackCourse.course_code,
        severity: "warning",
        reason: `${fallbackCourse.course_code} was prioritized to prevent a prerequisite or term-lock bottleneck.`,
        recommendedFix: `Confirm advisor override or corequisite enrollment for ${fallbackCourse.course_code} in ${termName}.`,
        petitionDraft: `Dear Advisor,\n\nTo stay on track for graduation, I am requesting approval to enroll in ${fallbackCourse.course_code} (${fallbackCourse.title}) during ${termName}.\n\nThank you.`,
      });
    }

    if (scheduledThisTerm.length > 0) {
      const scheduledCodes = new Set(scheduledThisTerm.map((c) => normalizeCode(c.course_code)));
      scheduledCodes.forEach((code) => completedSet.add(code));
      remainingQueue = remainingQueue.filter(
        (c) => !scheduledCodes.has(normalizeCode(c.course_code))
      );

      semesters.push({
        term: termName,
        courses: scheduledThisTerm,
        totalCredits: currentCredits,
        highWorkloadCount,
        requiresOverloadPetition: currentCredits > 18,
      });
    }
  }

  const projectedGraduation =
    semesters.length > 0 ? semesters[semesters.length - 1].term : targetGraduation || "Fall 2026";

  const targetIdx = TERM_SEQUENCE.indexOf(targetGraduation);
  const projIdx = TERM_SEQUENCE.indexOf(projectedGraduation);
  const isDelayed = targetIdx !== -1 && projIdx !== -1 && projIdx > targetIdx;

  if (isDelayed) {
    alerts.unshift({
      courseCode: "GRAD-TIMELINE",
      severity: "critical",
      reason: `Projected graduation (${projectedGraduation}) extends past target term (${targetGraduation}) under current credit and workload caps.`,
      recommendedFix: "Switch to Off Season Catch-Up mode or request a credit overload petition.",
      petitionDraft: `Dear Academic Dean,\n\nI am requesting a credit-load exception to maintain my target graduation timeline of ${targetGraduation}.\n\nSincerely,`,
    });
  }

  return {
    semesters,
    projectedGraduation,
    isDelayed,
    alerts,
  };
}
