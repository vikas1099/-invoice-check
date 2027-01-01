"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import Badge, { type Row } from "./Badge";
import Icon from "./Icon";
import { notify } from "./Toaster";

const MAX_BYTES = 4 * 1024 * 1024;
const AT_ONCE = 2; // the free AI tier allows only a few requests a minute

type Item = {
  key: number;
  file: File;
  state: "waiting" | "reading" | "opening" | "done" | "known" | "failed";
  id?: string;
  error?: string;
  canRetry?: boolean;
};

// Kept outside the component, so uploads carry on and stay listed while the clerk opens an invoice and comes back.
const NONE: Item[] = [];
let items = NONE;
let nextKey = 1;
const listeners = new Set<() => void>();
function setItems(next: Item[]) {
  items = next;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const update = (key: number, change: Partial<Item>) => setItems(items.map((item) => (item.key === key ? { ...item, ...change } : item)));
const isActive = (item: Item) => item.state === "waiting" || item.state === "reading";
const warnBeforeLeaving = (event: Event) => event.preventDefault();

function add(files: File[]) {
  setItems([
    ...items,
    ...files.map((file): Item =>
      file.size > MAX_BYTES
        ? { key: nextKey++, file, state: "failed", error: "This file is over 4 MB. Upload a smaller copy." }
        : { key: nextKey++, file, state: "waiting" },
    ),
  ]);
  startNext();
}

function startNext() {
  if (items.some(isActive)) window.addEventListener("beforeunload", warnBeforeLeaving);
  else window.removeEventListener("beforeunload", warnBeforeLeaving);
  const free = AT_ONCE - items.filter((item) => item.state === "reading").length;
  items.filter((item) => item.state === "waiting").slice(0, free).forEach(read);
}

async function read({ key, file }: Item) {
  update(key, { state: "reading" });
  const form = new FormData();
  form.set("file", file);
  const response = await fetch("/api/invoices", { method: "POST", body: form }).catch(() => null);
  const result = (await response?.json().catch(() => null)) ?? {};
  if (response?.ok && result.id) {
    // A single file goes straight to its invoice, unless the clerk has already moved to another page.
    update(key, { state: items.length === 1 && listeners.size ? "opening" : "done", id: result.id });
  } else if (response?.status === 409 && result.id) update(key, { state: "known", id: result.id });
  else
    update(key, {
      state: "failed",
      error: result.error ?? "The upload did not go through. Check your connection and try again.",
      canRetry: response?.status !== 413 && response?.status !== 415, // too big or the wrong type: the same file will fail again
    });
  startNext();
}

/** Drops finished files from the list when their invoices are deleted: one invoice, or all of them. */
export const forgetUploads = (id?: string) => setItems(items.filter((item) => isActive(item) || (id !== undefined && item.id !== id)));

const retry = (key: number) => { update(key, { state: "waiting", error: undefined }); startNext(); };

async function trySample() {
  const response = await fetch("/samples/1-clean.pdf").catch(() => null);
  if (!response?.ok) return notify({ text: "The sample could not be loaded. Please try again.", error: true });
  add([new File([await response.blob()], "1-clean.pdf", { type: "application/pdf" })]);
}

function FileRow({ item, row }: { item: Item; row?: Row }) {
  const [slow, setSlow] = useState(false);
  const reading = item.state === "reading";
  useEffect(() => {
    if (!reading) return;
    const timer = setTimeout(() => setSlow(true), 12_000);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [reading]);

  const text = {
    waiting: "Waiting",
    reading: slow ? "Still reading. The AI service is slow right now, and this can take up to 90 seconds." : "Reading the invoice",
    opening: "Opening the invoice",
    done: "Read and checked",
    known: "Already uploaded",
    failed: item.error,
  }[item.state];
  const icon = ({ waiting: "clock", reading: "file", opening: "check", done: "check", known: "copy", failed: "alert" } as const)[item.state];

  return (
    <li className={item.state}>
      <Icon name={icon} />
      <div>
        <strong>{item.file.name}</strong>
        <p role={item.state === "failed" ? "alert" : undefined}>{text}</p>
      </div>
      {row && <Badge {...row} />}
      {item.id && item.state !== "opening" && <Link className="button" href={`/invoices/${item.id}`}>Open<span className="visually-hidden"> {item.file.name}</span></Link>}
      {item.canRetry && item.state === "failed" && <button className="button" onClick={() => retry(item.key)}>Try again<span className="visually-hidden"> with {item.file.name}</span></button>}
    </li>
  );
}

export default function Upload({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const list = useSyncExternalStore(subscribe, () => items, () => NONE);
  const [over, setOver] = useState(false);
  const active = list.filter(isActive).length;
  const failed = list.filter((item) => item.state === "failed").length;
  const saved = list.filter((item) => item.state === "done").length;
  const opening = list.find((item) => item.state === "opening")?.id;

  useEffect(() => { if (saved) router.refresh(); }, [saved, router]);
  useEffect(() => { if (opening) router.push(`/invoices/${opening}`); }, [opening, router]);
  // Once the invoice is open its row has done its job, and must not open it again on the way back.
  useEffect(() => () => setItems(items.filter((item) => item.state !== "opening")), []);

  const finished = list.length - active;
  const summary = `${finished} of ${list.length} finished${failed ? `, ${failed} could not be read` : ""}.`;

  return (
    <section
      className={`upload ${over ? "over" : ""}`}
      aria-busy={active > 0}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); add([...e.dataTransfer.files]); }}
    >
      <div className="upload-main">
        <svg className="upload-icon" viewBox="0 0 52 60" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 4h25l13 13v39H8z M33 4v13h13" />
          <path className="arrow" d="M27 46V28 M19 35l8-8 8 8" />
          <path className="scan" d="M14 24h26" />
        </svg>
        <div className="upload-text">
          <h2>{active ? "Checking your invoices" : over ? "Drop to add" : "Add invoices"}</h2>
          <p>{active ? "You can add more files or open other invoices. Just keep this tab open." : "Drop files here or choose them, one invoice in each. PDF, JPG or PNG, up to 4 MB."}</p>
          {rows.length < 5 && !list.length && (
            <p>No invoice at hand? <button className="link" onClick={trySample}>Try a sample</button></p>
          )}
        </div>
        <label className="button primary">
          <Icon name="upload" />{list.length ? "Add more" : "Choose files"}
          <input
            type="file"
            multiple
            className="visually-hidden"
            accept="application/pdf,image/jpeg,image/png"
            onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }}
          />
        </label>
      </div>
      {list.length > 0 && (
        <>
          <ul className="files">
            {list.map((item) => <FileRow key={item.key} item={item} row={rows.find((row) => row.id === item.id)} />)}
          </ul>
          <div className="files-foot">
            <p role="status">{summary}</p>
            {finished > 0 && <button className="link" onClick={() => setItems(items.filter(isActive))}>Clear finished</button>}
          </div>
        </>
      )}
      {active > 0 && <div className="progress" aria-hidden="true" />}
    </section>
  );
}
