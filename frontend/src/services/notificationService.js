/**
 * Notification Service for Toast/Alert UI
 * Provides feedback to users for actions and errors
 */

class NotificationService {
  constructor() {
    this.notifications = [];
    this.listeners = [];
    this.nextId = 1;
  }

  /**
   * Subscribe to notification changes
   */
  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  /**
   * Notify all listeners of changes
   */
  notify() {
    this.listeners.forEach(listener => listener(this.notifications));
  }

  /**
   * Add a notification
   */
  add(message, type = 'info', duration = 5000) {
    const id = this.nextId++;
    const notification = {
      id,
      message,
      type, // 'success', 'error', 'warning', 'info'
      duration,
      timestamp: Date.now(),
    };

    this.notifications.push(notification);
    this.notify();

    // Auto-remove after duration
    if (duration > 0) {
      setTimeout(() => this.remove(id), duration);
    }

    return id;
  }

  /**
   * Show success notification
   */
  success(message, duration = 5000) {
    return this.add(message, 'success', duration);
  }

  /**
   * Show error notification
   */
  error(message, duration = 5000) {
    return this.add(message, 'error', duration);
  }

  /**
   * Show warning notification
   */
  warning(message, duration = 5000) {
    return this.add(message, 'warning', duration);
  }

  /**
   * Show info notification
   */
  info(message, duration = 5000) {
    return this.add(message, 'info', duration);
  }

  /**
   * Remove a notification
   */
  remove(id) {
    this.notifications = this.notifications.filter(n => n.id !== id);
    this.notify();
  }

  /**
   * Clear all notifications
   */
  clear() {
    this.notifications = [];
    this.notify();
  }

  /**
   * Get all notifications
   */
  getAll() {
    return [...this.notifications];
  }
}

export default new NotificationService();
