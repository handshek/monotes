"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Button } from "@/components/sodium/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldTitle,
} from "@/components/sodium/ui/field";
import { Tag } from "@/components/sodium/ui/tag";
import { toast } from "@/components/sodium/ui/toast";
import { useCurrentOwner } from "@/lib/current-owner";
import {
  downloadFile,
  exportArchiveName,
  ownerExportFiles,
  zipFiles,
} from "@/lib/note-export";
import {
  readStoragePersistence,
  type StoragePersistence,
} from "@/lib/storage-persistence";

const PERSISTENCE: Record<
  StoragePersistence,
  { variant: "ok" | "outline"; label: string; description: string }
> = {
  persistent: {
    variant: "ok",
    label: "Persistent",
    description: "Your browser won’t clear notes on this device to free up space.",
  },
  "best-effort": {
    variant: "outline",
    label: "Best effort",
    description: "Your browser may clear notes on this device if it runs low on space.",
  },
  unavailable: {
    variant: "outline",
    label: "Unknown",
    description: "This browser doesn’t say whether it may clear notes on this device.",
  },
};

function SectionHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col gap-0.5 pb-1">
      <h3 className="type-heading-sm text-text-1">{title}</h3>
      <p className="type-body-sm text-text-2">{description}</p>
    </div>
  );
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

function exportSummary(notes: number, kept: number) {
  if (notes === 0 && kept === 0) return "No notes with text yet.";
  const summary = `${plural(notes, "note")} as Markdown files in one .zip, named after their first lines.`;
  if (kept === 0) return summary;
  return `${summary} ${plural(kept, "piece")} of Kept text ${kept === 1 ? "goes" : "go"} in their own folder.`;
}

export default function BackupSettings() {
  const owner = useCurrentOwner();
  const files = useLiveQuery(
    async () => (owner ? ownerExportFiles(owner) : []),
    [owner],
  );
  const [isExporting, setIsExporting] = useState(false);
  const [persistence, setPersistence] = useState<StoragePersistence | null>(null);

  useEffect(() => {
    void readStoragePersistence().then(setPersistence);
  }, []);

  const notes = files?.filter((file) => file.kind === "note").length ?? 0;
  const kept = (files?.length ?? 0) - notes;

  const handleExport = async () => {
    if (!owner) return;
    setIsExporting(true);
    try {
      const exported = await ownerExportFiles(owner);
      downloadFile(exportArchiveName(), zipFiles(exported), "application/zip");
    } catch (error) {
      console.error("Failed to export notes:", error);
      toast.fail("Couldn’t export your notes. Try again.");
    } finally {
      setIsExporting(false);
    }
  };

  const persistenceState = persistence && PERSISTENCE[persistence];

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col">
        <SectionHeading
          title="Export"
          description="Download every note on this device, with any text Monotes kept for it. Export works offline."
        />
        <FieldGroup className="gap-0">
          <Field orientation="responsive" className="rule-row py-3">
            <FieldContent>
              <FieldTitle>All notes</FieldTitle>
              <FieldDescription>
                {files === undefined ? "Counting notes…" : exportSummary(notes, kept)}
              </FieldDescription>
            </FieldContent>
            <Button
              onClick={handleExport}
              pending={isExporting}
              disabled={!files?.length}
            >
              Export notes
            </Button>
          </Field>
        </FieldGroup>
      </section>

      <section className="flex flex-col">
        <SectionHeading
          title="Storage"
          description="Your notes live in this browser, on this device."
        />
        <Field orientation="horizontal" className="rule-row py-3">
          <FieldContent>
            <FieldTitle>Persistent storage</FieldTitle>
            <FieldDescription>
              {persistenceState ? persistenceState.description : "Checking with your browser…"}
            </FieldDescription>
          </FieldContent>
          {persistenceState && (
            <Tag variant={persistenceState.variant}>{persistenceState.label}</Tag>
          )}
        </Field>
        <p className="rule-row py-3 type-body-sm text-text-2">
          Clearing this site’s data in your browser deletes every Local only
          note on this device. Synced notes keep their copy in your account.
          Export is your backup.
        </p>
      </section>
    </div>
  );
}
