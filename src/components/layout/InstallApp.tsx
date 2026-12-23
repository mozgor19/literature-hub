"use client"

import { useSyncExternalStore } from "react"
import { INSTALL_CHANGED as CHANGED } from "@/lib/install-script"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"

interface InstallPromptEvent extends Event {
  prompt: () => Promise<{ outcome: "accepted" | "dismissed" }>
}
declare global {
  interface Window { __installPrompt?: InstallPromptEvent | null }
}

const standalone = () => window.matchMedia("(display-mode: standalone)")

function subscribe(onChange: () => void) {
  const mode = standalone()
  window.addEventListener(CHANGED, onChange)
  mode.addEventListener("change", onChange)
  return () => {
    window.removeEventListener(CHANGED, onChange)
    mode.removeEventListener("change", onChange)
  }
}

/** "installed": running as an app. "ready": one click is enough. "manual": the browser needs explaining. */
export function useInstallState(): "installed" | "ready" | "manual" {
  return useSyncExternalStore(
    subscribe,
    () => standalone().matches ? "installed" as const : window.__installPrompt ? "ready" as const : "manual" as const,
    () => "installed" as const
  )
}

/** Open the browser's own dialog. False when it has none to offer. */
export async function promptInstall(): Promise<boolean> {
  const event = window.__installPrompt
  if (!event) return false
  window.__installPrompt = null // can be used only once
  window.dispatchEvent(new Event(CHANGED))
  await event.prompt()
  return true
}

const GUIDES = [
  ["Bilgisayar: Chrome veya Edge", "Adres çubuğunun sağındaki yükleme simgesine tıklayın. Görünmüyorsa Chrome'da ⋮ → Yayınla, kaydet ve paylaş → Sayfayı uygulama olarak yükle; Edge'de ⋯ → Uygulamalar → Bu siteyi uygulama olarak yükle."],
  ["Android: Chrome", "⋮ menüsünden “Ana ekrana ekle”, ardından “Yükle”."],
  ["iPhone ve iPad: Safari", "Paylaş düğmesine basın, “Ana Ekrana Ekle”yi seçin."],
  ["Mac: Safari", "Dosya menüsünden “Dock'a Ekle”yi seçin."],
]

/** How to install by hand, for browsers that offer no dialog. */
export function InstallGuide({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Uygulamayı yükle</DialogTitle>
          <DialogDescription>
            Literature Hub kendi simgesi ve penceresiyle bir uygulama gibi açılır. Zaten yüklüyse uygulama listenizden açabilirsiniz.
          </DialogDescription>
        </DialogHeader>
        <dl className="space-y-3 text-sm">
          {GUIDES.map(([where, how]) => (
            <div key={where}>
              <dt className="font-medium">{where}</dt>
              <dd className="text-muted-foreground">{how}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
