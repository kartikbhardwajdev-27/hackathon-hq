import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-prose flex-col items-start gap-4 p-6 pt-16">
      <h1 className="font-extrabold text-3xl">This page does not exist</h1>
      <p>The link may be old or mistyped.</p>
      <Link prefetch={false} href="/" className={buttonClass("primary")}>
        Go to your home screen
      </Link>
    </main>
  );
}
