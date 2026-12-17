const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(value) {
  return EMAIL_RE.test(String(value || "").trim());
}

function toNumber(value) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}

export function validateCandidate(values) {
  const errors = {};

  if (!String(values.full_name || "").trim()) {
    errors.full_name = "Full name is required.";
  }

  if (String(values.age ?? "").trim() === "") {
    errors.age = "Age is required.";
  } else {
    const age = toNumber(values.age);
    if (!Number.isInteger(age) || age < 18 || age > 90) {
      errors.age = "Age must be a whole number between 18 and 90.";
    }
  }

  const total = toNumber(values.total_experience);
  if (total !== null && (Number.isNaN(total) || total < 0 || total > 70)) {
    errors.total_experience = "Enter total experience in years (0–70), e.g. 5.5.";
  }

  const relevant = toNumber(values.relevant_experience);
  if (relevant !== null && (Number.isNaN(relevant) || relevant < 0 || relevant > 70)) {
    errors.relevant_experience = "Enter relevant experience in years (0–70), e.g. 4.5.";
  } else if (relevant !== null && total !== null && !Number.isNaN(total) && relevant > total) {
    errors.relevant_experience = "Relevant experience cannot exceed total experience.";
  }

  const reportsRaw = String(values.direct_reportees ?? "").trim();
  if (reportsRaw !== "") {
    const reports = Number(reportsRaw);
    if (!Number.isInteger(reports) || reports < 0 || reports > 100000) {
      errors.direct_reportees = "Direct reportees must be a whole number of 0 or more.";
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateClient(values, { allowInactive = false } = {}) {
  const errors = {};

  if (!String(values.company_name || "").trim()) {
    errors.company_name = "Company name is required.";
  }

  const email = String(values.email || "").trim();
  if (email && !isValidEmail(email)) {
    errors.email = "Enter a valid email address.";
  }

  const vacantRaw = String(values.vacant_positions ?? "").trim();
  const vacant = Number(vacantRaw);
  if (vacantRaw === "" || !Number.isInteger(vacant) || vacant < 1) {
    errors.vacant_positions = "Vacant positions must be a whole number of at least 1.";
  }

  const allowedStatuses = allowInactive ? ["Active", "Inactive", "Pending"] : ["Active", "Pending"];
  if (!allowedStatuses.includes(values.status)) {
    errors.status = "Choose a valid status.";
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateStaff(values) {
  const errors = {};

  if (!["manager", "recruiter"].includes(values.role)) {
    errors.role = "Choose Manager or Recruiter.";
  }
  if (!String(values.full_name || "").trim()) {
    errors.full_name = "Full name is required.";
  }
  const email = String(values.email || "").trim();
  if (!email) {
    errors.email = "Email is required.";
  } else if (!isValidEmail(email)) {
    errors.email = "Enter a valid email address.";
  }
  const password = String(values.password || "");
  if (password.length < 8) {
    errors.password = "Use at least 8 characters.";
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = "Include at least one letter and one number.";
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateVacancies(value) {
  const number = Number(String(value ?? "").trim());
  if (String(value ?? "").trim() === "" || !Number.isInteger(number) || number < 0) {
    return "Vacant positions must be a whole number of 0 or more.";
  }
  return "";
}
