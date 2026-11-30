import { env } from "cloudflare:workers";
import { emailFrom } from "@/lib/env";

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

export type SendEmailFn = (msg: OutgoingEmail) => Promise<void>;

/** Sends through the Cloudflare Email Service binding. Throws on failure. */
export const sendEmail: SendEmailFn = async (msg) => {
  const binding = (env as { EMAIL?: SendEmail }).EMAIL;
  if (!binding) {
    console.log(JSON.stringify({ event: "email.dev-log", to: msg.to, subject: msg.subject, text: msg.text }));
    return;
  }
  await binding.send({ from: emailFrom(), ...msg });
};
