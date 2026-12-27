import { Outlet, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import Home from './pages/Home.jsx';
import AuthForm from './pages/AuthForm.jsx';
import Dashboard from './pages/Dashboard.jsx';
import QuizEditor from './pages/QuizEditor.jsx';
import HostGame from './pages/HostGame.jsx';
import PlayGame from './pages/PlayGame.jsx';
import Results from './pages/Results.jsx';
import NotFound from './pages/NotFound.jsx';
import PublicQuizzes from './pages/PublicQuizzes.jsx';
import TakeQuiz from './pages/TakeQuiz.jsx';
import TakeExam from './pages/TakeExam.jsx';
import Billing from './pages/Billing.jsx';
import AdminBilling from './pages/AdminBilling.jsx';

function AppLayout() {
  return (
    <>
      <Navbar />
      <main>
        <Outlet />
      </main>
    </>
  );
}

export default function App() {
  return (
    <Routes>
      {/* Écrans de jeu plein écran, sans barre de navigation */}
      <Route path="/play" element={<PlayGame />} />
      <Route path="/quiz/:id/take" element={<TakeQuiz />} />
      <Route path="/exam/:id" element={<TakeExam />} />
      <Route
        path="/host/:sessionId"
        element={
          <ProtectedRoute>
            <HostGame />
          </ProtectedRoute>
        }
      />

      <Route element={<AppLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/quizzes" element={<PublicQuizzes />} />
        <Route path="/login" element={<AuthForm mode="login" />} />
        <Route path="/register" element={<AuthForm mode="register" />} />
        <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/billing" element={<ProtectedRoute><Billing /></ProtectedRoute>} />
        <Route path="/admin/billing" element={<ProtectedRoute requiredRole="admin"><AdminBilling /></ProtectedRoute>} />
        <Route path="/quiz/new" element={<ProtectedRoute><QuizEditor /></ProtectedRoute>} />
        <Route path="/quiz/:id/edit" element={<ProtectedRoute><QuizEditor /></ProtectedRoute>} />
        <Route path="/results/:id" element={<ProtectedRoute><Results /></ProtectedRoute>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
