/** A drag-and-drop file field with a preview. The real file input stays inside for forms and keyboards. */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FileText, ImageUp, Trash2, UploadCloud } from "lucide-react";

const sizeText = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export function FileDrop({ label, file = null, onFile, accept, required, disabled, maxMb, hint, preview = "", dataLabel, errorMessage, compact = false, busyText = "", className = "" }) {
  const id = useId();
  const inputRef = useRef(null);
  const [over, setOver] = useState(false);
  const local = useMemo(() => (file?.type?.startsWith("image/") ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => { if (local) URL.revokeObjectURL(local); }, [local]);
  // The form may clear the file after saving; the input has to forget it too.
  useEffect(() => { if (!file && inputRef.current) inputRef.current.value = ""; }, [file]);
  const image = local || (!file ? preview : "");

  const drop = (event) => {
    event.preventDefault();
    setOver(false);
    const dropped = event.dataTransfer.files?.[0];
    if (!dropped || disabled) return;
    const holder = new DataTransfer();
    holder.items.add(dropped);
    inputRef.current.files = holder.files;
    inputRef.current.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const remove = () => {
    inputRef.current.value = "";
    onFile(null);
  };

  return (
    <div className={`ui-field file-drop ${compact ? "file-drop-compact" : ""} ${className}`}>
      {label && <span className="ui-field-label">{label}</span>}
      <label className={`file-drop-zone ${over ? "is-over" : ""} ${file ? "has-file" : ""} ${disabled ? "is-disabled" : ""}`} htmlFor={id}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
        <span className="file-drop-art">
          {image ? <img src={image} alt="" /> : file ? <FileText size={26} aria-hidden="true" /> : accept?.includes("image") && !accept.includes(".pdf") ? <ImageUp size={26} aria-hidden="true" /> : <UploadCloud size={26} aria-hidden="true" />}
        </span>
        <span className="file-drop-text">
          <strong>{busyText || (file ? file.name : compact ? "Add photo" : "Drag a file here, or browse")}</strong>
          <small>{file ? `${sizeText(file.size)} · Select to replace` : hint || (maxMb ? `Up to ${maxMb} MB` : "")}</small>
        </span>
        <input ref={inputRef} id={id} type="file" className="file-drop-input" accept={accept} required={required} disabled={disabled}
          data-max-mb={maxMb} data-label={dataLabel || label} data-error={errorMessage} aria-label={dataLabel || label || "Choose a file"}
          onChange={(e) => onFile(e.target.files?.[0] || null)} />
      </label>
      {file && <button type="button" className="file-drop-remove" onClick={remove}><Trash2 size={14} aria-hidden="true" /> Remove file</button>}
    </div>
  );
}
