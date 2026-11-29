import { useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  createArchive,
  download,
  extractEntry,
  openArchive,
  sortParts,
  type EntryInfo,
} from "./archive";

const fmt = (n: number) =>
  n >= 1e9 ? (n / 1e9).toFixed(2) + " GB"
  : n >= 1e6 ? (n / 1e6).toFixed(1) + " MB"
  : n >= 1e3 ? (n / 1e3).toFixed(1) + " KB"
  : n + " B";

/* ---------- split-part analysis ---------- */

interface Tile { label: string; present: boolean; size?: number }

/** Build the expected sequence .z01 … .zNN, .zip and mark which parts are missing. */
function analyzeParts(files: File[]): Tile[] {
  const nums = files
    .map((f) => /\.z(\d+)$/i.exec(f.name))
    .filter(Boolean)
    .map((m) => parseInt(m![1], 10));
  if (!nums.length) return [];
  const max = Math.max(...nums);
  const tiles: Tile[] = [];
  for (let i = 1; i <= max; i++) {
    const tag = ".z" + String(i).padStart(2, "0");
    const f = files.find((x) => x.name.toLowerCase().endsWith(tag));
    tiles.push({ label: tag, present: !!f, size: f?.size });
  }
  const last = files.find((x) => /\.zip$/i.test(x.name));
  tiles.push({ label: ".zip", present: !!last, size: last?.size });
  return tiles;
}

/* ---------- small pieces ---------- */

function Drop({
  onFiles, children, folder,
}: { onFiles: (f: File[]) => void; children: ReactNode; folder?: boolean }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (e.dataTransfer.files.length) onFiles(Array.from(e.dataTransfer.files));
  };
  return (
    <div
      className={"drop" + (over ? " over" : "")}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <input
        ref={input}
        type="file"
        multiple
        hidden
        {...(folder ? { webkitdirectory: "" } : {})}
        onChange={(e) => e.target.files && onFiles(Array.from(e.target.files))}
      />
      <button className="drop-btn" onClick={() => input.current?.click()}>
        {children}
      </button>
    </div>
  );
}

function PartStrip({ tiles }: { tiles: Tile[] }) {
  const missing = tiles.filter((t) => !t.present);
  return (
    <div>
      <ol className="parts" aria-label="Archive parts in order">
        {tiles.map((t) => (
          <li key={t.label} className={t.present ? "part" : "part gap"}>
            <b>{t.label}</b>
            <span>{t.present ? fmt(t.size!) : "missing"}</span>
          </li>
        ))}
      </ol>
      <p className={missing.length ? "note bad" : "note ok"}>
        {missing.length
          ? `Add ${missing.map((m) => m.label).join(", ")} to open this archive.`
          : "All parts are here."}
      </p>
    </div>
  );
}

/* ---------- extract ---------- */

