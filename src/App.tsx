import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { useAuth } from './auth/authContext'
import { AppProvider } from './app/AppProvider'
import { Layout } from './components/Layout'
import { AboutPage } from './pages/AboutPage'
import { ChallengesPage } from './pages/ChallengesPage'
import { FavoritesPage } from './pages/FavoritesPage'
import { FeedbackPage } from './pages/FeedbackPage'
import { GoalsPage } from './pages/GoalsPage'
import { HelpPage } from './pages/HelpPage'
import { LoginPage } from './pages/LoginPage'
import { OwnerPage } from './pages/OwnerPage'
import { PrivacyPage } from './pages/PrivacyPage'
import { ProfilePage } from './pages/ProfilePage'
import { RecapPage } from './pages/RecapPage'
import { TodayPage } from './pages/TodayPage'
import { WallPage } from './pages/WallPage'

/** Shows sign-in (Supabase mode) until a session exists. Local mode always passes. */
function SignedInGate() {
  const { status } = useAuth()
  const { pathname } = useLocation()
  if (status === 'loading') {
    return <p className="p-6 text-center text-slate-600">Loading...</p>
  }
  if (status === 'signed_out') {
    if (pathname === '/help') {
      return (
        <div className="min-h-dvh bg-gradient-to-b from-amber-50 via-rose-50 to-indigo-100 px-4 py-10 text-slate-800">
          <main className="mx-auto max-w-2xl">
            <HelpPage />
          </main>
        </div>
      )
    }
    return <LoginPage />
  }
  return <Outlet />
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/about" element={<AboutPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route element={<SignedInGate />}>
            <Route
              element={
                <AppProvider>
                  <Layout />
                </AppProvider>
              }
            >
              <Route index element={<TodayPage />} />
              <Route path="goals" element={<GoalsPage />} />
              <Route path="challenges" element={<ChallengesPage />} />
              <Route path="recap" element={<RecapPage />} />
              <Route path="wall" element={<WallPage />} />
              <Route path="favorites" element={<FavoritesPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="help" element={<HelpPage />} />
              <Route path="feedback" element={<FeedbackPage />} />
              <Route path="owner" element={<OwnerPage />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
