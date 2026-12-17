import Anthropic from "@anthropic-ai/sdk";

export const claude = new Anthropic({ baseURL: "https://api.anthropic.com" });
