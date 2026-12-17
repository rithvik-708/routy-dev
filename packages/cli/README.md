# routy-cli

Set up [Routy](https://github.com/rithvik-708/routy-dev) in your repository: one command, one browser approval.

```sh
npx -y routy-cli@latest init
```

`init` logs you in (you approve this computer in your browser), picks your Routy project, writes
`OPENAI_BASE_URL` and `OPENAI_API_KEY` to your env file (`.env.local` if it exists, else `.env`),
keeps your old lines as `# routy: was …` comments, makes sure git ignores the file, scans your code
for SDK clients that need a change, and tests the key. `routy eject` undoes the env-file changes.

Run `routy --help` for every command. With `--json`, each command prints one JSON object and never a key.

Exit codes: 0 ok, 1 error, 2 bad usage, 3 not logged in, 4 denied or expired, 5 network, 6 server,
7 waiting on you (do what the message says, then run the same command again).
