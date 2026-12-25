import React from 'react';

export const statusLabel = {
  pending: 'Pending', in_progress: 'In progress', completed: 'Completed', cancelled: 'Canceled'
};

export default function AppointmentCard({ appointment, onStatusUpdate, userType, onView, onReschedule, onRequestCancel }) {
  const { id, service, dateTime, status, estimatedCost, cancel_request_status } = appointment;
  const active = status === 'pending' || status === 'in_progress';
  const date = new Date(dateTime);
  return (
    <article className="appointment-card">
      <div className="appointment-header">
        <div>
          <p className="eyebrow">Job #{id}</p>
          <h3>{service}</h3>
          <p className="muted">{date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
        </div>
        <span className={`status-badge status-${status}`}>{statusLabel[status] || status}</span>
      </div>
      <dl className="appointment-details">
        <div><dt>Customer</dt><dd>{appointment.customerName}</dd></div>
        <div><dt>Vehicle</dt><dd>{appointment.vehicle}</dd></div>
        <div><dt>Mechanic</dt><dd>{appointment.mechanic}</dd></div>
        <div><dt>Estimate</dt><dd>{estimatedCost == null ? 'Not set' : `$${Number(estimatedCost).toFixed(2)}`}</dd></div>
      </dl>
      {cancel_request_status === 'requested' && <p className="request-note">Cancellation awaiting review</p>}
      <div className="appointment-actions">
        {userType === 'admin' && active && <>
          <button className="btn btn-primary" onClick={() => onStatusUpdate(id, status === 'pending' ? 'in_progress' : 'completed')}>
            {status === 'pending' ? 'Start service' : 'Mark complete'}
          </button>
          <button className="btn btn-danger" onClick={() => {
            if (window.confirm('Cancel this appointment?')) onStatusUpdate(id, 'cancelled');
          }}>Cancel service</button>
        </>}
        {userType === 'customer' && active && <>
          {status === 'pending' && <button className="btn btn-secondary" onClick={() => onReschedule(appointment)}>Reschedule</button>}
          {cancel_request_status !== 'requested' &&
            <button className="btn btn-danger" onClick={() => {
              const reason = window.prompt('Reason for requesting cancellation (optional):', '');
              if (reason !== null) onRequestCancel(appointment, reason);
            }}>Request cancellation</button>}
        </>}
        <button className="btn btn-secondary" onClick={() => onView(appointment)}>View details</button>
      </div>
    </article>
  );
}
