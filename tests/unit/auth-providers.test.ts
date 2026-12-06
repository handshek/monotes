import Google from "@auth/core/providers/google";
import { Password } from "@convex-dev/auth/providers/Password";
import { describe, expect, test } from "vitest";
import { authProviders } from "../../convex/lib/authProviders";

describe("sign-in methods", () => {
  test("production offers Google only", () => {
    expect(authProviders({})).toEqual([Google]);
  });

  test("only the exact flag turns on password sign-in", () => {
    expect(authProviders({ MONOTES_PREVIEW_SIGNIN: "1" })).toEqual([Google]);
    expect(authProviders({ MONOTES_PREVIEW_SIGNIN: "TRUE" })).toEqual([Google]);
  });

  test("a preview deployment also offers password sign-in", () => {
    expect(authProviders({ MONOTES_PREVIEW_SIGNIN: "true" })).toEqual([Google, Password]);
  });
});
