// A stand-in for the part of the Graph API this project uses. It keeps what a real Page would show in `posts`, so a test
// can count what became public, and it can misbehave on purpose:
//   on.<step> = () => "drop"      takes the request (a publishing step really publishes) and then breaks the connection
//               () => "die"       breaks the connection without having taken it
//               () => error       answers with a Graph error { code, ... }
//               () => undefined   behaves
// Steps: me, start, upload, finish, status, photo, feed, posts, storyStart, storyFinish.
import http from "node:http";

export const PAGE = "555";
export async function fakeFacebook() {
  const fb = { posts: [], stories: 0, videos: new Map(), calls: [], on: {}, slow: false, nextId: 1000 };
  const publish = (message) => {
    const id = `${PAGE}_${fb.nextId++}`;
    fb.posts.push({ id, message, created_time: new Date().toISOString() });
    return id;
  };
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const at = url.pathname.replace(/^\/(v[\d.]+\/)?/, "");
    const type = req.headers["content-type"] ?? "";
    const form = type.includes("urlencoded") ? new URLSearchParams(raw.toString()) : null;
    const phase = form?.get("upload_phase");
    const step =
      at === "me" ? "me" : at === "me/accounts" ? "accounts" : at.startsWith("upload/") ? "upload"
      : at.endsWith("/video_reels") ? phase : at.endsWith("/video_stories") ? (phase === "start" ? "storyStart" : "storyFinish")
      : at.endsWith("/photos") ? "photo" : at.endsWith("/feed") ? "feed" : at.endsWith("/published_posts") ? "posts" : "status";
    fb.calls.push(step);
    const send = (body, code = 200) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(body)); };
    const does = await fb.on[step]?.({ at, form });
    if (does === "die") return req.socket.destroy();
    if (does && typeof does === "object") return send({ error: { type: "OAuthException", ...does } }, does.http ?? 400);
    let body;
    switch (step) {
      case "me": body = { id: PAGE, name: "كنوز المحراب" }; break;
      case "accounts": body = { data: [] }; break;
      case "storyStart":
      case "start": {
        const id = String(fb.nextId++);
        fb.videos.set(id, { state: "empty" });
        body = { video_id: id, upload_url: `http://${req.headers.host}/upload/${id}` };
        break;
      }
      case "upload": fb.videos.get(at.split("/")[1]).state = "uploaded"; body = { success: true }; break;
      case "finish": {
        const v = fb.videos.get(form.get("video_id"));
        if (v.state === "uploaded") { v.state = "public"; publish(form.get("description")); } // a second finish changes nothing
        body = { success: true };
        break;
      }
      case "storyFinish": fb.stories++; body = { success: true, post_id: String(fb.nextId++) }; break;
      case "photo": {
        // multipart: the caption is the part named "caption"
        const text = raw.toString("utf8");
        body = { id: "1", post_id: publish(text.match(/name="caption"\r\n\r\n([\s\S]*?)\r\n--/)[1]) };
        break;
      }
      case "feed": body = { id: publish(form.get("message")) }; break;
      case "posts": {
        const since = Number(url.searchParams.get("since")) * 1000;
        body = { data: fb.posts.filter((p) => Date.parse(p.created_time) >= since) };
        break;
      }
      default: {
        const v = fb.videos.get(at);
        if (!v) return send({ error: { code: 100, message: "no such video" } }, 400);
        const isPublic = v.state === "public" && !fb.slow;
        body = { status: { video_status: "ready", uploading_phase: { status: "complete" }, processing_phase: { status: fb.slow ? "in_progress" : "complete" }, publishing_phase: { status: isPublic ? "complete" : "not_started" } } };
      }
    }
    if (does === "drop") return req.socket.destroy();
    send(body);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  fb.base = `http://127.0.0.1:${server.address().port}`;
  fb.close = () => { server.closeAllConnections(); server.close(); };
  return fb;
}
