import JSZip from "jszip";
import { ConvertedFile } from "@/types/converter";

export async function createZipFromFiles(files: ConvertedFile[]): Promise<Blob> {
  const zip = new JSZip();

  const used = new Set<string>();
  files.forEach((file) => {
    const name = file.fileName.split(/[\\/]/).pop() || "image";
    const dot = name.lastIndexOf(".");
    const base = dot > 0 ? name.slice(0, dot) : name;
    const extension = dot > 0 ? name.slice(dot) : "";
    let entry = name;
    let copy = 2;
    while (used.has(entry.toLowerCase())) {
      entry = base + " (" + copy++ + ")" + extension;
    }
    used.add(entry.toLowerCase());
    zip.file(entry, file.blob);
  });

  return zip.generateAsync({ type: "blob" });
}
