"use client";

import { useEffect } from "react";
import { toast } from "@/components/sodium/ui/toast";
import { readCurrentOwner } from "@/lib/current-owner";
import { LOCAL_OWNER } from "@/lib/local-db";

const BUILD = process.env.NEXT_PUBLIC_MONOTES_BUILD ?? "dev";

/* The static files this page loaded, so the worker can keep the ones it fetched before it took over. */
function loadedStaticFiles() {
  return performance
    .getEntriesByType("resource")
    .map((entry) => entry.name)
    .filter((name) => {
      const url = new URL(name);
      return url.origin === location.origin && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/fonts/"));
    });
}

function reload() {
  location.reload();
}

/*
 * Registers public/sw.js in production builds so Monotes opens offline, and tells this tab when a
 * new build takes over or when a tab that started offline gets its connection back.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const container = navigator.serviceWorker;

    if (process.env.NODE_ENV !== "production") {
      // A worker left by a production build on this address would serve stale code to the dev server.
      container.getRegistrations().then((registrations) => registrations.forEach((r) => r.unregister()));
      return;
    }

    // A tab's first worker takes over silently; any worker after that is a new build.
    let controlled = Boolean(container.controller);
    const startedOffline = !navigator.onLine;
    const sendLoadedFiles = () => container.controller?.postMessage({ type: "cache-static", urls: loadedStaticFiles() });

    const onControllerChange = () => {
      sendLoadedFiles();
      const updated = controlled;
      controlled = true;
      if (!updated) return;
      toast("Monotes was updated", {
        id: "app-update",
        description: "Reload to use the new version.",
        action: { label: "Reload", onClick: reload },
        timeout: 0,
      });
    };
    // An offline start can't confirm the session, so a signed-in account syncs again only after a reload.
    const onOnline = () => {
      if (!startedOffline || readCurrentOwner() === LOCAL_OWNER) return;
      toast("Back online", {
        id: "back-online",
        description: "Reload to sync your notes.",
        action: { label: "Reload", onClick: reload },
        timeout: 0,
      });
    };

    container.addEventListener("controllerchange", onControllerChange);
    window.addEventListener("online", onOnline);
    container
      .register(`/sw.js?v=${encodeURIComponent(BUILD)}`, { scope: "/" })
      .then(() => container.ready)
      .then(sendLoadedFiles)
      .catch(() => {
        // Without a worker the app still works online, as it did before.
      });
    return () => {
      container.removeEventListener("controllerchange", onControllerChange);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  return null;
}
