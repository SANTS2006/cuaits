import { isDrawnSignature } from "./constants";
/** Data and export helpers for picture templates (registration form and ID card). */
import { API_URL } from "./api";
import { anyToken } from "./session";

export const hasTemplate = (definition) => Boolean(definition?.template?.pages?.length);

/** Extra values that can be placed besides the configured form fields. */
const EXTRA = {
  membership: [
    ["interestOther", "Other interest"], ["memberNumber", "Official: membership number"], ["approvedBy", "Official: approved by"],
    ["officialPosition", "Official: position"], ["officialSignature", "Official: signature"], ["officialDate", "Official: date"],
  ],
  nomination: [
    ["formNumber", "Official: form reference"], ["academicYear", "Academic year"],
  ],
  idCard: [["memberNumber", "Membership number"], ["expiryDate", "Expiry date"], ["qr", "Verification QR code"]],
};

export function placeableFields(definition, key) {
  const own = (definition?.fields || []).filter((f) => f.enabled !== false).map((f) => ({ id: f.id, label: f.label, type: f.type, options: f.options || [] }));
  const extra = EXTRA[key].filter(([id]) => !own.some((f) => f.id === id)).map(([id, label]) => ({ id, label, type: id === "qr" ? "qr" : "text", options: [] }));
  return [...own, ...extra];
}

const expiry = (academicYear, chosen) => {
  if (chosen) return chosen.split("-").reverse().join("/");
  const end = String(academicYear || "").split("/")[1];
  return end ? `31/07/${end}` : "";
};

/** Maps a student record to { fieldId: value }. */
export function sheetValues(student = {}, definition, overrides = {}) {
  const card = student.idCard || {};
  const official = student.officialUse || {};
  const values = { ...student };
  for (const [key, value] of Object.entries(card)) if (value) values[key] = value;
  const custom = student.customFields || {};
  for (const f of definition?.fields || []) {
    if (custom[f.id]) values[f.id] = custom[f.id].value;
    else if (!values[f.id]) values[f.id] = Object.values(custom).find((c) => c.label.toLowerCase() === f.label.toLowerCase())?.value || "";
  }
  const memberNumber = student.memberNumber || card.memberNumber || official.memberNumber || "";
  return {
    ...values,
    memberNumber,
    approvedBy: official.approvedBy || "",
    officialPosition: official.position || "",
    officialSignature: official.signature || "",
    officialDate: official.date || "",
    expiryDate: expiry(values.academicYear, card.expiryDate || definition?.expiryDate),
    qr: memberNumber ? `${window.location.origin}/verify/${encodeURIComponent(memberNumber)}` : "",
    ...overrides,
  };
}

export const SAMPLE_STUDENT = {
  cgpa: "3.8", positionsHeld: "Class representative", vision: "A stronger and more active association.", manifesto: "Mentoring, workshops and open accounts.", formNumber: "PNF-2026-SAMPLE",
  fullName: "Aminata Sample Kamara", firstName: "Aminata", middleName: "Sample", surname: "Kamara", yearOfAdmission: "2024", sex: "Female", maritalStatus: "Single", dateOfBirth: "2003-05-14", nationality: "Sierra Leonean",
  religion: "Christianity", studentId: "CU-2024-0001", programme: "BSc Information Technology", level: "2", modeOfStudy: "Full-time",
  universityEmail: "aminata.kamara@central.edu.sl", phone: "+232 76 000 000", alternativePhone: "+232 77 000 000",
  address: "12 Campus Road, Mile 91", nextOfKinName: "Mohamed Kamara",
  nextOfKinRelationship: "Brother", nextOfKinPhone: "+232 78 000 000", interests: ["Web Development", "Cybersecurity"],
  skills: "JavaScript, networking", motivation: "I want to learn and serve the IT student community.",
  signature: "Aminata Kamara", declarationDate: "2026-09-01", academicYear: "2026/2027", position: "Member",
  memberNumber: "CUAITS-2026-0001",
  officialUse: { approvedBy: "Executive Name", position: "Secretary", signature: "E. Name", date: "2026-09-02" },
};

export const displayValue = (value) => (Array.isArray(value) ? value.join(", ") : String(value ?? ""));

/** What a text placement prints: the value itself, or a tick when it matches a chosen option. */
export function placementText(placement, values) {
  const value = values[placement.field];
  if (!placement.match) return displayValue(value);
  const list = Array.isArray(value) ? value : [value];
  return list.some((item) => String(item ?? "").toLowerCase() === placement.match.toLowerCase()) ? "✓" : "";
}

