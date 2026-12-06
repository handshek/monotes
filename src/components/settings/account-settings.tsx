"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/sodium/ui/button";
import { Checkbox } from "@/components/sodium/ui/checkbox";
import {
  Dialog,
  DialogAction,
  DialogBody,
  DialogClose,
  DialogConfirmField,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/sodium/ui/dialog";
import { toast } from "@/components/sodium/ui/toast";
import { releaseAccountNotes } from "@/lib/account-device";
import { setCurrentOwner } from "@/lib/current-owner";
import { LOCAL_OWNER } from "@/lib/local-db";

/* Matches DELETE_ACCOUNT_PHRASE in convex/account.ts, for an account without an email address. */
const DELETE_ACCOUNT_PHRASE = "delete my account";

export default function AccountSettings() {
  const currentUser = useQuery(api.user.currentUser);
  const deleteAccount = useMutation(api.account.deleteAccount);
  const { signOut } = useAuthActions();
  const router = useRouter();
  const [removeHere, setRemoveHere] = useState(false);

  if (currentUser === undefined) return null;
  if (currentUser === null) {
    return <p className="type-body-sm text-text-2">Sign in to manage your account.</p>;
  }

  const confirmation = currentUser.email ?? DELETE_ACCOUNT_PHRASE;
  const owner = currentUser._id;

  // A refusal is thrown, so the dialog stays open and says why nothing was deleted.
  const handleDelete = async () => {
    const result = await deleteAccount({ confirmation }).catch(() => {
      throw new Error("Monotes couldn’t reach your account, so nothing was deleted. Try again.");
    });
    if (result.status === "signed_out") throw new Error("Your session has ended. Sign in again to delete your account.");
    if (result.status === "mismatch") throw new Error("That doesn’t match. Nothing was deleted.");
    await releaseAccountNotes(owner, { remove: removeHere });
    await signOut().catch(() => {});
    setCurrentOwner(LOCAL_OWNER);
    router.push("/");
    toast(
      removeHere
        ? "Your account is being deleted, with its notes on this device."
        : "Your account is being deleted. This device keeps its notes as Local only.",
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5">
        <h3 className="type-heading-sm text-text-1">Delete my account</h3>
        <p className="max-w-measure type-body-sm text-text-2">
          Deletes your Synced and connected notes, including those in Trash, with their history and saved versions,
          your agent connections and keys, and your sign-in. This can’t be undone. Export your notes first from{" "}
          <span className="text-text-1">Settings → Backup</span> if you want a copy.
        </p>
      </div>
      <Dialog role="alertdialog" confirmText={confirmation}>
        <DialogTrigger render={<Button variant="destructive" className="self-start" />}>Delete my account</DialogTrigger>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Delete your account?</DialogTitle>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-3">
            <DialogDescription>
              Monotes erases every note in your account, with its history, and your agent connections, keys and
              sign-in, within minutes. Every device is signed out. Signing in again starts a new, empty account.
            </DialogDescription>
            <label className="flex cursor-pointer items-start gap-3 type-body-sm text-text-1">
              <Checkbox checked={removeHere} onCheckedChange={(checked) => setRemoveHere(checked)} />
              <span>
                Also remove this account’s notes from this device.{" "}
                <span className="text-text-2">Otherwise they stay here as Local only notes.</span>
              </span>
            </label>
            <DialogConfirmField />
          </DialogBody>
          <DialogFooter>
            <DialogClose>Cancel</DialogClose>
            <DialogAction variant="destructive" onAction={handleDelete}>
              Delete my account
            </DialogAction>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
