/** Wraps a document with a "Download PDF" button. */
import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { downloadPdf } from "../lib/documentPdf";
import { Button, useToast } from "./UI";

export function DownloadPanel({ filename, label = "Download PDF", widthMm, className = "", extra, children }) {
  const toast = useToast();
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try { await downloadPdf(ref.current.firstElementChild, filename, { widthMm }); }
    catch (err) { toast.error(err.message || "The download failed. Please try again."); }
    finally { setBusy(false); }
  };
  return (
    <div className={`download-panel ${className}`}>
      <div className="sheet-actions no-print">
        <Button variant="primary" icon={<Download size={16} />} loading={busy} onClick={download}>{label}</Button>
        {extra}
      </div>
      <div ref={ref} className="download-target">{children}</div>
    </div>
  );
}
