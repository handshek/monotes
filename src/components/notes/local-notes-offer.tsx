"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Dialog,
  DialogAction,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/sodium/ui/dialog";
import { Button } from "@/components/sodium/ui/button";
import { toast } from "@/components/sodium/ui/toast";
import { Icon, Document } from "@/components/sodium/icon";
import { useClaimedAccount } from "@/contexts/upload-queue-context";
import { bringLocalNotes, countLocalUserNotes } from "@/lib/local-notes";
import { useStoredString, writeStoredString } from "@/hooks/use-stored-string";

const OFFERED_PREFIX = "monotes-local-notes-offered:";

const countLabel = (count: number) => (count === 1 ? "1 note" : `${count} notes`);

function markOffered(account: string) {
  try {
    writeStoredString(OFFERED_PREFIX + account, "1");
  } catch {
    // Without storage the offer comes back after a reload.
  }
}

const OfferContext = createContext<{ count: number; show: () => void }>({ count: 0, show: () => {} });

/*
 * After signing in, notes written without an account would otherwise seem to
 * vanish. Offered once, right after sign-in, then kept reachable from the
 * sidebar until they're brought in. The dialog lives outside the sidebar, so
 * it opens on a phone too, where the sidebar is a closed drawer.
 */
export function LocalNotesOfferProvider({ children }: { children: React.ReactNode }) {
  const account = useClaimedAccount();
  const count = useLiveQuery(async () => (account ? countLocalUserNotes() : 0), [account]) ?? 0;
  const offered = useStoredString(account ? OFFERED_PREFIX + account : null);
  const [open, setOpen] = useState(false);
  const [offeredTo, setOfferedTo] = useState<string | null>(null);

  // The dialog's words keep the last count while it closes after bringing them in.
  const [shown, setShown] = useState(count);
  if (count > 0 && count !== shown) setShown(count);

  // Offered once per account, the first time it has notes from this device to bring in.
  if (account && count > 0 && offered === null && offeredTo !== account) {
    setOfferedTo(account);
    setOpen(true);
  }
  useEffect(() => {
    if (offeredTo) markOffered(offeredTo);
  }, [offeredTo]);

  const bringIn = async () => {
    if (!account) return;
    const brought = await bringLocalNotes(account);
    toast.success(`${countLabel(brought)} brought into your account`);
  };

  return (
    <OfferContext.Provider value={{ count: account ? count : 0, show: () => setOpen(true) }}>
      {children}
      <Dialog open={open && !!account && count > 0} onOpenChange={setOpen}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Bring in notes from this device?</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <DialogDescription>
              {countLabel(shown)} written on this device without signing in {shown === 1 ? "isn’t" : "aren’t"} part of
              this account. Bringing {shown === 1 ? "it" : "them"} in shows {shown === 1 ? "it" : "them"} here. Nothing
              is uploaded: {shown === 1 ? "it stays" : "they stay"} Local only until you sync.
            </DialogDescription>
          </DialogBody>
          <DialogFooter>
            <DialogClose>Not now</DialogClose>
            <DialogAction onAction={bringIn} pendingLabel="Bringing in">
              Bring in
            </DialogAction>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </OfferContext.Provider>
  );
}

/* The sidebar's way back to the offer, while device notes wait to be brought in. */
export default function LocalNotesOffer() {
  const { count, show } = useContext(OfferContext);
  if (count === 0) return null;
  return (
    <Button variant="ghost" className="mb-2 w-full justify-start" onClick={show}>
      <Icon icon={Document} />
      <span className="min-w-0 truncate">{countLabel(count)} on this device</span>
    </Button>
  );
}
