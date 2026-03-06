import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Shield, LayoutDashboard, LogOut } from 'lucide-react';

const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <nav className="navbar">
      <div className="navbar-container">
        <Link to="/" className="brand-logo">
          <Shield className="logo-accent" size={24} />
          <span>PERN<span className="logo-accent">Auth</span></span>
        </Link>

        <div className="navbar-links">
          {!user ? (
            <>
              <Link to="/login" className="btn btn-ghost">
                Login
              </Link>
              <Link to="/register" className="btn btn-primary">
                Get Started
              </Link>
            </>
          ) : (
            <>
              <span className="navbar-greeting">
                Hello, <strong>{user.name}</strong>
              </span>
              <Link to="/dashboard" className="btn btn-ghost">
                <LayoutDashboard size={18} /> Dashboard
              </Link>
              <button onClick={logout} className="btn btn-ghost" id="nav-logout">
                <LogOut size={18} /> Logout
              </button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
