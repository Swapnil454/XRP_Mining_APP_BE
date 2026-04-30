import cron from "node-cron";
import { sendToAll } from "../services/notification.service.js";

/**
 * Initialises all scheduled push notification cron jobs.
 * Call this once from server.js after the database is connected.
 */
export const initCronJobs = () => {
  // ── 8:00 AM — Daily mining reminder ────────────────────────────────────
  cron.schedule("0 8 * * *", async () => {
    console.log("[Cron] Running 8 AM mining reminder...");
    await sendToAll(
      "⛏️ Start Mining Today!",
      "Open XRP Mining and start your session — every minute counts!"
    );
  });

  // ── 12:00 AM (midnight) — Daily reward reminder ──────────────────────
  cron.schedule("0 0 * * *", async () => {
    console.log("[Cron] Running midnight daily reward reminder...");
    await sendToAll(
      "🎁 Daily Reward Available!",
      "Your daily reward is ready. Claim it now before it expires!"
    );
  });

  // ── 10:00 AM — Surprise gift drop ───────────────────────────────────
  cron.schedule("0 10 * * *", async () => {
    console.log("[Cron] Running 10 AM surprise gift notification...");
    await sendToAll(
      "🎉 Surprise Gift Dropped!",
      "A special gift is waiting for you. Open the app to claim it!"
    );
  });

  // ── 3:00 PM — Afternoon surprise gift drop ──────────────────────────
  cron.schedule("0 15 * * *", async () => {
    console.log("[Cron] Running 3 PM surprise gift notification...");
    await sendToAll(
      "🎉 Surprise Gift Dropped!",
      "Another gift just appeared — don't miss out!"
    );
  });

  // ── 8:00 PM — Evening surprise gift drop ────────────────────────────
  cron.schedule("0 20 * * *", async () => {
    console.log("[Cron] Running 8 PM surprise gift notification...");
    await sendToAll(
      "🌟 Evening Surprise!",
      "End your day with a gift! Open XRP Mining to claim your reward."
    );
  });

  console.log("[Cron] All push notification cron jobs initialised.");
};
