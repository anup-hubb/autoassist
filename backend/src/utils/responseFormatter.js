/**
 * Standard API Response Formatter
 * Ensures all API responses follow: { success: boolean, data?: object, error?: string }
 */

export const successResponse = (res, data = null, statusCode = 200, message = null) => {
  res.status(statusCode).json({
    success: true,
    data: data,
    timestamp: new Date().toISOString()
  });
};

export const errorResponse = (res, error, statusCode = 500, details = null) => {
  res.status(statusCode).json({
    success: false,
    error: error,
    ...(details && { details }),
    timestamp: new Date().toISOString()
  });
};

export const validationErrorResponse = (res, fieldErrors = {}) => {
  res.status(400).json({
    success: false,
    error: 'Validation failed',
    details: fieldErrors,
    timestamp: new Date().toISOString()
  });
};
