import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileText, LoaderCircle, ScanText, UploadCloud } from "lucide-react";
import { AI_PLATFORM_URL, getErrorMessage, supabase } from "../lib/supabase";
import { ALLOWED_CV_EXTENSIONS, MAX_CV_MB } from "../utils/constants";

export default function CvAutoFillDropzone({ onExtracted, onError, disabled = false }) {
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fileName, setFileName] = useState("");
  const [log, setLog] = useState(null);
  const [error, setError] = useState("");

  function fail(message) {
    setError(message);
    onError?.(message);
  }

  async function handleFile(file) {
    if (!file) return;
    setError("");
    setLog(null);

    const extension = (file.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_CV_EXTENSIONS.includes(extension)) {
      fail(`Unsupported file type '.${extension || "unknown"}'. Use PDF, DOCX, TXT, PNG, JPG or WEBP.`);
      return;
    }
    if (file.size <= 0) {
      fail("That file is empty.");
      return;
    }
    if (file.size > MAX_CV_MB * 1024 * 1024) {
      fail(`That file is larger than ${MAX_CV_MB} MB.`);
      return;
    }

    setLoading(true);
    setFileName(file.name);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error("Your session has expired. Sign in again to use resume auto-fill.");

      const formData = new FormData();
      formData.append("file", file, file.name);

      let response;
      try {
        response = await fetch(`${AI_PLATFORM_URL}/api/cv/extract`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: formData,
        });
      } catch (_) {
        throw new Error("The AI service is unreachable. You can continue with manual entry.");
      }

      const contentType = response.headers.get("content-type") || "";
      let data = null;
      if (contentType.includes("application/json")) {
        data = await response.json().catch(() => null);
      } else {
        data = { error: `AI service returned HTTP ${response.status}.` };
      }

      if (!response.ok) {
        throw new Error(data?.error || "Resume auto-fill failed. You can continue with manual entry.");
      }

      if (data?.extraction_log) setLog(data.extraction_log);
      onExtracted?.(data || {});
    } catch (err) {
      fail(getErrorMessage(err, "Resume auto-fill failed. You can continue with manual entry."));
    } finally {
      setLoading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div>
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!loading && !disabled) setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          if (loading || disabled) return;
          const file = event.dataTransfer?.files?.[0];
          if (file) handleFile(file);
        }}
        className={`rounded-2xl border border-dashed p-1 transition ${
          dragOver ? "border-violet-300 bg-violet-500/15" : "border-violet-400/35 bg-violet-500/[0.055]"
        }`}
      >
        <input
          ref={inputRef}
          id="cv-autofill-input"
          type="file"
          className="sr-only"
          accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp"
          disabled={loading || disabled}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) handleFile(file);
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={loading || disabled}
          className="flex w-full flex-col items-center gap-1.5 rounded-xl px-4 py-5 text-center transition hover:bg-white/[0.03] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-400/30 bg-violet-500/15 text-violet-200">
            {loading ? <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden="true" /> : <UploadCloud className="h-5 w-5" aria-hidden="true" />}
          </span>
          <strong className="text-sm font-semibold text-white">
            {loading ? "Reading resume and extracting details…" : "Auto-fill from resume"}
          </strong>
          <span className="max-w-sm text-xs leading-relaxed text-slate-400">
            Drop a PDF, DOCX, TXT or image CV here, or click to browse. Max {MAX_CV_MB} MB. Fields stay editable.
          </span>
          {fileName && loading ? (
            <span className="mt-1 inline-flex max-w-full items-center gap-1.5 truncate text-xs text-violet-200">
              <FileText className="h-3.5 w-3.5 flex-none" aria-hidden="true" /> {fileName}
            </span>
          ) : null}
        </button>
      </div>

      {log ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/[0.07] px-3 py-2 text-xs text-emerald-100">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Extracted
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-2 py-0.5">
            <ScanText className="h-3 w-3" aria-hidden="true" /> {log.extraction_method || "parser"}
          </span>
          <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-0.5">
            OCR {log.ocr_triggered ? "used" : "not needed"}
          </span>
          <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-0.5">{log.char_count ?? 0} chars</span>
          {typeof log.duration_ms === "number" ? (
            <span className="rounded-lg border border-white/10 bg-white/[0.05] px-2 py-0.5">{log.duration_ms} ms</span>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2.5 text-xs leading-relaxed text-amber-100" role="alert">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
    </div>
  );
}
