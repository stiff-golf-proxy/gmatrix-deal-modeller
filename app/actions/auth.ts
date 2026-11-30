"use server";

import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { z } from "zod";
import { clientIp } from "@/lib/client-ip";
import { signIn, signOut } from "@/auth";
import { audit } from "@/lib/audit";
import { decrypt, encrypt } from "@/lib/crypto";
import { prisma } from "@/lib/db";
import { appUrl, emailDelivers, sendEmail } from "@/lib/email";
import {
  hashPassword,
  passwordProblem,
  verifyPassword,
} from "@/lib/auth/password";
import { consumeToken, findLiveToken, issueToken } from "@/lib/auth/tokens";
import { newTotpSecret, totpEnrolment, verifyTotp } from "@/lib/auth/totp";
import { ROLE_LABEL } from "@/lib/auth/permissions";
import { rateLimit } from "@/lib/rate-limit";
import { requirePermission, requireUser } from "@/lib/session";
import { getSetting } from "@/lib/settings";

export interface FormState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  needsTotp?: boolean;
  message?: string;
  link?: string;
}

// A missing or bare "/" destination goes to /start, which picks the landing page by role.
const safeNext = (n: unknown) =>
  typeof n === "string" &&
  n.startsWith("/") &&
  !n.startsWith("//") &&
  !n.startsWith("/\\") &&
  n !== "/"
    ? n
    : "/start";

async function ip() {
  const h = await headers();
  return clientIp(h);
}

// ───────────── Sign in / out ─────────────

const LOGIN_MESSAGES: Record<string, string> = {
  invalid: "That email and password don’t match. Check them and try again.",
  locked:
    "Too many attempts. For your security this account is locked for 15 minutes — or reset your password.",
  totp_invalid:
    "That code didn’t work. Enter the current 6-digit code from your authenticator app.",
  rate_limited:
    "Too many sign-in attempts from this network. Please wait a few minutes.",
};

export async function login(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const totp = String(form.get("totp") ?? "").trim();
  try {
    await signIn("credentials", {
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
      ...(totp ? { totp } : {}),
      redirectTo: safeNext(form.get("next")),
    });
    return { ok: true };
  } catch (e) {
    if (e instanceof AuthError) {
      const code = (e as AuthError & { code?: string }).code ?? "invalid";
      if (code === "totp_required") return { needsTotp: true };
      return {
        error: LOGIN_MESSAGES[code] ?? LOGIN_MESSAGES.invalid,
        needsTotp: code === "totp_invalid",
      };
    }
    throw e; // NEXT_REDIRECT on success
  }
}

export async function logout() {
  await signOut({ redirectTo: "/login" });
}

export async function signOutEverywhere() {
  const user = await requireUser({ allowWithout2fa: true });
  await prisma.user.update({
    where: { id: user.id },
    data: { sessionVersion: { increment: 1 } },
  });
  await audit({
    actorId: user.id,
    actorLabel: user.email,
    action: "auth.sign_out_all",
    summary: "Signed out of all devices",
  });
  await signOut({ redirectTo: "/login" });
}

// ───────────── Password reset ─────────────

export async function requestPasswordReset(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const generic: FormState = {
    ok: true,
    message:
      "If that email belongs to an account, a reset link is on its way. It works once and expires in 30 minutes.",
  };
  if (!z.string().email().safeParse(email).success)
    return { fieldErrors: { email: "Enter a valid email address." } };
  const clientIp = await ip();
  if (
    !rateLimit(`reset:${email}`, 3, 60 * 60_000).ok ||
    !rateLimit(`reset-ip:${clientIp}`, 10, 60 * 60_000).ok
  )
    return generic;

  const user = await prisma.user.findUnique({ where: { email } });
  if (user?.active && user.passwordHash) {
    const token = await issueToken(user.id, "PASSWORD_RESET");
    const link = appUrl(`/reset-password/${token}`);
    await sendEmail({
      to: user.email,
      subject: "Reset your G Matrix password",
      text: `Hi ${user.name},\n\nUse this link to choose a new password. It works once and expires in 30 minutes:\n\n${link}\n\nIf you didn't ask for this, you can ignore this email — your password hasn't changed.`,
    }).catch((e: Error) =>
      console.error("[email] reset email failed:", e.message),
    );
    await audit({
      actorId: user.id,
      actorLabel: user.email,
      action: "auth.reset.requested",
      summary: "Password reset requested",
      ip: clientIp,
    });
  }
  return generic; // never reveal whether the account exists
}

