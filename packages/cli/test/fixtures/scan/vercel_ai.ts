import { createOpenAI } from "@ai-sdk/openai";
import { anthropic } from "@ai-sdk/anthropic";

export const openai = createOpenAI({ compatibility: "strict" });
export const ok = createOpenAI({ baseURL: process.env.OPENAI_BASE_URL, apiKey: process.env.OPENAI_API_KEY });
export const model = anthropic("claude-sonnet-4-5");
