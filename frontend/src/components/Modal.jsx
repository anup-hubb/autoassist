import React, { useEffect, useId, useRef } from 'react';

export default function Modal({ title, onClose, children, error }) {
  const dialog = useRef(null);
  const titleId = useId();
  useEffect(() => { dialog.current.showModal(); }, []);

  return <dialog ref={dialog} className="modal-card native-dialog" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) onClose();
    }}>
    <h2 id={titleId}>{title}</h2>
    {error && <p className="error-message" role="alert">{error}</p>}
    {children}
  </dialog>;
}
