import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fakeFacebook } from "./tests/helpers/fake-facebook.mjs";
import { stateStore } from "./tools/shared/state.mjs";
const slot = process.argv[2];
// the real log, read with the job's own token, then copied to a remote on this machine
const real = stateStore({ remote: "https://github.com/5aledelaraby/Kunuz-almihrab-reels.git" });
const state = await real.read();
mkdirSync("/tmp/seed", { recursive: true });
const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd, stdio: "inherit" });
git("/tmp", "init", "-q", "--bare", "/tmp/remote.git");
git("/tmp/seed", "init", "-q");
writeFileSync("/tmp/seed/reels-log.json", JSON.stringify(state));
git("/tmp/seed", "add", "."); git("/tmp/seed", "commit", "-qm", "x"); git("/tmp/seed", "push", "-q", "/tmp/remote.git", "HEAD:refs/heads/reels-state");
const fb = await fakeFacebook();
const env = { ...process.env, GRAPH_API: fb.base, STATE_REMOTE: "/tmp/remote.git", FB_PAGE_TOKEN: "stand-in", REELS_MODE: "publish", PUBLISH_POLL_MS: "500", REELS_DATE: new Date(Date.now() + 864e5).toISOString().slice(0, 10) };
const run = (...args) => new Promise((ok, no) => spawn(process.execPath, args, { env, stdio: "inherit" }).on("close", (c) => (c === 0 ? ok() : no(new Error(args[0] + " exit " + c)))));
await run("tools/publish/settle.mjs", "state/reels-log.json");
// a stand-in for Cloudflare: e1 gets three pictures and then "used up"; d1 is refused at once; f1 finds the day used up
import http from "node:http";
let asked = 0;
const jpg = execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1088x1920", "-frames:v", "1", "-f", "mjpeg", "-"]).toString("base64");
const cf = http.createServer((q, r) => q.resume().on("end", () => { const n = ++asked; if (slot === "e1" && n <= 3) return r.end(JSON.stringify({ result: { image: jpg } })); r.statusCode = 429; r.end(JSON.stringify({ errors: [{ code: 3036, message: "you have used up your daily free allocation of 10,000 neurons" }] })); })).listen(0, "127.0.0.1");
await new Promise((r) => cf.once("listening", r));
Object.assign(env, { CLOUDFLARE_API: `http://127.0.0.1:${cf.address().port}`, CF_ACCOUNT_ID: "acc", CF_AI_TOKEN: "stand-in", HAS_AI: "true", GITHUB_RUN_ID: "1" });
if (slot === "f1") { const st = stateStore({ remote: "/tmp/remote.git" }); await st.update((s) => { s.ai = { [new Date().toISOString().slice(0, 10)]: { reels: [], usedUp: new Date().toISOString() } }; }); }
await run("tools/shared/ai-quota.mjs", "book", slot, `out/${slot}`);
await run(/^(p[1-5]|[itqrw]\d)$/.test(slot) ? "tools/posts/publish-post.mjs" : "tools/reels-studio/publish-reel.mjs", slot, `out/${slot}`, "state/reels-log.json");
await run("tools/shared/ai-quota.mjs", "settle", `out/${slot}`);
await run("tools/publish/publish.mjs", `out/${slot}`);
await run("tools/publish/publish.mjs", `out/${slot}`);
console.log("POSTS", fb.posts.length, "STORIES", fb.stories, "CALLS", fb.calls.join(" "));
console.log("ENTRY", JSON.stringify((await stateStore({ remote: "/tmp/remote.git" }).read()).reels.at(-1)));
const end = await stateStore({ remote: "/tmp/remote.git" }).read();
console.log("LEDGER", JSON.stringify(end.ai), "ASKED", asked, "BACKGROUNDS", JSON.stringify(end.reels.at(-1).backgrounds), end.reels.at(-1).aiLabel);
if (fb.posts.length !== 1) process.exit(1);
process.exit(0);
