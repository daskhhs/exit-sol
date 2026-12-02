"use client";

import { useEffect, useRef, useState } from "react";

export type ShareOption = { key: string; label: string; cardUrl: string; pageUrl: string; text: string; fileName: string };

export function ShareSheet({
  open,
  onClose,
  options,
  initial,
  title = "Share your exit",
}: {
  title?: string;
  open: boolean;
  onClose: () => void;
  options: ShareOption[];
  initial: string;
}) {
  const [key, setKey] = useState(initial);
  useEffect(() => {
    if (open) setKey(initial);
  }, [open, initial]);
  const opt = options.find((o) => o.key === key) ?? options[0];
  const cardUrl = opt?.cardUrl ?? "";
  const text = opt?.text ?? "";
  const fileName = opt?.fileName ?? "exit.png";
  const pageUrl = opt?.pageUrl ?? "";
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<"" | "share" | "download">("");
  const [copied, setCopied] = useState<"" | "link" | "text">("");
  const [canShareFiles, setCanShareFiles] = useState(false);
  const blob = useRef<Blob | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    setLoaded(false);
    setFailed(false);
    blob.current = null;
    try {
      const probe = new File([new Blob()], "x.png", { type: "image/png" });
      setCanShareFiles(!!navigator.canShare?.({ files: [probe] }));
    } catch {
      setCanShareFiles(false);
    }
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, cardUrl]);

  if (!open || !opt) return null;

  const getBlob = async () => {
    if (blob.current) return blob.current;
    const res = await fetch(cardUrl);
    if (!res.ok) throw new Error("card failed");
    blob.current = await res.blob();
    return blob.current;
  };

  const shareImage = async () => {
    setBusy("share");
    try {
      const file = new File([await getBlob()], fileName, { type: "image/png" });
      await navigator.share({ files: [file], text: `${text} ${pageUrl}` });
    } catch {
      /* closed the share sheet, nothing to do */
    } finally {
      setBusy("");
    }
  };

  const download = async () => {
    setBusy("download");
    try {
      const url = URL.createObjectURL(await getBlob());
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      window.open(cardUrl, "_blank");
    } finally {
      setBusy("");
    }
  };

  const copy = async (what: "link" | "text") => {
    try {
      await navigator.clipboard.writeText(what === "link" ? pageUrl : `${text} ${pageUrl}`);
      setCopied(what);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      /* clipboard blocked; the link is visible below to copy by hand */
    }
  };

  const postOnX = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(pageUrl)}`;

  return (
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-labelledby="share-title">
      <button className="sheet-backdrop" aria-label="Close" onClick={onClose} />
      <div className="sheet share-sheet">
        <div className="sheet-head">
          <h2 id="share-title">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        {options.length > 1 && (
          <div className="share-pick" role="tablist" aria-label="What to share">
            {options.map((o) => (
              <button
                key={o.key}
                role="tab"
                aria-selected={o.key === key}
                className={o.key === key ? "on" : ""}
                onClick={() => {
                  if (o.key === key) return;
                  setLoaded(false);
                  setFailed(false);
                  blob.current = null;
                  setKey(o.key);
                }}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}

        <div className={`card-preview ${loaded ? "is-loaded" : ""}`}>
          {!failed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={cardUrl} src={cardUrl} alt="Your Exit share card" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
          ) : (
            <p className="dnote">The card didn&apos;t load. You can still share the link.</p>
          )}
          {!loaded && !failed && <span className="skel-block card-skel" aria-hidden />}
        </div>

        <div className="share-actions">
          {canShareFiles ? (
            <button className="btn" onClick={shareImage} disabled={!!busy || failed}>
              {busy === "share" ? "Opening…" : "Share image"}
            </button>
          ) : (
            <a className="btn" href={postOnX} target="_blank" rel="noreferrer">
              Post on X
            </a>
          )}
          <div className="share-row">
            <button className="ghost-btn" onClick={download} disabled={!!busy || failed}>
              {busy === "download" ? "Saving…" : "Download image"}
            </button>
            {canShareFiles ? (
              <a className="ghost-btn" href={postOnX} target="_blank" rel="noreferrer">
                Post on X
              </a>
            ) : (
              <button className="ghost-btn" onClick={() => copy("text")}>
                {copied === "text" ? "Copied" : "Copy post"}
              </button>
            )}
            <button className="ghost-btn" onClick={() => copy("link")}>
              {copied === "link" ? "Copied" : "Copy link"}
            </button>
          </div>
        </div>
        <p className="share-text">
          {text} <span className="share-url">{shortUrl(pageUrl)}</span>
        </p>
      </div>
    </div>
  );
}

/** Show the link the way people read it; the full link is what gets copied and posted. */
function shortUrl(u: string) {
  try {
    const url = new URL(u);
    return url.search ? `${url.host}/…` : url.host;
  } catch {
    return u;
  }
}
