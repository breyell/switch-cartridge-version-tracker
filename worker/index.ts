/** Worker entry: HTTP goes to vinext; the daily cron runs the sheet sync + digests. */
import handler from "vinext/server/fetch-handler";
import { runScheduled } from "@/lib/scheduled";
import { scheduledDepsFromEnv } from "@/lib/scheduled-env";

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    // The site moved off workers.dev; auth only works on APP_URL, so send old links there.
    // 308 keeps the method, so POSTs to the admin endpoints aren't turned into GETs.
    const url = new URL(request.url);
    if (url.hostname.endsWith(".workers.dev")) {
      return Response.redirect(`${String(env.APP_URL).replace(/\/+$/, "")}${url.pathname}${url.search}`, 308);
    }
    return handler.fetch(request, env, ctx);
  },
  scheduled(_controller: ScheduledController, _env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduled(scheduledDepsFromEnv()).then(() => undefined));
  },
};
