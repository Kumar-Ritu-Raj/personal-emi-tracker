import { useEffect, useState } from 'react'
import { Card, CardTitle } from '../common/Card'
import { Button } from '../common/Button'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function PwaInstallHelp() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null)
  const [isIos, setIsIos] = useState(false)
  const [standalone, setStandalone] = useState(false)

  useEffect(() => {
    setIsIos(/iphone|ipad|ipod/i.test(navigator.userAgent))
    setStandalone(
      window.matchMedia('(display-mode: standalone)').matches ||
        ('standalone' in navigator &&
          (navigator as { standalone?: boolean }).standalone === true),
    )

    const handler = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const install = async () => {
    if (!deferred) return
    await deferred.prompt()
    await deferred.userChoice
    setDeferred(null)
  }

  return (
    <Card>
      <CardTitle className="mb-3">Install app</CardTitle>
      {standalone ? (
        <p className="text-sm text-green-700 dark:text-green-400">
          Running in standalone mode.
        </p>
      ) : (
        <>
          {deferred && (
            <Button className="mb-4 w-full" onClick={() => void install()}>
              Install app
            </Button>
          )}
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-400">
            <section>
              <p className="font-medium text-slate-900 dark:text-slate-200">Android</p>
              <ol className="list-decimal pl-5">
                <li>Open in Chrome.</li>
                <li>Menu → Install app (or Add to Home screen).</li>
                <li>Confirm.</li>
              </ol>
            </section>
            {isIos && (
              <section>
                <p className="font-medium text-slate-900 dark:text-slate-200">iPhone</p>
                <ol className="list-decimal pl-5">
                  <li>Open in Safari.</li>
                  <li>Tap Share → Add to Home Screen.</li>
                  <li>Confirm.</li>
                </ol>
              </section>
            )}
            <section>
              <p className="font-medium text-slate-900 dark:text-slate-200">Desktop</p>
              <ol className="list-decimal pl-5">
                <li>Open in Chrome or Edge.</li>
                <li>Use Install in the address bar.</li>
              </ol>
            </section>
          </div>
        </>
      )}
    </Card>
  )
}