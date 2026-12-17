import Link from "next/link";
import { LogoMark } from "@/components/ui/Logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-theme flex min-h-dvh flex-col bg-black text-paper">
      <header className="mx-auto flex h-16 w-full max-w-7xl items-center px-5 sm:px-8">
        <Link href="/" className="flex items-center gap-2.5 rounded-md" aria-label="Routy home">
          <LogoMark />
          <span className="font-heading text-[19px] font-bold tracking-[-0.04em] text-paper">routy</span>
        </Link>
      </header>
      <main id="main" className="flex flex-1 items-start justify-center px-5 pb-16 pt-10 sm:pt-20">
        {children}
      </main>
    </div>
  );
}
