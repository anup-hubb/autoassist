/**
 * Schema validation for API requests
 * Uses joi for robust input validation
 */

export const validationSchemas = {
  // Auth schemas
  register: {
    email: { type: 'string', maxLength: 255, pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$', required: true },
    password: { type: 'string', minLength: 8, required: true },
    name: { type: 'string', minLength: 2, maxLength: 100, required: true },
    phone: { type: 'string', maxLength: 20, pattern: '^[\\d\\-\\+\\(\\)\\s]*$' }
  },

  login: {
    email: { type: 'string', maxLength: 255, pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$', required: true },
    password: { type: 'string', required: true }
  },
  changePassword: {
    currentPassword: { type: 'string', required: true },
    newPassword: { type: 'string', minLength: 8, required: true }
  },

  // Appointment schemas
  createAppointment: {
    vehicle_id: { type: 'number', required: true },
    service_type: { type: 'string', minLength: 2, maxLength: 100, required: true },
    description: { type: 'string', maxLength: 1000 },
    appointment_date: { type: 'string', format: 'date-time', required: true },
    estimated_cost: { type: 'number', minimum: 0 }
  },

  updateAppointment: {
    service_type: { type: 'string', minLength: 2, maxLength: 100 },
    description: { type: 'string', maxLength: 1000 },
    appointment_date: { type: 'string', format: 'date-time' },
    estimated_cost: { type: 'number', minimum: 0 },
    actual_cost: { type: 'number', minimum: 0 },
    status: { type: 'string', enum: ['pending', 'confirmed', 'in-progress', 'completed', 'cancelled'] },
    cancel_reason: { type: 'string', maxLength: 500 },
    mechanic_id: { type: 'number' }
  },

  // Vehicle schemas
  createVehicle: {
    make: { type: 'string', minLength: 1, maxLength: 50, required: true },
    model: { type: 'string', minLength: 1, maxLength: 50, required: true },
    year: { type: 'number', minimum: 1900, maximum: 2100, required: true },
    license_plate: { type: 'string', minLength: 1, maxLength: 20, required: true },
    vin: { type: 'string', minLength: 17, maxLength: 17 }
  },

  // Inventory schemas
  createInventoryItem: {
    part_name: { type: 'string', minLength: 2, maxLength: 100, required: true },
    part_number: { type: 'string', minLength: 1, maxLength: 50, required: true },
    quantity: { type: 'number', minimum: 0, required: true },
    unit_cost: { type: 'number', minimum: 0, required: true },
    supplier: { type: 'string', maxLength: 100 }
  }
};

/**
 * Simple validation function without external dependencies
 * Can be replaced with Joi later
 */
export const validateInput = (data, schema) => {
  const errors = {};

  for (const [field, rules] of Object.entries(schema)) {
    const value = data[field];

    // Check required fields
    if (rules.required && (value === undefined || value === null || value === '')) {
      errors[field] = `${field} is required`;
      continue;
    }

    if (value === undefined || value === null) continue;

    // Type validation
    if (rules.type && typeof value !== rules.type) {
      errors[field] = `${field} must be of type ${rules.type}`;
      continue;
    }

    // String validations
    if (typeof value === 'string') {
      if (rules.minLength && value.length < rules.minLength) {
        errors[field] = `${field} must be at least ${rules.minLength} characters`;
      }
      if (rules.maxLength && value.length > rules.maxLength) {
        errors[field] = `${field} must be at most ${rules.maxLength} characters`;
      }
      if (rules.pattern && !new RegExp(rules.pattern).test(value)) {
        errors[field] = `${field} format is invalid`;
      }
      if (rules.enum && !rules.enum.includes(value)) {
        errors[field] = `${field} must be one of: ${rules.enum.join(', ')}`;
      }
    }

    // Number validations
    if (typeof value === 'number') {
      if (rules.minimum !== undefined && value < rules.minimum) {
        errors[field] = `${field} must be at least ${rules.minimum}`;
      }
      if (rules.maximum !== undefined && value > rules.maximum) {
        errors[field] = `${field} must be at most ${rules.maximum}`;
      }
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
};

/**
 * Middleware to validate request body
 */
export const validateRequest = (schemaName) => {
  return (req, res, next) => {
    const schema = validationSchemas[schemaName];
    if (!schema) {
      return next(); // Skip if schema doesn't exist
    }

    const body = req.body ?? {};
    if (typeof body.email === 'string') body.email = body.email.trim();
    if (typeof body.name === 'string') body.name = body.name.trim();
    const validation = validateInput(body, schema);
    if (!validation.valid) {
      return res.status(400).json({
        status: 'error',
        message: 'Validation failed',
        errors: validation.errors,
        timestamp: new Date().toISOString()
      });
    }

    next();
  };
};
