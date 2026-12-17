/** The served /agent-setup.md (2.12.5), verbatim (the text names no origin). */
export function agentSetupMarkdown(): string {
  return `# Routy setup, for AI coding agents

Routy is an LLM gateway. Setting it up means pointing this app's OpenAI/Anthropic SDK at Routy with
environment variables. You will not change model names, prompts or application logic.

## Steps
1. In the repository root, run: \`npx -y routy-cli@latest login --no-wait\`
   It prints a URL and a code. Show both to the user and ask them to open the URL and click Approve.
   Do not try to open or approve it yourself. Wait until the user says they approved.
2. Run: \`npx -y routy-cli@latest init --yes --json\`
   Add \`--env production\` only if the user asked for production. Add \`--project <slug>\` if the user named one.
3. If it exits with code 7, read its \`error.message\` (on stdout) and relay it to the user: it is either
   "approve the login" or "add a provider key at <link>". Wait for the user, then run the same command again.
   Never ask the user to paste any key into this chat.
4. When it succeeds, read the JSON result. Apply exactly the changes listed in \`code_changes\` that
   have \`auto_fixed: false\`, and nothing else. If the list is empty, change no code.
5. Run \`npx -y routy-cli@latest test\`. Report the \`x-routy-model\` it prints.
6. Tell the user: which env file was changed, which variable names were written (names only),
   whether .gitignore changed, which code files you changed, and the test result.

## Rules
- Never print, log, echo, commit or paste a value that starts with \`rty_\`, \`sk-\`, \`sk-ant-\` or \`nvapi-\`.
- Don't commit the env file. Don't commit at all unless the user asks.
- If any step fails, stop and show the user the error message; don't work around it.
- To undo everything: \`npx -y routy-cli@latest eject\`.
`;
}
