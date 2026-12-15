import { env } from "cloudflare:workers";
import { getDb } from "@/lib/db/client";
import { sendEmail } from "@/lib/email/send";
import { appUrl, emailEnabled } from "@/lib/env";
import { nintendoStoreBox } from "@/lib/images/nintendo";
import { imagesShrinker } from "@/lib/images/shrink";
import { createEmailChannel } from "@/lib/notify/channel";
import { requireSecret } from "@/lib/secrets";
import type { ScheduledDeps } from "./scheduled";

/** Production wiring for runScheduled: real D1, Email Service, R2 images shrunk by Cloudflare Images, Google fetch. */
export function scheduledDepsFromEnv(): ScheduledDeps {
  return {
    db: getDb(),
    channel: createEmailChannel(sendEmail),
    appUrl: appUrl(),
    unsubscribeSecret: requireSecret(env.UNSUBSCRIBE_SECRET, "UNSUBSCRIBE_SECRET"),
    emailEnabled: emailEnabled(),
    images: { bucket: env.IMAGES, shrink: imagesShrinker(env.IMAGE_TRANSFORMS), switch2Box: nintendoStoreBox((input, init) => fetch(input, init)) },
  };
}
