import { RotateCcw } from "lucide-react";

/**
 * Small button that clears saved form details so the form starts empty.
 * The user is asked once before saved values are removed.
 */
export default function RefillButton({
  onReset,
  label = "Refill",
  title = "Clear the saved details and start this form from scratch",
  confirm = true,
  className = "",
}) {
  function handleClick() {
    if (confirm) {
      const ok = window.confirm(
        "Clear the saved details in this form and start from scratch? Old values will be removed."
      );
      if (!ok) return;
    }
    onReset?.();
  }

  return (
    <button
      type="button"
      className={`btn btn-secondary btn-sm ${className}`.trim()}
      onClick={handleClick}
      title={title}
      aria-label={title}
    >
      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </button>
  );
}
