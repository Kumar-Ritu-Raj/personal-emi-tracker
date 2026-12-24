import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { LoanProvider } from './context/LoanContext'
import { AppLayout } from './components/layout/AppLayout'

const DashboardPage = lazy(() =>
  import('./components/dashboard/DashboardPage').then((m) => ({
    default: m.DashboardPage,
  })),
)
const PaymentsPage = lazy(() =>
  import('./components/payments/PaymentsPage').then((m) => ({
    default: m.PaymentsPage,
  })),
)
const SchedulePage = lazy(() =>
  import('./components/schedule/SchedulePage').then((m) => ({
    default: m.SchedulePage,
  })),
)
const SettingsPage = lazy(() =>
  import('./components/settings/SettingsPage').then((m) => ({
    default: m.SettingsPage,
  })),
)
const LoanListPage = lazy(() =>
  import('./components/loans/LoanListPage').then((m) => ({
    default: m.LoanListPage,
  })),
)
const LoanDetailsPage = lazy(() =>
  import('./components/loans/LoanDetailsPage').then((m) => ({
    default: m.LoanDetailsPage,
  })),
)
const EmiCalendarPage = lazy(() =>
  import('./components/calendar/EmiCalendarPage').then((m) => ({
    default: m.EmiCalendarPage,
  })),
)

export default function App() {
  return (
    <LoanProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route
              index
              element={
                <Suspense fallback={<PageFallback />}>
                  <DashboardPage />
                </Suspense>
              }
            />
            <Route
              path="payments"
              element={
                <Suspense fallback={<PageFallback />}>
                  <PaymentsPage />
                </Suspense>
              }
            />
            <Route
              path="loans"
              element={
                <Suspense fallback={<PageFallback />}>
                  <LoanListPage />
                </Suspense>
              }
            />
            <Route
              path="loans/:loanId"
              element={
                <Suspense fallback={<PageFallback />}>
                  <LoanDetailsPage />
                </Suspense>
              }
            />
            <Route
              path="calendar"
              element={
                <Suspense fallback={<PageFallback />}>
                  <EmiCalendarPage />
                </Suspense>
              }
            />
            <Route
              path="schedule"
              element={
                <Suspense fallback={<PageFallback />}>
                  <SchedulePage />
                </Suspense>
              }
            />
            <Route
              path="settings"
              element={
                <Suspense fallback={<PageFallback />}>
                  <SettingsPage />
                </Suspense>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </LoanProvider>
  )
}

function PageFallback() {
  return <p className="text-center text-slate-500">Loading…</p>
}