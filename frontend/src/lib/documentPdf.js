/** Saves what is on screen (the registration form or ID card) as a PDF. */
import { API_URL } from "./api";
import { anyToken } from "./session";

const toDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

/** Stored pictures are fetched through the API, so the capture is allowed to include them. */
async function inlinePictures(node) {
  const originals = [];
  for (const image of node.querySelectorAll("img")) {
    const path = /\/uploads\/(?:templates|members|profiles)\/[\w-]+\.\w+/.exec(image.getAttribute("src") || "")?.[0];
    if (!path) continue;
    const response = await fetch(`${API_URL}/media-file?path=${encodeURIComponent(path)}`, { headers: { Authorization: `Bearer ${anyToken()}` } });
    if (!response.ok) throw new Error("A picture could not be loaded.");
    originals.push([image, image.src]);
    image.src = await toDataUrl(await response.blob());
    await image.decode().catch(() => {});
  }
  return () => originals.forEach(([image, src]) => { image.src = src; });
}

export async function downloadPdf(node, filename, { widthMm } = {}) {
  const [{ toPng }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
  node.classList.add("is-exporting");
  let restore = () => {};
  try {
    restore = await inlinePictures(node);
    const data = await toPng(node, { pixelRatio: 2, backgroundColor: "#ffffff", skipFonts: true, filter: (el) => !el.classList?.contains("no-print") });
    const image = new Image();
    image.src = data;
    await image.decode();
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 8;
    let width = widthMm || pageW - margin * 2;
    let height = (width * image.height) / image.width;
    // Something only a little taller than a page is shrunk to fit; longer documents continue on new pages.
    if (height > pageH - margin * 2 && height < (pageH - margin * 2) * 1.2) {
      width *= (pageH - margin * 2) / height;
      height = pageH - margin * 2;
    }
    const x = (pageW - width) / 2;
    const usable = pageH - margin * 2;
    for (let page = 0; page * usable < height - 0.5; page += 1) {
      if (page) doc.addPage();
      doc.addImage(data, "PNG", x, margin - page * usable, width, height, "document", "FAST");
      doc.setFillColor(255, 255, 255);
      doc.rect(0, 0, pageW, margin, "F");
      doc.rect(0, pageH - margin, pageW, margin, "F");
    }
    doc.save(`${filename}.pdf`);
  } finally {
    restore();
    node.classList.remove("is-exporting");
  }
}
