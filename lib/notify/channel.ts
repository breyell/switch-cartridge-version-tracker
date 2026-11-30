import type { SendEmailFn } from "@/lib/email/send";

export interface ChannelMessage {
  subject: string;
  html: string;
  text: string;
  unsubscribeUrl: string;
}

/** A way to reach a user. Email only in v1; Discord can implement this later. */
export interface NotificationChannel {
  readonly name: "email";
  send(to: { email: string; name: string }, msg: ChannelMessage): Promise<void>;
}

export function createEmailChannel(send: SendEmailFn): NotificationChannel {
  return {
    name: "email",
    send: (to, msg) =>
      send({
        to: to.email,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        headers: {
          "List-Unsubscribe": `<${msg.unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }),
  };
}
