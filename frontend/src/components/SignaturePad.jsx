/** Draw a signature with a finger, mouse or stylus. The value is a small PNG data URL. */
import { useEffect, useRef, useState } from "react";
import { Eraser, PenLine } from "lucide-react";
import { isDrawnSignature } from "../lib/constants";

const WIDTH = 600;
const HEIGHT = 180;

export function SignaturePad({ label, value = "", onChange, required, readOnly }) {
  const canvasRef = useRef(null);
  const drawing = useRef(null);
  const [inked, setInked] = useState(isDrawnSignature(value));
  const nativeRef = useRef(null);

  // Restores a saved signature, and clears the pad when the form is reset.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || drawing.current) return;
    const context = canvas.getContext("2d");
    if (!isDrawnSignature(value)) { context.clearRect(0, 0, WIDTH, HEIGHT); setInked(false); return; }
    const image = new Image();
    image.onload = () => { context.clearRect(0, 0, WIDTH, HEIGHT); context.drawImage(image, 0, 0, WIDTH, HEIGHT); setInked(true); };
    image.src = value;
  }, [value, readOnly]);
  useEffect(() => { nativeRef.current?.dispatchEvent(new Event("input", { bubbles: true })); }, [value]);

  if (readOnly) {
    return (
      <div className="signature signature-readonly">
        <span className="signature-label">{label}:</span>
        <span className="signature-view">{isDrawnSignature(value) ? <img src={value} alt={`${label}`} /> : <span>{value}</span>}</span>
      </div>
    );
  }

  const point = (event) => {
    const box = canvasRef.current.getBoundingClientRect();
    return [((event.clientX - box.left) / box.width) * WIDTH, ((event.clientY - box.top) / box.height) * HEIGHT];
  };
  const start = (event) => {
    event.preventDefault();
    canvasRef.current.setPointerCapture(event.pointerId);
    drawing.current = { last: point(event), length: 0 };
  };
  const move = (event) => {
    if (!drawing.current) return;
    const context = canvasRef.current.getContext("2d");
    const next = point(event);
    const [x, y] = drawing.current.last;
    context.strokeStyle = "#0b1b4d";
    context.lineCap = "round";
    context.lineJoin = "round";
    // A stylus reports pressure; a mouse or finger uses a steady line.
    context.lineWidth = event.pointerType === "pen" && event.pressure ? 1.5 + event.pressure * 4 : 3.2;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(...next);
    context.stroke();
    drawing.current = { last: next, length: drawing.current.length + Math.hypot(next[0] - x, next[1] - y) };
  };
  const stop = () => {
    if (!drawing.current) return;
    const drawn = drawing.current.length > 12 || inked; // A single dot is not a signature.
    drawing.current = null;
    if (!drawn) { canvasRef.current.getContext("2d").clearRect(0, 0, WIDTH, HEIGHT); return; }
    setInked(true);
    onChange(canvasRef.current.toDataURL("image/png"));
  };
  const clear = () => {
    canvasRef.current.getContext("2d").clearRect(0, 0, WIDTH, HEIGHT);
    setInked(false);
    onChange("");
  };

  return (
    <div className="ui-field signature">
      <span className="signature-label">{label}:</span>
      <div className="signature-box">
        <canvas ref={canvasRef} width={WIDTH} height={HEIGHT} role="img" aria-label={`${label}: draw your signature here`}
          onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} />
        {!inked && <span className="signature-hint no-print"><PenLine size={16} aria-hidden="true" /> Sign here with your finger, mouse or stylus</span>}
      </div>
      <button type="button" className="signature-clear no-print" onClick={clear} disabled={!inked}><Eraser size={15} aria-hidden="true" /> Clear signature</button>
      {/* Lets the shared form validator require a signature. */}
      <input ref={nativeRef} className="select-menu-native" data-validate="true" data-label={label} data-error="Sign in the signature box." tabIndex={-1} aria-hidden="true"
        required={required} value={isDrawnSignature(value) ? "signed" : ""} onChange={() => {}} onFocus={() => canvasRef.current?.scrollIntoView({ block: "center" })} />
    </div>
  );
}
