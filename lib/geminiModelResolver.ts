import { GoogleGenAI } from "@google/genai";

// Ordered strictly by highest document-parsing & table-extraction accuracy first
const ACCURACY_PRIORITY = [
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-2.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash-lite",
  "gemini-3.1-flash-lite",
];

let cachedLiveModels: string[] | null = null;
let lastCatalogCheck = 0;
const CATALOG_TTL_MS = 10 * 60 * 1000;
const exhaustedUntil = new Map<string, number>();

async function getVerifiedAccurateModels(ai: GoogleGenAI): Promise<string[]> {
  if (cachedLiveModels && Date.now() - lastCatalogCheck < CATALOG_TTL_MS) {
    return cachedLiveModels;
  }

  try {
    const liveIds = new Set<string>();
    const pager = await ai.models.list({ config: { pageSize: 100 } });

    for await (const m of pager) {
      if (!m.name) continue;
      const id = m.name.replace(/^models\//, "");
      const methods = (m as { supportedGenerationMethods?: string[] }).supportedGenerationMethods;
      const supportsGenerate = !methods || methods.includes("generateContent");

      if (
        supportsGenerate &&
        id.startsWith("gemini-") &&
        (id.includes("flash") || id.includes("hydrogen")) &&
        !id.includes("preview") &&
        !id.includes("tts") &&
        !id.includes("image") &&
        !id.includes("live") &&
        !id.includes("audio") &&
        !id.includes("embedding")
      ) {
        liveIds.add(id);
      }
    }

    if (liveIds.size > 0) {
      const ranked = [
        ...ACCURACY_PRIORITY.filter((id) => liveIds.has(id)),
        ...Array.from(liveIds).filter((id) => !ACCURACY_PRIORITY.includes(id)),
      ];
      cachedLiveModels = ranked;
      lastCatalogCheck = Date.now();
      return ranked;
    }
  } catch {
    // Fallback to static accuracy list
  }

  return ACCURACY_PRIORITY;
}

export function markModelExhausted(model: string, errorMessage: string) {
  const lower = errorMessage.toLowerCase();
  const isDailyLimit =
    lower.includes("per day") || lower.includes("rpd") || lower.includes("daily");
  const cooldownMs = isDailyLimit ? 6 * 60 * 60 * 1000 : 30_000;
  exhaustedUntil.set(model, Date.now() + cooldownMs);
}

export async function generateWithQuotaCascade<T>(
  ai: GoogleGenAI,
  requestBuilder: (model: string) => Promise<T>
): Promise<{ result: T; modelUsed: string; didFailover: boolean }> {
  const verifiedModels = await getVerifiedAccurateModels(ai);
  const now = Date.now();

  const available = verifiedModels.filter((m) => {
    const until = exhaustedUntil.get(m);
    if (!until) return true;
    if (now >= until) {
      exhaustedUntil.delete(m);
      return true;
    }
    return false;
  });

  const queue = available.length > 0 ? available : verifiedModels;
  let lastError: unknown;

  for (let i = 0; i < queue.length; i++) {
    const model = queue[i];
    const didFailover = i > 0;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await Promise.race([
          requestBuilder(model),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("TIMEOUT_35S")), 35_000)
          ),
        ]);
        return { result, modelUsed: model, didFailover };
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);

        const isTransient503 =
          msg.includes("503") ||
          msg.includes("UNAVAILABLE") ||
          msg.toLowerCase().includes("high demand") ||
          msg.toLowerCase().includes("overloaded");

        const isRetryable =
          isTransient503 ||
          msg.includes("TIMEOUT") ||
          msg.includes("429") ||
          msg.includes("RESOURCE_EXHAUSTED") ||
          msg.includes("quota") ||
          msg.includes("rate") ||
          msg.includes("404") ||
          msg.includes("NOT_FOUND");

        if (!isRetryable) throw err;

        if (isTransient503 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 1000));
          continue;
        }

        markModelExhausted(model, msg);
        break;
      }
    }
  }

  throw lastError || new Error("All verified Gemini models are temporarily busy.");
}
