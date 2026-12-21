"use client";

import { useState } from "react";
import { SitePageShell } from "@/components/SitePageShell";

async function editPdf(file: File, selection: string, angle: number, numberPages: boolean, mark: string) {
  const { PDFDocument, degrees } = await import("pdf-lib");
  const input = await PDFDocument.load(await file.arrayBuffer());
  const output = await PDFDocument.create();
  const pages = selection.trim() ? selection.split(",").map(value => Number(value) - 1) : input.getPageIndices();
  if (pages.length > 500 || pages.some(index => !Number.isInteger(index) || index < 0 || index >= input.getPageCount()))
    throw Error("Enter up to 500 page numbers between 1 and " + input.getPageCount() + ".");
  const copies = await output.copyPages(input, pages);
  copies.forEach((page, index) => {
    page.setRotation(degrees((page.getRotation().angle + angle) % 360));
    if (numberPages) page.drawText(String(index + 1), { x: 20, y: 18, size: 11 });
    if (mark) page.drawText(mark, { x: 30, y: page.getHeight() / 2, opacity: 0.3, size: 32 });
    output.addPage(page);
  });
  return new Blob([new Uint8Array(await output.save())], { type: "application/pdf" });
}

async function editImage(file: File, width: number, angle: number, square: boolean, mark: string) {
  const image = await createImageBitmap(file);
  try {
    const side = Math.min(image.width, image.height);
    const w = square ? side : image.width;
    const h = square ? side : image.height;
    const target = width || w;
    const height = Math.max(1, Math.round(h * target / w));
    if (target * height > 40000000 || Math.max(target, height) > 16000) throw Error("Reduce the output width.");
    const canvas = document.createElement("canvas");
    canvas.width = angle % 180 ? height : target;
    canvas.height = angle % 180 ? target : height;
    const ctx = canvas.getContext("2d")!;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(angle * Math.PI / 180);
    ctx.drawImage(image, (image.width-w)/2, (image.height-h)/2, w, h, -target/2, -height/2, target, height);
    if (mark) {
      ctx.resetTransform();
      ctx.font = Math.max(12, canvas.width / 24) + "px sans-serif";
      ctx.fillStyle = "rgba(255,255,255,.8)";
      ctx.shadowBlur = 4;
      ctx.shadowColor = "black";
      ctx.fillText(mark, 10, canvas.height - 15, canvas.width - 20);
    }
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error("Image encoding failed."))));
  } finally { image.close(); }
}

export default function Utilities() {
  const [pdf, setPdf] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function processFile(form: HTMLFormElement) {
    const fields = new FormData(form);
    const file = fields.get("file") as File;
    const angle = Number(fields.get("angle"));
    const mark = String(fields.get("mark")).trim();
    setBusy(true);
    setStatus("Processing locally…");
    try {
      if (file.size > 50 * 1024 * 1024) throw Error("Choose a file under 50 MiB.");
      const blob = pdf ? await editPdf(file, String(fields.get("pages")), angle, fields.has("numbers"), mark)
        : await editImage(file, Number(fields.get("width")), angle, fields.has("square"), mark);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = file.name.replace(/\.[^.]+$/, "") + (pdf ? "-edited.pdf" : "-edited.png");
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      setStatus("Download prepared.");
    } catch (error) { setStatus(error instanceof Error ? error.message : "Could not edit this file."); }
    finally { setBusy(false); }
  }

  return <SitePageShell><section className="mx-auto max-w-2xl px-6 py-16">
    <h1 className="text-4xl font-semibold">PDF and image editor</h1>
    <p className="my-5">Edit locally in your browser. Export a PDF or a static PNG without the original image metadata.</p>
    <form className="grid gap-6 rounded-2xl border p-6 [&_input]:rounded [&_input]:border [&_input]:p-2"
      onSubmit={event => { event.preventDefault(); void processFile(event.currentTarget); }}>
      <input name="file" type="file" accept=".pdf,.jpg,.jpeg,.webp,.png" required onChange={e => {
        setPdf(/\.pdf$/i.test(e.target.files?.[0]?.name ?? "")); setStatus("");
      }} />
      {pdf ? <>
        <label>Page order <input name="pages" placeholder="3,1,2 or blank for all" /></label>
        <label><input type="checkbox" name="numbers" /> Number pages</label>
      </> : <>
        <label>Width in pixels <input type="number" min="1" max="16000" name="width" placeholder="Original" /></label>
        <label><input type="checkbox" name="square" /> Crop to a centered square</label>
      </>}
      <label>Rotate clockwise <select name="angle" className="rounded border p-2">{[0,90,180,270].map(n => <option key={n} value={n}>{n}°</option>)}</select></label>
      <label>Watermark <input name="mark" maxLength={80} placeholder="Optional" /></label>
      <button className="button-primary" disabled={busy}>Export {pdf ? "PDF" : "PNG"}</button>
      <span role="status">{status}</span>
    </form>
  </section></SitePageShell>;
}
