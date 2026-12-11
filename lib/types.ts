export type SemesterMode = "in_season_athlete" | "standard" | "off_season_catchup";

export interface Course {
  course_code: string;
  title: string;
  credits: number;
  category: string;
  status: "completed" | "in_progress" | "remaining";
  prerequisites: string[];
  offered_terms: string[];
  workload: "Low" | "Medium" | "High";
  grade?: string;
  term_taken?: string;
  previous_grade?: string;
  is_retake?: boolean;
}

export interface StudentPlan {
  student_profile: {
    name: string;
    sport?: string;
    target_graduation: string;
    current_term: string;
    completed_credits: number;
    required_total_credits: number;
    semester_mode: SemesterMode;
    cumulative_gpa?: number;
    gpa_source?: "transcript" | "calculated" | "audit_estimate";
    upload_mode?: "audit_only" | "transcript_only" | "combined";
  };
  courses: Course[];
}

export interface ScheduledSemester {
  term: string;
  courses: Course[];
  totalCredits: number;
  highWorkloadCount: number;
  requiresOverloadPetition: boolean;
}

export interface BottleneckAlert {
  courseCode: string;
  severity: "critical" | "warning";
  reason: string;
  recommendedFix: string;
  petitionDraft: string;
}
