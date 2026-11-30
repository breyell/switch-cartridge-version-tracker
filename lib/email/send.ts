import { env } from "cloudflare:workers";
import { emailEnabled, emailFrom } from "@/lib/env";
import { createSender, type OutgoingEmail, type SendEmailFn } from "./sender";

export type { OutgoingEmail, SendEmailFn };

/** Sends through the Cloudflare Email Service binding; drops (and logs only the subject) while email is off. */
export const sendEmail: SendEmailFn = (msg) =>
  createSender({ binding: (env as { EMAIL?: SendEmail }).EMAIL, enabled: emailEnabled(), from: emailFrom() })(msg);
