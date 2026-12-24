// First step of every run: reads the posting log, asks Facebook about posts that an earlier run left half done, and
// writes the log to a file for the steps that follow. Usage: node tools/publish/settle.mjs <file>
// Facebook is only called when there is such a post and the run may publish (REELS_MODE=publish).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stateStore } from "../shared/state.mjs";
import { connect } from "./facebook.mjs";
import { settle } from "./once.mjs";

const file = path.resolve(process.argv[2]);
const store = stateStore();
try {
  let state = await store.read(); // a log that cannot be read ends the run here: nothing is posted without it
  if (process.env.REELS_MODE === "publish") {
    state = await settle({ store, connect: () => connect({ token: process.env.FB_PAGE_TOKEN?.trim() }) }).catch((e) => {
      console.log(`::warning::could not settle the open posts: ${e.message}`); // they stay open, so nobody repeats them
      return state;
    });
  }
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(state, null, 2) + "\n");
  console.log(`${state.reels.length} posts in the log`);
} finally {
  store.close();
}
