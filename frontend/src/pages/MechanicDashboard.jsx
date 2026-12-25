import React, { useState, useEffect } from 'react';
import Navbar from '../components/Navbar.jsx';
import Sidebar from '../components/Sidebar.jsx';
import { statusLabel } from '../components/AppointmentCard.jsx';
import Toast from '../components/Toast.jsx';
import Modal from '../components/Modal.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { appointmentsAPI, mechanicsAPI, partsAPI } from '../services/api';

const MechanicDashboard = () => {
  const [activeMenu, setActiveMenu] = useState('dashboard');
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [appointmentFilter, setAppointmentFilter] = useState('all');
  const [rescheduleAppointment, setRescheduleAppointment] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [showPartsModal, setShowPartsModal] = useState(false);
  const [partsForm, setPartsForm] = useState({ appointment_id: null, items: '', quantity: 1, cost: 0, notes: '', status: 'pending' });
  const [partsRequests, setPartsRequests] = useState([]);
  const [showCostModal, setShowCostModal] = useState(false);
  const [actualCostForm, setActualCostForm] = useState({ appointment_id: null, actual_cost: 0, labor_hours: 0, notes: '' });
  const [showCancelPartModal, setShowCancelPartModal] = useState(false);
  const [cancelPartForm, setCancelPartForm] = useState({ part_id: null, reason: '', notify_customer: true });
  const [showCancelJobModal, setShowCancelJobModal] = useState(false);
  const [cancelJobForm, setCancelJobForm] = useState({ appointment_id: null, reason: '', notify_customer: true });
  const [showChangeMechanicModal, setShowChangeMechanicModal] = useState(false);
  const [changeMechanicForm, setChangeMechanicForm] = useState({ appointment_id: null, new_mechanic: '', reason: '', notify_customer: true });
  const [mechanics, setMechanics] = useState([]);
  const { user: currentUser } = useAuth();

  useEffect(() => {
    loadAllData();
    const interval = setInterval(() => { if (!document.hidden) loadAllData(); }, 30000);
    return () => clearInterval(interval);
  }, []);

  const loadAllData = async () => {
    try {
      const [jobs, team, parts] = await Promise.all([
        appointmentsAPI.getAll(), mechanicsAPI.getAll(), partsAPI.getAll()
      ]);
      setAppointments(jobs.data);
      setMechanics(team.data);
      setPartsRequests(parts.data);
    } catch (err) {
      setError(err.message || 'Failed to load tasks. Please try again.');
      console.error('Data loading error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusUpdate = async (appointmentId, newStatus) => {
    try {
      await appointmentsAPI.update(appointmentId, { status: newStatus });
      setSuccess('Task status updated successfully');
      setError('');
      await loadAllData();
    } catch (err) {
      setError(err.message || 'Failed to update task');
      setSuccess('');
    }
  };

  const handleOpenReschedule = (appointment) => {
    setRescheduleAppointment(appointment);
    const dt = new Date(appointment.dateTime || appointment.appointment_date);
    const iso = new Date(dt.getTime() - dt.getTimezoneOffset()*60000).toISOString().slice(0,16);
    setRescheduleDate(iso);
  };

  const handleSubmitReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleAppointment) return;
    try {
      setLoading(true);
      await appointmentsAPI.update(rescheduleAppointment.id, { 
        appointment_date: new Date(rescheduleDate).toISOString(),
        customer_coming: true  // Track that customer is expected
      });
      setSuccess('Appointment rescheduled successfully');
      setRescheduleAppointment(null);
      setRescheduleDate('');
      await loadAllData();
    } catch (err) {
      setError(err.message || 'Failed to reschedule appointment');
      setSuccess('');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitPartsRequest = async (e) => {
    e.preventDefault();
    if (!partsForm.appointment_id || !partsForm.items) {
      setError('Please fill in all required fields');
      return;
    }
    if (loading) return;
    setLoading(true);
    try {
      await partsAPI.create(partsForm);
      setSuccess('Parts request submitted successfully');
      setError('');
      setShowPartsModal(false);
      setPartsForm({ appointment_id: null, items: '', quantity: 1, cost: 0, notes: '' });
      await loadAllData();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePartStatus = async (partId, newStatus) => {
    try {
      await partsAPI.update(partId, { status: newStatus });
      setSuccess(`Parts status updated to ${newStatus}`);
      await loadAllData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUpdateActualCost = async (e) => {
    e.preventDefault();
    if (!actualCostForm.appointment_id) return;
    try {
      await appointmentsAPI.update(actualCostForm.appointment_id, { 
        actual_cost: actualCostForm.actual_cost,
        labor_hours: actualCostForm.labor_hours,
        notes: actualCostForm.notes
      });
      setSuccess('Actual cost and notes recorded successfully');
      setShowCostModal(false);
      setActualCostForm({ appointment_id: null, actual_cost: 0, labor_hours: 0, notes: '' });
      await loadAllData();
    } catch (err) {
      setError(err.message || 'Failed to update cost');
    }
  };

  const handleCancelPart = async (e) => {
    e.preventDefault();
    if (!cancelPartForm.part_id || !cancelPartForm.reason) {
      setError('Please provide a reason for cancellation');
      return;
    }
    try {
      await partsAPI.update(cancelPartForm.part_id, { status: 'canceled', canceled_reason: cancelPartForm.reason });
      setSuccess('Parts request canceled.');
      setShowCancelPartModal(false);
      setCancelPartForm({ part_id: null, reason: '', notify_customer: true });
      // Refresh data from backend
      await loadAllData();
    } catch (err) {
      setError(err.message || 'Failed to cancel part');
    }
  };

  const handleCancelJob = async (e) => {
    e.preventDefault();
    if (!cancelJobForm.appointment_id || !cancelJobForm.reason) {
      setError('Please provide a reason for job cancellation');
      return;
    }
    try {
      await appointmentsAPI.update(cancelJobForm.appointment_id, { 
        status: 'cancelled',
        cancel_reason: cancelJobForm.reason,
        canceled_by: 'mechanic',
        notify_customer: cancelJobForm.notify_customer
      });
      setSuccess('Job canceled. The change is visible in the customer dashboard.');
      setShowCancelJobModal(false);
      setCancelJobForm({ appointment_id: null, reason: '', notify_customer: true });
      // Auto-refresh after 500ms to see the change
      await loadAllData();
    } catch (err) {
      setError(err.message || 'Failed to cancel job');
    }
  };

  const handleChangeMechanic = async (e) => {
    e.preventDefault();
    if (!changeMechanicForm.appointment_id || !changeMechanicForm.new_mechanic || !changeMechanicForm.reason) {
      setError('Please fill in all fields');
      return;
    }
    // Prevent mechanic from changing to themselves
    if (currentUser && parseInt(changeMechanicForm.new_mechanic) === currentUser.id) {
      setError('Cannot assign the appointment to yourself. You are already the assigned mechanic.');
      return;
    }
    try {
      const mechanicId = parseInt(changeMechanicForm.new_mechanic);
      await appointmentsAPI.update(changeMechanicForm.appointment_id, { 
        mechanic_id: mechanicId,
        mechanic_change_reason: changeMechanicForm.reason,
        notify_customer: changeMechanicForm.notify_customer
      });
      setSuccess('Mechanic reassigned. The new assignment is visible in the customer dashboard.');
      setShowChangeMechanicModal(false);
      setChangeMechanicForm({ appointment_id: null, new_mechanic: '', reason: '', notify_customer: true });
      // Auto-refresh after 500ms to see the change
      await loadAllData();
    } catch (err) {
      setError(err.message || 'Failed to change mechanic');
    }
  };

  const renderDashboard = () => {
    const assignedTasks = appointments.filter(apt => apt.status === 'in_progress');
    const completedTasks = appointments.filter(apt => apt.status.toLowerCase() === 'completed');
    const pendingTasks = appointments.filter(apt => apt.status.toLowerCase() === 'pending');
    const totalEarnings = completedTasks.reduce((sum, apt) => sum + (parseFloat(apt.actual_cost) || parseFloat(apt.estimated_cost) || 0), 0);
    const pendingParts = partsRequests.filter(p => p.status === 'pending').length;
    const receivedParts = partsRequests.filter(p => p.status === 'received').length;
    const mySpecialties = (mechanics.find(m => m.id === currentUser?.id)?.specialties || ['general'])
      .map(s => s.charAt(0).toUpperCase() + s.slice(1));

    return (
      <div className="content-section">
        <h1 className="page-title">🔧 Mechanic Dashboard</h1>
        {error && <div className="error-message">{error}</div>}
        {success && <div className="success-message">{success}</div>}
        
        <div className="stats-grid">
          <div className="stat-card" onClick={() => { setAppointmentFilter('pending'); setActiveMenu('tasks'); }} style={{ cursor: 'pointer', borderLeft: '4px solid #f39c12' }}>
            <div className="stat-label">📋 Pending Tasks</div>
            <p className="stat-number">{pendingTasks.length}</p>
          </div>
          
          <div className="stat-card" onClick={() => { setAppointmentFilter('in_progress'); setActiveMenu('tasks'); }}>
            <div className="stat-label">⚙️ In Progress</div>
            <p className="stat-number">{assignedTasks.length}</p>
          </div>
          
          <div className="stat-card" onClick={() => { setAppointmentFilter('completed'); setActiveMenu('tasks'); }} style={{ cursor: 'pointer', borderLeft: '4px solid #27ae60' }}>
            <div className="stat-label">✅ Completed</div>
            <p className="stat-number">{completedTasks.length}</p>
          </div>

          <div className="stat-card" style={{ borderLeft: '4px solid #2ecc71' }}>
            <div className="stat-label">💰 Total Earnings</div>
            <p className="stat-number">${totalEarnings.toFixed(2)}</p>
          </div>
          
          <div className="stat-card" onClick={() => setActiveMenu('parts')} style={{ cursor: 'pointer', borderLeft: '4px solid #e74c3c' }}>
            <div className="stat-label">📦 Pending Parts</div>
            <p className="stat-number">{pendingParts}</p>
          </div>

          <div className="stat-card" style={{ borderLeft: '4px solid #27ae60' }}>
            <div className="stat-label">✓ Parts Received</div>
            <p className="stat-number">{receivedParts}</p>
          </div>

          <div className="stat-card" style={{ borderLeft: '4px solid #6c5ce7' }}>
            <div className="stat-label">🏅 Certified Skills</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {mySpecialties.map(s => (
                <span key={s} style={{ background: '#eef7f5', color: '#285748', border: '1px solid #b9ddce', borderRadius: 10, padding: '2px 8px', fontSize: '0.75rem', fontWeight: 700 }}>{s}</span>
              ))}
            </div>
          </div>
        </div>

        <div className="recent-tasks">
          <h3>📋 Active Tasks (Next 3)</h3>
          <div className="appointments-list">
            {appointments.filter(apt => apt.status.toLowerCase() !== 'completed').slice(0, 3).length === 0 ? (
              <p className="no-data">No active tasks. Great job!</p>
            ) : (
              appointments.filter(apt => apt.status.toLowerCase() !== 'completed').slice(0, 3).map(appointment => (
                <div key={appointment.id} className="task-preview" style={{ cursor: 'pointer', borderLeft: '4px solid #3498db' }} onClick={() => setSelectedAppointment({ id: appointment.id, service: appointment.service_type, dateTime: appointment.appointment_date, status: appointment.status, mechanic: appointment.mechanic_name || 'N/A', estimatedCost: appointment.estimated_cost, customerName: appointment.customer_name, vehicle: `${appointment.make || ''} ${appointment.model || ''} ${appointment.year || ''}`.trim() })}>
                  <div className="task-info">
                    <div className="task-service"><strong>{appointment.service_type}</strong></div>
                    <div className="task-customer">👤 {appointment.customer_name || 'Unknown'}</div>
                    <div className="task-date">📅 {new Date(appointment.appointment_date).toLocaleDateString()}</div>
                    <div className="task-cost" style={{ marginTop: 6, fontSize: 14, color: '#27ae60', fontWeight: 600 }}>💵 Est: ${appointment.estimated_cost || '0.00'}</div>
                  </div>
                  <span className={`status-badge status-${appointment.status.toLowerCase().replace(' ', '-')}`}>
                    {appointment.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderTasks = () => {
    const filtered = appointments.filter(a => {
      if (appointmentFilter === 'all') return true;
      if (appointmentFilter === 'completed') return (a.status || '').toLowerCase() === 'completed';
      if (appointmentFilter === 'in_progress') return a.status === 'in_progress';
      if (appointmentFilter === 'pending') return (a.status || '').toLowerCase() === 'pending';
      return true;
    });

    return (
      <div className="content-section">
        <h1 className="page-title">🔧 My Tasks</h1>
        {error && <div className="error-message">{error}</div>}
        {success && <div className="success-message">{success}</div>}

        <div style={{ margin: '12px 0', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className={`btn ${appointmentFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAppointmentFilter('all')}>All ({appointments.length})</button>
          <button className={`btn ${appointmentFilter === 'pending' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAppointmentFilter('pending')}>Pending ({appointments.filter(a => (a.status||'').toLowerCase()==='pending').length})</button>
          <button className={`btn ${appointmentFilter === 'in_progress' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAppointmentFilter('in_progress')}>In Progress ({appointments.filter(a => a.status === 'in_progress').length})</button>
          <button className={`btn ${appointmentFilter === 'completed' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAppointmentFilter('completed')}>Completed ({appointments.filter(a => (a.status||'').toLowerCase()==='completed').length})</button>
        </div>
        
        {loading ? (
          <div className="loading-spinner">Loading tasks...</div>
        ) : (
          <div className="appointments-list">
            {filtered.length === 0 ? (
              <p className="no-data">No tasks for this filter.</p>
            ) : (
              filtered.map(appointment => (
                <div key={appointment.id} className="appointment-card">
                  <div className="job-grid">
                    <div>
                      <h3 style={{ margin: '0 0 8px 0' }}>{appointment.service_type}</h3>
                      {appointment.required_skill && appointment.required_skill !== 'general' && (
                        <span style={{ display: 'inline-block', background: '#eef7f5', color: '#285748', border: '1px solid #b9ddce', borderRadius: 10, padding: '2px 8px', fontSize: '0.7rem', fontWeight: 700, marginBottom: 6 }}>
                          Skill: {appointment.required_skill.charAt(0).toUpperCase() + appointment.required_skill.slice(1)}
                        </span>
                      )}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, fontSize: 14 }}>
                        <div><strong>Customer:</strong> {appointment.customer_name || 'N/A'}</div>
                        <div><strong>Vehicle:</strong> {appointment.make} {appointment.model} {appointment.year}</div>
                        <div><strong>Date:</strong> {new Date(appointment.appointment_date).toLocaleDateString()}</div>
                        <div><strong>Time:</strong> {new Date(appointment.appointment_date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <p style={{ fontSize: 24, fontWeight: 700, color: '#27ae60', margin: 0 }}>${appointment.estimated_cost || '0.00'}</p>
                      <p style={{ fontSize: 12, color: '#7f8c8d', margin: 0 }}>Estimated Cost</p>
                      <span style={{ display: 'inline-block', marginTop: 8, padding: '4px 12px', borderRadius: 20, backgroundColor: appointment.status.toLowerCase() === 'completed' ? '#d4edda' : appointment.status.toLowerCase() === 'pending' ? '#fff3cd' : '#d1ecf1', color: appointment.status.toLowerCase() === 'completed' ? '#155724' : appointment.status.toLowerCase() === 'pending' ? '#856404' : '#0c5460', fontSize: 12, fontWeight: 600 }}>
                        {statusLabel[appointment.status]}
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {appointment.status.toLowerCase() === 'pending' && (
                      <button className="btn btn-primary btn-sm" onClick={() => handleStatusUpdate(appointment.id, 'in_progress')}>Start Task</button>
                    )}
                    {appointment.status === 'in_progress' && (
                      <>
                        <button className="btn btn-success btn-sm" onClick={() => handleStatusUpdate(appointment.id, 'completed')}>Mark Complete</button>
                        <button className="btn btn-info btn-sm" onClick={() => { setActualCostForm({ appointment_id: appointment.id, actual_cost: 0, labor_hours: 0, notes: '' }); setShowCostModal(true); }}>💰 Record Cost</button>
                      </>
                    )}
                    {['pending', 'in_progress'].includes(appointment.status) && <>
                    <button className="btn btn-warning btn-sm" onClick={() => handleOpenReschedule({ id: appointment.id, dateTime: appointment.appointment_date })}>⏰ Reschedule</button>
                    <button className="btn btn-info btn-sm" onClick={() => { setPartsForm({ ...partsForm, appointment_id: appointment.id }); setShowPartsModal(true); }}>📦 Request Parts</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => { setChangeMechanicForm({ appointment_id: appointment.id, new_mechanic: '', reason: '', notify_customer: true }); setShowChangeMechanicModal(true); }}>👤 Change Mechanic</button>
                    <button className="btn btn-danger btn-sm" onClick={() => { setCancelJobForm({ appointment_id: appointment.id, reason: '', notify_customer: true }); setShowCancelJobModal(true); }}>✕ Cancel Job</button>
                    </>}
                    <button className="btn btn-secondary btn-sm" onClick={() => setSelectedAppointment({ id: appointment.id, service: appointment.service_type, dateTime: appointment.appointment_date, status: appointment.status, mechanic: appointment.mechanic_name || 'N/A', estimatedCost: appointment.estimated_cost, customerName: appointment.customer_name, vehicle: `${appointment.make || ''} ${appointment.model || ''} ${appointment.year || ''}`.trim() })}>👁️ View Details</button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  };

  const renderSchedule = () => {
    return (
      <div className="content-section">
        <h1 className="page-title">📅 My Schedule</h1>
        {error && <div className="error-message">{error}</div>}
        
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
          {appointments.length === 0 ? (
            <p className="no-data">No scheduled tasks.</p>
          ) : (
            [...appointments].sort((a, b) => new Date(a.appointment_date) - new Date(b.appointment_date)).map(appointment => (
              <div key={appointment.id} className="appointment-card schedule-row">
                <div style={{ textAlign: 'center' }}>
                  <p style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#3498db' }}>{new Date(appointment.appointment_date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</p>
                  <p style={{ margin: '4px 0 0 0', fontSize: 12, color: '#7f8c8d' }}>{new Date(appointment.appointment_date).toLocaleDateString()}</p>
                </div>
                <div>
                  <p style={{ margin: 0, fontWeight: 600 }}><strong>{appointment.customer_name}</strong> - {appointment.make} {appointment.model}</p>
                  <p style={{ margin: '4px 0 0 0', fontSize: 14 }}>{appointment.service_type}</p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <span style={{ display: 'inline-block', padding: '6px 12px', borderRadius: 20, backgroundColor: appointment.status.toLowerCase() === 'completed' ? '#d4edda' : appointment.status.toLowerCase() === 'pending' ? '#fff3cd' : '#d1ecf1', color: appointment.status.toLowerCase() === 'completed' ? '#155724' : appointment.status.toLowerCase() === 'pending' ? '#856404' : '#0c5460', fontSize: 12, fontWeight: 600 }}>
                    {statusLabel[appointment.status]}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  const renderParts = () => {
    return (
      <div className="content-section">
        <div className="section-header">
          <h1 className="page-title">📦 Parts Management</h1>
          <button className="btn btn-primary" disabled={!appointments.some(job => ['pending', 'in_progress'].includes(job.status))}
            onClick={() => { setPartsForm({ appointment_id: null, items: '', quantity: 1, cost: 0, notes: '' }); setShowPartsModal(true); }}>+ Request Parts</button>
        </div>
        {error && <div className="error-message">{error}</div>}
        {success && <div className="success-message">{success}</div>}
        
        <div style={{ marginBottom: 24 }}>
          <h3>Open requests ({partsRequests.filter(p => ['pending', 'ordered'].includes(p.status)).length})</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
            {partsRequests.filter(p => ['pending', 'ordered'].includes(p.status)).map(part => (
              <div key={part.id} style={{ backgroundColor: '#fff5f5', padding: 16, borderRadius: 8, borderLeft: '4px solid #e74c3c' }}>
                <div className="job-grid">
                  <div>
                    <p style={{ margin: 0, fontWeight: 600 }}>{part.items}</p>
                    <p style={{ margin: '4px 0 0 0', fontSize: 12, color: '#7f8c8d' }}>Qty: {part.quantity}</p>
                  </div>
                  <div>
                    <p style={{ margin: 0, fontWeight: 600, color: '#27ae60' }}>${Number(part.cost).toFixed(2)}</p>
                    <p style={{ margin: '4px 0 0 0', fontSize: 12, color: '#7f8c8d' }}>{part.notes || 'No notes'}</p>
                  </div>
                  <div style={{ textAlign: 'right', display: 'flex', gap: 6, justifyContent: 'flex-end', flexDirection: 'column' }}>
                    <button className="btn btn-success btn-sm" onClick={() => handleUpdatePartStatus(part.id, part.status === 'pending' ? 'ordered' : 'received')}>
                      {part.status === 'pending' ? 'Mark ordered' : 'Mark received'}
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => { setCancelPartForm({ part_id: part.id, reason: '', notify_customer: true }); setShowCancelPartModal(true); }}>✕ Cancel Part</button>
                  </div>
                </div>
              </div>
            ))}
            {!partsRequests.some(p => ['pending', 'ordered'].includes(p.status)) && <p className="no-data">No open requests</p>}
          </div>
        </div>

        <div style={{ marginBottom: 24 }}>
          <h3>✓ Received Parts ({partsRequests.filter(p => p.status === 'received').length})</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
            {partsRequests.filter(p => p.status === 'received').map(part => (
              <div key={part.id} style={{ backgroundColor: '#f0f9f0', padding: 16, borderRadius: 8, borderLeft: '4px solid #27ae60' }}>
                <div className="job-grid">
                  <div>
                    <p style={{ margin: 0, fontWeight: 600 }}>{part.items}</p>
                    <p style={{ margin: '4px 0 0 0', fontSize: 12, color: '#7f8c8d' }}>Qty: {part.quantity}</p>
                  </div>
                  <div>
                    <p style={{ margin: 0, fontWeight: 600, color: '#27ae60' }}>${Number(part.cost).toFixed(2)}</p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ display: 'inline-block', padding: '4px 8px', borderRadius: 4, backgroundColor: '#d4edda', color: '#155724', fontSize: 12, fontWeight: 600 }}>✓ Received</span>
                  </div>
                </div>
              </div>
            ))}
            {partsRequests.filter(p => p.status === 'received').length === 0 && <p className="no-data">No received parts</p>}
          </div>
        </div>

        <div>
          <h3>✕ Canceled Parts ({partsRequests.filter(p => p.status === 'canceled').length})</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
            {partsRequests.filter(p => p.status === 'canceled').map(part => (
              <div key={part.id} style={{ backgroundColor: '#f8d7da', padding: 16, borderRadius: 8, borderLeft: '4px solid #c0392b' }}>
                <div className="job-grid">
                  <div>
                    <p style={{ margin: 0, fontWeight: 600, textDecoration: 'line-through', color: '#721c24' }}>{part.items}</p>
                    <p style={{ margin: '4px 0 0 0', fontSize: 12, color: '#7f8c8d' }}>Qty: {part.quantity}</p>
                    <p style={{ margin: '4px 0 0 0', fontSize: 12, color: '#721c24', fontWeight: 600 }}>Reason: {part.canceled_reason || 'N/A'}</p>
                  </div>
                  <div>
                    <p style={{ margin: 0, fontWeight: 600, color: '#c0392b' }}>${Number(part.cost).toFixed(2)}</p>
                    <p style={{ margin: '4px 0 0 0', fontSize: 11, color: '#7f8c8d' }}>Canceled: {new Date(part.canceled_date).toLocaleDateString()}</p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ display: 'inline-block', padding: '4px 8px', borderRadius: 4, backgroundColor: '#f8d7da', color: '#721c24', fontSize: 12, fontWeight: 600 }}>✕ Canceled</span>
                  </div>
                </div>
              </div>
            ))}
            {partsRequests.filter(p => p.status === 'canceled').length === 0 && <p className="no-data">No canceled parts</p>}
          </div>
        </div>
      </div>
    );
  };

  const renderCompleted = () => {
    const completedAppointments = appointments.filter(apt => apt.status.toLowerCase() === 'completed');
    const totalEarnings = completedAppointments.reduce((sum, apt) => sum + (parseFloat(apt.actual_cost) || parseFloat(apt.estimated_cost) || 0), 0);
    
    return (
      <div className="content-section">
        <h1 className="page-title">✅ Completed Jobs</h1>
        {error && <div className="error-message">{error}</div>}
        
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
          <div style={{ backgroundColor: '#f0f9f0', padding: 16, borderRadius: 8 }}>
            <p style={{ margin: 0, color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', fontWeight: 600 }}>Total Completed</p>
            <p style={{ margin: '8px 0 0 0', fontSize: 32, fontWeight: 700, color: '#27ae60' }}>{completedAppointments.length}</p>
          </div>
          <div style={{ backgroundColor: '#f0f9f0', padding: 16, borderRadius: 8 }}>
            <p style={{ margin: 0, color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', fontWeight: 600 }}>Total Earnings</p>
            <p style={{ margin: '8px 0 0 0', fontSize: 32, fontWeight: 700, color: '#27ae60' }}>${totalEarnings.toFixed(2)}</p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
          {completedAppointments.length === 0 ? (
            <p className="no-data">No completed jobs yet.</p>
          ) : (
            completedAppointments.map(appointment => (
              <div key={appointment.id} style={{ backgroundColor: '#f0f9f0', padding: 16, borderRadius: 8, borderLeft: '4px solid #27ae60' }}>
                <div className="job-grid">
                  <div>
                    <h3 style={{ margin: 0 }}>{appointment.service_type}</h3>
                    <p style={{ margin: '8px 0 0 0', fontSize: 14 }}><strong>Customer:</strong> {appointment.customer_name}</p>
                    <p style={{ margin: '4px 0 0 0', fontSize: 14 }}><strong>Vehicle:</strong> {appointment.make} {appointment.model} {appointment.year}</p>
                  </div>
                  <div>
                    <p style={{ margin: 0, fontSize: 12, color: '#7f8c8d' }}>Estimated</p>
                    <p style={{ margin: '4px 0 0 0', fontSize: 16, fontWeight: 600, color: '#3498db' }}>${appointment.estimated_cost || '0.00'}</p>
                    <p style={{ margin: '12px 0 0 0', fontSize: 12, color: '#7f8c8d' }}>Actual</p>
                    <p style={{ margin: '4px 0 0 0', fontSize: 16, fontWeight: 600, color: '#27ae60' }}>${appointment.actual_cost || appointment.estimated_cost || '0.00'}</p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <p style={{ margin: 0, fontSize: 12, color: '#7f8c8d' }}>Date Completed</p>
                    <p style={{ margin: '4px 0 12px 0', fontSize: 14, fontWeight: 600 }}>{new Date(appointment.appointment_date).toLocaleDateString()}</p>
                    <button className="btn btn-secondary btn-sm" onClick={() => setSelectedAppointment({ id: appointment.id, service: appointment.service_type, dateTime: appointment.appointment_date, status: appointment.status, mechanic: appointment.mechanic_name || 'N/A', estimatedCost: appointment.estimated_cost, customerName: appointment.customer_name, vehicle: `${appointment.make || ''} ${appointment.model || ''} ${appointment.year || ''}`.trim() })}>View</button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  const renderContent = () => {
    if (loading && activeMenu === 'dashboard') {
      return (
        <div className="content-section">
          <div className="loading-spinner">Loading Dashboard...</div>
        </div>
      );
    }

    switch(activeMenu) {
      case 'tasks':
        return renderTasks();
      case 'schedule':
        return renderSchedule();
      case 'parts':
        return renderParts();
      case 'completed':
        return renderCompleted();
      default:
        return renderDashboard();
    }
  };

  return (
    <div className="mechanic-dashboard">
      <Navbar />
      <div className="dashboard-container">
        <Sidebar userType="mechanic" activeMenu={activeMenu} onMenuSelect={setActiveMenu} />
        <main className="content">
          {renderContent()}
        </main>
        {success && <Toast message={success} type="success" duration={2000} onClose={() => setSuccess('')} />}
        {error && <Toast message={error} type="error" duration={2000} onClose={() => setError('')} />}

        {rescheduleAppointment && (
          <Modal title={`Reschedule appointment #${rescheduleAppointment.id}`} onClose={() => setRescheduleAppointment(null)}>
              {error && <div className="error-message">{error}</div>}
              <form onSubmit={handleSubmitReschedule} style={{ maxWidth: 480 }}>
                <div className="form-group">
                  <label>New Date & Time *</label>
                  <input type="datetime-local" className="form-control" value={rescheduleDate} onChange={(e) => setRescheduleDate(e.target.value)} required />
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setRescheduleAppointment(null)}>Close</button>
                  <button type="submit" className="btn btn-primary">Save</button>
                </div>
              </form>
          </Modal>
        )}

        {showPartsModal && (
          <Modal title="Request parts" onClose={() => setShowPartsModal(false)} error={error}>
              <form onSubmit={handleSubmitPartsRequest}>
                <label className="form-group">Assigned job
                  <select required value={partsForm.appointment_id ?? ''} onChange={event => setPartsForm({ ...partsForm, appointment_id: event.target.value })}>
                    <option value="">Choose a job</option>
                    {appointments.filter(job => ['pending', 'in_progress'].includes(job.status)).map(job =>
                      <option key={job.id} value={job.id}>#{job.id} · {job.service_type}</option>
                    )}
                  </select>
                </label>
                <div className="form-group">
                  <label>Part Name/Description *</label>
                  <input className="form-control" value={partsForm.items} onChange={(e) => setPartsForm({...partsForm, items: e.target.value})} placeholder="e.g., Brake Pads, Spark Plugs" required />
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Quantity</label>
                    <input type="number" className="form-control" value={partsForm.quantity} onChange={(e) => setPartsForm({...partsForm, quantity: Number(e.target.value)})} min="1" />
                  </div>
                  <div className="form-group">
                    <label>Cost ($)</label>
                    <input type="number" step="0.01" className="form-control" value={partsForm.cost} onChange={(e) => setPartsForm({...partsForm, cost: Number(e.target.value)})} />
                  </div>
                </div>
                <div className="form-group">
                  <label>Notes</label>
                  <textarea className="form-control" value={partsForm.notes} onChange={(e) => setPartsForm({...partsForm, notes: e.target.value})} placeholder="e.g., Urgent, OEM part preferred" rows="2"></textarea>
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowPartsModal(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={loading}>Submit Request</button>
                </div>
              </form>
          </Modal>
        )}

        {showCostModal && (
          <Modal title="Record actual cost" onClose={() => setShowCostModal(false)} error={error}>
              <form onSubmit={handleUpdateActualCost}>
                <div className="form-group">
                  <label>Actual Cost ($) *</label>
                  <input aria-label="Actual cost" type="number" min="0" step="0.01" className="form-control" value={actualCostForm.actual_cost} onChange={(e) => setActualCostForm({...actualCostForm, actual_cost: Number(e.target.value)})} required />
                </div>
                <div className="form-group">
                  <label>Labor Hours</label>
                  <input aria-label="Labor hours" type="number" min="0" step="0.25" className="form-control" value={actualCostForm.labor_hours} onChange={(e) => setActualCostForm({...actualCostForm, labor_hours: Number(e.target.value)})} />
                </div>
                <div className="form-group">
                  <label>Work Notes</label>
                  <textarea className="form-control" value={actualCostForm.notes} onChange={(e) => setActualCostForm({...actualCostForm, notes: e.target.value})} placeholder="e.g., Replaced brake pads, bled brakes, test drive passed" rows="3"></textarea>
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowCostModal(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary">Save Cost</button>
                </div>
              </form>
          </Modal>
        )}

        {showCancelPartModal && (
          <Modal title="Cancel part request" onClose={() => setShowCancelPartModal(false)} error={error}>
              <form onSubmit={handleCancelPart}>
                <div className="form-group">
                  <label>Reason for Cancellation *</label>
                  <textarea className="form-control" value={cancelPartForm.reason} onChange={(e) => setCancelPartForm({...cancelPartForm, reason: e.target.value})} placeholder="e.g., Not needed, Found alternative, Customer request, etc." rows="3" required></textarea>
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowCancelPartModal(false)}>Cancel</button>
                  <button type="submit" className="btn btn-danger">Confirm Cancellation</button>
                </div>
              </form>
          </Modal>
        )}

        {showCancelJobModal && (
          <Modal title="Cancel job" onClose={() => setShowCancelJobModal(false)} error={error}>
              <div style={{ backgroundColor: '#fff3cd', padding: 12, borderRadius: 6, marginBottom: 16, borderLeft: '4px solid #f39c12' }}>
                <p style={{ margin: 0, fontSize: 13, color: '#856404' }}>The appointment will be canceled and remain in the customer’s history.</p>
              </div>
              <form onSubmit={handleCancelJob}>
                <div className="form-group">
                  <label>Reason for Job Cancellation *</label>
                  <textarea className="form-control" value={cancelJobForm.reason} onChange={(e) => setCancelJobForm({...cancelJobForm, reason: e.target.value})} placeholder="e.g., Customer request, Vehicle issue found, Mechanic unavailable, Parts unavailable, etc." rows="3" required></textarea>
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" id="notify_customer_job" checked={cancelJobForm.notify_customer} onChange={(e) => setCancelJobForm({...cancelJobForm, notify_customer: e.target.checked})} />
                  <label htmlFor="notify_customer_job">Highlight this change in the customer workspace</label>
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowCancelJobModal(false)}>Cancel</button>
                  <button type="submit" className="btn btn-danger">Confirm Job Cancellation</button>
                </div>
              </form>
          </Modal>
        )}

        {showChangeMechanicModal && (
          <Modal title="Change assigned mechanic" onClose={() => setShowChangeMechanicModal(false)} error={error}>
              <form onSubmit={handleChangeMechanic}>
                <div className="form-group">
                  <label>New Mechanic *</label>
                  <select className="form-control" value={changeMechanicForm.new_mechanic} onChange={(e) => setChangeMechanicForm({...changeMechanicForm, new_mechanic: e.target.value})} required>
                    <option value="">-- Select Mechanic --</option>
                     {mechanics.filter(mech => mech.id !== currentUser.id).map((mech) => (
                      <option key={mech.id} value={mech.id}>
                        {mech.name} ({mech.completed_appointments} completed)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Reason for Change *</label>
                  <textarea className="form-control" value={changeMechanicForm.reason} onChange={(e) => setChangeMechanicForm({...changeMechanicForm, reason: e.target.value})} placeholder="e.g., Current mechanic unavailable, Specialization needed, Workload balancing, etc." rows="3" required></textarea>
                </div>
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input type="checkbox" id="notify_customer_mechanic" checked={changeMechanicForm.notify_customer} onChange={(e) => setChangeMechanicForm({...changeMechanicForm, notify_customer: e.target.checked})} />
                  <label htmlFor="notify_customer_mechanic">Highlight this change in the customer workspace</label>
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowChangeMechanicModal(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary">Confirm Change</button>
                </div>
              </form>
          </Modal>
        )}

        {selectedAppointment && (
          <Modal title="Task details" onClose={() => setSelectedAppointment(null)}>
              
              {/* Main Info Grid using UIverse style */}
              <div className="info-box">
                <span className="info-label">Service Type</span>
                <span className="info-value">{selectedAppointment.service || 'N/A'}</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                <div className="info-box">
                  <span className="info-label">Status</span>
                   <span className={`status-badge status-${selectedAppointment.status}`}>
                     {statusLabel[selectedAppointment.status] || 'N/A'}
                  </span>
                </div>
                <div className="info-box">
                  <span className="info-label">Customer</span>
                  <span className="info-value">{selectedAppointment.customerName || 'N/A'}</span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                <div className="info-box">
                  <span className="info-label">Vehicle</span>
                  <span className="info-value">{selectedAppointment.vehicle || 'N/A'}</span>
                </div>
                <div className="info-box">
                  <span className="info-label">Date & Time</span>
                  <span className="info-value">{new Date(selectedAppointment.dateTime).toLocaleDateString()} {new Date(selectedAppointment.dateTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>

              <div className="info-box">
                <span className="info-label">Estimated Cost</span>
                <span className="info-value" style={{ color: '#3498db', fontSize: 16 }}>${selectedAppointment.estimatedCost || '0.00'}</span>
              </div>

              {/* Action Buttons */}
               {['pending', 'in_progress'].includes(selectedAppointment.status) && <div className="button-row">
                <button 
                   className="btn btn-secondary"
                  onClick={() => { handleOpenReschedule({ id: selectedAppointment.id, dateTime: selectedAppointment.dateTime || selectedAppointment.appointment_date }); setSelectedAppointment(null); }}
                >
                  ✏️ Reschedule
                </button>
                <button 
                   className="btn btn-secondary"
                  onClick={() => { setPartsForm({ ...partsForm, appointment_id: selectedAppointment.id }); setShowPartsModal(true); setSelectedAppointment(null); }}
                >
                  📦 Parts
                </button>
                <button 
                   className="btn btn-secondary"
                  onClick={() => { setChangeMechanicForm({ appointment_id: selectedAppointment.id, new_mechanic: '', reason: '', notify_customer: true }); setShowChangeMechanicModal(true); setSelectedAppointment(null); }}
                >
                  👤 Change Mechanic
                </button>
               </div>}

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
                <button 
                   className="btn btn-secondary"
                  onClick={() => setSelectedAppointment(null)}
                >
                   Close
                 </button>
              </div>
          </Modal>
        )}
      </div>
    </div>
  );
};

export default MechanicDashboard;
