import { NavLink } from 'react-router-dom'
import {
  CalendarDays,
  ChartNoAxesCombined,
  LayoutDashboard,
  List,
  Settings,
} from 'lucide-react'
import { cn } from '../../utils/cn'

const items = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/loans', label: 'Loans', icon: List },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/schedule', label: 'Reports', icon: ChartNoAxesCombined },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export function BottomNav() {
  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
      <div className="mx-auto flex max-w-lg justify-around">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cn(
                'flex min-h-14 min-w-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs',
                isActive
                  ? 'text-primary font-medium'
                  : 'text-slate-500 dark:text-slate-400',
              )
            }
          >
            <Icon className="h-5 w-5" />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}