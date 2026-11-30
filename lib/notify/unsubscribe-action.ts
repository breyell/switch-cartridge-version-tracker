"use server";
import { env } from "cloudflare:workers";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db/client";
import { requireSecret } from "@/lib/secrets";
import { unsubscribeWithToken } from "./unsubscribe-route";

export async function confirmUnsubscribe(formData: FormData): Promise<void> {
  const ok = await unsubscribeWithToken(getDb(), requireSecret(env.UNSUBSCRIBE_SECRET, "UNSUBSCRIBE_SECRET"), String(formData.get("token") ?? ""));
  redirect(ok ? "/unsubscribed" : "/unsubscribed?invalid=1");
}
