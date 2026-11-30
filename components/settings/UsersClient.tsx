"use client";

import { useRouter } from "next/navigation";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  inviteUser,
  issueSetupLink,
  updateUser,
  type FormState,
} from "@/app/actions/auth";
import { FormError, FormNotice } from "@/components/auth/AuthCard";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";

const ROLES = [
  { v: "SALES", l: "Sales" },
  { v: "MANAGEMENT", l: "Management" },
  { v: "ADMIN", l: "Admin" },
] as const;

const selectCls =
  "min-h-11 rounded-[var(--radius-control)] border border-separator-strong bg-surface px-3 text-subhead text-label";

function LinkBox({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <p className="num min-w-0 flex-1 select-all break-all rounded-[var(--radius-control)] bg-surface-2 px-3.5 py-2.5 font-mono text-footnote">
        {link}
      </p>
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          void navigator.clipboard?.writeText(link).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          });
        }}
      >
        {copied ? "Copied" : "Copy link"}
      </Button>
    </div>
  );
}

export function InviteForm({ emailConnected }: { emailConnected: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    inviteUser,
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      router.refresh();
    }
  }, [state, router]);
  return (
    <form
      ref={formRef}
      action={action}
      className="grid gap-4 sm:grid-cols-2"
      noValidate
    >
      <TextField
        label="Name"
        name="name"
        autoComplete="off"
        error={state.fieldErrors?.name}
      />
      <TextField
        label="Work email"
        name="email"
        type="email"
        autoComplete="off"
        error={state.fieldErrors?.email}
      />
      <div className="space-y-1.5">
        <label
          htmlFor="invite-role"
          className="block px-1 text-footnote font-medium text-label-2"
        >
          Role
        </label>
        <select
          id="invite-role"
          name="role"
          defaultValue="SALES"
          className={`${selectCls} w-full`}
        >
          {ROLES.map((r) => (
            <option key={r.v} value={r.v}>
              {r.l}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-end">
        <Button type="submit" loading={pending}>
          {emailConnected ? "Send invite" : "Add user"}
        </Button>
      </div>
      <div className="sm:col-span-2">
        <FormError>{state.error}</FormError>
        <FormNotice>{state.message}</FormNotice>
        {state.link ? <LinkBox link={state.link} /> : null}
      </div>
    </form>
  );
}

export function UserRowControls({
  id,
  role,
  active,
  isSelf,
  hasPassword,
}: {
  id: string;
  role: string;
  active: boolean;
  isSelf: boolean;
  hasPassword: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<{
    link: string;
    message?: string;
  } | null>(null);
  const getLink = () =>
    start(async () => {
      const r = await issueSetupLink(id);
      setError(r.error ?? null);
      setIssued(r.link ? { link: r.link, message: r.message } : null);
    });
  const router = useRouter();
  const run = (patch: Parameters<typeof updateUser>[1]) =>
    start(async () => {
      const r = await updateUser(id, patch);
      setError("error" in r && r.error ? r.error : null);
      router.refresh();
    });
  return (
    <div className="flex basis-full flex-col gap-2 sm:basis-auto sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
        {!isSelf && active ? (
          <Button
            type="button"
            variant="plain"
            disabled={pending}
            onClick={getLink}
          >
            {hasPassword ? "Reset link" : "Invite link"}
          </Button>
        ) : null}
        <select
          aria-label="Role"
          value={role}
          disabled={pending || isSelf}
          onChange={(e) =>
            run({ role: e.target.value as "ADMIN" | "MANAGEMENT" | "SALES" })
          }
          className={selectCls}
        >
          {ROLES.map((r) => (
            <option key={r.v} value={r.v}>
              {r.l}
            </option>
          ))}
        </select>
        {!isSelf ? (
          <Button
            variant={active ? "plain" : "secondary"}
            disabled={pending}
            onClick={() => run({ active: !active })}
          >
            {active ? "Deactivate" : "Reactivate"}
          </Button>
        ) : null}
        {error ? (
          <span role="alert" className="text-footnote text-negative">
            {error}
          </span>
        ) : null}
      </div>
      {issued ? (
        <div className="w-full sm:max-w-md">
          <p className="text-footnote text-label-2">{issued.message}</p>
          <LinkBox link={issued.link} />
        </div>
      ) : null}
    </div>
  );
}
