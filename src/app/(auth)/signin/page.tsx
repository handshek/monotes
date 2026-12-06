import { safeReturnPath } from "@/lib/signin-redirect";
import { SigninForm } from "./signin-form";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string | string[] }>;
}) {
  const redirectTo = safeReturnPath((await searchParams).redirectTo) ?? undefined;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-page p-4 text-text-1 md:p-10">
      <div className="w-full max-w-sm">
        <SigninForm redirectTo={redirectTo} />
      </div>
    </main>
  );
}
