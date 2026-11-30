import { expect, test } from "vitest";
import { createSender } from "@/lib/email/sender";

const msg = { to: "victim@example.com", subject: "Reset your password", html: "<a href='https://x/reset/TOKEN123'>", text: "https://x/reset/TOKEN123" };

test("with email disabled nothing is sent and no recipient or body is logged", async () => {
  const sent: unknown[] = [];
  const logs: string[] = [];
  const send = createSender({ binding: { send: async (m: unknown) => void sent.push(m) } as never, enabled: false, from: "a@b.c", log: (l) => logs.push(l) });
  await send(msg);
  expect(sent).toEqual([]);
  expect(logs.join("\n")).not.toMatch(/TOKEN123|victim@example\.com/);
});

test("with no binding nothing sensitive is logged either", async () => {
  const logs: string[] = [];
  await createSender({ binding: undefined, enabled: true, from: "a@b.c", log: (l) => logs.push(l) })(msg);
  expect(logs.join("\n")).not.toMatch(/TOKEN123|victim@example\.com/);
});

test("with email enabled the message goes through the binding with the From address", async () => {
  const sent: Record<string, unknown>[] = [];
  await createSender({ binding: { send: async (m: Record<string, unknown>) => void sent.push(m) } as never, enabled: true, from: "a@b.c", log: () => {} })(msg);
  expect(sent).toEqual([{ from: "a@b.c", ...msg }]);
});
