import { convexAuth } from "@convex-dev/auth/server";
import { authProviders } from "./lib/authProviders";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: authProviders(process.env),
});
