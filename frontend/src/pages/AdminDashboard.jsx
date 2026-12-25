import React, { useState, useEffect } from 'react';
import Navbar from '../components/Navbar.jsx';
import Sidebar from '../components/Sidebar.jsx';
import AppointmentCard, { statusLabel } from '../components/AppointmentCard.jsx';
import Toast from '../components/Toast.jsx';
import Modal from '../components/Modal.jsx';
import { appointmentsAPI, inventoryAPI, mechanicsAPI, partsAPI, usersAPI, vehiclesAPI } from '../services/api';

const MECHANIC_SPECIALTIES = [
  'general', 'brakes', 'engine', 'diagnostics', 'electrical', 'transmission',
  'chassis', 'climate', 'diesel', 'hybrid', 'body',
];

const AdminDashboard = () => {
  const [activeMenu, setActiveMenu] = useState('dashboard');
  const [appointments, setAppointments] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [qtyInputs, setQtyInputs] = useState({});
  const [mechanics, setMechanics] = useState([]);
  const [parts, setParts] = useState([]);
  const [search, setSearch] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [showCreateAppointment, setShowCreateAppointment] = useState(false);
  const [createForm, setCreateForm] = useState({ customer_id: '', vehicle_id: '', service_type: '', appointment_date: '', estimated_cost: '', mechanic_id: '', description: '' });
  const [vehiclesList, setVehiclesList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [showAddItemForm, setShowAddItemForm] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    part_number: '',
    category: 'General',
    quantity: 0,
    min_stock: 5,
    price: 0
  });
  const [selectedItems, setSelectedItems] = useState(new Set());
  const [showEditMechanic, setShowEditMechanic] = useState(false);
  const [mechanicJobs, setMechanicJobs] = useState(null);
  const [editMechanicForm, setEditMechanicForm] = useState({ id: null, name: '', email: '', phone: '', specialties: [] });
  const [pendingMechanics, setPendingMechanics] = useState([]);

  useEffect(() => {
    loadAllData();
    const interval = setInterval(() => { if (!document.hidden) loadAllData(); }, 30000);
    return () => clearInterval(interval);
  }, []);

  const loadAllData = async () => {
    try {
      const [aptRes, invRes, mechRes, partsRes, pendingRes] = await Promise.all([
        appointmentsAPI.getAll(),
        inventoryAPI.getAll(),
        mechanicsAPI.getAll(),
        partsAPI.getAll(),
        usersAPI.getPendingMechanics().catch(() => ({ registrations: [] }))
      ]);

      // Handle wrapped API responses
      if (aptRes.success === false) {
        setError(aptRes.error?.message || 'Failed to load appointments');
        return;
      }
      if (invRes.success === false) {
        setError(invRes.error?.message || 'Failed to load inventory');
        return;
      }
      if (mechRes.success === false) {
        setError(mechRes.error?.message || 'Failed to load mechanics');
        return;
      }

      setAppointments(aptRes.data || []);
      setInventory(invRes.data || []);
      setMechanics(mechRes.data || []);
      setParts(partsRes.data || []);
      setPendingMechanics(pendingRes.data || []);
      // initialize per-item quantity inputs
        setQtyInputs(prev => {
          const map = { ...prev };
          (invRes.data || []).forEach(i => {
            if (map[i.id] === undefined) map[i.id] = 1;
          });
          return map;
        });

    } catch (err) {
      setError(err.message || err.response?.data?.error || 'Failed to load data. Please try again.');
      console.error('Data loading error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusUpdate = async (appointmentId, newStatus) => {
    try {
      setLoading(true);
      const result = await appointmentsAPI.update(appointmentId, { status: newStatus });
      if (result.success === false) {
        setError(result.error?.message || 'Failed to update appointment');
        setLoading(false);
        return;
      }
      setSuccess(`Appointment updated to ${newStatus}`);
      setError('');
      await loadAllData();
    } catch (err) {
      console.error('Status update error:', err);
      setError(err.message || err.error?.message || 'Failed to update appointment');
      setSuccess('');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateQuantity = async (itemId, change) => {
    try {
      // disable UI during update
      setLoading(true);
      const item = inventory.find(i => i.id === itemId);
      if (!item) {
        setError('Item not found');
        setLoading(false);
        return;
      }

      // Coerce quantity to number (DB may return strings)
      if (!Number.isSafeInteger(change) || !change) throw new Error('Enter a positive whole-number adjustment.');
      const result = await inventoryAPI.update(itemId, { quantity_delta: change });
      const newQuantity = result.data.quantity;
      if (result.success === false) {
        setError(result.error?.message || 'Failed to update inventory');
        setLoading(false);
        return;
      }
      setSuccess(`${item.name} updated to ${newQuantity} units`);
      setError('');
      await loadAllData();
    } catch (err) {
      console.error('Update quantity error:', err);
      setError(err.message || err.error?.message || 'Failed to update inventory');
      setSuccess('');
    } finally {
      setLoading(false);
    }
  };

  const handleQtyInputChange = (itemId, value) => {
    // keep the raw value so user sees what they entered
    setQtyInputs(prev => ({ ...prev, [itemId]: value }));
  };

  const handleSetQuantity = async (itemId) => {
    const raw = qtyInputs[itemId];
    const newQty = Number(raw);
    if (raw === '' || !Number.isInteger(newQty) || newQty < 0) {
      setError('Enter a valid quantity (0 or greater)');
      setSuccess('');
      return;
    }
    try {
      setLoading(true);
      const result = await inventoryAPI.update(itemId, { quantity: newQty });
      if (result.success === false) {
        setError(result.error?.message || 'Failed to set quantity');
        setLoading(false);
        return;
      }
      setSuccess('Quantity updated');
      setError('');
      await loadAllData();
    } catch (err) {
      console.error('Set quantity error:', err);
      setError(err.message || err.error?.message || 'Failed to set quantity');
      setSuccess('');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveItem = async (itemId) => {
    if (!window.confirm('Remove this inventory item? This cannot be undone.')) return;
    try {
      setLoading(true);
      const result = await inventoryAPI.delete(itemId);
      if (result.success === false) {
        setError(result.error?.message || 'Failed to remove inventory item');
        setLoading(false);
        return;
      }
      setSuccess('Inventory item removed');
      setError('');
      await loadAllData();
    } catch (err) {
      console.error('Remove item error:', err);
      setError(err.message || err.error?.message || 'Failed to remove inventory item');
      setSuccess('');
    } finally {
      setLoading(false);
    }
  };

  const toggleSelectItem = (itemId) => {
    setSelectedItems(prev => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const visibleInventory = inventory.filter(item => {
    const matches = `${item.name} ${item.part_number ?? ''} ${item.category}`.toLowerCase().includes(search.trim().toLowerCase());
    return matches && (!lowStockOnly || item.quantity <= item.min_stock);
  });
  const allVisibleSelected = visibleInventory.length > 0 && visibleInventory.every(item => selectedItems.has(item.id));
  const toggleSelectAll = () => setSelectedItems(current => {
    const next = new Set(current);
    for (const item of visibleInventory) {
      if (allVisibleSelected) next.delete(item.id);
      else next.add(item.id);
    }
    return next;
  });

  const handleBulkRemove = async () => {
    if (selectedItems.size === 0) return;
    if (!window.confirm(`Remove ${selectedItems.size} selected items? This cannot be undone.`)) return;
    try {
      setLoading(true);
      const ids = [...selectedItems];
      const results = await Promise.allSettled(ids.map(id => inventoryAPI.delete(id)));
      const failures = ids.filter((id, index) => results[index].status === 'rejected');
      setSelectedItems(new Set(failures));
      await loadAllData();
      if (failures.length > 0) {
        setError(`Could not remove ${failures.length} of ${ids.length} selected items.`);
        return;
      }
      setSuccess('Selected items removed');
      setError('');
      setSelectedItems(new Set());
    } catch (err) {
      console.error('Bulk remove error:', err);
      setError(err.message || err.error?.message || 'Failed to remove selected items');
    } finally {
      setLoading(false);
    }
  };

  const openEditMechanic = (mech) => {
    setEditMechanicForm({
      id: mech.id, name: mech.name || '', email: mech.email || '', phone: mech.phone || '',
      specialties: Array.isArray(mech.specialties) ? mech.specialties : ['general'],
    });
    setShowEditMechanic(true);
  };

  const handleEditMechanicSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      let result;
      // If id is null or undefined, create new mechanic
      if (!editMechanicForm.id) {
        result = await usersAPI.promoteToMechanic({
          name: editMechanicForm.name,
          email: editMechanicForm.email,
          phone: editMechanicForm.phone,
          password: editMechanicForm.password || undefined,
          specialties: editMechanicForm.specialties.length ? editMechanicForm.specialties : ['general'],
        });
      } else {
        // Update existing mechanic
        result = await usersAPI.update(editMechanicForm.id, {
          name: editMechanicForm.name,
          email: editMechanicForm.email,
          phone: editMechanicForm.phone,
          specialties: editMechanicForm.specialties.length ? editMechanicForm.specialties : ['general'],
        });
      }
      
      if (result.success === false) {
        setError(result.error?.message || 'Failed to process mechanic');
        setLoading(false);
        return;
      }
      
      setSuccess(editMechanicForm.id ? 'Mechanic updated successfully' : 'Mechanic created successfully');
      setError('');
      setShowEditMechanic(false);
      setEditMechanicForm({ id: null, name: '', email: '', phone: '' });
      await loadAllData();
    } catch (err) {
      console.error('Edit mechanic error:', err);
      setError(err.message || err.error?.message || 'Failed to process mechanic');
    } finally {
      setLoading(false);
    }
  };

  const handleAddItemSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      await inventoryAPI.create(formData);
      setSuccess('Inventory item added successfully');
      setError('');
      setShowAddItemForm(false);
      setFormData({
        name: '',
        part_number: '',
        category: 'General',
        quantity: 0,
        min_stock: 5,
        price: 0
      });
      await loadAllData();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const openCreateAppointment = async () => {
    try {
      // fetch customers and mechanics for the modal
      const [custRes, mechRes, vehRes] = await Promise.all([
        usersAPI.getAll({ role: 'customer' }),
        mechanicsAPI.getAll(),
        vehiclesAPI.getAll()
      ]);
      setCustomers(custRes.data || []);
      setMechanics(mechRes.data || []);
      setVehiclesList(vehRes.data || []);
      setShowCreateAppointment(true);
    } catch (err) {
      setError(err.message || 'Failed to load form data');
    }
  };

  const handleCreateAppointmentSubmit = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      const result = await appointmentsAPI.create({
        ...createForm, appointment_date: new Date(createForm.appointment_date).toISOString()
      });
      if (result.success === false) {
        setError(result.error?.message || 'Failed to create appointment');
        setLoading(false);
        return;
      }
      setSuccess('Appointment created successfully');
      setError('');
      setShowCreateAppointment(false);
      setCreateForm({ customer_id: '', vehicle_id: '', service_type: '', appointment_date: '', estimated_cost: '', mechanic_id: '', description: '' });
      await loadAllData();
    } catch (err) {
      console.error('Create appointment error:', err);
      setError(err.message || err.error?.message || 'Failed to create appointment');
      setSuccess('');
    } finally {
      setLoading(false);
    }
  };

  const totalRevenue = appointments.filter(apt => apt.status === 'completed')
    .reduce((sum, apt) => sum + Number(apt.actual_cost ?? apt.estimated_cost ?? 0), 0);

  const renderReportsSection = () => {
    const completedCount = appointments.filter(apt => apt.status.toLowerCase() === 'completed').length;
    const pendingCount = appointments.filter(apt => apt.status.toLowerCase() === 'pending').length;
    const inProgressCount = appointments.filter(apt => apt.status === 'in_progress').length;
    
    const statusBreakdown = {
      completed: completedCount,
      inProgress: inProgressCount,
      pending: pendingCount,
      cancelled: appointments.filter(apt => apt.status.toLowerCase() === 'cancelled').length
    };

    return (
      <div className="admin-content">
        <h1 className="page-title">System Reports</h1>
        {error && <div className="error-message">{error}</div>}
        
        <div className="reports-grid">
          <div className="report-card">
            <h3>💰 Financial Summary</h3>
            <div className="report-content">
              <div className="report-row">
                <span>Total Revenue:</span>
                <strong>${totalRevenue.toFixed(2)}</strong>
              </div>
              <div className="report-row">
                <span>Avg Appointment Value:</span>
                <strong>${appointments.length > 0 ? (totalRevenue / appointments.length).toFixed(2) : '0.00'}</strong>
              </div>
              <div className="report-row">
                <span>Total Appointments:</span>
                <strong>{appointments.length}</strong>
              </div>
            </div>
          </div>

          <div className="report-card">
            <h3>📊 Appointment Status</h3>
            <div className="report-content">
              <div className="report-row">
                <span className="status-pending">● Pending:</span>
                <strong>{statusBreakdown.pending}</strong>
              </div>
              <div className="report-row">
                <span className="status-in-progress">● In Progress:</span>
                <strong>{statusBreakdown.inProgress}</strong>
              </div>
              <div className="report-row">
                <span className="status-completed">● Completed:</span>
                <strong>{statusBreakdown.completed}</strong>
              </div>
              <div className="report-row">
                <span className="status-cancelled">● Cancelled:</span>
                <strong>{statusBreakdown.cancelled}</strong>
              </div>
            </div>
          </div>

          <div className="report-card">
            <h3>📦 Inventory Status</h3>
            <div className="report-content">
              <div className="report-row">
                <span>Total Items:</span>
                <strong>{inventory.length}</strong>
              </div>
              <div className="report-row">
                <span>Total Stock Value:</span>
                <strong>${inventory.reduce((sum, item) => sum + (parseFloat(item.price) * item.quantity || 0), 0).toFixed(2)}</strong>
              </div>
              <div className="report-row">
                <span>Low Stock Items:</span>
                <strong>{inventory.filter(item => item.quantity < (item.min_stock || 5)).length}</strong>
              </div>
            </div>
          </div>

          <div className="report-card">
            <h3>👥 Team Statistics</h3>
            <div className="report-content">
              <div className="report-row">
                <span>Active Mechanics:</span>
                <strong>{new Set(appointments.map(apt => apt.mechanic_id).filter(Boolean)).size}</strong>
              </div>
              <div className="report-row">
                <span>Avg Jobs/Mechanic:</span>
                <strong>{new Set(appointments.map(apt => apt.mechanic_id).filter(Boolean)).size > 0 
                  ? (appointments.length / new Set(appointments.map(apt => apt.mechanic_id).filter(Boolean)).size).toFixed(1)
                  : '0'}</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="report-actions">
          <button className="btn btn-primary" onClick={() => {
            const reportData = `AutoAssist Report Generated: ${new Date().toLocaleDateString()}\n\nCompleted service value: $${totalRevenue.toFixed(2)}\n\nTotal Appointments: ${appointments.length}`;
            const element = document.createElement('a');
            element.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(reportData));
            element.setAttribute('download', `report-${Date.now()}.txt`);
            element.style.display = 'none';
            document.body.appendChild(element);
            element.click();
            document.body.removeChild(element);
          }}>Export summary (TXT)</button>
          <button className="btn btn-secondary" onClick={() => {
            const rows = [['ID', 'Service', 'Customer', 'Date', 'Status', 'Estimated cost', 'Actual cost'],
              ...appointments.map(a => [a.id, a.service_type, a.customer_name, a.appointment_date, a.status, a.estimated_cost, a.actual_cost])];
            const csvContent = rows.map(row => row.map(value => {
              const text = String(value ?? '');
              const escaped = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
              return `"${escaped.replaceAll('"', '""')}"`;
            }).join(',')).join('\r\n');
            const element = document.createElement('a');
            element.setAttribute('href', 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvContent));
            element.setAttribute('download', `data-${Date.now()}.csv`);
            element.style.display = 'none';
            document.body.appendChild(element);
            element.click();
            document.body.removeChild(element);
          }}>📊 Download Data (CSV)</button>
          <button className="btn btn-secondary" onClick={() => loadAllData()}>🔄 Refresh Data</button>
          <button className="btn btn-primary" onClick={openCreateAppointment}>+ New Appointment</button>
        </div>
      </div>
    );
  };

  const renderMechanicsSection = () => {
    return (
      <div className="admin-content">
        <div className="section-header">
          <h1 className="page-title">Mechanics Management</h1>
          <button className="btn btn-primary" onClick={() => {
            setEditMechanicForm({ id: null, name: '', email: '', phone: '' });
            setShowEditMechanic(true);
          }}>+ Add Mechanic</button>
        </div>
        {error && <div className="error-message">{error}</div>}
        
        <div className="mechanics-grid">
          {mechanics.length === 0 ? (
            <p className="no-data">No mechanics found. Add one to get started.</p>
          ) : (
            mechanics.map(mechanic => (
              <div key={mechanic.id} className="mechanic-card">
                <h3>{mechanic.name}</h3>
                <p className="muted">{mechanic.specialties && mechanic.specialties.length
                  ? mechanic.specialties.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' · ')
                  : 'General Mechanic'}</p>
                <p className="muted">{mechanic.accepting_jobs === false ? 'Not accepting new work' : 'Accepting jobs'}</p>
                <div className="mechanic-info">
                  <span>📞 {mechanic.phone || 'N/A'}</span>
                  <span>📧 {mechanic.email || 'N/A'}</span>
                </div>
                <div className="mechanic-actions">
                  <button className="btn btn-sm btn-secondary" onClick={() => openEditMechanic(mechanic)}>Edit</button>
                  <button className="btn btn-sm btn-secondary" onClick={async () => {
                    try {
                      setLoading(true);
                      const res = await mechanicsAPI.getAppointments(mechanic.id);
                       setMechanicJobs({ mechanic: mechanic.name, appointments: res.data });
                    } catch (err) {
                      setError(err.response?.data?.error || 'Failed to load mechanic jobs');
                    } finally {
                      setLoading(false);
                    }
                   }}>View Jobs</button>
                  <button className="btn btn-sm btn-danger" onClick={async () => {
                    if (!window.confirm(`Remove ${mechanic.name} and unassign their jobs?`)) return;
                    try {
                      await usersAPI.delete(mechanic.id);
                      setSuccess('Mechanic removed.');
                      await loadAllData();
                    } catch (err) { setError(err.message); }
                  }}>Remove</button>
                </div>
              </div>
            ))
          )}
        </div>

        {pendingMechanics.length > 0 && (
          <div className="mechanics-grid" style={{ marginTop: 24 }}>
            <div className="section-header">
              <h2 style={{ fontSize: '1.4rem', marginBottom: 12 }}>⏳ Pending Mechanic Registrations</h2>
              <p className="muted">Mechanics who signed up and await your approval before they can sign in.</p>
            </div>
            {pendingMechanics.map(mech => (
              <div key={mech.id} className="mechanic-card">
                <h3>{mech.name}</h3>
                <p className="muted">{mech.email}</p>
                <p className="muted">📞 {mech.phone || 'N/A'} · {mech.specialties?.length ? mech.specialties.join(', ') : 'general'}</p>
                <p className="muted" style={{ fontSize: '0.85rem', color: '#684905' }}>Registered {new Date(mech.created_at).toLocaleDateString()}</p>
                <div className="mechanic-actions">
                  <button className="btn btn-sm btn-success" onClick={async () => {
                    try {
                      setLoading(true);
                      await usersAPI.reviewMechanic(mech.id, 'approve');
                      setSuccess(`${mech.name} approved.`);
                      await loadAllData();
                    } catch (err) { setError(err.message || 'Failed to approve'); }
                    finally { setLoading(false); }
                  }}>Approve</button>
                  <button className="btn btn-sm btn-danger" onClick={async () => {
                    try {
                      setLoading(true);
                      await usersAPI.reviewMechanic(mech.id, 'reject');
                      setSuccess(`${mech.name} rejected.`);
                      await loadAllData();
                    } catch (err) { setError(err.message || 'Failed to reject'); }
                    finally { setLoading(false); }
                  }}>Reject</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderContent = () => {
    if (loading && activeMenu === 'dashboard') {
      return (
        <div className="admin-content">
          <div className="loading-spinner">
            <div>Loading Dashboard...</div>
          </div>
        </div>
      );
    }

    switch(activeMenu) {
      case 'appointments':
        return (
          <div className="admin-content">
            <div className="section-header">
              <h1 className="page-title">Appointment Management</h1>
              <button className="btn btn-primary" onClick={openCreateAppointment}>
                + New Appointment
              </button>
            </div>
            
            {error && <div className="error-message">{error}</div>}
            {success && <div className="success-message">{success}</div>}
            
            {loading ? (
              <div className="loading-spinner">Loading appointments...</div>
            ) : (
              <div className="appointments-list">
                {appointments.length === 0 ? (
                  <p className="no-data">No appointments found. Create one to get started.</p>
                ) : (
                    appointments.map(appointment => (
                    <AppointmentCard
                      key={appointment.id}
                      appointment={{
                        id: appointment.id,
                        customerName: appointment.customer_name || 'N/A',
                        vehicle: `${appointment.make || ''} ${appointment.model || ''} ${appointment.year || ''}`.trim() || 'N/A',
                        service: appointment.service_type,
                        dateTime: appointment.appointment_date,
                        status: appointment.status,
                        mechanic: appointment.mechanic_name || 'Unassigned',
                        mechanic_id: appointment.mechanic_id || null,
                        estimatedCost: appointment.estimated_cost || null,
                        estimate_status: appointment.estimate_status || null,
                        required_skill: appointment.required_skill || null,
                        cancel_requested: appointment.cancel_requested || false,
                        cancel_request_reason: appointment.cancel_request_reason || null,
                        cancel_request_status: appointment.cancel_request_status || null,
                        mechanic_changed_date: appointment.mechanic_changed_date || null,
                        mechanic_change_reason: appointment.mechanic_change_reason || null,
                        mechanic_changed_by: appointment.mechanic_changed_by || null,
                        cancel_reason: appointment.cancel_reason || null,
                        canceled_by: appointment.canceled_by || null,
                        canceled_date: appointment.canceled_date || null
                      }}
                      onStatusUpdate={handleStatusUpdate}
                      userType="admin"
                      onView={(apt) => setSelectedAppointment(apt)}
                    />
                  ))
                )}
              </div>
            )}
          </div>
        );

      case 'inventory':
        return (
          <div className="admin-content">
            <div className="section-header">
              <h1 className="page-title">Inventory Management</h1>
              <button className="btn btn-primary" onClick={() => setShowAddItemForm(true)}>
                + Add Item
              </button>
            </div>
            {error && <div className="error-message">{error}</div>}
            {success && <div className="success-message">{success}</div>}
            
            {loading ? (
              <div className="loading-spinner">Loading inventory...</div>
            ) : (
              <div className="inventory-section">
                <div className="card">
                  <div className="filter-bar">
                    <input type="search" aria-label="Search inventory" placeholder="Search by name, SKU or category" value={search} onChange={event => setSearch(event.target.value)} />
                    <label className="check-control"><input type="checkbox" checked={lowStockOnly} onChange={event => setLowStockOnly(event.target.checked)} /> Low stock only</label>
                    {selectedItems.size > 0 && <button className="btn btn-danger" onClick={handleBulkRemove}>Remove selected ({selectedItems.size})</button>}
                  </div>
                  <div className="inventory-table">
                    <table>
                      <thead>
                        <tr>
                          <th><input type="checkbox" aria-label="Select all visible parts" checked={allVisibleSelected} onChange={toggleSelectAll} /></th>
                          <th>Part Name</th>
                          <th>Category</th>
                          <th>Quantity</th>
                          <th>Min Stock</th>
                          <th>Price</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleInventory.length === 0 ? (
                          <tr><td colSpan="7" className="no-data">No matching inventory items</td></tr>
                        ) : (
                          visibleInventory.map(item => (
                            <tr key={item.id}>
                              <td><input type="checkbox" aria-label={`Select ${item.name}`} checked={selectedItems.has(item.id)} onChange={() => toggleSelectItem(item.id)} /></td>
                              <td>{item.name}</td>
                              <td><span className="category-badge">{item.category}</span></td>
                              <td>
                                <div className="quantity-control">
                                    <button onClick={() => {
                                       const v = Number(qtyInputs[item.id] ?? 1);
                                      handleUpdateQuantity(item.id, -v);
                                    }} disabled={loading}>−</button>
                                    <span className="qty-display">{item.quantity}</span>
                                    <button onClick={() => {
                                       const v = Number(qtyInputs[item.id] ?? 1);
                                      handleUpdateQuantity(item.id, v);
                                    }} disabled={loading}>+</button>
                                    <input
                                       type="number"
                                       aria-label={`Quantity adjustment for ${item.name}`}
                                       min="0"
                                      className="qty-input"
                                      value={qtyInputs[item.id] ?? 1}
                                      onChange={(e) => handleQtyInputChange(item.id, e.target.value)}
                                      style={{ width: 80, marginLeft: 8 }}
                                    />
                                    <button className="btn btn-sm" onClick={() => handleSetQuantity(item.id)} disabled={loading} style={{ marginLeft: 8 }}>Set</button>
                                  </div>
                              </td>
                              <td>{item.min_stock ?? '—'}</td>
                              <td>${item.price}</td>
                              <td>
                                <button className="btn btn-danger btn-sm" style={{ marginLeft: 8 }} onClick={() => handleRemoveItem(item.id)}>Remove</button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        );

      case 'mechanics':
        return renderMechanicsSection();

      case 'pending':
        return renderMechanicsSection();

      case 'reports':
        return renderReportsSection();
      case 'parts':
        return <section className="admin-content">
          <h1 className="page-title">Parts Requests</h1>
          <div className="appointments-list">
            {parts.length === 0 && <p className="no-data">No parts have been requested.</p>}
            {parts.map(part => <article className="appointment-card" key={part.id}>
              <div className="appointment-header">
                <div><h3>{part.items}</h3><p className="muted">#{part.appointment_id} · {part.service_type} · {part.mechanic_name || 'Former mechanic'}</p></div>
                <span className={`status-badge status-${part.status}`}>{part.status}</span>
              </div>
              <p>{part.quantity} unit(s) · ${Number(part.cost).toFixed(2)} · {part.canceled_reason || part.notes || 'No notes'}</p>
              {['pending', 'ordered'].includes(part.status) &&
                <button className="btn btn-primary" onClick={async () => {
                  try {
                    await partsAPI.update(part.id, { status: part.status === 'pending' ? 'ordered' : 'received' });
                    await loadAllData();
                  } catch (err) { setError(err.message); }
                }}>{part.status === 'pending' ? 'Mark ordered' : 'Mark received'}</button>}
            </article>)}
          </div>
        </section>;

      case 'dashboard':
      default:
        const mechanicsCount = mechanics.length;

        return (
          <div className="admin-content">
            <h1 className="page-title">Admin Dashboard</h1>
            
            {error && <div className="error-message">{error}</div>}
            
            <div className="stats-grid">
              <div className="stat-card" onClick={() => setActiveMenu('appointments')} style={{cursor: 'pointer'}}>
                <div className="stat-label">📅 Appointments</div>
                <p className="stat-number">{appointments.length}</p>
              </div>
              
              <div className="stat-card" onClick={() => setActiveMenu('inventory')} style={{cursor: 'pointer'}}>
                <div className="stat-label">📦 Inventory Items</div>
                <p className="stat-number">{inventory.length}</p>
              </div>
              
              <div className="stat-card">
                <div className="stat-label">💰 Revenue</div>
                <p className="stat-number">${totalRevenue.toFixed(2)}</p>
              </div>
              
              <div className="stat-card">
                <div className="stat-label">👥 Active Mechanics</div>
                <p className="stat-number">{mechanicsCount}</p>
              </div>
            </div>

            <div className="recent-activity">
              <h3>📝 Recent Appointments</h3>
              <div className="activity-list">
                {appointments.slice(0, 5).map(apt => (
                  <div key={apt.id} className="activity-item">
                    <div className="activity-content">
                      <div className="activity-service"><strong>{apt.service_type}</strong></div>
                      <div className="activity-customer">👤 {apt.customer_name || 'Unknown'}</div>
                      <div className="activity-meta">📅 {new Date(apt.appointment_date).toLocaleDateString()} · {new Date(apt.appointment_date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
                    </div>
                  <span className={`status-badge status-${apt.status}`}>
                       {statusLabel[apt.status]}
                    </span>
                  </div>
                ))}
                {appointments.length === 0 && <p className="no-data">No recent appointments</p>}
              </div>
            </div>
          </div>
        );
    }
  };

  return (
    <div className="admin-dashboard">
      <Navbar />
      <div className="dashboard-container">
        <Sidebar userType="admin" activeMenu={activeMenu} onMenuSelect={setActiveMenu} />
        <main className="content">
          {renderContent()}
        </main>
        {success && <Toast message={success} type="success" duration={2000} onClose={() => setSuccess('')} />}
        {error && <Toast message={error} type="error" duration={2000} onClose={() => setError('')} />}

        {selectedAppointment && (
          <Modal title="Appointment details" onClose={() => setSelectedAppointment(null)} error={error}>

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
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <p style={{ fontSize: 16, fontWeight: 600, color: '#2c3e50', margin: 0 }}>{selectedAppointment.mechanic || 'Unassigned'}</p>
                    <select aria-label="Assigned mechanic" disabled={['completed', 'cancelled'].includes(selectedAppointment.status)} className="form-control" value={selectedAppointment.mechanic_id || ''} onChange={(e) => setSelectedAppointment(prev => ({ ...prev, mechanic_id: e.target.value }))}>
                      <option value="">Unassigned</option>
                      {mechanics.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 24 }}>
                <div>
                  <p style={{ color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>Vehicle</p>
                  <p style={{ fontSize: 16, fontWeight: 600, color: '#2c3e50' }}>🚗 {selectedAppointment.vehicle || 'N/A'}</p>
                </div>
                <div>
                  <p style={{ color: '#7f8c8d', fontSize: 12, textTransform: 'uppercase', marginBottom: 4, fontWeight: 600 }}>Estimated Cost</p>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input aria-label="Estimated cost" type="number" min="0" step="0.01" className="form-control" value={selectedAppointment.estimatedCost ?? ''} onChange={(e) => setSelectedAppointment(prev => ({ ...prev, estimatedCost: e.target.value }))} />
                    <button className="btn btn-primary" onClick={async () => { try { await appointmentsAPI.update(selectedAppointment.id, { mechanic_id: selectedAppointment.mechanic_id || null, estimated_cost: selectedAppointment.estimatedCost || null }); setSuccess('Appointment updated'); setSelectedAppointment(null); await loadAllData(); } catch (err) { setError(err.message || 'Failed to update appointment'); } }}>Save</button>
                  </div>
                  {selectedAppointment.estimate_status && (
                    <p style={{ marginTop: 6, fontSize: 12, color: selectedAppointment.estimate_status === 'approved' ? '#235a43' : selectedAppointment.estimate_status === 'declined' ? '#813541' : '#684905' }}>
                      <strong>Estimate:</strong> {selectedAppointment.estimate_status.replace(/_/g, ' ')}
                    </p>
                  )}
                  {selectedAppointment.estimate_status === 'requested' && (
                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                      <button className="btn btn-success" onClick={async () => { try { await appointmentsAPI.update(selectedAppointment.id, { estimate_status: 'approved' }); setSuccess('Estimate approved'); setSelectedAppointment(null); await loadAllData(); } catch (err) { setError(err.message || 'Failed to approve estimate'); } }}>Approve estimate</button>
                      <button className="btn btn-secondary" onClick={async () => { try { await appointmentsAPI.update(selectedAppointment.id, { estimate_status: 'declined' }); setSuccess('Estimate declined'); setSelectedAppointment(null); await loadAllData(); } catch (err) { setError(err.message || 'Failed to decline estimate'); } }}>Decline</button>
                    </div>
                  )}
                </div>
              </div>

              {/* Cancel request details + admin actions */}
              {selectedAppointment.cancel_requested || selectedAppointment.cancel_request_status === 'requested' ? (
                <div style={{ marginBottom: 16, padding: 12, backgroundColor: '#fff5f5', borderRadius: 6 }}>
                  <p style={{ margin: 0, fontWeight: 700 }}>Cancellation Request</p>
                  <p style={{ marginTop: 8 }}>{selectedAppointment.cancel_request_reason || 'No reason provided'}</p>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button className="btn btn-success" onClick={async () => { try { await appointmentsAPI.update(selectedAppointment.id, { cancel_request_status: 'approved' }); setSuccess('Cancel request approved - appointment cancelled'); setSelectedAppointment(null); await loadAllData(); } catch (err) { setError(err.response?.data?.error || 'Failed to approve cancel request'); } }}>Approve</button>
                    <button className="btn btn-secondary" onClick={async () => { try { await appointmentsAPI.update(selectedAppointment.id, { cancel_request_status: 'denied' }); setSuccess('Cancel request denied'); setSelectedAppointment(null); await loadAllData(); } catch (err) { setError(err.response?.data?.error || 'Failed to deny cancel request'); } }}>Deny</button>
                  </div>
                </div>
              ) : null}

              {selectedAppointment.mechanic_changed_date && (
                <div style={{ marginBottom: 16, padding: 12, backgroundColor: '#d1ecf1', borderRadius: 6, borderLeft: '4px solid #0c5460' }}>
                  <p style={{ margin: 0, fontWeight: 700, color: '#0c5460' }}>👤 Mechanic Change History</p>
                  <p style={{ marginTop: 8, color: '#0c5460' }}><strong>Reason:</strong> {selectedAppointment.mechanic_change_reason || 'N/A'}</p>
                  <p style={{ margin: 0, fontSize: 12, color: '#0c5460' }}>Changed by: {selectedAppointment.mechanic_changed_by} on {new Date(selectedAppointment.mechanic_changed_date).toLocaleDateString()}</p>
                </div>
              )}

              {selectedAppointment.status?.toLowerCase() === 'cancelled' && selectedAppointment.canceled_by && (
                <div style={{ marginBottom: 16, padding: 12, backgroundColor: '#f8d7da', borderRadius: 6, borderLeft: '4px solid #721c24' }}>
                  <p style={{ margin: 0, fontWeight: 700, color: '#721c24' }}>✕ Job Cancellation</p>
                  <p style={{ marginTop: 8, color: '#721c24' }}><strong>Reason:</strong> {selectedAppointment.cancel_reason || 'No reason provided'}</p>
                  <p style={{ margin: 0, fontSize: 12, color: '#721c24' }}>Canceled by: {selectedAppointment.canceled_by} on {new Date(selectedAppointment.canceled_date).toLocaleDateString()}</p>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button className="btn btn-secondary" onClick={() => setSelectedAppointment(null)}>Close</button>
              </div>
          </Modal>
        )}
        {showCreateAppointment && (
          <Modal title="Create appointment" onClose={() => setShowCreateAppointment(false)} error={error}>
              <form onSubmit={handleCreateAppointmentSubmit}>
                <div className="form-group">
                  <label>Customer *</label>
                  <select required aria-label="Customer" className="form-control" value={createForm.customer_id} onChange={(e) => setCreateForm(prev => ({ ...prev, customer_id: e.target.value, vehicle_id: '' }))}>
                    <option value="">Select customer</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.name} • {c.email}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Vehicle *</label>
                  <select required aria-label="Vehicle" className="form-control" value={createForm.vehicle_id} onChange={(e) => setCreateForm(prev => ({ ...prev, vehicle_id: e.target.value }))}>
                    <option value="">Select vehicle</option>
                    {vehiclesList.filter(v => String(v.owner_id) === createForm.customer_id).map(v => <option key={v.id} value={v.id}>{v.make} {v.model} {v.year} ({v.license_plate})</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label>Service Type *</label>
                  <input required aria-label="Service type" className="form-control" value={createForm.service_type} onChange={(e) => setCreateForm(prev => ({ ...prev, service_type: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label>Preferred Date *</label>
                  <input required aria-label="Preferred date" type="datetime-local" className="form-control" value={createForm.appointment_date} onChange={(e) => setCreateForm(prev => ({ ...prev, appointment_date: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label>Estimated Cost</label>
                  <input type="number" min="0" step="0.01" aria-label="Estimated cost" className="form-control" value={createForm.estimated_cost} onChange={(e) => setCreateForm(prev => ({ ...prev, estimated_cost: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label>Assign Mechanic</label>
                  <select className="form-control" value={createForm.mechanic_id} onChange={(e) => setCreateForm(prev => ({ ...prev, mechanic_id: e.target.value }))}>
                    <option value="">Unassigned</option>
                    {mechanics.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name} {(m.specialties && m.specialties.length ? `(skills: ${m.specialties.join(', ')})` : '(general)')}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label>Notes</label>
                  <textarea className="form-control" value={createForm.description} onChange={(e) => setCreateForm(prev => ({ ...prev, description: e.target.value }))} />
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button className="btn btn-secondary" type="button" onClick={() => setShowCreateAppointment(false)}>Cancel</button>
                  <button className="btn btn-primary" type="submit" disabled={loading}>Create</button>
                </div>
              </form>
          </Modal>
        )}
        {showAddItemForm && (
          <Modal title="Add inventory item" onClose={() => setShowAddItemForm(false)} error={error}>
              <form onSubmit={handleAddItemSubmit}>
                <div className="form-group">
                  <label>Name</label>
                  <input className="form-control" value={formData.name} onChange={(e) => setFormData(f => ({ ...f, name: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label>Part Number</label>
                  <input className="form-control" value={formData.part_number} onChange={(e) => setFormData(f => ({ ...f, part_number: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label>Category</label>
                  <input className="form-control" value={formData.category} onChange={(e) => setFormData(f => ({ ...f, category: e.target.value }))} />
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Quantity</label>
                    <input type="number" className="form-control" value={formData.quantity} onChange={(e) => setFormData(f => ({ ...f, quantity: Number(e.target.value) }))} />
                  </div>
                  <div className="form-group">
                    <label>Min Stock</label>
                    <input type="number" className="form-control" value={formData.min_stock} onChange={(e) => setFormData(f => ({ ...f, min_stock: Number(e.target.value) }))} />
                  </div>
                  <div className="form-group">
                    <label>Price</label>
                    <input type="number" step="0.01" className="form-control" value={formData.price} onChange={(e) => setFormData(f => ({ ...f, price: Number(e.target.value) }))} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button className="btn btn-secondary" type="button" onClick={() => setShowAddItemForm(false)}>Cancel</button>
                  <button className="btn btn-primary" type="submit" disabled={loading}>Add Item</button>
                </div>
              </form>
          </Modal>
        )}
        {mechanicJobs && (
          <Modal title={`${mechanicJobs.mechanic} · Assigned jobs`} onClose={() => setMechanicJobs(null)}>
              {mechanicJobs.appointments.map(job => <div className="activity-item" key={job.id}>
                <span>{job.service_type} · {new Date(job.appointment_date).toLocaleDateString()}</span>
                <span className={`status-badge status-${job.status}`}>{statusLabel[job.status]}</span>
              </div>)}
              {!mechanicJobs.appointments.length && <p className="no-data">No assigned jobs.</p>}
              <button className="btn btn-secondary" onClick={() => setMechanicJobs(null)}>Close</button>
          </Modal>
        )}

        {/* Edit Mechanic Modal */}
        {showEditMechanic && (
          <Modal title={editMechanicForm.id ? 'Edit mechanic' : 'Add mechanic'} onClose={() => setShowEditMechanic(false)} error={error}>
              <form onSubmit={handleEditMechanicSubmit}>
                <div className="form-group">
                  <label>Name</label>
                  <input className="form-control" value={editMechanicForm.name} onChange={(e) => setEditMechanicForm(f => ({ ...f, name: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label>Email</label>
                  <input type="email" className="form-control" value={editMechanicForm.email} onChange={(e) => setEditMechanicForm(f => ({ ...f, email: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label>Phone</label>
                  <input className="form-control" value={editMechanicForm.phone} onChange={(e) => setEditMechanicForm(f => ({ ...f, phone: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label style={{ display: 'block', marginBottom: 6 }}>Specialties</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {MECHANIC_SPECIALTIES.map(specialty => (
                      <label key={specialty} className="check-control" style={{ marginBottom: 0 }}>
                        <input
                          type="checkbox"
                          checked={editMechanicForm.specialties.includes(specialty)}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...editMechanicForm.specialties, specialty]
                              : editMechanicForm.specialties.filter(s => s !== specialty);
                            setEditMechanicForm(f => ({ ...f, specialties: next }));
                          }}
                        />
                        {specialty.charAt(0).toUpperCase() + specialty.slice(1)}
                      </label>
                    ))}
                  </div>
                </div>
                {!editMechanicForm.id && <div className="form-group">
                  <label htmlFor="mechanic-password">Initial password for a new account</label>
                  <input id="mechanic-password" type="password" minLength={8} autoComplete="new-password" value={editMechanicForm.password || ''} onChange={e => setEditMechanicForm(f => ({ ...f, password: e.target.value }))} />
                  <p className="help-text">Leave blank to promote an existing customer. Their password is preserved.</p>
                </div>}
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button className="btn btn-secondary" type="button" onClick={() => setShowEditMechanic(false)}>Cancel</button>
                  <button className="btn btn-primary" type="submit" disabled={loading}>Save</button>
                </div>
              </form>
          </Modal>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;
