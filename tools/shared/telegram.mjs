// One short message to the owner through his existing Telegram bot (repository secrets TELEGRAM_BOT_TOKEN and
// TELEGRAM_CHAT_ID). It never fails the job and never prints the token or the chat id: this repository is public.
export async function tellOwner(text, { token = process.env.TG_TOKEN, chat = process.env.TG_CHAT, base = process.env.TELEGRAM_API ?? "https://api.telegram.org" } = {}) {
  if (!token || !chat) {
    console.log("no Telegram secrets; no message sent");
    return false;
  }
  try {
    const res = await fetch(`${base}/bot${token}/sendMessage`, {
      method: "POST",
      body: new URLSearchParams({ chat_id: chat, text, disable_web_page_preview: "true" }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) console.log(`Telegram answered ${res.status}`);
    return res.ok;
  } catch {
    console.log("Telegram is not reachable");
    return false;
  }
}