export async function completePasswordReset(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return setPasswordFromToken(form, "PASSWORD_RESET");
}

export async function acceptInvite(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  return setPasswordFromToken(form, "INVITE");
}

async function setPasswordFromToken(
  form: FormData,
  type: "PASSWORD_RESET" | "INVITE",
): Promise<FormState> {
  const raw = String(form.get("token") ?? "");
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const t = await findLiveToken(raw, type);
  if (!t)
    return {
      error:
        type === "INVITE"
          ? "This invite link has expired or was already used. Ask an Admin to send a new one."
          : "This reset link has expired or was already used. Request a new one.",
    };

  const problem = await passwordProblem(password, {
    email: t.user.email,
    name: t.user.name,
  });
  if (problem) return { fieldErrors: { password: problem } };
  if (password !== confirm)
    return { fieldErrors: { confirm: "The passwords don’t match." } };

  if (!(await consumeToken(t.id)))
    return { error: "This link was already used." };
  await prisma.user.update({
    where: { id: t.userId },
    data: {
      passwordHash: await hashPassword(password),
      sessionVersion: { increment: 1 },
      failedLoginCount: 0,
      lockedUntil: null,
    },
  });
  await audit({
    actorId: t.userId,
    actorLabel: t.user.email,
    action: type === "INVITE" ? "auth.invite.accepted" : "auth.reset.completed",
    summary:
      type === "INVITE"
        ? "Accepted invite and set a password"
        : "Password reset; all other sessions signed out",
    ip: await ip(),
  });
  return { ok: true };
}

// ───────────── Users & Roles (Admin) ─────────────

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  name: z.string().trim().min(2, "Enter the person’s name.").max(120),
  role: z.enum(["ADMIN", "MANAGEMENT", "SALES"]),
});

export async function inviteUser(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const admin = await requirePermission("users.manage");
  const parsed = inviteSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return {
      fieldErrors: Object.fromEntries(
        parsed.error.issues.map((i) => [String(i.path[0]), i.message]),
      ),
    };
  }
  const { email, name, role } = parsed.data;
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing?.passwordHash)
    return {
      fieldErrors: { email: "Someone with this email already has an account." },
    };
  const user =
    existing ?? (await prisma.user.create({ data: { email, name, role } }));
  const token = await issueToken(user.id, "INVITE");
  const link = appUrl(`/invite/${token}`);
  let emailed = emailDelivers();
  if (emailed)
    try {
      await sendEmail({
        to: email,
        subject: "You’re invited to G Matrix",
        text: `Hi ${name},\n\n${admin.name} has invited you to the G Matrix deal system as ${ROLE_LABEL[role]}.\n\nSet your password here (the link expires in 7 days):\n\n${link}\n`,
      });
    } catch (e) {
      console.error("[email] invite email failed:", (e as Error).message);
      emailed = false;
    }
  await audit({
    actorId: admin.id,
    actorLabel: admin.email,
    action: "user.invited",
    entityType: "User",
    entityId: user.id,
    summary: `Invited ${email} as ${ROLE_LABEL[role]}`,
    after: { email, name, role },
  });
  if (!emailed) {
    // Email isn't configured (or failed): give the Admin the single-use link to pass on themselves.
    return {
      ok: true,
      message: `${name} has been added. Email isn’t connected yet, so copy this single-use link and send it to them yourself (for example on WhatsApp or Teams). It’s valid for 7 days, and they choose their own password:`,
      link,
    };
  }
  return { ok: true, message: `Invite sent to ${email}.` };
}

/**
 * Manual setup link for when email isn't connected (or a message went missing). A person who hasn't
 * set a password yet gets a fresh 7-day invite link; an existing user gets a 30-minute password-reset
 * link. Issuing a link cancels any earlier unused one. The Admin never sees or sets a password.
 */
