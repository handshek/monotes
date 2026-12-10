"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/sodium/ui/button";
import { Icon, Settings } from "@/components/sodium/icon";
import { useIdle } from "@/hooks/use-idle";

// The settings load once the page is idle, or at once when opened, so a note is editable before their code arrives.
const SettingsDialog = dynamic(() => import("./settings-dialog"), { ssr: false });

/* size: icon-sm where it shares a row with small controls, as in the sidebar's foot. */
export default function SettingsTrigger({ size = "icon" }: { size?: "icon" | "icon-sm" }) {
  const [open, setOpen] = useState(false);
  const idle = useIdle();

  return (
    <>
      <Button
        variant="ghost"
        size={size}
        aria-label="Settings"
        onClick={() => setOpen(true)}
      >
        <Icon icon={Settings} />
      </Button>

      {(idle || open) && <SettingsDialog open={open} onOpenChange={setOpen} />}
    </>
  );
}
