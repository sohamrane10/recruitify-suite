import { useId, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, LoaderCircle, UploadCloud } from "lucide-react";
import { apiFetch } from "../lib/api";
import { ALLOWED_CV_EXTENSIONS, MAX_CV_MB } from "../utils/constants";

const ACCEPT = ".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp";

export default function TextFileUpload({
  label = "Upload file",
  help = "PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP. Max 10 MB.",
  onText,
  disabled = false,
  maxChars = 0,
}) {
  const inputRef = useRef(null);
  const fallbackId = useId();
  const inputId = `text-upload-${fallbackId}`;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState(null);

  async function handleFile(file) {
    if (!file) return;
    setError("");
    setInfo(null);
    const extension = (file.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_CV_EXTENSIONS.includes(extension)) {
      setError(`Unsupported file type ".${extension || "unknown"}". Use PDF, Word (.docx), TXT, JPG, JPEG, PNG or WEBP.`);
      return;
    }
    if (file.size <= 0) {
      setError("That file is empty.");
      return;
    }
    if (file.size > MAX_CV_MB * 1024 * 1024) {
      setError(`That file is larger than ${MAX_CV_MB} MB.`);
      return;
    }
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", file, file.name);
      const data = await apiFetch("/api/extract-text", { method: "POST", formData });
      const rawText = String(data?.text || "").trim();
      if (!rawText) throw new Error("No readable text was found in this file.");
      const text = maxChars && rawText.length > maxChars ? rawText.slice(0, maxChars) : rawText;
      onText?.(text, data);
      setInfo({ name: file.name, chars: rawText.length, truncated: Boolean(maxChars && rawText.length > maxChars), method: data?.extraction_method || "parser" });
    } catch (err) {
      setError(err.message || "Could not read the file. You can type or paste the text instead.");
    } finally {
      setLoading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.025] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-xs font-semibold text-neutral-300">{label}</label>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => inputRef.current?.click()}
          disabled={loading || disabled}
        >
          {loading ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />}
          {loading ? "Reading file…" : "Upload file"}
        </button>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          className="sr-only"
          accept={ACCEPT}
          disabled={loading || disabled}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) handleFile(file);
          }}
        />
      </div>
      {help ? <p className="mt-1.5 text-[11px] leading-relaxed text-neutral-500">{help}</p> : null}
      {info ? (
        <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-300">
          <CheckCircle2 className="h-3.5 w-3.5 flex-none text-blue-300" aria-hidden="true" />
          <span className="truncate font-semibold text-white">{info.name}</span>
          <span className="text-neutral-500">· {info.chars} characters read via {info.method}{info.truncated ? " · trimmed to fit the box" : ""}</span>
        </p>
      ) : null}
      {error ? (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-2 text-[11px] leading-relaxed text-neutral-200" role="alert">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
