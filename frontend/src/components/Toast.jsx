import React, { useEffect, useState } from 'react';
import notificationService from '../services/notificationService';

const Toast = ({ notification, onClose, message, type, duration }) => {
  // Support both new notification object shape and legacy props
  const note = notification || { id: 'legacy', message: message || '', type: type || 'info', duration };
  useEffect(() => {
    if (notification || !duration || type === 'error') return;
    const timer = setTimeout(() => onClose?.(), duration);
    return () => clearTimeout(timer);
  }, [notification, message, type, duration, onClose]);

  const handleClose = () => {
    if (onClose) onClose();
  };

  return (
    <div className={`toast toast-${note.type}`} role="status" aria-live="polite">
      <div className="toast-content">
        <div className="toast-icon" aria-hidden>
          {note.type === 'success' && '✓'}
          {note.type === 'error' && '✕'}
          {note.type === 'warning' && '!'}
          {note.type === 'info' && 'i'}
        </div>
        <div className="toast-message">{note.message}</div>
      </div>
      <button 
        className="toast-close" 
        onClick={handleClose}
        aria-label="Close notification"
      >
        ×
      </button>
    </div>
  );
};

export const ToastContainer = () => {
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    // Subscribe to notification changes
    const unsubscribe = notificationService.subscribe(setNotifications);
    return unsubscribe;
  }, []);

  return (
    <div className="toast-container">
      {notifications.map(notification => (
        <Toast
          key={notification.id}
          notification={notification}
          onClose={() => notificationService.remove(notification.id)}
        />
      ))}
    </div>
  );
};

export default Toast;
