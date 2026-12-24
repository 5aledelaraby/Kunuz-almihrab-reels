// Stand-ins for Facebook and Telegram and a copy of the posting log, for a run of the real workflow file. Nothing public.
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import { fakeFacebook } from "./tests/helpers/fake-facebook.mjs";
import { stateStore } from "./tools/shared/state.mjs";
const what = process.argv[2];
const state = await stateStore({ remote: "https://github.com/5aledelaraby/Kunuz-almihrab-reels.git" }).read();
mkdirSync("/tmp/seed", { recursive: true });
const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, stdio: "inherit" });
git("/tmp", "init", "-q", "--bare", "/tmp/remote.git");
git("/tmp/seed", "init", "-q");
writeFileSync("/tmp/seed/reels-log.json", JSON.stringify(state));
git("/tmp/seed", "add", "."); git("/tmp/seed", "commit", "-qm", "x"); git("/tmp/seed", "push", "-q", "/tmp/remote.git", "HEAD:refs/heads/reels-state");
const fb = await fakeFacebook();
if (what === "limited") for (const step of ["start", "photo", "feed"]) fb.on[step] = () => ({ code: 368, error_subcode: 1390008, message: "We limit how often you can post" });
const seen = [];
const other = http.createServer((q, r) => {
  let body = ""; q.on("data", (c) => (body += c)).on("end", () => {
    if (q.url === "/report") return r.end(JSON.stringify({ posts: fb.posts, stories: fb.stories, calls: fb.calls, telegram: seen }));
    seen.push(new URLSearchParams(body).get("text") ?? body); r.end('{"ok":true}');
  });
}).listen(8098, "127.0.0.1");
await new Promise((r) => other.once("listening", r));
appendFileSync(process.env.GITHUB_ENV, `GRAPH_API=${fb.base}\nTELEGRAM_API=http://127.0.0.1:8098\nSTATE_REMOTE=/tmp/remote.git\nPUBLISH_POLL_MS=500\n`);
writeFileSync("/tmp/ready", "yes");
