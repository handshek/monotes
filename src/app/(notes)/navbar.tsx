"use client";

import { Button } from "@/components/sodium/ui/button";
import { ButtonGroup, ButtonGroupSeparator } from "@/components/sodium/ui/button-group";
import { Icon, Add, SidebarToggle } from "@/components/sodium/icon";
import { toast } from "@/components/sodium/ui/toast";
import ThemeToggeler from "@/components/theme-toggeler";
import { useRouter } from "next/navigation";
import { createNewNote } from "@/lib/local-notes";
import { generateSlug } from "@/lib/ids";
import { useSidebar } from "@/components/sidebar";
import SettingsTrigger from "@/components/settings/settings-trigger";
import { useDistractionFree } from "@/contexts/distraction-free-context";
import { useEffect } from "react";
import { cn } from "@/lib/sodium/utils";

export default function Navbar() {
  const router = useRouter();
  const { toggleSidebar, isMobile, open } = useSidebar();
  const { isDistracted, resetDistraction } = useDistractionFree();

  const onCreateNew = async () => {
    try {
      const slug = generateSlug();
      const note = await createNewNote(slug);
      router.push(`/${note.id}`);
    } catch {
      toast.fail("Could not create note. Please try again.");
    }
  };

  // The navbar fades while someone types. It comes back on anything that isn't typing: the pointer moving, a touch,
  // or Tab and Escape, the keys that leave the text. Capture sees Escape even when Vim keeps it.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Tab" || event.key === "Escape") resetDistraction();
    };
    const options = { capture: true, passive: true };
    document.addEventListener("mousemove", resetDistraction, options);
    document.addEventListener("touchstart", resetDistraction, options);
    document.addEventListener("keydown", onKeyDown, options);
    return () => {
      document.removeEventListener("mousemove", resetDistraction, options);
      document.removeEventListener("touchstart", resetDistraction, options);
      document.removeEventListener("keydown", onKeyDown, options);
    };
  }, [resetDistraction]);

  return (
    <nav
      onFocus={resetDistraction}
      className={cn(
        // Opaque, so a long note scrolls under the bar instead of showing through its buttons. Beside the open
        // desktop sidebar it starts where the sidebar ends.
        "fixed end-0 top-0 z-(--z-raised) flex items-center justify-between bg-page p-2",
        "transition-[opacity,inset-inline-start] duration-(--dur-overlay) ease-out",
        !isMobile && open ? "start-64" : "start-0",
        isDistracted ? "opacity-15" : "opacity-100",
      )}
    >
      {/* The open desktop sidebar carries its own toggle. */}
      {(isMobile || !open) && (
        <Button
          variant="ghost"
          size="icon"
          onClick={toggleSidebar}
          aria-label="Toggle sidebar"
        >
          <Icon icon={SidebarToggle} />
        </Button>
      )}

      <ButtonGroup aria-label="Note actions" className="ms-auto">
        <Button
          variant="ghost"
          size="icon"
          aria-label="New note"
          onClick={onCreateNew}
        >
          <Icon icon={Add} />
        </Button>
        <ButtonGroupSeparator />
        <SettingsTrigger />
        <ButtonGroupSeparator />
        <ThemeToggeler />
      </ButtonGroup>
    </nav>
  );
}
