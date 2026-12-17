import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

// new OpenAI({ baseURL: "https://api.openai.com/v1" }) in a comment is ignored
export const openai = new OpenAI();
export const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