export async function issueSetupLink(
  userId: string,
): Promise<{ ok?: boolean; error?: string; link?: string; message?: string }> {
  const admin = await requirePermission("users.manage");
  if (userId === admin.id)
    return {
      error: "Use “Forgot password” on the sign-in page for your own account.",
    };
  const user = await prisma.user.findUnique({
    where: { id: z.string().parse(userId) },
    select: {
      id: true,
      email: true,
      name: true,
      active: true,
      passwordHash: true,
    },
  });
  if (!user) return { error: "User not found." };
  if (!user.active) return { error: "Reactivate this user first." };
  const type = user.passwordHash ? "RESET" : "INVITE";
  const token = await issueToken(user.id, type);
  await audit({
    actorId: admin.id,
    actorLabel: admin.email,
    action:
      type === "INVITE" ? "user.inviteLinkIssued" : "user.resetLinkIssued",
    entityType: "User",
    entityId: user.id,
    summary: `${type === "INVITE" ? "New invite link" : "Password-reset link"} issued for ${user.email}`,
  });
  return type === "INVITE"
    ? {
        ok: true,
        link: appUrl(`/invite/${token}`),
        message: `New invite link for ${user.name} — single use, valid 7 days. Any earlier link no longer works.`,
      }
    : {
        ok: true,
        link: appUrl(`/reset-password/${token}`),
        message: `Password-reset link for ${user.name} — single use, valid 30 minutes. Their other sessions end when they use it.`,
      };
}

const userPatchSchema = z
  .object({
    role: z.enum(["ADMIN", "MANAGEMENT", "SALES"]).optional(),
    active: z.boolean().optional(),
  })
  .strict();

export async function updateUser(
  userId: string,
  input: { role?: "ADMIN" | "MANAGEMENT" | "SALES"; active?: boolean },
) {
  const admin = await requirePermission("users.manage");
  const parsed = userPatchSchema.safeParse(input);
  if (!parsed.success)
    return { error: "Only role and active status can be changed here." };
  const patch = parsed.data;
  if (
    userId === admin.id &&
    (patch.active === false || (patch.role && patch.role !== "ADMIN"))
  ) {
    return {
      error: "You can’t remove your own Admin access. Ask another Admin.",
    };
  }
  const before = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { role: true, active: true, email: true },
  });
  await prisma.user.update({
    where: { id: userId },
    data: { ...patch, sessionVersion: { increment: 1 } },
  });
  await audit({
    actorId: admin.id,
    actorLabel: admin.email,
    action: "user.updated",
    entityType: "User",
    entityId: userId,
    summary: `Updated ${before.email}`,
    before,
    after: patch,
  });
  return { ok: true };
}

// ───────────── Two-factor (TOTP) ─────────────

export async function startTotpEnrolment(): Promise<{
  qrDataUrl: string;
  secret: string;
}> {
  const user = await requireUser({ allowWithout2fa: true });
  // Replacing a working authenticator needs the password and current code (Turn off first).
  const current = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { totpEnabled: true },
  });
  if (current.totpEnabled)
    throw new Error(
      "Two-factor authentication is already on. Turn it off with your password and current code first.",
    );
  const secret = newTotpSecret();
  await prisma.user.update({
    where: { id: user.id },
    data: { totpSecretEnc: encrypt(secret), totpEnabled: false },
  });
  const { qrDataUrl } = await totpEnrolment(secret, user.email);
  return { qrDataUrl, secret };
}

export async function confirmTotpEnrolment(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser({ allowWithout2fa: true });
  const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  if (!u.totpSecretEnc) return { error: "Start set-up again." };
  if (
    !verifyTotp(
      decrypt(u.totpSecretEnc),
      String(form.get("code") ?? ""),
      u.email,
    )
  )
    return {
      fieldErrors: {
        code: "That code didn’t match. Enter the current 6-digit code.",
      },
    };
  await prisma.user.update({
    where: { id: u.id },
    data: { totpEnabled: true },
  });
  await audit({
    actorId: u.id,
    actorLabel: u.email,
    action: "auth.2fa.enabled",
    summary: "Two-factor authentication turned on",
  });
  return { ok: true, message: "Two-factor authentication is on." };
}

export async function disableTotp(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser({ allowWithout2fa: true });
  const u = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  const security = await getSetting("security");
  if (security.require2faForAdminAndManagement && u.role !== "SALES")
    return { error: "Two-factor authentication is required for your role." };
  if (
    !u.passwordHash ||
    !(await verifyPassword(u.passwordHash, String(form.get("password") ?? "")))
  )
    return { fieldErrors: { password: "Password is incorrect." } };
  if (
    u.totpSecretEnc &&
    !verifyTotp(
      decrypt(u.totpSecretEnc),
      String(form.get("code") ?? ""),
      u.email,
    )
  )
    return { fieldErrors: { code: "That code didn’t match." } };
  await prisma.user.update({
    where: { id: u.id },
    data: { totpEnabled: false, totpSecretEnc: null },
  });
  await audit({
    actorId: u.id,
    actorLabel: u.email,
    action: "auth.2fa.disabled",
    summary: "Two-factor authentication turned off",
  });
  return { ok: true, message: "Two-factor authentication is off." };
}