const loadImage = (src) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error("A picture could not be loaded."));
  image.src = src;
});

/** Stored pictures are fetched through the API so the canvas is allowed to export them. */
async function loadStored(path) {
  if (!path.startsWith("/uploads/")) return loadImage(path);
  const response = await fetch(`${API_URL}/media-file?path=${encodeURIComponent(path)}`, { headers: { Authorization: `Bearer ${anyToken()}` } });
  if (!response.ok) throw new Error("A picture could not be loaded.");
  const url = URL.createObjectURL(await response.blob());
  try { return await loadImage(url); }
  finally { URL.revokeObjectURL(url); }
}

const wrap = (context, text, width) => {
  const lines = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > width) { lines.push(line); line = word; }
      else line = next;
    }
    lines.push(line);
  }
  return lines;
};

/** Saves each template page, filled in, as a PNG. `root` is the rendered sheet (used for the QR code). */
export async function downloadSheet(template, values, root, filename) {
  for (const [index, page] of template.pages.entries()) {
    const background = await loadStored(page.image);
    const width = Math.min(2480, Math.max(1200, background.naturalWidth));
    const height = Math.round((width * background.naturalHeight) / background.naturalWidth);
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const context = canvas.getContext("2d");
    context.drawImage(background, 0, 0, width, height);
    for (const item of (template.placements || []).filter((p) => p.page === index)) {
      const [x, y, w, h] = [(item.x / 100) * width, (item.y / 100) * height, (item.w / 100) * width, (item.h / 100) * height];
      if (item.field === "photo") {
        if (!values.photo) continue;
        const photo = await loadStored(String(values.photo).startsWith("blob:") ? values.photo : String(values.photo));
        const scale = Math.max(w / photo.naturalWidth, h / photo.naturalHeight);
        const [sw, sh] = [w / scale, h / scale];
        context.drawImage(photo, (photo.naturalWidth - sw) / 2, (photo.naturalHeight - sh) / 2, sw, sh, x, y, w, h);
      } else if (isDrawnSignature(values[item.field])) {
        const drawn = await loadImage(values[item.field]);
        const scale = Math.min(w / drawn.naturalWidth, h / drawn.naturalHeight);
        context.drawImage(drawn, x, y + (h - drawn.naturalHeight * scale) / 2, drawn.naturalWidth * scale, drawn.naturalHeight * scale);
      } else if (item.field === "qr") {
        const code = root?.querySelector("canvas");
        const side = Math.min(w, h);
        if (code) context.drawImage(code, x, y, side, side);
      } else {
        const text = placementText(item, values);
        if (!text) continue;
        const size = (item.size / 100) * width;
        context.save();
        context.beginPath();
        context.rect(x, y, w, h);
        context.clip();
        context.font = `${item.bold ? 700 : 400} ${size}px Arial, sans-serif`;
        context.fillStyle = item.color;
        context.textAlign = item.align;
        context.textBaseline = "middle";
        const lines = wrap(context, text, w);
        const lineHeight = size * 1.2;
        const top = y + Math.max(0, (h - lines.length * lineHeight) / 2) + lineHeight / 2;
        const left = item.align === "center" ? x + w / 2 : item.align === "right" ? x + w : x;
        lines.forEach((line, n) => context.fillText(line, left, top + n * lineHeight));
        context.restore();
      }
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    const url = URL.createObjectURL(blob);
    Object.assign(document.createElement("a"), { href: url, download: `${filename}${template.pages.length > 1 ? `-page-${index + 1}` : ""}.png` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Prints only the filled sheet. */
export async function printSheet(node) {
  if (!node) return;
  const copy = node.cloneNode(true);
  const originals = node.querySelectorAll("canvas");
  copy.querySelectorAll("canvas").forEach((canvas, i) => {
    const image = new Image();
    image.src = originals[i].toDataURL();
    image.className = "sheet-qr";
    canvas.replaceWith(image);
  });
  const holder = Object.assign(document.createElement("div"), { id: "print-root" });
  holder.appendChild(copy);
  document.body.appendChild(holder);
  document.body.classList.add("printing-sheet");
  await Promise.all([...holder.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));
  const done = () => {
    document.body.classList.remove("printing-sheet");
    holder.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

