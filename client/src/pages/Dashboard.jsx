import { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { User, Shield, Zap, Clock, CheckCircle, AlertTriangle, Cpu } from 'lucide-react';
import { motion } from 'framer-motion';

const Dashboard = () => {
  const { user, getProfile } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const data = await getProfile();
        setProfile(data.user);
      } catch (err) {
        console.error('Failed to fetch profile:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, [getProfile]);

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p>Syncing your profile...</p>
      </div>
    );
  }

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1
      }
    }
  };

  const item = {
    hidden: { y: 20, opacity: 0 },
    show: { y: 0, opacity: 1 }
  };

  return (
    <div className="dashboard-main">
      <div className="bg-mesh" />
      
      <motion.div 
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="welcome-section"
      >
        <h1 className="welcome-title">
          Welcome, <span className="logo-accent">{profile?.name || user?.name}</span>
        </h1>
        <p style={{ color: 'var(--text-dim)', fontSize: '1.2rem' }}>Your Secure Authentication Dashboard</p>
      </motion.div>

      <motion.div 
        variants={container}
        initial="hidden"
        animate="show"
        className="premium-grid"
      >
        {/* Profile Card */}
        <motion.div variants={item} className="pro-card">
          <div className="card-icon"><User className="logo-accent" size={32} /></div>
          <h3>Profile Info</h3>
          <div className="profile-details">
            <div className="detail-row">
              <span className="detail-label">Full Name</span>
              <span className="detail-value">{profile?.name || user?.name}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Email Address</span>
              <span className="detail-value">{profile?.email || user?.email}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Status</span>
              <span className={`badge ${profile?.is_verified ? 'badge-success' : 'badge-warning'}`} style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {profile?.is_verified ? <CheckCircle size={14} /> : <AlertTriangle size={14} />}
                {profile?.is_verified ? 'Verified' : 'Pending'}
              </span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Member Since</span>
              <span className="detail-value">
                {profile?.created_at ? new Date(profile.created_at).toLocaleDateString('en-US', {
                  year: 'numeric', month: 'long', day: 'numeric'
                }) : 'N/A'}
              </span>
            </div>
          </div>
        </motion.div>

        {/* Security Card */}
        <motion.div variants={item} className="pro-card">
          <div className="card-icon"><Shield className="logo-accent" size={32} /></div>
          <h3>Security Status</h3>
          <div className="security-items">
            {[
              "JWT Authentication Active",
              "Bcrypt Password Hashing",
              "Validated Email Token",
              "IP Rate Limiting Active"
            ].map((text, i) => (
              <div key={i} className="security-item" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-light)', borderRadius: '8px', padding: '10px 15px', color: 'var(--text-dim)', fontSize: '0.9rem' }}>
                <CheckCircle size={16} style={{ color: '#4ade80', marginRight: '10px' }} />
                <span>{text}</span>
              </div>
            ))}
          </div>
        </motion.div>

        {/* Tech Stack Card */}
        <motion.div variants={item} className="pro-card">
          <div className="card-icon"><Cpu className="logo-accent" size={32} /></div>
          <h3>System Core</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '10px' }}>
            {['PostgreSQL', 'Express', 'React', 'Node.js', 'Framer Motion', 'Lucide'].map((tech) => (
              <span key={tech} className="btn btn-ghost" style={{ padding: '8px 16px', fontSize: '0.8rem', cursor: 'default' }}>
                {tech}
              </span>
            ))}
          </div>
        </motion.div>

        {/* Session Card */}
        <motion.div variants={item} className="pro-card">
          <div className="card-icon"><Clock className="logo-accent" size={32} /></div>
          <h3>Active Session</h3>
          <div className="profile-details">
            <div className="detail-row">
              <span className="detail-label">Auth Method</span>
              <span className="detail-value">JWT Bearer</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Expiration</span>
              <span className="detail-value">15 Minutes</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">Status</span>
              <span className="badge badge-success" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Zap size={14} /> Active
              </span>
            </div>
          </div>
        </motion.div>
      </motion.div>
    </div>
  );
};

export default Dashboard;
