// Test endpoint: one non-streaming chat completion via the Experiential gateway.
// Confirms the base-URL / key swap works and shows token usage on Experiential credits.
//
// The key is read server-side only. When it is absent the route says so honestly
// instead of throwing during build or returning a opaque 500.
import { NextResponse } from "next/server";
import { EXPERIENTIAL_MODEL, getExperientialClient, hasExperientialKey } from "@/lib/llm";

export const runtime = "nodejs";

export async function POST() {
  if (!hasExperientialKey()) {
    return NextResponse.json(
      { error: "The AI gateway is not configured on this deployment.", reply: "" },
      { status: 503 }
    );
  }

  try {
    const completion = await getExperientialClient().chat.completions.create({
      model: EXPERIENTIAL_MODEL,
      messages: [
        { role: "user", content: "Say hello in a single sentence and mention Experiential." },
      ],
    });

    const choice = completion.choices[0];
    return NextResponse.json({
      model: completion.model,
      id: completion.id,
      reply: choice.message?.content ?? "",
      usage: completion.usage,
    });
  } catch {
    return NextResponse.json(
      { error: "The AI gateway request failed. Check the server logs.", reply: "" },
      { status: 502 }
    );
  }
}
