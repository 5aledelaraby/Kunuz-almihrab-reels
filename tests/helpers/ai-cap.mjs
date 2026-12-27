// The ration tests exercise the three-a-day cap, so they pin it here. The shipped default is zero since the owner's
// decision of 2026-12-27 (no Reel with AI pictures); the cap comes from REELS_AI_REELS_PER_DAY.
process.env.REELS_AI_REELS_PER_DAY = "3";
