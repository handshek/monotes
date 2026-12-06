"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { signInHref } from "@/lib/signin-redirect";

/** Opens the sign-in page, which sends the person back here afterwards. */
export function useGoToSignIn() {
  const router = useRouter();
  return useCallback(() => {
    router.push(signInHref(window.location.pathname + window.location.search));
  }, [router]);
}
