import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogOut, LayoutDashboard, Gamepad2, Search, CreditCard, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import Logo from './Logo.jsx';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <Link to={user ? '/dashboard' : '/'} aria-label="Accueil ChronaxisQuiz">
          <Logo />
        </Link>
        <nav className="nav-links">
          <NavLink to="/" end className="nav-link nav-join">
            <Gamepad2 size={16} /> <span>Rejoindre</span>
          </NavLink>
          <NavLink to="/quizzes" className="nav-link">
            <Search size={16} /> <span>Explorer les quiz</span>
          </NavLink>
          {user ? (
            <>
              <NavLink to="/dashboard" className="nav-link">
                <LayoutDashboard size={16} /> <span>Mes quiz</span>
              </NavLink>
              <NavLink to="/billing" className="nav-link">
                <CreditCard size={16} /> <span>Forfait</span>
              </NavLink>
              {user.role === 'admin' && (
                <NavLink to="/admin/billing" className="nav-link">
                  <Shield size={16} /> <span>Administration</span>
                </NavLink>
              )}
              <span className="nav-user" title={user.email}>
                {user.name}
              </span>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  logout();
                  navigate('/');
                }}
              >
                <LogOut size={16} /> <span className="hide-sm">Déconnexion</span>
              </button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost btn-sm">
                Connexion
              </Link>
              <Link to="/register" className="btn btn-primary btn-sm">
                <span className="hide-sm">Espace&nbsp;</span>enseignant
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
