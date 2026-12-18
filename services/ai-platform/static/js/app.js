/* Recruitify AI Platform — vanilla JS helpers (async/await fetch, toasts, tabs, forms). */
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  // ------------------------------------------------------------------
  // Toast notifications
  // ------------------------------------------------------------------
  function showToast(message, type = "info", timeout = 5200) {
    const stack = $("#toast-stack");
    if (!stack || !message) return;
    const toast = document.createElement("div");
    toast.className = `toast is-${type}`;
    const text = document.createElement("span");
    text.textContent = String(message);
    const close = document.createElement("button");
    close.type = "button";
    close.className = "toast-close";
    close.setAttribute("aria-label", "Dismiss notification");
    close.textContent = "×";
    const dismiss = () => {
      if (toast.classList.contains("is-leaving")) return;
      toast.classList.add("is-leaving");
      window.setTimeout(() => toast.remove(), 230);
    };
    close.addEventListener("click", dismiss);
    toast.append(text, close);
    stack.appendChild(toast);
    window.setTimeout(dismiss, timeout);
  }

  // Flash a message saved before a redirect (for example, partial batch warnings).
  try {
    const flash = window.sessionStorage.getItem("rf_flash");
    if (flash) {
      window.sessionStorage.removeItem("rf_flash");
      const clipped = flash.length > 360 ? `${flash.slice(0, 357)}…` : flash;
      showToast(clipped, "info", 7000);
    }
  } catch (_) {
    /* sessionStorage can be unavailable in privacy modes */
  }

  async function apiFetch(url, options = {}) {
    const opts = { credentials: "same-origin", ...options };
    const headers = { Accept: "application/json", ...(options.headers || {}) };
    if (opts.body && !(opts.body instanceof FormData) && typeof opts.body === "string" && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    opts.headers = headers;

    let response;
    try {
      response = await fetch(url, opts);
    } catch (_) {
      const error = new Error("Network error. Check your connection and try again.");
      error.network = true;
      throw error;
    }

    const contentType = response.headers.get("content-type") || "";
    let data = null;
    if (contentType.includes("application/json")) {
      data = await response.json().catch(() => null);
    } else {
      const raw = await response.text().catch(() => "");
      data = raw ? { error: raw.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220) } : {};
    }

    if (!response.ok) {
      const error = new Error((data && data.error) || `Request failed (${response.status}).`);
      error.status = response.status;
      error.data = data || {};
      throw error;
    }
    return data || {};
  }

  function setBusy(button, busy, labelEl, busyLabel) {
    if (!button) return;
    button.disabled = busy;
    button.setAttribute("aria-busy", busy ? "true" : "false");
    const spinner = button.querySelector(".btn-spinner");
    if (spinner) spinner.hidden = !busy;
    if (labelEl && busyLabel) {
      if (!labelEl.dataset.idleLabel) labelEl.dataset.idleLabel = labelEl.textContent;
      labelEl.textContent = busy ? busyLabel : labelEl.dataset.idleLabel;
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      /* fall through to the selection-based fallback */
    }
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (_) {
      ok = false;
    }
    area.remove();
    return ok;
  }

  function slugify(value) {
    return String(value || "recruitify")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "recruitify";
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes)) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function downloadText(filename, content, mime = "text/plain;charset=utf-8") {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  // ------------------------------------------------------------------
  // Sidebar (mobile slide-over)
  // ------------------------------------------------------------------
  const sidebarToggle = $("[data-sidebar-toggle]");
  function setSidebar(open) {
    document.body.classList.toggle("sidebar-open", open);
    if (sidebarToggle) sidebarToggle.setAttribute("aria-expanded", String(open));
  }
  if (sidebarToggle) {
    sidebarToggle.addEventListener("click", () => setSidebar(!document.body.classList.contains("sidebar-open")));
  }
  $$("[data-sidebar-close]").forEach((el) => el.addEventListener("click", () => setSidebar(false)));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setSidebar(false);
  });

  // ------------------------------------------------------------------
  // Auth: Supabase Auth sign in / sign up through the Flask backend
  // ------------------------------------------------------------------
  const authForm = $("[data-auth-form]");
  if (authForm) {
    const tabs = $$("[data-auth-tab]");
    const signupOnly = $$("[data-signup-only]", authForm);
    const titleEl = $("[data-auth-title]");
    const subtitleEl = $("[data-auth-subtitle]");
    const errorEl = $("[data-auth-error]", authForm);
    const successEl = $("[data-auth-success]", authForm);
    const submitBtn = $("[data-auth-submit]", authForm);
    const submitLabel = $("[data-auth-submit-label]", authForm);
    const passwordInput = authForm.querySelector('[name="password"]');
    let mode = "signin";

    function hideMessages() {
      if (errorEl) { errorEl.hidden = true; errorEl.textContent = ""; }
      if (successEl) { successEl.hidden = true; successEl.textContent = ""; }
    }

    function setMode(nextMode) {
      mode = nextMode === "signup" ? "signup" : "signin";
      tabs.forEach((tab) => {
        const active = tab.dataset.authTab === mode;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
      });
      signupOnly.forEach((wrap) => { wrap.hidden = mode !== "signup"; });
      if (titleEl) titleEl.textContent = mode === "signup" ? "Create your account" : "Welcome back";
      if (subtitleEl) {
        subtitleEl.textContent = mode === "signup"
          ? "Use a work email. A master must authorize it before you can enter the console."
          : "Use the email and password from your Supabase Auth account.";
      }
      if (passwordInput) passwordInput.autocomplete = mode === "signup" ? "new-password" : "current-password";
      if (submitLabel) submitLabel.textContent = mode === "signup" ? "Create account" : "Sign in to console";
      hideMessages();
    }

    tabs.forEach((tab) => tab.addEventListener("click", () => setMode(tab.dataset.authTab)));
    const requestedMode = new URLSearchParams(window.location.search).get("mode");
    setMode(requestedMode === "signup" ? "signup" : "signin");

    authForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      hideMessages();
      const email = authForm.querySelector('[name="email"]').value.trim();
      const password = authForm.querySelector('[name="password"]').value;
      const fullName = (authForm.querySelector('[name="full_name"]')?.value || "").trim();
      const next = authForm.querySelector('[name="next"]')?.value || "";

      if (!email || !password) {
        errorEl.textContent = "Enter your email and password.";
        errorEl.hidden = false;
        return;
      }
      if (mode === "signup" && password.length < 8) {
        errorEl.textContent = "Use a password with at least 8 characters.";
        errorEl.hidden = false;
        return;
      }

      setBusy(submitBtn, true, submitLabel, mode === "signup" ? "Creating account…" : "Signing in…");
      try {
        const payload = { email, password, next };
        if (mode === "signup") payload.full_name = fullName;
        const data = await apiFetch(mode === "signup" ? "/signup" : "/login", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        if (data.requires_confirmation) {
          successEl.textContent = data.message || "Check your email to confirm your account, then sign in.";
          successEl.hidden = false;
          return;
        }
        window.location.assign(data.redirect || "/dashboard");
      } catch (error) {
        errorEl.textContent = error.message || "Authentication failed. Please try again.";
        errorEl.hidden = false;
      } finally {
        setBusy(submitBtn, false, submitLabel);
      }
    });
  }

  // ------------------------------------------------------------------
  // AI Job Architect form + tag input
  // ------------------------------------------------------------------
  const createForm = $("[data-create-form]");
  if (createForm) {
    const tagInput = $("[data-tag-input]", createForm);
    const tagList = $("[data-tag-list]", tagInput);
    const tagField = $("[data-tag-field]", tagInput);
    const errorEl = $("[data-form-error]", createForm);
    const submitBtn = $("[data-create-submit]", createForm);
    const submitLabel = $("[data-create-submit-label]", createForm);
    let tags = [];

    function renderTags() {
      tagList.textContent = "";
      tags.forEach((tag, index) => {
        const chip = document.createElement("span");
        chip.className = "tag";
        chip.textContent = tag;
        const remove = document.createElement("button");
        remove.type = "button";
        remove.setAttribute("aria-label", `Remove ${tag}`);
        remove.textContent = "×";
        remove.addEventListener("click", () => {
          tags.splice(index, 1);
          renderTags();
          tagField.focus();
        });
        chip.appendChild(remove);
        tagList.appendChild(chip);
      });
    }

    function addTags(raw) {
      String(raw || "")
        .split(",")
        .map((value) => value.replace(/\s+/g, " ").trim().slice(0, 60))
        .filter(Boolean)
        .forEach((value) => {
          if (tags.length >= 30) return;
          if (!tags.some((tag) => tag.toLowerCase() === value.toLowerCase())) tags.push(value);
        });
      renderTags();
    }

    tagField.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === ",") {
        event.preventDefault();
        addTags(tagField.value);
        tagField.value = "";
      } else if (event.key === "Backspace" && !tagField.value && tags.length) {
        tags.pop();
        renderTags();
      }
    });
    tagField.addEventListener("blur", () => {
      if (tagField.value.trim()) {
        addTags(tagField.value);
        tagField.value = "";
      }
    });

    function clearCreateErrors() {
      $$("[data-error-for]", createForm).forEach((el) => { el.textContent = ""; });
      errorEl.hidden = true;
      errorEl.textContent = "";
      $$(".input", createForm).forEach((input) => input.removeAttribute("aria-invalid"));
    }

    createForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearCreateErrors();
      if (tagField.value.trim()) {
        addTags(tagField.value);
        tagField.value = "";
      }

      const data = new FormData(createForm);
      const payload = {
        role_title: String(data.get("role_title") || "").trim(),
        company_name: String(data.get("company_name") || "").trim(),
        company_summary: String(data.get("company_summary") || "").trim(),
        salary_range: String(data.get("salary_range") || "").trim(),
        location: String(data.get("location") || "").trim(),
        reporting_line: String(data.get("reporting_line") || "").trim(),
        seniority: String(data.get("seniority") || "").trim(),
        key_deliverables: String(data.get("key_deliverables") || "").trim(),
        tech_stack: tags.slice(),
      };

      const fields = {};
      if (!payload.role_title) fields.role_title = "Role title is required.";
      if (!payload.company_name) fields.company_name = "Company name is required.";
      if (Object.keys(fields).length) {
        Object.entries(fields).forEach(([key, message]) => {
          const target = createForm.querySelector(`[data-error-for="${key}"]`);
          if (target) target.textContent = message;
          const input = createForm.querySelector(`[name="${key}"]`);
          if (input) { input.setAttribute("aria-invalid", "true"); input.focus(); }
        });
        errorEl.textContent = "Please fix the highlighted fields.";
        errorEl.hidden = false;
        return;
      }

      setBusy(submitBtn, true, submitLabel, "Researching & writing…");
      try {
        const result = await apiFetch("/create", { method: "POST", body: JSON.stringify(payload) });
        window.location.assign(result.redirect_url || "/dashboard");
      } catch (error) {
        if (error.data && error.data.fields) {
          Object.entries(error.data.fields).forEach(([key, message]) => {
            const target = createForm.querySelector(`[data-error-for="${key}"]`);
            if (target) target.textContent = message;
          });
        }
        errorEl.textContent = error.message || "Could not generate the mandate. Please try again.";
        errorEl.hidden = false;
        errorEl.scrollIntoView({ behavior: "smooth", block: "center" });
      } finally {
        setBusy(submitBtn, false, submitLabel);
      }
    });
  }

  // ------------------------------------------------------------------
  // Job output tabs, copy and download
  // ------------------------------------------------------------------
  const resultTabs = $$("[data-result-tab]");
  if (resultTabs.length) {
    const panels = $$("[data-result-panel]");
    resultTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.dataset.resultTab;
        resultTabs.forEach((item) => {
          const active = item === tab;
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-selected", String(active));
        });
        panels.forEach((panel) => { panel.hidden = panel.dataset.resultPanel !== target; });
      });
    });

    const jobDataEl = $("#job-data");
    let job = {};
    try {
      job = JSON.parse(jobDataEl ? jobDataEl.textContent : "{}");
    } catch (_) {
      showToast("Generated content could not be read for copy or download.", "error");
    }

    function getCopyText(target) {
      if (target === "jd") {
        const preview = $("[data-jd-preview]");
        return preview ? preview.innerText.trim() : "";
      }
      if (target === "email") return job.outreach_email || "";
      if (target === "linkedin") return job.linkedin_post || "";
      return "";
    }

    $$("[data-copy]").forEach((button) => {
      button.addEventListener("click", async () => {
        const target = button.dataset.copy;
        const text = getCopyText(target);
        if (!text) { showToast("Nothing to copy yet.", "error"); return; }
        const ok = await copyText(text);
        showToast(ok ? "Copied to clipboard." : "Clipboard access was blocked. Select the text and copy it manually.", ok ? "success" : "error");
      });
    });

    $$("[data-download]").forEach((button) => {
      button.addEventListener("click", () => {
        const target = button.dataset.target;
        const format = button.dataset.download;
        const base = slugify(`${job.role_title || "role"} ${job.company_name || ""}`.trim());
        if (target === "jd" && format === "html") {
          const title = `${job.role_title || "Job description"}${job.company_name ? ` — ${job.company_name}` : ""}`;
          const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title.replace(/[<>&]/g, "")}</title>
<style>
  body { font-family: Inter, -apple-system, "Segoe UI", sans-serif; color: #111827; line-height: 1.65; max-width: 820px; margin: 40px auto; padding: 0 22px; }
  h1, h2 { line-height: 1.2; color: #111827; }
  h1 { font-size: 2rem; margin-bottom: 18px; }
  h2 { font-size: 1.25rem; margin: 28px 0 10px; padding-top: 16px; border-top: 1px solid #e5e7eb; }
  h2:first-of-type { border-top: 0; padding-top: 0; }
  ul, ol { padding-left: 22px; }
  li { margin-bottom: 6px; }
  a { color: #6d28d9; }
</style>
</head>
<body>
${job.jd_html || ""}
</body>
</html>`;
          downloadText(`${base}-job-description.html`, html, "text/html;charset=utf-8");
        } else {
          const text = getCopyText(target);
          if (!text) { showToast("Nothing to download yet.", "error"); return; }
          if (target === "linkedin" && format === "md") {
            downloadText(`${base}-linkedin-post.md`, `${text}\n`, "text/markdown;charset=utf-8");
          } else if (target === "email") {
            downloadText(`${base}-outreach-email.txt`, `${text}\n`);
          } else {
            downloadText(`${base}-${target === "jd" ? "job-description" : "linkedin-post"}.txt`, `${text}\n`);
          }
        }
        showToast("Download started.", "success", 2600);
      });
    });
  }

  // ------------------------------------------------------------------
  // Screening form: JD mode, dropzone and batch upload
  // ------------------------------------------------------------------
  const screenForm = $("[data-screen-form]");
  if (screenForm) {
    const radios = $$('input[name="jd_choice"]', screenForm);
    const panels = $$("[data-jd-panel]", screenForm);
    const jobSelect = $("#job_id", screenForm);
    const customText = $("#custom_jd", screenForm);
    const jdFile = $("#jd_file", screenForm);
    const cvInput = $("#cvs", screenForm);
    const dropzone = $("[data-dropzone]", screenForm);
    const fileList = $("[data-file-list]", screenForm);
    const errorEl = $("[data-form-error]", screenForm);
    const statusEl = $("[data-screen-status]", screenForm);
    const submitBtn = $("[data-screen-submit]", screenForm);
    const submitLabel = $("[data-screen-submit-label]", screenForm);
    const maxMb = Number(screenForm.dataset.maxMb || 10);
    const maxFiles = Number(screenForm.dataset.maxFiles || 12);

    const ALLOWED_CV = ["pdf", "docx", "txt", "png", "jpg", "jpeg", "webp"];
    let selectedFiles = [];

    function currentChoice() {
      return radios.find((radio) => radio.checked)?.value || (jobSelect && jobSelect.options.length ? "existing" : "custom");
    }

    function syncJdMode() {
      const choice = currentChoice();
      panels.forEach((panel) => { panel.hidden = panel.dataset.jdPanel !== choice; });
      const hasJobs = jobSelect && jobSelect.options.length > 0;
      if (jobSelect) jobSelect.disabled = choice !== "existing" || !hasJobs;
      if (customText) customText.disabled = choice !== "custom";
      if (jdFile) jdFile.disabled = choice !== "custom";
    }

    radios.forEach((radio) => radio.addEventListener("change", syncJdMode));
    const preselect = new URLSearchParams(window.location.search).get("job_id");
    if (preselect && jobSelect) {
      const exists = Array.from(jobSelect.options).some((option) => option.value === preselect);
      if (exists) {
        jobSelect.value = preselect;
        const existingRadio = radios.find((radio) => radio.value === "existing");
        if (existingRadio) existingRadio.checked = true;
      }
    }
    syncJdMode();

    function validateFile(file) {
      const ext = (file.name.split(".").pop() || "").toLowerCase();
      if (!ALLOWED_CV.includes(ext)) return `Unsupported type '.${ext || "unknown"}'`;
      if (file.size <= 0) return "File is empty";
      if (file.size > maxMb * 1024 * 1024) return `Larger than ${maxMb} MB`;
      return "";
    }

    function syncCvInput() {
      if (!cvInput) return;
      try {
        const transfer = new DataTransfer();
        selectedFiles.forEach((file) => transfer.items.add(file));
        cvInput.files = transfer.files;
      } catch (_) {
        /* Some older browsers do not allow programmatic FileList updates. */
      }
    }

    function renderFiles() {
      if (!fileList) return;
      fileList.textContent = "";
      selectedFiles.forEach((file, index) => {
        const problem = validateFile(file);
        const item = document.createElement("li");
        item.className = `file-item${problem ? " is-bad" : ""}`;
        const name = document.createElement("span");
        name.textContent = file.name;
        const meta = document.createElement("small");
        meta.textContent = problem || formatBytes(file.size);
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "file-remove";
        remove.textContent = "Remove";
        remove.addEventListener("click", () => {
          selectedFiles.splice(index, 1);
          syncCvInput();
          renderFiles();
        });
        item.append(name, meta, remove);
        fileList.appendChild(item);
      });
    }

    function addFiles(fileListLike) {
      const incoming = Array.from(fileListLike || []);
      incoming.forEach((file) => {
        const duplicate = selectedFiles.some(
          (existing) => existing.name === file.name && existing.size === file.size && existing.lastModified === file.lastModified
        );
        if (!duplicate) selectedFiles.push(file);
      });
      syncCvInput();
      renderFiles();
    }

    if (cvInput) {
      cvInput.addEventListener("change", () => {
        selectedFiles = Array.from(cvInput.files || []);
        renderFiles();
      });
    }
    if (dropzone) {
      ["dragenter", "dragover"].forEach((name) => dropzone.addEventListener(name, (event) => {
        event.preventDefault();
        dropzone.classList.add("is-dragging");
      }));
      ["dragleave", "dragend"].forEach((name) => dropzone.addEventListener(name, () => dropzone.classList.remove("is-dragging")));
      dropzone.addEventListener("drop", (event) => {
        event.preventDefault();
        dropzone.classList.remove("is-dragging");
        addFiles(event.dataTransfer ? event.dataTransfer.files : []);
      });
    }

    function showScreenError(message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
      errorEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    screenForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      errorEl.hidden = true;
      errorEl.textContent = "";

      const choice = currentChoice();
      if (choice === "existing") {
        if (!jobSelect || !jobSelect.value) {
          showScreenError("Select a saved mandate, or switch to a custom job description.");
          return;
        }
      } else {
        const hasText = customText && customText.value.trim().length >= 30;
        const hasFile = jdFile && jdFile.files && jdFile.files.length > 0;
        if (!hasText && !hasFile) {
          showScreenError("Paste a job description (at least a few lines) or upload a JD file.");
          return;
        }
      }

      if (!selectedFiles.length) {
        showScreenError("Add at least one CV file to screen.");
        return;
      }
      if (selectedFiles.length > maxFiles) {
        showScreenError(`A batch can include at most ${maxFiles} CVs. Remove ${selectedFiles.length - maxFiles} file(s).`);
        return;
      }
      const invalid = selectedFiles.map((file) => ({ file, problem: validateFile(file) })).filter((item) => item.problem);
      if (invalid.length) {
        showScreenError(`Fix these files first: ${invalid.map((item) => `${item.file.name} (${item.problem})`).join("; ")}.`);
        return;
      }

      const body = new FormData();
      if (choice === "existing") {
        body.append("job_id", jobSelect.value);
      } else {
        body.append("custom_jd", customText ? customText.value.trim() : "");
        if (jdFile && jdFile.files && jdFile.files[0]) body.append("jd_file", jdFile.files[0]);
      }
      selectedFiles.forEach((file) => body.append("cvs", file, file.name));

      setBusy(submitBtn, true, submitLabel, "Screening batch…");
      if (statusEl) {
        statusEl.textContent = `Reading ${selectedFiles.length} CV${selectedFiles.length === 1 ? "" : "s"}, running OCR when needed, and evaluating against the JD. This can take up to a minute.`;
      }
      try {
        const data = await apiFetch("/screen", { method: "POST", body });
        if (Array.isArray(data.warnings) && data.warnings.length) {
          try { window.sessionStorage.setItem("rf_flash", data.warnings.join(" ")); } catch (_) { /* ignore */ }
        }
        window.location.assign(data.redirect_url || "/screen/results");
      } catch (error) {
        let message = error.message || "The screening batch failed. Please try again.";
        if (error.data && Array.isArray(error.data.errors) && error.data.errors.length) {
          message += ` ${error.data.errors.map((item) => `${item.filename}: ${item.error}`).join(" ")}`;
        }
        showScreenError(message);
        if (statusEl) statusEl.textContent = "Fix the issue and try again.";
      } finally {
        setBusy(submitBtn, false, submitLabel);
      }
    });
  }

  // ------------------------------------------------------------------
  // Leaderboard: category filters and score sorting
  // ------------------------------------------------------------------
  const leaderboard = $("[data-leaderboard]");
  if (leaderboard) {
    const rows = $$(".leader-row", leaderboard);
    const filterButtons = $$("[data-leaderboard-filter]");
    const sortSelect = $("[data-leaderboard-sort]");
    const emptyEl = $("[data-leaderboard-empty]");
    let category = "all";

    function sortRows(rowsList) {
      const mode = sortSelect ? sortSelect.value : "score-desc";
      const sorted = rowsList.slice().sort((a, b) => {
        const scoreA = Number(a.dataset.score || 0);
        const scoreB = Number(b.dataset.score || 0);
        if (mode === "score-asc") return scoreA - scoreB;
        if (mode === "recent") {
          const timeA = Date.parse(a.dataset.created || "") || 0;
          const timeB = Date.parse(b.dataset.created || "") || 0;
          return timeB - timeA;
        }
        return scoreB - scoreA;
      });
      sorted.forEach((row) => leaderboard.appendChild(row));
    }

    function applyLeaderboard() {
      filterButtons.forEach((button) => {
        const active = button.dataset.leaderboardFilter === category;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
      });
      const visible = [];
      rows.forEach((row) => {
        const show = category === "all" || row.dataset.category === category;
        row.hidden = !show;
        if (show) visible.push(row);
      });
      sortRows(visible);
      visible.forEach((row, index) => {
        const rank = row.querySelector(".leader-rank");
        if (rank) rank.textContent = `#${index + 1}`;
      });
      if (emptyEl) emptyEl.hidden = visible.length > 0;
      leaderboard.hidden = visible.length === 0;
    }

    filterButtons.forEach((button) => button.addEventListener("click", () => {
      category = button.dataset.leaderboardFilter || "all";
      applyLeaderboard();
    }));
    if (sortSelect) sortSelect.addEventListener("change", applyLeaderboard);
    applyLeaderboard();
  }

  // ------------------------------------------------------------------
  // Recruiter notes: add, pin/unpin, delete
  // ------------------------------------------------------------------
  const notesPanel = $("[data-notes-panel]");
  if (notesPanel) {
    const screeningId = notesPanel.dataset.screeningId;
    const noteForm = $("[data-note-form]", notesPanel);
    const textarea = noteForm ? noteForm.querySelector("textarea") : null;
    const submitBtn = noteForm ? noteForm.querySelector('button[type="submit"]') : null;
    const listEl = $("[data-notes-list]", notesPanel);
    const emptyEl = $("[data-notes-empty]", notesPanel);
    const countEl = $("[data-notes-count]", notesPanel);

    function refreshNoteCount() {
      const count = $$(".note-item", listEl).length;
      if (countEl) countEl.textContent = String(count);
      if (emptyEl) emptyEl.hidden = count > 0;
    }

    function buildNoteElement(note, canDelete) {
      const article = document.createElement("article");
      article.className = `note-item${note.pinned ? " is-pinned" : ""}`;
      article.dataset.noteId = note.id;
      article.dataset.created = note.created_at || "";

      const header = document.createElement("header");
      const author = document.createElement("span");
      author.className = "note-author";
      author.textContent = "Recruiter note";
      header.appendChild(author);
      if (note.pinned) {
        const pin = document.createElement("span");
        pin.className = "pin-label";
        pin.textContent = "Pinned";
        header.appendChild(pin);
      }
      const time = document.createElement("time");
      const parsed = new Date(note.created_at || Date.now());
      time.textContent = parsed.toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
      header.appendChild(time);

      const body = document.createElement("p");
      body.textContent = note.note_text || "";

      const actions = document.createElement("div");
      actions.className = "note-actions";
      const pinBtn = document.createElement("button");
      pinBtn.type = "button";
      pinBtn.className = "note-btn";
      pinBtn.dataset.notePin = "";
      pinBtn.setAttribute("aria-pressed", String(Boolean(note.pinned)));
      pinBtn.textContent = note.pinned ? "Unpin" : "Pin";
      actions.appendChild(pinBtn);

      if (canDelete) {
        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "note-btn note-btn-danger";
        deleteBtn.dataset.noteDelete = "";
        deleteBtn.textContent = "Delete";
        actions.appendChild(deleteBtn);
      }

      article.append(header, body, actions);
      return article;
    }

    function placePinned(article, pinned) {
      const items = $$(".note-item", listEl).filter((item) => item !== article);
      if (pinned) {
        listEl.prepend(article);
      } else {
        const lastPinned = [...items].reverse().find((item) => item.classList.contains("is-pinned"));
        if (lastPinned) lastPinned.after(article);
        else listEl.prepend(article);
      }
    }

    if (listEl) {
      listEl.addEventListener("click", async (event) => {
        const pinBtn = event.target.closest("[data-note-pin]");
        const deleteBtn = event.target.closest("[data-note-delete]");
        const item = event.target.closest(".note-item");
        if (!item) return;
        const noteId = item.dataset.noteId;

        if (pinBtn) {
          const nextPinned = pinBtn.getAttribute("aria-pressed") !== "true";
          pinBtn.disabled = true;
          try {
            await apiFetch(`/api/notes/${noteId}`, {
              method: "PATCH",
              body: JSON.stringify({ pinned: nextPinned }),
            });
            pinBtn.setAttribute("aria-pressed", String(nextPinned));
            pinBtn.textContent = nextPinned ? "Unpin" : "Pin";
            item.classList.toggle("is-pinned", nextPinned);
            const author = item.querySelector(".note-author");
            const existingPin = item.querySelector(".pin-label");
            if (nextPinned && !existingPin && author) {
              const pin = document.createElement("span");
              pin.className = "pin-label";
              pin.textContent = "Pinned";
              author.after(pin);
            } else if (!nextPinned && existingPin) {
              existingPin.remove();
            }
            placePinned(item, nextPinned);
            showToast(nextPinned ? "Note pinned." : "Note unpinned.", "success", 2400);
          } catch (error) {
            showToast(error.message || "Could not update the note.", "error");
          } finally {
            pinBtn.disabled = false;
          }
          return;
        }

        if (deleteBtn) {
          if (!window.confirm("Delete this note? This cannot be undone.")) return;
          deleteBtn.disabled = true;
          try {
            await apiFetch(`/api/notes/${noteId}`, { method: "DELETE" });
            item.remove();
            refreshNoteCount();
            showToast("Note deleted.", "success", 2600);
          } catch (error) {
            deleteBtn.disabled = false;
            showToast(error.message || "Could not delete the note.", "error");
          }
        }
      });
    }

    if (noteForm) {
      noteForm.addEventListener("submit", async (event) => {
        event.preventDefault();
        const text = textarea ? textarea.value.trim() : "";
        if (!text) {
          showToast("Write a note before saving.", "error", 3200);
          if (textarea) textarea.focus();
          return;
        }
        if (submitBtn) setBusy(submitBtn, true);
        try {
          const data = await apiFetch(`/api/screenings/${screeningId}/notes`, {
            method: "POST",
            body: JSON.stringify({ note_text: text }),
          });
          const note = data.note || {};
          const article = buildNoteElement(note, true);
          placePinned(article, Boolean(note.pinned));
          if (textarea) textarea.value = "";
          refreshNoteCount();
          showToast("Note saved.", "success", 2600);
          if (textarea) textarea.focus();
        } catch (error) {
          showToast(error.message || "Could not save the note.", "error");
        } finally {
          if (submitBtn) setBusy(submitBtn, false);
        }
      });
    }
  }
})();

/* Scroll-triggered reveal for pages and panels. */
(() => {
  "use strict";

  const root = document.documentElement;
  root.classList.add("js-reveal");

  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const allReveals = () => Array.from(document.querySelectorAll(".reveal"));

  if (reduceMotion || typeof IntersectionObserver !== "function") {
    allReveals().forEach((element) => element.classList.add("is-visible"));
    return;
  }

  const seen = new WeakSet();
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.1, rootMargin: "0px 0px -5% 0px" }
  );

  function observe(element) {
    if (!element || seen.has(element)) return;
    seen.add(element);
    observer.observe(element);
  }

  function scan(scope) {
    if (!scope) return;
    if (scope.nodeType === 1 && scope.matches(".reveal")) observe(scope);
    if (scope.querySelectorAll) scope.querySelectorAll(".reveal").forEach(observe);
  }

  scan(document);

  new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType === 1) scan(node);
      });
    });
  }).observe(document.body, { childList: true, subtree: true });
})();
