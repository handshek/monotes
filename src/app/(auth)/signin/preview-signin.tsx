"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthActions } from "@convex-dev/auth/react";
import { Button } from "@/components/sodium/ui/button";
import { Field, FieldLabel } from "@/components/sodium/ui/field";
import {
  Frame,
  FrameBody,
  FrameDescription,
  FrameHeader,
  FrameTitle,
} from "@/components/sodium/ui/frame";
import { Input } from "@/components/sodium/ui/input";

/**
 * Whether this build offers test accounts. Set only for Vercel preview builds,
 * whose Convex preview deployment also has MONOTES_PREVIEW_SIGNIN (see
 * convex/lib/authProviders.ts). Production builds never show the form, and the
 * production backend refuses password sign-in either way.
 */
export const PREVIEW_SIGNIN = process.env.NEXT_PUBLIC_MONOTES_PREVIEW_SIGNIN === "true";

// Everyone who can open a preview can read this, and that's fine: every preview
// uses one shared Convex preview deployment, `shared-preview`, which holds only
// test data. Convex deletes it about 5 days after it is created, and the next
// preview build makes a new, empty one (see docs/preview-deployments.md).
const PASSWORD = "test-password-1234";
const TEST_ACCOUNTS = ["alice@test.local", "bob@test.local"];

export function PreviewSignin() {
  const { signIn } = useAuthActions();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string | null>(null);

  // Accounts are created on first use, so try to sign up, then sign in.
  const signInAs = async (account: string) => {
    const address = account.trim();
    if (!address) return;
    setError("");
    setPending(address);
    try {
      try {
        await signIn("password", { email: address, password: PASSWORD, flow: "signUp" });
      } catch {
        await signIn("password", { email: address, password: PASSWORD, flow: "signIn" });
      }
    } catch {
      setError("Couldn't sign in. Check that this preview's backend has MONOTES_PREVIEW_SIGNIN set.");
      setPending(null);
      return;
    }
    router.push("/");
  };

  return (
    <Frame aria-labelledby="preview-signin-title">
      <FrameHeader>
        <FrameTitle id="preview-signin-title">Test accounts</FrameTitle>
      </FrameHeader>
      <FrameBody className="gap-4">
        <FrameDescription>
          This preview has its own empty backend, and Google sign-in doesn&apos;t work here. Each test
          account is created when you first use it.
        </FrameDescription>
        <div className="flex flex-col gap-2">
          {TEST_ACCOUNTS.map((account) => (
            <Button
              key={account}
              variant="secondary"
              pending={pending === account}
              onClick={() => void signInAs(account)}
            >
              Sign in as {account}
            </Button>
          ))}
        </div>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void signInAs(email);
          }}
        >
          <Field>
            <FieldLabel>Another test email</FieldLabel>
            <Input
              type="email"
              autoComplete="off"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          <Button type="submit" pending={pending !== null && pending === email.trim()}>
            Sign in with this email
          </Button>
        </form>
        {error && (
          <p role="alert" className="type-caption text-fail-text">
            {error}
          </p>
        )}
      </FrameBody>
    </Frame>
  );
}
