// Platform-independent archive core. The website, Tauri (Windows) and
// Capacitor (Android) builds all share this file.
import * as zip from "@zip.js/zip.js";

export interface EntryInfo {
  name: string;
  size: number;
  isDirectory: boolean;
  entry: zip.FileEntry | zip.DirectoryEntry;
}

/** Order split parts: name.z01, name.z02 … name.z10 … then name.zip last. */
export function sortParts(files: File[]): File[] {
  const rank = (f: File) => {
    const m = /\.z(\d+)$/i.exec(f.name);
    if (m) return parseInt(m[1], 10);
    return Number.MAX_SAFE_INTEGER; // the final .zip part
  };
  return [...files].sort((a, b) => rank(a) - rank(b));
}

/** Open a single .zip/.epub, or a set of split parts (.z01…, .zip). */
export async function openArchive(files: File[], password?: string) {
  const ordered = sortParts(files);
  const readers = ordered.map((f) => new zip.BlobReader(f));
  const reader = new zip.ZipReader(readers.length === 1 ? readers[0] : readers, {
    password,
  });
  const entries = await reader.getEntries();
  const list: EntryInfo[] = entries.map((e) => ({
    name: e.filename,
    size: e.uncompressedSize,
    isDirectory: e.directory,
    entry: e as EntryInfo["entry"],
  }));
  return { reader, list };
}

export async function extractEntry(info: EntryInfo, password?: string): Promise<Blob> {
  if (info.isDirectory) throw new Error("Not a file");
  return (info.entry as zip.FileEntry).getData(new zip.BlobWriter(), { password });
}

export interface CreateOptions {
  files: File[];
  level?: number; // 0 (store) … 9
  epub?: boolean; // write "mimetype" first, stored, as the EPUB spec requires
  splitSizeBytes?: number; // if set, produce .z01…, .zip parts
  password?: string;
}

export interface OutputFile {
  name: string;
  blob: Blob;
}

export async function createArchive(
  baseName: string,
  opts: CreateOptions
): Promise<OutputFile[]> {
  const { files, level = 6, epub = false, splitSizeBytes, password } = opts;
  const ext = epub ? "epub" : "zip";

  const addAll = async (writer: zip.ZipWriter<unknown>) => {
    if (epub) {
      // EPUB rule: first entry is "mimetype", uncompressed, no extra field.
      await writer.add("mimetype", new zip.TextReader("application/epub+zip"), {
        level: 0,
        extendedTimestamp: false,
      });
    }
    for (const f of files) {
      const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      if (epub && path === "mimetype") continue;
      await writer.add(path, new zip.BlobReader(f), { level, password });
    }
    await writer.close();
  };

  if (!splitSizeBytes) {
    const blobWriter = new zip.BlobWriter(epub ? "application/epub+zip" : "application/zip");
    await addAll(new zip.ZipWriter(blobWriter));
    return [{ name: `${baseName}.${ext}`, blob: await blobWriter.getData() }];
  }

  // Split output: zip.js asks for a new writer each time a part is full.
  const writers: zip.BlobWriter[] = [];
  async function* generator() {
    while (true) {
      const w = new zip.BlobWriter("application/octet-stream") as zip.BlobWriter & {
        maxSize?: number;
      };
      w.maxSize = splitSizeBytes;
      writers.push(w);
      yield w;
    }
  }
  await addAll(new zip.ZipWriter(generator() as never));

  const out: OutputFile[] = [];
  for (let i = 0; i < writers.length; i++) {
    const last = i === writers.length - 1;
    const num = String(i + 1).padStart(2, "0");
    out.push({
      name: last ? `${baseName}.${ext}` : `${baseName}.z${num}`,
      blob: await writers[i].getData(),
    });
  }
  return out;
}

export function download(name: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