function Extract() {
  const [files, setFiles] = useState<File[]>([]);
  const [list, setList] = useState<EntryInfo[]>([]);
  const [msg, setMsg] = useState("");
  const [password, setPassword] = useState("");

  const tiles = analyzeParts(files);
  const incomplete = tiles.some((t) => !t.present);

  async function open(f: File[], pw = password) {
    setFiles(f);
    setList([]);
    if (analyzeParts(f).some((t) => !t.present)) {
      setMsg("");
      return;
    }
    setMsg("Reading…");
    try {
      const { list } = await openArchive(f, pw || undefined);
      setList(list);
      setMsg("");
    } catch (e) {
      setMsg("Can't open this archive: " + (e as Error).message +
        ". If it has a password, enter it below.");
    }
  }

  // Dropping more files adds to the current set, so parts can arrive in batches.
  const add = (f: File[]) => {
    const names = new Set(files.map((x) => x.name));
    open(sortParts([...files, ...f.filter((x) => !names.has(x.name))]));
  };

  async function saveOne(info: EntryInfo) {
    try {
      download(info.name.split("/").pop() || info.name,
        await extractEntry(info, password || undefined));
    } catch (e) {
      setMsg("Can't extract " + info.name + ": " + (e as Error).message);
    }
  }

  async function saveAll() {
    const picker = (window as unknown as {
      showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
    }).showDirectoryPicker;
    if (!picker) {
      for (const e of list) if (!e.isDirectory) await saveOne(e);
      return;
    }
    try {
      const root = await picker();
      for (const e of list) {
        if (e.isDirectory) continue;
        const parts = e.name.split("/");
        let dir = root;
        for (const p of parts.slice(0, -1))
          dir = await dir.getDirectoryHandle(p, { create: true });
        const fh = await dir.getFileHandle(parts[parts.length - 1], { create: true });
        const w = await fh.createWritable();
        await w.write(await extractEntry(e, password || undefined));
        await w.close();
      }
      setMsg("Extracted to the folder you chose.");
    } catch (e) {
      setMsg("Extraction stopped: " + (e as Error).message);
    }
  }

  const fileCount = list.filter((e) => !e.isDirectory).length;

  return (
    <div className="pane">
      <Drop onFiles={add}>
        <strong>Drop an archive here</strong>
        <span>.zip, .epub, or every part of a split set (.z01, .z02 … .zip)</span>
      </Drop>

      {tiles.length > 0 && <PartStrip tiles={tiles} />}

      <label className="field">
        Password
        <input
          type="password"
          placeholder="Only if the archive has one"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onBlur={() => files.length && !incomplete && open(files, password)}
        />
      </label>

      {msg && <p className="note bad">{msg}</p>}

      {list.length > 0 && (
        <div className="result">
          <div className="result-head">
            <h3>{fileCount} files inside</h3>
            <button className="primary" onClick={saveAll}>Extract all</button>
          </div>
          <ul className="tree">
            {list.map((e) => (
              <li key={e.name} className={e.isDirectory ? "dir" : ""}>
                <span className="path">{e.name}</span>
                {!e.isDirectory && (
                  <>
                    <span className="size">{fmt(e.size)}</span>
                    <button className="ghost" onClick={() => saveOne(e)}>Save</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ---------- create ---------- */

const SIZES = [10, 25, 100, 700];

function Create() {
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState("archive");
  const [format, setFormat] = useState<"zip" | "epub">("zip");
  const [split, setSplit] = useState(false);
  const [mb, setMb] = useState(25);
  const [level, setLevel] = useState(6);
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const total = files.reduce((s, f) => s + f.size, 0);
  const estParts = split ? Math.max(1, Math.ceil(total / (mb * 1024 * 1024))) : 1;
  const preview: Tile[] = split
    ? Array.from({ length: Math.min(estParts, 12) }, (_, i) => ({
        label: i === estParts - 1 ? "." + format : ".z" + String(i + 1).padStart(2, "0"),
        present: true,
      }))
    : [];

  async function make() {
    setBusy(true);
    setMsg("Compressing…");
    try {
      const out = await createArchive(name || "archive", {
        files,
        epub: format === "epub",
        level,
        password: password || undefined,
        splitSizeBytes: split ? Math.max(1, mb) * 1024 * 1024 : undefined,
      });
      out.forEach((o, i) => setTimeout(() => download(o.name, o.blob), i * 300));
      setMsg(out.length > 1
        ? `Saved ${out.length} parts. Keep them together in one folder.`
        : `Saved ${out[0].name}.`);
    } catch (e) {
      setMsg("Can't create the archive: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pane">
      <Drop onFiles={(f) => setFiles(f)}>
        <strong>Drop files to compress</strong>
        <span>{files.length ? `${files.length} files, ${fmt(total)}` : "Or click to choose files"}</span>
      </Drop>

      <div className="grid">
        <label className="field">
          File name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="field">
          Format
          <div className="chips" role="radiogroup" aria-label="Format">
            {(["zip", "epub"] as const).map((f) => (
              <button key={f} role="radio" aria-checked={format === f}
                className={format === f ? "chip on" : "chip"} onClick={() => setFormat(f)}>
                .{f}
              </button>
            ))}
          </div>
          {format === "epub" && (
            <small>Adds the uncompressed mimetype entry first, as EPUB readers require.</small>
          )}
        </div>
        <label className="field">
          Compression: {level === 0 ? "none" : level}
          <input type="range" min={0} max={9} value={level} onChange={(e) => setLevel(+e.target.value)} />
        </label>
        <label className="field">
          Password
          <input type="password" placeholder="Optional" value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </label>
      </div>

      <div className="field">
        <label className="check">
          <input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} />
          Split into parts
        </label>
        {split && (
          <>
            <div className="chips">
              {SIZES.map((s) => (
                <button key={s} className={mb === s ? "chip on" : "chip"} onClick={() => setMb(s)}>
                  {s} MB
                </button>
              ))}
              <input className="mini" type="number" min={1} value={mb}
                onChange={(e) => setMb(+e.target.value)} aria-label="Part size in MB" />
            </div>
            {files.length > 0 && (
              <>
                <ol className="parts" aria-label="Expected parts">
                  {preview.map((t) => (
                    <li key={t.label} className="part"><b>{t.label}</b></li>
                  ))}
                </ol>
                <small>About {estParts} part{estParts > 1 ? "s" : ""}, depending on how well the files compress.</small>
              </>
            )}
          </>
        )}
      </div>

      <button className="primary big" disabled={!files.length || busy} onClick={make}>
        {busy ? "Working…" : split ? "Create split archive" : `Create .${format}`}
      </button>
      {msg && <p className="note">{msg}</p>}
    </div>
  );
}

/* ---------- page ---------- */

export default function App() {
  const [mode, setMode] = useState<"extract" | "create">("extract");
  return (
    <>
      <header className="hero">
        <div className="wrap">
          <p className="brand">Zipper</p>
          <h1>Open the parts.<br />Close the archive.</h1>
          <p className="lede">
            Join split zips (.z01 to .z10 and beyond), unpack EPUBs, or pack your own,
            all on your device. Nothing is uploaded.
          </p>
        </div>

        <div className="rail" role="tablist" aria-label="Mode">
          <div className="teeth" aria-hidden />
          <div className={"pull " + mode} aria-hidden />
          <button role="tab" aria-selected={mode === "extract"}
            className={mode === "extract" ? "on" : ""} onClick={() => setMode("extract")}>
            Extract
          </button>
          <button role="tab" aria-selected={mode === "create"}
            className={mode === "create" ? "on" : ""} onClick={() => setMode("create")}>
            Create
          </button>
        </div>
      </header>

      <main className="wrap work">
        {mode === "extract" ? <Extract /> : <Create />}
      </main>
    </>
  );
}
