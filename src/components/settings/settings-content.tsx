"use client";

import * as React from "react";
import { useState } from "react";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/sodium/ui/tabs";
import EditorSettings from "./editor-settings";
import AppearanceSettings from "./appearance-settings";
import GeneralSettings from "./general-settings";
import BackupSettings from "./backup-settings";
import AccountSettings from "./account-settings";

const SETTINGS_TAB_STORAGE_KEY = "monotes-settings-tab";

const SETTINGS_TABS = [
  { value: "general", label: "General" },
  { value: "appearance", label: "Theme" },
  { value: "editor", label: "Editor" },
  { value: "backup", label: "Backup" },
  { value: "account", label: "Account" },
] as const;

type TabType = (typeof SETTINGS_TABS)[number]["value"];

/* The tab last opened in this browser tab. Settings only render in the browser, once opened. */
function lastOpenedTab(): TabType {
  try {
    const stored = sessionStorage.getItem(SETTINGS_TAB_STORAGE_KEY);
    return SETTINGS_TABS.find((tab) => tab.value === stored)?.value ?? "general";
  } catch {
    return "general";
  }
}

interface SettingsContentProps {
  /** The overlay's scrolling body: DialogBody on desktop, SheetBody on a phone. */
  Body: React.ComponentType<React.ComponentProps<"div">>;
  /** The overlay's description, read out with its title. */
  description: React.ReactNode;
}

export function SettingsContent({ Body, description }: SettingsContentProps) {
  const [activeTab, setActiveTab] = useState<TabType>(lastOpenedTab);

  const handleTabChange = (value: string) => {
    setActiveTab(value as TabType);
    sessionStorage.setItem(SETTINGS_TAB_STORAGE_KEY, value);
  };

  return (
    <Tabs
      value={activeTab}
      onValueChange={handleTabChange}
      className="min-h-0 flex-1 gap-0"
    >
      <TabsList className="shrink-0">
        {SETTINGS_TABS.map(({ value, label }) => (
          <TabsTrigger key={value} value={value}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      <Body>
        {description}
        <TabsContent value="general">
          <GeneralSettings />
        </TabsContent>
        <TabsContent value="appearance">
          <AppearanceSettings />
        </TabsContent>
        <TabsContent value="editor">
          <EditorSettings />
        </TabsContent>
        <TabsContent value="backup">
          <BackupSettings />
        </TabsContent>
        <TabsContent value="account">
          <AccountSettings />
        </TabsContent>
      </Body>
    </Tabs>
  );
}
