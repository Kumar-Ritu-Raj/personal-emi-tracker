import { Outlet } from 'react-router-dom'
import { BottomNav } from '../common/BottomNav'

export function AppLayout() {
  return (
    <div className="mx-auto min-h-dvh max-w-5xl px-4 pb-24 pt-4">
      <header className="mb-4 flex items-center justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-primary">
            Loan Tracker
          </p>
          <h1 className="text-lg font-semibold">Loan tracker</h1>
        </div>
      </header>
      <Outlet />
      <BottomNav />
    </div>
  )
}
