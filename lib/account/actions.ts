"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { setEmailEnabled } from "@/lib/notify/prefs";
import { deleteUserData } from "./delete";

export async function setEmailAlerts(enabled: boolean): Promise<void> {
  const me = await requireUser();
  await setEmailEnabled(getDb(), me.id, enabled);
}

export async function deleteAccount(): Promise<void> {
  const me = await requireUser();
  await deleteUserData(getDb(), me.id);
  redirect("/?deleted=1");
}
