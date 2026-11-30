import type { OutgoingEmail } from "@/lib/email/send";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function linkEmail(to: string, subject: string, intro: string, action: string, url: string, outro: string): OutgoingEmail {
  return {
    to,
    subject,
    text: `${intro}\n\n${action}: ${url}\n\n${outro}`,
    html: `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#1d2330">
<p>${esc(intro)}</p><p><a href="${esc(url)}" style="color:#2e58cc;font-weight:600">${esc(action)}</a></p>
<p style="color:#5a6478;font-size:13px">${esc(outro)}<br>${esc(url)}</p></body></html>`,
  };
}

export const verificationEmail = (to: string, url: string, siteName: string) =>
  linkEmail(
    to,
    `Verify your email for ${siteName}`,
    `Confirm this address so ${siteName} can email you when a cartridge you track gets a new revision.`,
    "Verify email",
    url,
    "If you didn't create an account, you can ignore this email.",
  );

export const resetPasswordEmail = (to: string, url: string, siteName: string) =>
  linkEmail(
    to,
    `Reset your ${siteName} password`,
    "Someone asked to reset the password for this account.",
    "Choose a new password",
    url,
    "If that wasn't you, ignore this email — your password stays the same. The link expires in one hour.",
  );
