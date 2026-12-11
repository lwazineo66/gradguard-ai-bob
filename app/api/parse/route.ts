import { GoogleGenAI, Type } from "@google/genai";
import { NextResponse } from "next/server";
import { generateWithQuotaCascade } from "../../../lib/geminiModelResolver";

const FAILING_GRADES = new Set(["F", "WF", "U", "NP", "NC"]);

function normalizeCourseStatus(status: unknown, grade: unknown): {
  status: "completed" | "in_progress" | "remaining";
  is_retake?: boolean;
  previous_grade?: string;
} {
  const normalizedStatus = String(status ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const normalizedGrade = String(grade ?? "").trim().toUpperCase();

  if (
    normalizedGrade === "IP" ||
    normalizedStatus === "ip" ||
    normalizedStatus === "inprogress" ||
    normalizedStatus.includes("in_progress")
  ) {
    return { status: "in_progress" };
  }
  // Failing grade → mark as remaining retake
  if (FAILING_GRADES.has(normalizedGrade)) {
    return { status: "remaining", is_retake: true, previous_grade: normalizedGrade };
  }
  if (["completed", "complete", "passed"].includes(normalizedStatus)) {
    return { status: "completed" };
  }
  return { status: "remaining" };
}

function compareAcademicTerms(courseTerm: unknown, currentTerm: unknown): number | null {
  const courseTermText = String(courseTerm ?? "");
  const currentTermText = String(currentTerm ?? "");
  const courseYear = Number(courseTermText.match(/\b(?:19|20)\d{2}\b/)?.[0]);
  const currentYear = Number(currentTermText.match(/\b(?:19|20)\d{2}\b/)?.[0]);
  if (!courseYear || !currentYear) return null;
  if (courseYear !== currentYear) return courseYear < currentYear ? -1 : 1;

  const seasonOrder: Record<string, number> = {
    spring: 0,
    summer: 1,
    fall: 2,
    winter: 3,
  };
  const courseSeason = courseTermText.match(/\b(spring|summer|fall|winter)\b/i)?.[0].toLowerCase();
  const currentSeason = currentTermText.match(/\b(spring|summer|fall|winter)\b/i)?.[0].toLowerCase();
  if (!courseSeason || !currentSeason) return 0;
  return Math.sign(seasonOrder[courseSeason] - seasonOrder[currentSeason]);
}

function normalizeCourseStatusForTerm(
  status: unknown,
  grade: unknown,
  courseTerm: unknown,
  currentTerm: unknown
) {
  const normalized = normalizeCourseStatus(status, grade);
  if (normalized.status !== "in_progress") return normalized;

  const termComparison = compareAcademicTerms(courseTerm, currentTerm);
  if (termComparison === null || termComparison === 0) return normalized;
  return { status: termComparison < 0 ? "completed" as const : "remaining" as const };
}

async function extractPdfPlainText(file: File): Promise<string> {
  try {
    const ab = await file.arrayBuffer();
    const buf = Buffer.from(ab);
    // Raw content-stream text extraction — no native modules, no fs access.
    // Reads parenthesised string literals from PDF content streams (~30ms).
    const raw = buf.toString("latin1");
    const chunks: string[] = [];
    const parenRegex = /\(([^()\\]{2,120})\)/g;
    let m: RegExpExecArray | null;
    while ((m = parenRegex.exec(raw)) !== null) {
      const cleaned = m[1].replace(/[^\x20-\x7E]/g, " ").trim();
      if (cleaned.length >= 2) chunks.push(cleaned);
    }
    return chunks.join(" ");
  } catch {
    return "";
  }
}

function buildPlainTextFallbackPlan(text: string, hasBalance: boolean, hasTranscript: boolean) {
  const courseMap = new Map<string, any>();
  const currentTerm = "Fall 2026";
  // Match standard university course codes like CMPS 375B, MATH 264B, ENGL 110B, CS 101
  const lineRegex = /\b([A-Z]{2,5})\s*[- ]?(\d{3}[A-Z]?)\b([^\n]{0,90})/g;
  let match: RegExpExecArray | null;

  while ((match = lineRegex.exec(text)) !== null) {
    const code = `${match[1]} ${match[2]}`;
    const tail = match[3] || "";
    const creditMatch = tail.match(/\b([1-5])(?:\.0)?\b/);
    const credits = creditMatch ? Number(creditMatch[1]) : 3;
    const gradeMatch = tail.match(/(?:^|[\s(\[-])(IP|A[+-]?|B[+-]?|C[+-]?|D[+-]?|F|P)(?:$|[\s)\]-])/i);
    const grade = gradeMatch ? gradeMatch[1].toUpperCase() : "";
    const termTaken =
      tail.match(/\b(?:Spring|Summer|Fall|Winter)\s+20\d{2}\b/i)?.[0] ??
      tail.match(/\b20\d{2}\s+(?:Spring|Summer|Fall|Winter)\b/i)?.[0];

    let status: "completed" | "in_progress" | "remaining" = "remaining";
    if (grade === "IP") status = "in_progress";
    else if (["A", "B", "C", "P"].includes(grade)) status = "completed";
    status = normalizeCourseStatusForTerm(status, grade, termTaken, currentTerm).status;

    if (!courseMap.has(code)) {
      const cleanTitle = tail
        .replace(/\b([1-5](?:\.0)?|A|B|C|D|F|P|IP|FALL|SPRING|SUMMER|20\d{2})\b/gi, "")
        .replace(/[^a-zA-Z0-9 &'/-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      courseMap.set(code, {
        course_code: code,
        title: cleanTitle.length >= 4 ? cleanTitle.slice(0, 48) : `${match[1]} ${match[2]} Course`,
        credits,
        status,
        grade: grade || undefined,
        term_taken: termTaken,
        prerequisites: [],
        offered_terms: ["Fall", "Spring"],
        workload: ["CMPS", "MATH", "CHEM", "PHYS", "BIOL", "ENGR"].includes(match[1]) ? "High" : "Medium",
      });
    }
  }

  const courses = Array.from(courseMap.values());
  const completedCredits = courses
    .filter((c) => c.status === "completed")
    .reduce((sum, c) => sum + (c.credits || 3), 0);

  const gpaMatch = text.match(/(?:CUMULATIVE|OVERALL|TERM)?\s*GPA[:\s]+([0-4]\.\d{2})/i);
  const gradePoints: Record<string, number> = {
    "A+": 4,
    A: 4,
    "A-": 3.7,
    "B+": 3.3,
    B: 3,
    "B-": 2.7,
    "C+": 2.3,
    C: 2,
    "C-": 1.7,
    "D+": 1.3,
    D: 1,
    "D-": 0.7,
    F: 0,
  };
  const gradedCourses = courses.filter((course) => course.grade in gradePoints);
  const gradedCredits = gradedCourses.reduce((sum, course) => sum + (course.credits || 3), 0);
  const calculatedGpa =
    gradedCredits > 0
      ? Number(
          (
            gradedCourses.reduce(
              (sum, course) =>
                sum + gradePoints[course.grade] * (course.credits || 3),
              0
            ) / gradedCredits
          ).toFixed(2)
        )
      : undefined;
  const cumulativeGpa = gpaMatch ? Number(gpaMatch[1]) : calculatedGpa;

  return {
    student_profile: {
      name: "Student Record (Plain-Text Parsed)",
      current_term: currentTerm,
      target_graduation: "Spring 2027",
      semester_mode: "standard",
      ...(cumulativeGpa !== undefined ? { cumulative_gpa: cumulativeGpa } : {}),
      ...(cumulativeGpa !== undefined
        ? { gpa_source: gpaMatch && hasTranscript ? "transcript" : "calculated" }
        : {}),
      upload_mode: hasBalance && hasTranscript ? "combined" : hasTranscript ? "transcript_only" : "audit_only",
      completed_credits: completedCredits,
      required_total_credits: 120,
    },
    courses,
    validation_error: "",
  };
}


async function ggGenerateWithFallback(aiClient: any, params: any) {
  const models = Array.from(
    new Set([params?.model, "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-flash-lite"].filter(Boolean))
  );
  let lastErr: any;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ggGenerateWithFallback(aiClient, { ...params, model });
      } catch (e: any) {
        lastErr = e;
        const msg = String(e?.message || e);
        const isTransient =
          msg.includes("503") ||
          msg.includes("UNAVAILABLE") ||
          msg.includes("429") ||
          msg.toLowerCase().includes("high demand") ||
          msg.toLowerCase().includes("overloaded");
        if (!isTransient) throw e;
        await new Promise((r) => setTimeout(r, 750 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}


const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const SYSTEM_PROMPT = `You are an expert university degree auditor and academic advisor.
Analyze the submitted academic PDF(s) and/or pasted text (which may include a Student Balance Sheet / Degree Audit, an Unofficial Transcript, or BOTH).

Validation & Classification Rules (CRITICAL):
1. If the input is a general University Course Catalog with no student record, set "validation_error" to: "Wrong file submitted: Please upload a Student Balance Sheet or Unofficial Transcript rather than a general Course Catalog."
2. If the input is completely unrelated to university academics, set "validation_error" to: "Wrong file submitted: Please upload a valid Balance Sheet or Transcript PDF."
3. Otherwise, leave "validation_error" as "" and determine "upload_mode":
   - "combined": Both a Balance Sheet/Degree Audit AND a Transcript were provided. Merge the exact completed/IP/remaining requirement rows from the Balance Sheet with the official Cumulative GPA and verified grades from the Transcript.
   - "transcript_only": Only an Unofficial Transcript was provided (shows term-by-term completed/IP history and Cumulative GPA, but no remaining degree checklist). Extract all completed/IP courses and the official Cumulative GPA.
   - "audit_only": Only a Balance Sheet/Degree Audit (or pasted degree checklist) was provided. Extract every completed, in_progress, and remaining course across all columns/sections.
   - Use each course's recorded term and "current_term" to classify "IP" or "In Progress" rows: an earlier term is completed, a later term is remaining, and only the current term is in_progress. If the course term is not shown, preserve the explicit in-progress status.
   - Include "term_taken" in each course when its term is shown in the record.
4. GPA EXTRACTION RULE (CRITICAL):
   - If a Transcript is present with a printed Cumulative GPA (e.g., Overall GPA / Cum GPA), extract that exact number into "cumulative_gpa" and set "gpa_source" to "transcript".
   - If only a Balance Sheet with letter grades (A=4.0, B=3.0, C=2.0, D=1.0, F=0.0) is provided, compute the weighted GPA from graded courses into "cumulative_gpa" (rounded to 2 decimals) and set "gpa_source" to "calculated".
5. TERM OFFERING RULE:
   - Never guess single-semester locks (["Fall"] or ["Spring"]) from course numbers alone. Unless explicitly labeled "Fall Only" or "Spring Only" in the document, set "offered_terms" to ["Fall", "Spring"].
   - Default "current_term" to "Fall 2026" and "target_graduation" to a realistic term.`;

async function parseWithIbmWatsonx(rawText: string) {
  const apiKey = process.env.IBM_WATSONX_API_KEY;
  const projectId = process.env.IBM_WATSONX_PROJECT_ID;
  const baseUrl = process.env.IBM_WATSONX_URL || "https://us-south.ml.cloud.ibm.com";

  if (!apiKey || !projectId) throw new Error("IBM watsonx credentials not configured");

  const tokenRes = await fetch("https://iam.cloud.ibm.com/identity/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn:ibm:params:oauth:grant-type:apikey&apikey=${apiKey}`,
    signal: AbortSignal.timeout(5000),
  });

  if (!tokenRes.ok) throw new Error("IBM IAM auth unavailable");
  const { access_token } = await tokenRes.json();

  const genRes = await fetch(`${baseUrl}/ml/v1/text/generation?version=2024-05-31`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${access_token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      model_id: "ibm/granite-3-8b-instruct",
      project_id: projectId,
      input: `${SYSTEM_PROMPT}\n\nReturn ONLY valid JSON matching keys: validation_error, student_profile { name, sport, target_graduation, current_term, completed_credits, required_total_credits, semester_mode, cumulative_gpa, gpa_source, upload_mode }, and courses [{ course_code, title, credits, category, status, term_taken, prerequisites, offered_terms, workload }].\n\nInput Data:\n${rawText}`,
      parameters: { max_new_tokens: 2500, temperature: 0.1 },
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!genRes.ok) throw new Error("IBM watsonx generation unavailable");
  const genData = await genRes.json();
  const generatedText = genData.results?.[0]?.generated_text || "";
  const jsonMatch = generatedText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("IBM response was not valid JSON");

  return JSON.parse(jsonMatch[0]);
}

async function parseWithGemini(
  balanceSheetFile: File | null,
  transcriptFile: File | null,
  pastedText: string
) {
  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];

  if (balanceSheetFile) {
    const bytes = await balanceSheetFile.arrayBuffer();
    parts.push({ text: "=== DOCUMENT A: STUDENT BALANCE SHEET / DEGREE AUDIT PDF ===" });
    parts.push({
      inlineData: {
        data: Buffer.from(bytes).toString("base64"),
        mimeType: "application/pdf",
      },
    });
  }

  if (transcriptFile) {
    const bytes = await transcriptFile.arrayBuffer();
    parts.push({ text: "=== DOCUMENT B: STUDENT UNOFFICIAL TRANSCRIPT PDF ===" });
    parts.push({
      inlineData: {
        data: Buffer.from(bytes).toString("base64"),
        mimeType: "application/pdf",
      },
    });
  }

  parts.push({
    text: `${SYSTEM_PROMPT}\n\nAdditional pasted text/notes:\n${pastedText}`,
  });

  const config = {
    responseMimeType: "application/json",
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        validation_error: { type: Type.STRING },
        student_profile: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            sport: { type: Type.STRING },
            target_graduation: { type: Type.STRING },
            current_term: { type: Type.STRING },
            completed_credits: { type: Type.NUMBER },
            required_total_credits: { type: Type.NUMBER },
            semester_mode: { type: Type.STRING },
            cumulative_gpa: { type: Type.NUMBER },
            gpa_source: { type: Type.STRING },
            upload_mode: { type: Type.STRING },
          },
          required: [
            "name",
            "target_graduation",
            "current_term",
            "completed_credits",
            "required_total_credits",
            "semester_mode",
            "upload_mode",
          ],
        },
        courses: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              course_code: { type: Type.STRING },
              title: { type: Type.STRING },
              credits: { type: Type.NUMBER },
              category: { type: Type.STRING },
              status: { type: Type.STRING },
              term_taken: { type: Type.STRING },
              prerequisites: { type: Type.ARRAY, items: { type: Type.STRING } },
              offered_terms: { type: Type.ARRAY, items: { type: Type.STRING } },
              workload: { type: Type.STRING },
            },
            required: [
              "course_code",
              "title",
              "credits",
              "category",
              "status",
              "prerequisites",
              "offered_terms",
              "workload",
            ],
          },
        },
      },
      required: ["validation_error", "student_profile", "courses"],
    },
  };

  const { result, modelUsed, didFailover } = await generateWithQuotaCascade(ai, (model) =>
    ai.models.generateContent({ model, contents: parts, config })
  );

  const parsed = JSON.parse(result.text || "{}");

  if (balanceSheetFile && transcriptFile) {
    parsed.student_profile.upload_mode = "combined";
  } else if (transcriptFile && !balanceSheetFile) {
    parsed.student_profile.upload_mode = "transcript_only";
  } else if (balanceSheetFile && !transcriptFile) {
    parsed.student_profile.upload_mode = "audit_only";
  }

  return { data: parsed, modelUsed, didFailover };
}


