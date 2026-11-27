/** The app's own confirmation dialog: `if (!(await confirm({ title, message }))) return;` */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleHelp, Trash2 } from "lucide-react";

const ConfirmContext = createContext(null);
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null);
  const cancelRef = useRef(null);
  const boxRef = useRef(null);

  const confirm = useCallback((options) => new Promise((resolve) => setRequest({ danger: true, confirmLabel: "Delete", ...options, resolve })), []);
  const answer = useCallback((value) => {
    setRequest((current) => { current?.resolve(value); return null; });
  }, []);

  useEffect(() => {
    if (!request) return undefined;
    const before = document.activeElement;
    cancelRef.current?.focus();
    const keys = (event) => {
      if (event.key === "Escape") { event.stopPropagation(); answer(false); }
      if (event.key !== "Tab") return;
      // Keeps keyboard focus inside the dialog.
      const buttons = [...boxRef.current.querySelectorAll("button")];
      const next = (buttons.indexOf(document.activeElement) + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
      event.preventDefault();
      buttons[next].focus();
    };
    document.addEventListener("keydown", keys, true);
    return () => { document.removeEventListener("keydown", keys, true); before?.focus?.(); };
  }, [request, answer]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && createPortal(
        <div className="confirm-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) answer(false); }}>
          <div ref={boxRef} className="confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-message">
            <span className={`confirm-icon ${request.danger ? "is-danger" : ""}`}>
              {request.danger ? <Trash2 size={26} aria-hidden="true" /> : <CircleHelp size={26} aria-hidden="true" />}
            </span>
            <h2 id="confirm-title">{request.title}</h2>
            <p id="confirm-message">{request.message}</p>
            <div className="confirm-actions">
              <button ref={cancelRef} type="button" className="ui-btn ui-btn-outline ui-btn-md" onClick={() => answer(false)}>Cancel</button>
              <button type="button" className={`ui-btn ui-btn-md ${request.danger ? "ui-btn-danger" : "ui-btn-primary"}`} onClick={() => answer(true)}>{request.confirmLabel}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </ConfirmContext.Provider>
  );
}
