"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { signOut } from "next-auth/react"
import { useSession } from "next-auth/react"
import { BookOpen, BookText, FolderTree, LogOut, FolderOpen, ChevronDown, User, ShieldAlert, ListChecks, Sparkles, History, ScrollText, Download, UsersRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { InstallGuide, promptInstall, useInstallState } from "@/components/layout/InstallApp"
import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { NotificationBell } from "@/components/layout/NotificationBell"

const navLinks = [
  { href: "/articles", label: "Makaleler", icon: BookText },
  { href: "/patents", label: "Patentler", icon: ScrollText },
  { href: "/fields", label: "Alanlar", icon: FolderTree },
  { href: "/projects", label: "Projeler", icon: FolderOpen },
  { href: "/spaces", label: "Gruplar", icon: UsersRound },
  // On smaller screens it is in the user menu.
  { href: "/activity", label: "Aktivite", icon: History, wideOnly: true },
]

export function Navbar() {
  const pathname = usePathname()
  const { data: session } = useSession()
  const installState = useInstallState()
  const [installGuide, setInstallGuide] = useState(false)
  const install = async () => {
    if (!await promptInstall()) setInstallGuide(true)
  }

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto flex h-14 max-w-7xl items-center gap-2 px-4">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 font-semibold shrink-0">
          <BookOpen className="h-5 w-5 text-primary" />
          <span className="hidden sm:inline">Literature Hub</span>
        </Link>

        {/* Nav links */}
        <nav className="flex items-center gap-0.5 ml-2">
          {navLinks.map(({ href, label, icon: Icon, wideOnly }) => (
            <Link
              key={href}
              href={href}
              aria-label={label}
              className={cn(
                wideOnly ? "hidden lg:flex" : "flex",
                "items-center gap-1.5 rounded-md px-2 sm:px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
                pathname === href || (["/patents", "/spaces"].includes(href) && pathname.startsWith(`${href}/`))
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="hidden md:inline">{label}</span>
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          {/* Add article button */}
          <Button asChild size="sm">
            <Link href="/articles/new">
              <span className="sm:hidden">+</span>
              <span className="hidden sm:inline">+ Makale Ekle</span>
            </Link>
          </Button>

          {/* One-click installation, while the browser offers it */}
          {installState === "ready" && (
            <Tooltip content="Uygulamayı yükle" side="bottom">
              <Button variant="ghost" size="icon" className="hidden md:inline-flex" aria-label="Uygulamayı yükle" onClick={install}>
                <Download className="h-4 w-4" />
              </Button>
            </Tooltip>
          )}

          {/* Notification bell */}
          {session?.user && <NotificationBell />}

          {/* User menu */}
          {session?.user && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2">
                  {session.user.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={session.user.image}
                      alt={session.user.name ?? ""}
                      className="h-6 w-6 rounded-full"
                    />
                  ) : (
                    <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center text-xs font-medium">
                      {session.user.name?.[0]?.toUpperCase() ?? "?"}
                    </div>
                  )}
                  <span className="hidden sm:inline text-sm">{session.user.name}</span>
                  <ChevronDown className="hidden h-3 w-3 opacity-50 sm:block" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="text-xs text-muted-foreground font-normal">
                  {session.user.email}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {session.user.isAdmin && (
                  <>
                    <DropdownMenuItem asChild>
                      <Link href="/admin/duplicates" className="cursor-pointer">
                        <ShieldAlert className="h-4 w-4 mr-2" />
                        Olası Tekrarlar
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem asChild>
                      <Link href="/admin/setup" className="cursor-pointer">
                        <ListChecks className="h-4 w-4 mr-2" />
                        Kurulum durumu
                      </Link>
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuItem asChild>
                  <Link href="/profile" className="cursor-pointer">
                    <User className="h-4 w-4 mr-2" />
                    Profilim
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="lg:hidden">
                  <Link href="/activity" className="cursor-pointer">
                    <History className="h-4 w-4 mr-2" />
                    Aktivite
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/profile/ai-history" className="cursor-pointer">
                    <Sparkles className="h-4 w-4 mr-2" />
                    Yapay zekâ geçmişi
                  </Link>
                </DropdownMenuItem>
                {installState !== "installed" && (
                  <DropdownMenuItem onSelect={install} className="cursor-pointer">
                    <Download className="h-4 w-4 mr-2" />
                    Uygulamayı yükle
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  onClick={() => signOut({ callbackUrl: "/signin" })}
                  className="text-destructive focus:text-destructive cursor-pointer"
                >
                  <LogOut className="h-4 w-4 mr-2" />
                  Çıkış Yap
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      {installGuide && <InstallGuide onClose={() => setInstallGuide(false)} />}
    </header>
  )
}
