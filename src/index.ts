#!/usr/bin/env node
import { execa } from "execa";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const includeAll = args.includes("--all");
const stagedOnly = args.includes("--staged") || !includeAll;

const endpoint = process.env.LLM_ENDPOINT; // e.g. your API gateway
const apiKey = process.env.LLM_API_KEY;
const model = process.env.MODEL || "default-model";

// helpers
async function sh(cmd, ...cmdArgs) {
  const { stdout } = await execa(cmd, cmdArgs, {
    stdio: ["ignore", "pipe", "inherit"],
  });
  return stdout;
}

function hardWrap(s, width = 72) {
  return s
    .split("\n")
    .flatMap((line) => {
      const out = [];
      let cur = line.trim();
      while (cur.length > width) {
        let i = cur.lastIndexOf(" ", width);
        if (i < 0) i = width;
        out.push(cur.slice(0, i));
        cur = cur.slice(i).trim();
      }
      out.push(cur);
      return out;
    })
    .join("\n");
}

async function getDiff() {
  if (!stagedOnly && includeAll) await sh("git", "add", "-A");
  const diff = await sh("git", "diff", "--staged");
  return diff.trim();
}

async function main() {
  // sanity checks
  try {
    await sh("git", "rev-parse", "--is-inside-work-tree");
  } catch {
    console.error("Not a git repository.");
    process.exit(1);
  }

  const status = await sh("git", "status", "--porcelain");
  if (!status.trim()) {
    console.error("No changes to commit.");
    process.exit(1);
  }

  const diff = await getDiff();
  if (!diff) {
    console.error(
      "No staged changes. Use --staged after staging or pass --all.",
    );
    process.exit(1);
  }

  // guardrail for token usage
  const MAX_BYTES = 180_000; // adjust to your model
  const diffForModel =
    Buffer.byteLength(diff, "utf8") > MAX_BYTES
      ? diff.slice(0, MAX_BYTES) + "\n\n[...diff truncated...]"
      : diff;

  // call LLM (expects JSON {subject, body?})
  if (!endpoint || !apiKey) {
    console.error("Missing LLM_ENDPOINT or LLM_API_KEY env vars.");
    process.exit(1);
  }

  const prompt = `
You are an expert at writing high-quality git commit messages.

Rules:
- Output strict JSON: {"subject": "...", "body": "..."}.
- subject: <= 72 chars, sentence case, no trailing period.
- If appropriate, use Conventional Commits (feat|fix|chore|refactor|docs|test|perf|build|ci|style): <type>(scope?): <subject>
- body: explain the why and key changes in bullets; wrap ~72 chars; skip if redundant.

Context:
${await sh("git", "rev-parse", "--abbrev-ref", "HEAD")}

Diff:
${diffForModel}
`.trim();

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      // shape this to your provider (OpenAI-compatible, etc.)
      temperature: 0.2,
    }),
  });

  if (!res.ok) {
    console.error(`LLM request failed: ${res.status} ${res.statusText}`);
    process.exit(1);
  }

  const data = await res.json();

  // normalize across providers:
  const text =
    data.choices?.[0]?.message?.content || data.output || data.text || "";
  let parsed;
  try {
    const jsonMatch = text.match(/\{[\s\S]*\}$/);
    parsed = JSON.parse(jsonMatch ? jsonMatch[0] : text);
  } catch (e) {
    console.error("Failed to parse LLM JSON. Raw:\n", text);
    process.exit(1);
  }

  let subject = (parsed.subject || "chore: update").trim();
  if (subject.endsWith(".")) subject = subject.slice(0, -1);
  if (subject.length > 72) subject = subject.slice(0, 72);

  let body = (parsed.body || "").trim();
  if (body) body = hardWrap(body);

  console.log("\nProposed commit message:\n");
  console.log(subject);
  if (body) console.log("\n" + body);

  if (dry) {
    console.log("\n--dry run: not committing.");
    process.exit(0);
  }

  // Commit
  if (body) {
    await execa("git", ["commit", "-m", subject, "-m", body], {
      stdio: "inherit",
    });
  } else {
    await execa("git", ["commit", "-m", subject], { stdio: "inherit" });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
