import React from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Brand, GarageScene } from '../components/Brand';

const workspaces = [
  { number: '01', title: 'Drivers', copy: 'Book your next service, manage your vehicles and follow the work from check-in to pickup.', tag: 'Service booking · Vehicle history' },
  { number: '02', title: 'Technicians', copy: 'See your assigned jobs, manage your schedule and track every part from request to receipt.', tag: 'Work orders · Parts requests' },
  { number: '03', title: 'Workshop managers', copy: 'Keep the shop moving with appointment scheduling, team management, inventory and reports.', tag: 'Operations · Stock control' }
];

export default function DashboardSelector() {
  const { user, loading } = useAuth();
  if (loading) return <main className="route-loading" role="status">Opening your workspace…</main>;
  if (user) return <Navigate to={`/${user.role}`} replace />;

  return (
    <div className="landing">
      <header className="landing-bar">
        <Brand />
        <nav aria-label="Account" className="button-row">
          <Link className="btn btn-quiet" to="/login">Sign in</Link>
          <Link className="btn btn-primary" to="/register">Create account <span aria-hidden="true">↗</span></Link>
        </nav>
      </header>
      <main className="landing-main">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow"><span className="signal" /> THE CONNECTED WORKSHOP</p>
            <h1>Keep your<br />workshop <em>moving.</em></h1>
            <p>One place for drivers, technicians, and managers to schedule service, track repairs, and keep parts in stock.</p>
            <div className="button-row">
              <Link className="btn btn-primary" to="/login">Open your workspace <span aria-hidden="true">↗</span></Link>
              <a className="btn btn-quiet" href="#workspaces">Explore workspaces <span aria-hidden="true">↓</span></a>
            </div>
          </div>
          <GarageScene />
        </section>
        <section id="workspaces" className="workspace-section" aria-labelledby="workspaces-title">
          <div className="workspace-heading">
            <p className="eyebrow">BUILT FOR THE WHOLE SHOP</p>
            <h2 id="workspaces-title">Three workspaces. One service history.</h2>
          </div>
          <div className="workspace-grid">
            {workspaces.map(workspace => <article className="workspace-tile" key={workspace.number}>
              <span className="workspace-index">{workspace.number} /</span>
              <h3>{workspace.title}</h3>
              <p>{workspace.copy}</p>
              <span className="workspace-tag">{workspace.tag}</span>
            </article>)}
          </div>
        </section>
      </main>
      <footer className="landing-footer"><Brand /><span>Service operations, from booking to pickup.</span></footer>
    </div>
  );
}
