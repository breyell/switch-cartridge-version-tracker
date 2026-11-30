/** Worker entry: HTTP goes to vinext; the daily cron runs the sheet sync + digests. */
import handler from "vinext/server/fetch-handler";
import { runScheduled } from "@/lib/scheduled";
import { scheduledDepsFromEnv } from "@/lib/scheduled-env";

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    return handler.fetch(request, env, ctx);
  },
  scheduled(_controller: ScheduledController, _env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduled(scheduledDepsFromEnv()).then(() => undefined));
  },
};
