// The AI disclosure Meta asks for on a published Reel: the boolean `is_ai_generated` on the finish call of
// POST /{page_id}/video_reels (Graph API reference, Page Video Reels, POST parameters).
//
// A Reel is labelled only when the render really did make AI stills. The render writes footage-used.json, which holds
// the clip ids it used and, for every AI picture it made, an entry "ai:<theme>". So a Reel made only of footage clips
// is never labelled, and the label stays honest.
//
// The field is documented for Graph API v27.0, so the publisher talks to that version.
export const AI_LABEL_FIELD = "is_ai_generated";
export const GRAPH_VERSION = "v27.0";

export function aiLabel(clips) {
  return (clips ?? []).some((c) => String(c).startsWith("ai:"));
}
