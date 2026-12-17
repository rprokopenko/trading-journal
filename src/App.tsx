import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './state'
import { JournalProvider } from './state'
import Landing from './pages/Landing'
import Shell from './components/Shell'
import { lazy, Suspense } from 'react'

const Overview = lazy(() => import('./pages/Overview'))
const JournalPage = lazy(() => import('./pages/Journal'))
const CalendarPage = lazy(() => import('./pages/Calendar'))

export default function App() {
  const { mode } = useAuth()
  if (mode === 'loading') return <div className="h-screen" />
  const signedIn = mode === 'cloud' || mode === 'demo'

  return (
    <Routes>
      <Route path="/" element={signedIn ? <Navigate to="/app" replace /> : <Landing />} />
      <Route
        path="/app"
        element={
          signedIn ? (
            <JournalProvider>
              <Shell />
            </JournalProvider>
          ) : (
            <Navigate to="/" replace />
          )
        }
      >
        <Route index element={<Suspense><Overview /></Suspense>} />
        <Route path="journal" element={<Suspense><JournalPage /></Suspense>} />
        <Route path="calendar" element={<Suspense><CalendarPage /></Suspense>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
