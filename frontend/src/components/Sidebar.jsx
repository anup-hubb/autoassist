import React from 'react';

const items = {
  admin: [['appointments', 'Appointments'], ['inventory', 'Inventory'], ['mechanics', 'Mechanics'], ['pending', 'Pending Mechanics'], ['parts', 'Parts Requests'], ['reports', 'Reports']],
  customer: [['appointments', 'My Appointments'], ['book', 'Book Service'], ['history', 'Service History'], ['vehicles', 'My Vehicles']],
  mechanic: [['tasks', 'My Tasks'], ['schedule', 'Schedule'], ['parts', 'Parts Requests'], ['completed', 'Completed Jobs']]
};
const titles = { admin: 'Workshop management', customer: 'Driver workspace', mechanic: 'Technician workspace' };

export default function Sidebar({ userType, activeMenu, onMenuSelect }) {
  return <aside className="sidebar">
    <div className="sidebar-heading">
      <p className="eyebrow">WORKSPACE</p>
      <h2>{titles[userType]}</h2>
    </div>
    <nav className="sidebar-menu" aria-label={`${titles[userType]} navigation`}>
      {[['dashboard', 'Overview'], ...items[userType]].map(([id, label], index) =>
        <button className="menu-item" key={id} aria-current={activeMenu === id ? 'page' : undefined}
          onClick={() => onMenuSelect(id)}>
          <span className="menu-index" aria-hidden="true">0{index + 1}</span>{label}
        </button>
      )}
    </nav>
  </aside>;
}
