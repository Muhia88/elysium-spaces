import { NextResponse } from "next/server";
import { MAX_PHOTOS, MAX_TOTAL_BYTES, normalisePhotos } from "@/lib/vision/request";
import { reconstructionFromModelJson } from "@/lib/vision/plan";
import { RECONSTRUCT_MODEL, buildReconstructionPrompt } from "@/lib/vision/prompt";

/**
 * Photograph → plan.
 *
 * The photographs are read from the request body, sent to the model, and
 * discarded with the response. Nothing is written to disk, a database or a log;
 * the only thing logged is a count and, on failure, a stage.
 *
 * The API key is read here and never leaves the server.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const REQUEST_TIMEOUT_MS = 90_000;

type Stage = "read" | "photographs" | "config" | "model" | "response";

function fail(status: number, stage: Stage, error: string): NextResponse {
  return NextResponse.json({ ok: false, stage, error }, { status });
}

/** Configuration status, so the interface can say so instead of pretending. */
export async function GET() {
  const configured = Boolean(process.env.GEMINI_API_KEY);
  return NextResponse.json({
    ok: true,
    configured,
    model: RECONSTRUCT_MODEL,
    maxPhotos: MAX_PHOTOS,
    maxBytes: MAX_TOTAL_BYTES,
  });
}

export async function POST(request: Request) {
  let body: string;
  try {
    body = await request.text();
  } catch {
    return fail(400, "read", "The request body could not be read.");
  }

  // Base64 inflates by a third; allow headroom for the JSON envelope.
  if (body.length > MAX_TOTAL_BYTES * 1.4) {
    return fail(413, "read", "That set of photographs is too large to send in one request.");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return fail(400, "read", "The request was not valid JSON.");
  }

  const photos = normalisePhotos(raw);
  if (!photos.ok) return fail(400, "photographs", photos.error);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return fail(
      503,
      "config",
      "Reconstruction is not configured on this deployment. Set GEMINI_API_KEY on the server and try again."
    );
  }

  const input = (raw as { name?: string; hint?: string }).name ?? undefined;
  const hint = (raw as { hint?: string }).hint?.slice(0, 400);
  const prompt = buildReconstructionPrompt({ photoCount: photos.photos.length, hint, name: input });

  let text: string;
  try {
    // Imported lazily so a build without the key never fails on module load.
    const { GoogleGenAI } = await import("@google/genai");
    const ai = new GoogleGenAI({ apiKey });
    const parts = [
      { text: prompt },
      ...photos.photos.map((photo) => ({ inlineData: { mimeType: photo.mime, data: photo.data } })),
    ];

    const call = ai.models.generateContent({
      model: RECONSTRUCT_MODEL,
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        temperature: 0.2,
        maxOutputTokens: 8192,
      },
    });

    // The SDK takes no abort signal, so the timeout races the call. The model
    // request may still finish server-side; this only bounds the response.
    const response = await Promise.race([
      call,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("The model took too long to answer.")), REQUEST_TIMEOUT_MS)
      ),
    ]);

    text = response.text ?? "";
  } catch (error) {
    console.error("[reconstruct] model call failed:", error instanceof Error ? error.message : error);
    return fail(502, "model", "The reconstruction model did not answer. Try a smaller set of photographs.");
  }

  let json: unknown;
  try {
    // Be forgiving about a stray code fence around the JSON.
    json = JSON.parse(text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim());
  } catch {
    return fail(502, "response", "The model answered with something that was not JSON.");
  }

  const parsed = reconstructionFromModelJson(json);
  if (!parsed.ok) {
    console.error("[reconstruct] rejected model output:", parsed.error);
    return fail(502, "response", `The model's reading was incomplete: ${parsed.error}`);
  }

  return NextResponse.json({
    ok: true,
    result: parsed.result,
    model: RECONSTRUCT_MODEL,
    photographs: photos.photos.length,
  });
}
