/** Worker entry: HTTP goes to vinext; the daily cron runs the sheet sync. */
import handler from "vinext/server/fetch-handler";

async function runScheduled(_env: unknown): Promise<void> {
  console.log(JSON.stringify({ event: "scheduled", note: "sync not wired yet" }));
}

export default {
  fetch(request: Request, env: unknown, ctx: ExecutionContext) {
    return handler.fetch(request, env, ctx);
  },
  scheduled(_controller: ScheduledController, env: unknown, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduled(env));
  },
};
