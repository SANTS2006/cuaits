import { isDrawnSignature } from "../lib/constants";
/** Shows an uploaded form or card picture with a student's details printed on it. */
import { useRef, useState } from "react";
import { FaDownload, FaPrint } from "../lib/icons";
import { QRCodeCanvas } from "qrcode.react";
import { mediaUrl } from "../lib/api";
import { downloadSheet, placementText, printSheet } from "../lib/sheet";
import { Button, useToast } from "./UI";

export const boxStyle = (item) => ({ left: `${item.x}%`, top: `${item.y}%`, width: `${item.w}%`, height: `${item.h}%` });
export const textStyle = (item) => ({
  fontSize: `${item.size}cqw`, color: item.color, fontWeight: item.bold ? 700 : 400, textAlign: item.align,
});

export function PlacementContent({ item, values }) {
  if (item.field === "photo") {
    return values.photo ? <img className="sheet-photo" src={mediaUrl(values.photo)} alt="" /> : null;
  }
  if (isDrawnSignature(values[item.field])) return <img className="sheet-signature" src={values[item.field]} alt="Signature" />;
  if (item.field === "qr") {
    return values.qr ? <QRCodeCanvas className="sheet-qr" value={values.qr} size={512} level="M" /> : null;
  }
  return <span style={textStyle(item)}>{placementText(item, values)}</span>;
}

export function TemplateSheet({ template, values, kind = "membership", actions = false, filename = "cuaits-document" }) {
  const toast = useToast();
  const sheetRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try { await downloadSheet(template, values, sheetRef.current, filename); }
    catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="sheet-wrap">
      {actions && (
        <div className="sheet-actions no-print">
          <Button variant="primary" icon={<FaPrint />} onClick={() => printSheet(sheetRef.current)}>Print</Button>
          <Button variant="outline" icon={<FaDownload />} loading={busy} onClick={download}>Download</Button>
        </div>
      )}
      <div ref={sheetRef} className={`sheet sheet-${kind}`}>
        {template.pages.map((page, index) => (
          <div key={page.image} className="sheet-page" style={{ "--ratio": page.width / page.height }}>
            <img className="sheet-background" src={mediaUrl(page.image)} alt={`Page ${index + 1}`} />
            {(template.placements || []).filter((p) => p.page === index).map((item) => (
              <div key={item.id} className="sheet-box" style={boxStyle(item)}><PlacementContent item={item} values={values} /></div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