async function generateWithFallback(ai: any, primaryModel: string, contents: any, config?: any) {
  const fallbackModels = Array.from(
    new Set([primaryModel, "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-flash-lite"])
  );
  let lastErr: any;
  for (const model of fallbackModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await ggGenerateWithFallback(ai, {
          model,
          contents,
          ...(config ? { config } : {}),
        });
      } catch (e: any) {
        lastErr = e;
        const msg = String(e?.message || e);
        const isTransient = msg.includes("503") || msg.includes("UNAVAILABLE") || msg.includes("429") || msg.includes("high demand");
        if (!isTransient) throw e;
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

async function extractWithDocling(file: File): Promise<string> {
  const doclingUrl = process.env.DOCLING_SERVE_URL || "http://localhost:5001";
  const form = new FormData();
  form.append("files", file, file.name);
  form.append("options", JSON.stringify({ to_formats: ["md"], table_mode: "accurate" }));

  const res = await fetch(`${doclingUrl}/v1/convert/file`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(1500), // fail fast so offline Docling never stalls
  });

  if (!res.ok) throw new Error(`Docling HTTP ${res.status}`);
  const json = await res.json();
  const md: string =
    json?.document?.md_content ||
    json?.output?.md_content ||
    json?.result?.md_content ||
    (Array.isArray(json?.results) ? (json.results[0]?.content ?? "") : "") ||
    "";
  if (!md || md.trim().length < 20) throw new Error("Docling returned empty markdown");
  return md;
}

export async function POST(req: Request) {
  let balanceSheetFile: File | null = null;
  let transcriptFile: File | null = null;

  try {
    const formData = await req.formData();
    balanceSheetFile = formData.get("balanceSheet") as File | null;
    transcriptFile = formData.get("transcript") as File | null;
    const pastedText = (formData.get("pastedText") as string) || "";

    if (
      (balanceSheetFile && balanceSheetFile.type !== "application/pdf") ||
      (transcriptFile && transcriptFile.type !== "application/pdf")
    ) {
      return NextResponse.json(
        { error: "Wrong file submitted: Please upload valid PDF files only." },
        { status: 400 }
      );
    }

    if (!balanceSheetFile && !transcriptFile && !pastedText.trim()) {
      return NextResponse.json(
        { error: "Please upload a Balance Sheet PDF, an Unofficial Transcript PDF, or both before submitting." },
        { status: 400 }
      );
    }

    let parsedResult;
    let engineUsed = "gemini-3.5-flash-lite";

    const hasPdfFiles = balanceSheetFile || transcriptFile;

    if (!hasPdfFiles && pastedText.trim()) {
      // Text-only path: try IBM watsonx then Gemini
      try {
        parsedResult = await parseWithIbmWatsonx(pastedText);
        engineUsed = "IBM watsonx.ai (Granite-3)";
      } catch (ibmError) {
        console.warn("IBM watsonx unavailable, falling back to Gemini cascade:", ibmError);
        const geminiRes = await parseWithGemini(null, null, pastedText);
        parsedResult = geminiRes.data;
        engineUsed = `${geminiRes.modelUsed}${geminiRes.didFailover ? " (Failover)" : ""}`;
      }
    } else if (hasPdfFiles) {
      // PDF path: attempt IBM Docling extraction first
      let doclingSucceeded = false;
      const doclingParts: string[] = [];

      try {
        if (balanceSheetFile) {
          const md = await extractWithDocling(balanceSheetFile);
          doclingParts.push(`=== BALANCE SHEET (via IBM Docling) ===\n${md}`);
        }
        if (transcriptFile) {
          const md = await extractWithDocling(transcriptFile);
          doclingParts.push(`=== TRANSCRIPT (via IBM Docling) ===\n${md}`);
        }
        if (doclingParts.length > 0) doclingSucceeded = true;
      } catch (doclingError) {
        console.warn("IBM Docling unavailable or timed out, falling back to Gemini multimodal:", doclingError);
      }

      if (doclingSucceeded) {
        const combinedDoclingText = doclingParts.join("\n\n") + (pastedText ? `\n\nAdditional notes:\n${pastedText}` : "");
        const hasWatsonxCreds = !!process.env.IBM_WATSONX_API_KEY && !!process.env.IBM_WATSONX_PROJECT_ID;
        try {
          if (hasWatsonxCreds) {
            parsedResult = await parseWithIbmWatsonx(combinedDoclingText);
            engineUsed = "IBM Docling + IBM watsonx.ai (Granite-3)";
          } else {
            const geminiRes = await parseWithGemini(null, null, combinedDoclingText);
            parsedResult = geminiRes.data;
            engineUsed = `IBM Docling + ${geminiRes.modelUsed}${geminiRes.didFailover ? " (Failover)" : ""}`;
          }
        } catch (parseErr) {
          console.warn("Docling text parse failed, falling back to Gemini multimodal:", parseErr);
          const geminiRes = await parseWithGemini(balanceSheetFile, transcriptFile, pastedText);
          parsedResult = geminiRes.data;
          engineUsed = `${geminiRes.modelUsed}${geminiRes.didFailover ? " (Failover)" : ""} (Gemini Failover)`;
        }
      } else {
        // Docling offline → direct Gemini multimodal
        const geminiRes = await parseWithGemini(balanceSheetFile, transcriptFile, pastedText);
        parsedResult = geminiRes.data;
        engineUsed = `${geminiRes.modelUsed}${geminiRes.didFailover ? " (Failover)" : ""}`;
      }
    } else {
      const geminiRes = await parseWithGemini(balanceSheetFile, transcriptFile, pastedText);
      parsedResult = geminiRes.data;
      engineUsed = `${geminiRes.modelUsed}${geminiRes.didFailover ? " (Failover)" : ""}`;
    }

    if (parsedResult.validation_error && parsedResult.validation_error.trim() !== "") {
      return NextResponse.json({ error: parsedResult.validation_error }, { status: 400 });
    }

    if (!parsedResult.courses || parsedResult.courses.length === 0) {
      return NextResponse.json(
        { error: "Wrong file submitted: No recognizable university courses were found in the uploaded file(s)." },
        { status: 400 }
      );
    }

    const courses = parsedResult.courses.map((course: Record<string, unknown>) => {
      const normalized = normalizeCourseStatusForTerm(
        course.status,
        course.grade,
        course.term_taken,
        parsedResult.student_profile?.current_term
      );
      return {
        ...course,
        ...normalized,
      };
    });

    return NextResponse.json({
      plan: {
        student_profile: parsedResult.student_profile,
        courses,
      },
      engineUsed,
    });
  } catch (error: any) {
    console.error("Hybrid Parse Server Error:", error);
    const rawMsg = error instanceof Error ? error.message : String(error);
    const is503OrBusy =
      rawMsg.includes("503") ||
      rawMsg.includes("UNAVAILABLE") ||
      rawMsg.includes("TIMEOUT") ||
      rawMsg.includes("429") ||
      rawMsg.toLowerCase().includes("high demand") ||
      rawMsg.toLowerCase().includes("busy");

    if (is503OrBusy) {
      try {
        const textParts: string[] = [];
        // Re-read files if available in scope
        if (typeof balanceSheetFile !== "undefined" && balanceSheetFile) {
          textParts.push(await extractPdfPlainText(balanceSheetFile));
        }
        if (typeof transcriptFile !== "undefined" && transcriptFile) {
          textParts.push(await extractPdfPlainText(transcriptFile));
        }
        const combinedText = textParts.join("\n\n").trim();
        const fallbackPlan = buildPlainTextFallbackPlan(
          combinedText,
          Boolean(typeof balanceSheetFile !== "undefined" && balanceSheetFile),
          Boolean(typeof transcriptFile !== "undefined" && transcriptFile)
        );
        if (fallbackPlan.courses.length === 0) {
          return NextResponse.json(
            { error: "The AI parser is unavailable and no recognizable courses could be recovered from the PDF(s)." },
            { status: 503 }
          );
        }
        return NextResponse.json({
          plan: {
            student_profile: fallbackPlan.student_profile,
            courses: fallbackPlan.courses,
          },
          engineUsed: "Plain-Text Parser (503 Failover)",
          didFailover: true,
        });
      } catch (fallbackErr) {
        console.error("Plain-text fallback error:", fallbackErr);
      }
    }

    return NextResponse.json(
      {
        error: rawMsg,
      },
      { status: 500 }
    );
  }
}
