import React, { useState, useEffect } from 'react';
import Navbar from '../components/Navbar.jsx';
import Sidebar from '../components/Sidebar.jsx';
import AppointmentCard, { statusLabel } from '../components/AppointmentCard.jsx';
import Modal from '../components/Modal.jsx';
import Toast from '../components/Toast.jsx';
import { appointmentsAPI, vehiclesAPI } from '../services/api';

const CustomerDashboard = () => {
  const [activeMenu, setActiveMenu] = useState('dashboard');
  const [appointments, setAppointments] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [formData, setFormData] = useState({
    make: '',
    model: '',
    year: '',
    registration: '',
    vin: '',
    color: ''
  });
  const [editVehicleId, setEditVehicleId] = useState(null);
  const [bookingFormData, setBookingFormData] = useState({
    vehicle_id: '',
    service_type: '',
    appointment_date: '',
    description: '',
    custom_service: ''
  });
  const [showAddVehicleModal, setShowAddVehicleModal] = useState(false);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [appointmentFilter, setAppointmentFilter] = useState('all');
  const [rescheduleAppointment, setRescheduleAppointment] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');

  useEffect(() => {
    loadAllData();
    const interval = setInterval(() => { if (!document.hidden) loadAllData(); }, 30000);
    return () => clearInterval(interval);
  }, []);

  const loadAllData = async () => {
    try {
      const [aptRes, vehRes] = await Promise.all([
        appointmentsAPI.getAll(),
        vehiclesAPI.getAll()
      ]);

      setAppointments(aptRes.data || []);
      setVehicles(vehRes.data || []);
    } catch (err) {
      setError(err.message || 'Failed to load data. Please try again.');
      console.error('Data loading error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenReschedule = (appointment) => {
    setRescheduleAppointment(appointment);
    // convert appointment date to local datetime-local value
    const dt = new Date(appointment.dateTime);
    const iso = new Date(dt.getTime() - dt.getTimezoneOffset()*60000).toISOString().slice(0,16);
    setRescheduleDate(iso);
  };

  const handleSubmitReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleAppointment) return;
    try {
      setLoading(true);
      await appointmentsAPI.update(rescheduleAppointment.id, { appointment_date: new Date(rescheduleDate).toISOString() });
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

  const handleRequestCancel = async (appointment, reason) => {
    try {
      setLoading(true);
      await appointmentsAPI.update(appointment.id, { request_cancel: true, cancel_reason: reason });
      setSuccess('Cancel request submitted for admin review');
      setError('');
      await loadAllData();
    } catch (err) {
      setError(err.message || 'Failed to request cancellation');
      setSuccess('');
    } finally {
      setLoading(false);
    }
  };

  const handleBookService = () => {
    setActiveMenu('book');
  };

  const handleBookServiceSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    if (!bookingFormData.vehicle_id || !bookingFormData.service_type || !bookingFormData.appointment_date) {
      setError('Please fill in all required fields');
      return;
    }
    try {
      setLoading(true);
      const serviceTypeToSend = bookingFormData.service_type === 'Other' ? (bookingFormData.custom_service || bookingFormData.description || 'Other') : bookingFormData.service_type;
      await appointmentsAPI.create({
        vehicle_id: bookingFormData.vehicle_id,
        service_type: serviceTypeToSend,
        appointment_date: new Date(bookingFormData.appointment_date).toISOString(),
        description: bookingFormData.description
      });
      setSuccess('Service booked successfully!');
      setError('');
      setBookingFormData({ vehicle_id: '', service_type: '', appointment_date: '', description: '' });
      setActiveMenu('appointments');
      await loadAllData();
    } catch (err) {
      setError(err.message || 'Failed to book service');
      setSuccess('');
    } finally {
      setLoading(false);
    }
  };

  const handleAddVehicle = async (e) => {
    e && e.preventDefault();
    setFieldErrors({});
    if (!formData.make || !formData.model || !formData.year || !formData.registration) {
      setError('Please fill in all required fields (Make, Model, Year, and License Plate)');
      return;
    }
    try {
      setLoading(true);
      // map frontend `registration` -> backend `license_plate` and coerce year to number
      const payload = {
        make: (formData.make || '').trim(),
        model: (formData.model || '').trim(),
        year: Number(formData.year),
        license_plate: (formData.registration || '').trim(),
        vin: formData.vin || null,
        color: formData.color || null
      };
      if (!editVehicleId) {
        await vehiclesAPI.create(payload);
        setSuccess('Vehicle added successfully');
      } else {
        await vehiclesAPI.update(editVehicleId, payload);
        setSuccess('Vehicle updated successfully');
      }
      setFormData({ make: '', model: '', year: '', registration: '', vin: '', color: '' });
      setEditVehicleId(null);
      setError('');
      setShowAddVehicleModal(false);
      await loadAllData();
    } catch (err) {
      console.error('Error adding/updating vehicle:', err);
      setFieldErrors(err.response?.data?.errors || {});
      setError(err.message || 'Failed to save vehicle');
      setSuccess('');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteVehicle = async (vehicleId) => {
    if (window.confirm('Are you sure you want to delete this vehicle?')) {
      try {
        await vehiclesAPI.delete(vehicleId);
        setSuccess('Vehicle deleted successfully');
        setError('');
        await loadAllData();
      } catch (err) {
        setError(err.message || 'Failed to delete vehicle');
        setSuccess('');
      }
    }
  };

  const renderDashboard = () => {
    const totalSpent = appointments.filter(apt => apt.status === 'completed')
      .reduce((sum, apt) => sum + Number(apt.actual_cost ?? apt.estimated_cost ?? 0), 0);
    const completedCount = appointments.filter(apt => apt.status.toLowerCase() === 'completed').length;
    const notices = appointments.filter(apt => apt.notify_customer &&
      (apt.canceled_date || apt.mechanic_changed_date)).slice(0, 3);

    return (
      <div className="content-section">
        <h1 className="page-title">Welcome to Your Dashboard</h1>
        {error && <div className="error-message">{error}</div>}
        {success && <div className="success-message">{success}</div>}
        {notices.length > 0 && <section className="card">
          <h3>Workshop updates</h3>
          {notices.map(job => <div className="activity-item" key={job.id}>
            <span><strong>{job.service_type}</strong> · {job.status === 'cancelled' ? 'Appointment canceled' : 'Mechanic updated'}</span>
            <button className="btn btn-secondary" onClick={() => {
              setAppointmentFilter('all');
              setActiveMenu('appointments');
            }}>View appointments</button>
          </div>)}
        </section>}
        
        <div className="stats-grid">
          <div className="stat-card" onClick={() => { setAppointmentFilter('all'); setActiveMenu('appointments'); }} style={{ cursor: 'pointer' }}>
            <div className="stat-label">📅 Total Appointments</div>
            <p className="stat-number">{appointments.length}</p>
          </div>
          
          <div className="stat-card" onClick={() => { setAppointmentFilter('completed'); setActiveMenu('appointments'); }} style={{ cursor: 'pointer' }}>
            <div className="stat-label">✅ Completed</div>
            <p className="stat-number">{completedCount}</p>
          </div>
          
          <div className="stat-card" onClick={() => setActiveMenu('vehicles')} style={{ cursor: 'pointer' }}>
            <div className="stat-label">🚗 My Vehicles</div>
            <p className="stat-number">{vehicles.length}</p>
          </div>
          
          <div className="stat-card">
            <div className="stat-label">💰 Total Spent</div>
            <p className="stat-number">${totalSpent.toFixed(2)}</p>
          </div>
        </div>

        <div className="recent-appointments">
          <h3>📝 Your Recent Appointments</h3>
          <div className="appointments-list">
            {appointments.length === 0 ? (
              <p className="no-data">No appointments yet. Book a service to get started!</p>
            ) : (
              appointments.slice(0, 3).map(appointment => (
                <div key={appointment.id} className="appointment-preview" style={{ cursor: 'pointer' }} onClick={() => setSelectedAppointment({ id: appointment.id, service: appointment.service_type, dateTime: appointment.appointment_date, status: appointment.status, mechanic: appointment.mechanic_name || 'Unassigned', estimatedCost: appointment.estimated_cost, customerName: appointment.customer_name, vehicle: `${appointment.make || ''} ${appointment.model || ''} ${appointment.year || ''}`.trim(), mechanic_changed_date: appointment.mechanic_changed_date, mechanic_change_reason: appointment.mechanic_change_reason, cancel_reason: appointment.cancel_reason, canceled_by: appointment.canceled_by, canceled_date: appointment.canceled_date })}>
                  <div className="appointment-info">
                    <div className="appointment-service"><strong>{appointment.service_type}</strong></div>
                    <div className="appointment-date">📅 {new Date(appointment.appointment_date).toLocaleDateString()} · {new Date(appointment.appointment_date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
                  </div>
                  <span className={`status-badge status-${appointment.status}`}>
                    {statusLabel[appointment.status]}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderAppointments = () => {
    const filtered = appointments.filter(a => {
      if (appointmentFilter === 'all') return true;
      if (appointmentFilter === 'completed') return (a.status || '').toLowerCase() === 'completed';
      if (appointmentFilter === 'cancelled' || appointmentFilter === 'canceled') return (a.status || '').toLowerCase() === 'cancelled' || (a.status || '').toLowerCase() === 'canceled';
      return a.status === appointmentFilter;
    });

    return (
      <div className="content-section">
        <div className="section-header">
          <h1 className="page-title">My Appointments</h1>
          <button className="btn btn-primary" onClick={handleBookService}>
            + Book New Service
          </button>
        </div>
        
        {error && <div className="error-message">{error}</div>}
        {success && <div className="success-message">{success}</div>}

        <div style={{ margin: '12px 0', display: 'flex', gap: 8 }}>
          <button className={`btn ${appointmentFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAppointmentFilter('all')}>All ({appointments.length})</button>
          <button className={`btn ${appointmentFilter === 'pending' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAppointmentFilter('pending')}>Pending ({appointments.filter(a => (a.status||'').toLowerCase()==='pending').length})</button>
          <button className={`btn ${appointmentFilter === 'in_progress' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAppointmentFilter('in_progress')}>In progress ({appointments.filter(a => a.status === 'in_progress').length})</button>
          <button className={`btn ${appointmentFilter === 'completed' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAppointmentFilter('completed')}>Completed ({appointments.filter(a => (a.status||'').toLowerCase()==='completed').length})</button>
          <button className={`btn ${appointmentFilter === 'cancelled' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setAppointmentFilter('cancelled')}>Cancelled ({appointments.filter(a => ((a.status||'').toLowerCase()==='cancelled' || (a.status||'').toLowerCase()==='canceled')).length})</button>
        </div>

        {loading ? (
          <div className="loading-spinner">Loading appointments...</div>
        ) : (
          <div className="appointments-list">
            {filtered.length === 0 ? (
              <p className="no-data">No appointments found for this filter.</p>
            ) : (
              filtered.map(appointment => (
                <AppointmentCard
                  key={appointment.id}
                  appointment={{
                    ...appointment,
                    id: appointment.id,
                    customerName: appointment.customer_name || 'N/A',
                    vehicle: `${appointment.make || ''} ${appointment.model || ''} ${appointment.year || ''}`.trim() || 'N/A',
                    service: appointment.service_type,
                    dateTime: appointment.appointment_date,
                    status: appointment.status,
                    mechanic: appointment.mechanic_name || 'Unassigned',
                    estimatedCost: appointment.estimated_cost,
                    estimate_status: appointment.estimate_status || null,
                  }}
                  userType="customer"
                  onView={(apt) => setSelectedAppointment(apt)}
                  onReschedule={(apt) => handleOpenReschedule(apt)}
                  onRequestCancel={(apt, reason) => handleRequestCancel(apt, reason)}
                />
              ))
            )}
          </div>
        )}
      </div>
    );
  };

  const renderBookService = () => {
    return (
      <div className="content-section">
        <div className="section-header">
              <h1 className="page-title">Book a Service</h1>
            </div>
        {error && <div className="error-message">{error}</div>}
        {success && <div className="success-message">{success}</div>}
        
        <div className="service-booking-form" style={{ maxWidth: '600px', margin: '0 auto' }}>
          <form onSubmit={handleBookServiceSubmit}>
            <div className="form-group">
              <label>Select Vehicle *</label>
              <select 
                className="form-control"
                value={bookingFormData.vehicle_id}
                onChange={(e) => setBookingFormData({...bookingFormData, vehicle_id: e.target.value})}
                required
              >
                <option value="">Choose a vehicle</option>
                {vehicles.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.make} {v.model} {v.year}
                  </option>
                ))}
              </select>
              {vehicles.length === 0 && <p className="help-text">Add a vehicle in <button type="button" className="text-button" onClick={() => setActiveMenu('vehicles')}>My Vehicles</button> before booking.</p>}
            </div>

            <div className="form-group">
              <label>Service Type *</label>
              <select 
                className="form-control"
                value={bookingFormData.service_type}
                onChange={(e) => setBookingFormData({...bookingFormData, service_type: e.target.value})}
                required
              >
                <option value="">Select service</option>
                <option value="Oil Change">Oil Change</option>
                <option value="Tire Replacement">Tire Replacement</option>
                <option value="Brake Service">Brake Service</option>
                <option value="General Inspection">General Inspection</option>
                <option value="Engine Repair">Engine Repair</option>
                <option value="Transmission Service">Transmission Service</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div className="form-group">
              <label>Preferred Date & Time *</label>
              <input 
                type="datetime-local" 
                className="form-control"
                value={bookingFormData.appointment_date}
                onChange={(e) => setBookingFormData({...bookingFormData, appointment_date: e.target.value})}
                required
              />
            </div>

            {bookingFormData.service_type === 'Other' && (
              <div className="form-group">
                <label>Specify Service *</label>
                <input className="form-control" value={bookingFormData.custom_service || ''} onChange={(e) => setBookingFormData({...bookingFormData, custom_service: e.target.value})} placeholder="Describe the service you need" required />
              </div>
            )}

            <div className="form-group">
              <label>Description</label>
              <textarea 
                className="form-control" 
                rows="4" 
                placeholder="Describe any issues or special requests..."
                value={bookingFormData.description}
                onChange={(e) => setBookingFormData({...bookingFormData, description: e.target.value})}
              />
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn btn-primary" type="submit" disabled={loading || vehicles.length === 0}>Book Service</button>
            </div>
          </form>
        </div>
      </div>
    );
  };

  const renderVehicles = () => {
    return (
      <div className="content-section">
        <div className="section-header">
          <h1 className="page-title">My Vehicles</h1>
          <button className="btn btn-primary" onClick={() => { setEditVehicleId(null); setFormData({ make: '', model: '', year: '', registration: '', vin: '', color: '' }); setShowAddVehicleModal(true); setError(''); }}>
            + Add Vehicle
          </button>
        </div>

        {error && <div className="error-message">{error}</div>}
        {success && <div className="success-message">{success}</div>}

        <div className="vehicles-grid">
          {vehicles.length === 0 ? (
            <p className="no-data">No vehicles added yet. Add your first vehicle below.</p>
          ) : (
            vehicles.map(vehicle => (
              <div key={vehicle.id} className="vehicle-card">
                <h3>🚗 {vehicle.make} {vehicle.model}</h3>
                <div className="vehicle-info">
                  <p><strong>Year:</strong> {vehicle.year}</p>
                  <p><strong>Registration:</strong> {vehicle.license_plate || vehicle.registration || 'N/A'}</p>
                </div>
                <div className="vehicle-actions">
                  <button className="btn btn-sm btn-secondary" onClick={() => {
                    setEditVehicleId(vehicle.id);
                    setFormData({ make: vehicle.make || '', model: vehicle.model || '', year: vehicle.year || '', registration: vehicle.license_plate || vehicle.registration || '', vin: vehicle.vin || '', color: vehicle.color || '' });
                    setShowAddVehicleModal(true);
                    setError('');
                  }}>Edit</button>
                  <button className="btn btn-sm btn-danger" onClick={() => handleDeleteVehicle(vehicle.id)}>
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Add Vehicle Modal */}
        {showAddVehicleModal && (
          <Modal title={editVehicleId ? 'Edit vehicle' : 'Add vehicle'} error={error}
            onClose={() => { setShowAddVehicleModal(false); setEditVehicleId(null); setError(''); setFieldErrors({}); }}>
              <form onSubmit={handleAddVehicle}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Make *</label>
                    <input aria-label="Make" type="text" className="form-control" value={formData.make} onChange={(e) => setFormData({...formData, make: e.target.value})} placeholder="e.g., Toyota" required />
                    {fieldErrors.make && <div className="input-error" style={{ color: 'crimson', fontSize: 12, marginTop: 6 }}>{fieldErrors.make}</div>}
                  </div>
                  <div className="form-group">
                    <label>Model *</label>
                    <input aria-label="Model" type="text" className="form-control" value={formData.model} onChange={(e) => setFormData({...formData, model: e.target.value})} placeholder="e.g., Camry" required />
                    {fieldErrors.model && <div className="input-error" style={{ color: 'crimson', fontSize: 12, marginTop: 6 }}>{fieldErrors.model}</div>}
                  </div>
                  <div className="form-group">
                    <label>Year *</label>
                    <input aria-label="Year" type="number" min="1886" max={new Date().getFullYear() + 1} className="form-control" value={formData.year} onChange={(e) => setFormData({...formData, year: e.target.value})} placeholder="e.g., 2020" required />
                    {fieldErrors.year && <div className="input-error" style={{ color: 'crimson', fontSize: 12, marginTop: 6 }}>{fieldErrors.year}</div>}
                  </div>
                </div>
                <div className="form-group">
                  <label>Registration Number *</label>
                  <input aria-label="License plate" type="text" className="form-control" value={formData.registration} onChange={(e) => setFormData({...formData, registration: e.target.value})} placeholder="e.g., ABC-1234" maxLength={50} required />
                  {fieldErrors.license_plate && <div className="input-error" style={{ color: 'crimson', fontSize: 12, marginTop: 6 }}>{fieldErrors.license_plate}</div>}
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary" disabled={loading}>{editVehicleId ? 'Save' : '✚ Add Vehicle'}</button>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowAddVehicleModal(false)}>Close</button>
                </div>
              </form>
          </Modal>
        )}
      </div>
    );
  };

  const renderHistory = () => {
    const completedAppointments = appointments.filter(apt => apt.status.toLowerCase() === 'completed');
    
    return (
      <div className="content-section">
        <h1 className="page-title">Service History</h1>
        {error && <div className="error-message">{error}</div>}
        
        <div className="history-stats">
          <div className="history-stat">
            <strong>Total Services:</strong> {completedAppointments.length}
          </div>
          <div className="history-stat">
            <strong>Total service cost:</strong> ${completedAppointments.reduce((sum, apt) => sum + Number(apt.actual_cost ?? apt.estimated_cost ?? 0), 0).toFixed(2)}
          </div>
        </div>

        <div className="appointments-list">
          {completedAppointments.length === 0 ? (
            <p className="no-data">No completed services yet.</p>
          ) : (
            completedAppointments.map(appointment => (
              <div key={appointment.id} className="history-item">
                <div className="history-item-header">
                  <h3>{appointment.service_type}</h3>
                  <span className="status-badge status-completed">✓ Completed</span>
                </div>
                <div className="history-item-details">
                  <p><strong>Date:</strong> {new Date(appointment.appointment_date).toLocaleDateString()}</p>
                  <p><strong>Vehicle:</strong> {appointment.make} {appointment.model} {appointment.year}</p>
                  <p><strong>Mechanic:</strong> {appointment.mechanic_name || 'Unknown'}</p>
                  <p><strong>Cost:</strong> {appointment.actual_cost != null || appointment.estimated_cost != null
                    ? `$${Number(appointment.actual_cost ?? appointment.estimated_cost).toFixed(2)}` : 'Not recorded'}</p>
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
      case 'appointments':
        return renderAppointments();
      case 'book':
        return renderBookService();
      case 'vehicles':
        return renderVehicles();
      case 'history':
        return renderHistory();
      default:
        return renderDashboard();
    }
  };

  return (
    <div className="customer-dashboard">
      <Navbar />
      <div className="dashboard-container">
        <Sidebar userType="customer" activeMenu={activeMenu} onMenuSelect={setActiveMenu} />
        <main className="content">
          {renderContent()}
        </main>
        {success && <Toast message={success} type="success" duration={2000} onClose={() => setSuccess('')} />}
        {error && <Toast message={error} type="error" duration={2000} onClose={() => setError('')} />}
        {selectedAppointment && (
          <Modal title="Appointment details" onClose={() => setSelectedAppointment(null)}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 24 }}>
                <div>
                  <p style={{ color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>Service Type</p>
                  <p style={{ fontSize: 16, fontWeight: 600, color: '#2c3e50' }}>{selectedAppointment.service || 'N/A'}</p>
                </div>
                <div>
                  <p style={{ color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>Status</p>
                  <span style={{ display: 'inline-block', padding: '6px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600, backgroundColor: selectedAppointment.status?.toLowerCase() === 'completed' ? '#d4edda' : selectedAppointment.status?.toLowerCase() === 'pending' ? '#fff3cd' : '#d1ecf1', color: selectedAppointment.status?.toLowerCase() === 'completed' ? '#155724' : selectedAppointment.status?.toLowerCase() === 'pending' ? '#856404' : '#0c5460' }}>
                    {statusLabel[selectedAppointment.status] || 'N/A'}
                  </span>
                </div>
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 24 }}>
                <div>
                  <p style={{ color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>Customer Name</p>
                  <p style={{ fontSize: 16, fontWeight: 600, color: '#2c3e50' }}>{selectedAppointment.customerName || 'N/A'}</p>
                </div>
                <div>
                  <p style={{ color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>Assigned Mechanic</p>
                  <p style={{ fontSize: 16, fontWeight: 600, color: '#2c3e50' }}>{selectedAppointment.mechanic || 'Unassigned'}</p>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 24 }}>
                <div>
                  <p style={{ color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>Vehicle</p>
                  <p style={{ fontSize: 16, fontWeight: 600, color: '#2c3e50' }}>🚗 {selectedAppointment.vehicle || 'N/A'}</p>
                </div>
                <div>
                  <p style={{ color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>Estimated Cost</p>
                  <p style={{ fontSize: 16, fontWeight: 600, color: '#27ae60' }}>${selectedAppointment.estimatedCost || '0.00'}</p>
                </div>
              </div>

              <div style={{ marginBottom: 24, backgroundColor: '#ecf0f1', padding: 16, borderRadius: 8 }}>
                <p style={{ color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>Appointment Date & Time</p>
                <p style={{ fontSize: 16, fontWeight: 600, color: '#2c3e50' }}>📅 {new Date(selectedAppointment.dateTime).toLocaleDateString()} at {new Date(selectedAppointment.dateTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
              </div>

              {selectedAppointment.mechanic_changed_date && (
                <div style={{ marginBottom: 24, backgroundColor: '#d1ecf1', padding: 16, borderRadius: 8, borderLeft: '4px solid #0c5460' }}>
                  <p style={{ color: '#0c5460', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>👤 Mechanic Change Notification</p>
                  <p style={{ fontSize: 14, color: '#0c5460', marginBottom: 8 }}>{selectedAppointment.mechanic_change_reason || 'Mechanic has been reassigned.'}</p>
                  <p style={{ fontSize: 11, color: '#0c5460' }}>Changed: {new Date(selectedAppointment.mechanic_changed_date).toLocaleDateString()}</p>
                </div>
              )}

              {selectedAppointment.cancel_reason && (
                <div style={{ marginBottom: 24, backgroundColor: '#f8d7da', padding: 16, borderRadius: 8, borderLeft: '4px solid #721c24' }}>
                  <p style={{ color: '#721c24', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>⚠️ Cancellation Notice</p>
                  <p style={{ fontSize: 14, color: '#721c24', marginBottom: 8 }}><strong>Reason:</strong> {selectedAppointment.cancel_reason}</p>
                  <p style={{ fontSize: 11, color: '#721c24' }}>Canceled by: {selectedAppointment.canceled_by || 'Unknown'} on {new Date(selectedAppointment.canceled_date).toLocaleDateString()}</p>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                 <button className="btn btn-secondary" onClick={() => setSelectedAppointment(null)}>Close</button>
               </div>
          </Modal>
        )}

        {rescheduleAppointment && (
          <Modal title={`Reschedule appointment #${rescheduleAppointment.id}`} error={error} onClose={() => setRescheduleAppointment(null)}>
              <form onSubmit={handleSubmitReschedule} style={{ maxWidth: 480 }}>
                <div className="form-group">
                  <label>New Date & Time *</label>
                  <input aria-label="New date and time" type="datetime-local" className="form-control" value={rescheduleDate} onChange={(e) => setRescheduleDate(e.target.value)} required />
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setRescheduleAppointment(null)}>Close</button>
                  <button type="submit" className="btn btn-primary">Save</button>
                </div>
              </form>
          </Modal>
        )}
      </div>
    </div>
  );
};

export default CustomerDashboard;
