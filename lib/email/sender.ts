export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

export type SendEmailFn = (msg: OutgoingEmail) => Promise<void>;

/**
 * Builds the email sender. When sending is off (or there's no binding) the
 * message is dropped and only the subject is logged — bodies can hold
 * password-reset and verification links, and recipients are personal data.
 */
export function createSender(opts: {
  binding: SendEmail | undefined;
  enabled: boolean;
  from: string;
  log?: (line: string) => void;
}): SendEmailFn {
  const log = opts.log ?? ((line) => console.log(line));
  return async (msg) => {
    if (!opts.binding || !opts.enabled) {
      log(JSON.stringify({ event: "email.suppressed", subject: msg.subject }));
      return;
    }
    await opts.binding.send({ from: opts.from, ...msg });
  };
}
