import { useRef, useState } from "react";
import {
  createArchive,
  download,
  extractEntry,
  openArchive,
  type EntryInfo,
} from "./archive";

const fmt = (n: number) =>
  n > 1e6 ? (n / 1e6).toFixed(1) + " MB" : n > 1e3 ? (n / 1e3).toFixed(1) + " KB" : n + " B";

function Extract() {
  const [list, setList] = useState<EntryInfo[]>([]);
  const [msg, setMsg] = useState("");
  const [password, setPassword] = useState("");
  const [files, setFiles] = useState<File[]>([]);

  async function open(f: File[]) {
    setFiles(f);
    setMsg("Reading…");
    try {
      const { list } = await openArchive(f, password || undefined);
      setList(list);
      setMsg(`${list.length} items`);
    } catch (e) {
      setList([]);
      setMsg("Could not open: " + (e as Error).message +
        " (for split archives select ALL parts, .z01 … .zip, together)");
    }
  }

  async function saveOne(info: EntryInfo) {
    try {
      download(info.name.split("/").pop() || info.name, await extractEntry(info, password || undefined));
    } catch (e) {
      setMsg("Extract failed: " + (e as Error).message);
    }
  }

  async function saveAll() {
    const picker = (window as unknown as { showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker;
    if (!picker) {
      for (const e of list) if (!e.isDirectory) await saveOne(e);
      return;
    }
    const root = await picker();
    for (const e of list) {
      if (e.isDirectory) continue;
      const parts = e.name.split("/");
      let dir = root;
      for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
      const fh = await dir.getFileHandle(parts[parts.length - 1], { create: true });
      const w = await fh.createWritable();
      await w.write(await extractEntry(e, password || undefined));
      await w.close();
    }
    setMsg("Extracted to folder");
  }

  return (
    <section>
      <h2>Extract</h2>
      <p>Pick a .zip / .epub, or select <b>all</b> split parts (.z01 … .z10 and the final .zip) at once.</p>
      <input
        type="file"
        multiple
        accept=".zip,.epub,.z01,.z02,.z03,.z04,.z05,.z06,.z07,.z08,.z09,.z10,.z11,.z12"
        onChange={(e) => e.target.files && open(Array.from(e.target.files))}
      />
      <input
        type="password"
        placeholder="Password (if any)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        onBlur={() => files.length && open(files)}
      />
      <p>{msg}</p>
      {list.length > 0 && (
        <>
          <button onClick={saveAll}>Extract all</button>
          <ul>
            {list.map((e) => (
              <li key={e.name}>
                {e.name} {!e.isDirectory && <small>({fmt(e.size)})</small>}{" "}
                {!e.isDirectory && <button onClick={() => saveOne(e)}>Save</button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Create() {
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState("archive");
  const [epub, setEpub] = useState(false);
  const [split, setSplit] = useState(false);
  const [splitMB, setSplitMB] = useState(10);
  const [level, setLevel] = useState(6);
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const folderInput = useRef<HTMLInputElement>(null);

  async function make() {
    setMsg("Working…");
    try {
      const out = await createArchive(name, {
        files,
        epub,
        level,
        password: password || undefined,
        splitSizeBytes: split ? Math.max(1, splitMB) * 1024 * 1024 : undefined,
      });
      out.forEach((o, i) => setTimeout(() => download(o.name, o.blob), i * 300));
      setMsg(`Done: ${out.length} file(s)`);
    } catch (e) {
      setMsg("Failed: " + (e as Error).message);
    }
  }

  return (
    <section>
      <h2>Create</h2>
      <input type="file" multiple onChange={(e) => e.target.files && setFiles(Array.from(e.target.files))} />
      <input
        ref={folderInput}
        type="file"
        // @ts-expect-error non-standard but widely supported
        webkitdirectory=""
        onChange={(e) => e.target.files && setFiles(Array.from(e.target.files))}
      />
      <p>{files.length} file(s) selected</p>
      <label>Name <input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Compression (0–9) <input type="number" min={0} max={9} value={level} onChange={(e) => setLevel(+e.target.value)} /></label>
      <label><input type="checkbox" checked={epub} onChange={(e) => setEpub(e.target.checked)} /> EPUB (mimetype first, uncompressed)</label>
      <label><input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} /> Split into parts</label>
      {split && <label>Part size (MB) <input type="number" min={1} value={splitMB} onChange={(e) => setSplitMB(+e.target.value)} /></label>}
      <input type="password" placeholder="Password (optional)" value={password} onChange={(e) => setPassword(e.target.value)} />
      <button disabled={!files.length} onClick={make}>Create</button>
      <p>{msg}</p>
    </section>
  );
}

export default function App() {
  return (
    <main>
      <h1>Zipper</h1>
      <p>Everything runs on your device. Nothing is uploaded.</p>
      <Extract />
      <Create />
    </main>
  );
}
