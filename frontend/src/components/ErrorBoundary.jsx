/**
 * ErrorBoundary Component
 * Catches React errors and displays user-friendly messages
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';

// Inner component that uses the hook
const ErrorBoundaryInner = ({ hasError, error, errorInfo, onReset, onGoHome }) => {
  if (hasError) {
    return (
      <div className="error-boundary">
        <div className="error-container">
          <div className="error-icon">⚠️</div>
          <h1>Something went wrong</h1>
          <p className="error-message">
            An unexpected error occurred. Please try again or contact support if the problem persists.
          </p>
          
          {process.env.NODE_ENV === 'development' && error && (
            <details className="error-details">
              <summary>Error Details (Development Only)</summary>
              <pre>{error.toString()}</pre>
              {errorInfo && (
                <pre>{errorInfo.componentStack}</pre>
              )}
            </details>
          )}

          <div className="error-actions">
            <button 
              onClick={onReset}
              className="btn btn-primary"
            >
              Try Again
            </button>
            <button 
              onClick={onGoHome}
              className="btn btn-secondary"
            >
              Go Home
            </button>
          </div>
        </div>
      </div>
    );
  }
  
  return null;
};

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { 
      hasError: false, 
      error: null,
      errorInfo: null 
    };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary] Error caught:', error, errorInfo);
    this.setState({
      error,
      errorInfo,
    });
  }

  resetError = () => {
    this.setState({ 
      hasError: false, 
      error: null,
      errorInfo: null 
    });
  };

  render() {
    if (this.state.hasError) {
      return (
        <ErrorBoundaryWrapper
          hasError={this.state.hasError}
          error={this.state.error}
          errorInfo={this.state.errorInfo}
          onReset={this.resetError}
        >
          {this.props.children}
        </ErrorBoundaryWrapper>
      );
    }

    return this.props.children;
  }
}

// Wrapper component that provides navigation
const ErrorBoundaryWrapper = ({ hasError, error, errorInfo, onReset, children }) => {
  const navigate = useNavigate();
  
  return (
    <>
      {hasError && (
        <ErrorBoundaryInner
          hasError={hasError}
          error={error}
          errorInfo={errorInfo}
          onReset={onReset}
          onGoHome={() => navigate('/')}
        />
      )}
      {!hasError && children}
    </>
  );
};

export default ErrorBoundary;
