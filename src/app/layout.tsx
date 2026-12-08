import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = { title: "FutureSites CRM" };

const NAV = [
  { href: "/snelscan", label: "Snelscan" },
  { href: "/pijplijn", label: "Pijplijn" },
  { href: "/lead-scorer", label: "Lead-scorer" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nl">
      <body>
        <div className="flex min-h-screen">
          <aside className="w-56 shrink-0 border-r border-slate-200 bg-white">
            <div className="px-5 py-5 text-lg font-semibold tracking-tight">
              Future<span className="text-brand-600">Sites</span>
              <div className="text-xs font-normal text-slate-500">CRM</div>
            </div>
            <nav className="flex flex-col gap-1 px-3">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
                  {n.label}
                </Link>
              ))}
            </nav>
          </aside>
          <main className="min-w-0 flex-1 p-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
