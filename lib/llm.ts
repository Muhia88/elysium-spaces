// LLM client routed through the Experiential gateway instead of calling the
// provider directly. The gateway speaks the OpenAI Chat Completions API, so we
// use the OpenAI SDK with a swapped base URL and key.
//
// Server-side only: EXPLABS_API_KEY must never be shipped to the browser.
//
// The client is built lazily on first use. Throwing at import time made Next's
// build-time page-data collection fail whenever the key was absent, so a local
// checkout could not build at all.
import OpenAI from "openai";

export const EXPERIENTIAL_BASE_URL = "https://api.experientiallabs.ai/v1";

// Exact model id as required by the gateway.
export const EXPERIENTIAL_MODEL = "claude-fable-5.2";

let client: OpenAI | null = null;

export function hasExperientialKey(): boolean {
  return Boolean(process.env.EXPLABS_API_KEY);
}

export function getExperientialClient(): OpenAI {
  const apiKey = process.env.EXPLABS_API_KEY;
  if (!apiKey) {
    throw new Error(
      "EXPLABS_API_KEY is not set. Create an API key under Settings -> API Keys " +
        "in Experiential, then export it, e.g.:\n  export EXPLABS_API_KEY=sk_..."
    );
  }
  if (!client) {
    client = new OpenAI({ baseURL: EXPERIENTIAL_BASE_URL, apiKey });
  }
  return client;
}
