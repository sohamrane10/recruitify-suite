"""Multi-format CV/JD text extraction with OCR fallback for scanned files."""

from __future__ import annotations

import io
import os
import time
from pathlib import Path

from docx import Document
from PIL import Image, ImageOps
from pypdf import PdfReader

from config import Config
from services import llm_service
from services.llm_service import LLMConfigurationError, LLMError

MAX_VISION_DIMENSION = 2000
JSON_TEXT_EXTENSIONS = {"txt"}


class ExtractionError(ValueError):
    """Raised when a document cannot be read or yields no usable text."""


def _extension(filename: str) -> str:
    return os.path.splitext(filename or "")[1].lower().lstrip(".")


def _prepare_image_for_vision(image: Image.Image) -> bytes:
    image = ImageOps.exif_transpose(image).convert("RGB")
    image.thumbnail((MAX_VISION_DIMENSION, MAX_VISION_DIMENSION))
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=86, optimize=True)
    return buffer.getvalue()


def _extract_docx(data: bytes, warnings: list[str]) -> str:
    document = Document(io.BytesIO(data))
    parts: list[str] = []
    for paragraph in document.paragraphs:
        text = paragraph.text.strip()
        if text:
            parts.append(text)
    for table_index, table in enumerate(document.tables, start=1):
        for row in table.rows:
            cells: list[str] = []
            for cell in row.cells:
                cell_text = " ".join(cell.text.split())
                if cell_text and (not cells or cell_text != cells[-1]):
                    cells.append(cell_text)
            if cells:
                parts.append(" | ".join(cells))
        if table.rows:
            warnings.append(f"Extracted table {table_index} as row text.")
    return "\n".join(parts)


def _extract_pdf_text(data: bytes, warnings: list[str]) -> tuple[str, int]:
    reader = PdfReader(io.BytesIO(data))
    if getattr(reader, "is_encrypted", False):
        try:
            if reader.decrypt("") == 0:
                warnings.append("PDF is password protected; text extraction may be incomplete.")
        except Exception:
            warnings.append("PDF is encrypted and could not be decrypted.")
            return "", len(reader.pages)

    pages: list[str] = []
    for index, page in enumerate(reader.pages, start=1):
        try:
            text = page.extract_text() or ""
            if text.strip():
                pages.append(text.strip())
        except Exception as exc:
            warnings.append(f"Page {index} text extraction failed ({type(exc).__name__}).")
    return "\n\n".join(pages), len(reader.pages)


def _ocr_pdf_pages(data: bytes, page_count: int, warnings: list[str]) -> str:
    """Render the first pages of a PDF to images and OCR them with Groq Vision."""
    import pypdfium2 as pdfium

    max_pages = min(page_count, Config.OCR_MAX_PAGES)
    if page_count > max_pages:
        warnings.append(f"OCR limited to the first {max_pages} of {page_count} PDF pages.")

    ocr_parts: list[str] = []
    document = pdfium.PdfDocument(data)
    try:
        for index in range(max_pages):
            try:
                page = document[index]
                bitmap = page.render(scale=2.0)
                image = bitmap.to_pil()
                image_bytes = _prepare_image_for_vision(image)
                text = llm_service.vision_ocr(image_bytes, mime_type="image/jpeg").strip()
                if text:
                    ocr_parts.append(f"[OCR Page {index + 1}]\n{text}")
            except LLMConfigurationError:
                raise
            except LLMError:
                raise
            except Exception as exc:
                warnings.append(f"OCR failed for page {index + 1} ({type(exc).__name__}).")
    finally:
        close = getattr(document, "close", None)
        if callable(close):
            close()
    return "\n\n".join(ocr_parts)


def _looks_like_image(extension: str) -> bool:
    return extension in {"png", "jpg", "jpeg", "webp"}


def extract_document(file_path: str | Path, original_filename: str | None = None, mime_type: str | None = None) -> dict:
    """Extract text from a .pdf, .docx, .txt or image file.

    Returns text and a diagnostics payload suitable for extraction_logs.
    """
    started = time.perf_counter()
    path = Path(file_path)
    filename = original_filename or path.name
    extension = _extension(filename) or _extension(path.name)
    warnings: list[str] = []
    extraction_method = ""
    ocr_triggered = False
    text = ""

    try:
        data = path.read_bytes()
        if not data:
            raise ExtractionError("The uploaded file is empty.")

        if extension == "txt":
            extraction_method = "plaintext"
            try:
                text = data.decode("utf-8-sig")
            except UnicodeDecodeError:
                text = data.decode("latin-1", errors="replace")
                warnings.append("Text was not valid UTF-8; decoded as Latin-1.")

        elif extension == "docx":
            extraction_method = "python-docx"
            try:
                text = _extract_docx(data, warnings)
            except ExtractionError:
                raise
            except Exception as exc:
                raise ExtractionError("The DOCX file could not be read. It may be corrupt.") from exc

        elif extension == "pdf":
            extraction_method = "pypdf"
            try:
                text, page_count = _extract_pdf_text(data, warnings)
            except ExtractionError:
                raise
            except Exception as exc:
                raise ExtractionError("The PDF file could not be read. It may be corrupt.") from exc

            if len(text.strip()) < Config.OCR_MIN_CHARS and page_count > 0:
                if not Config.GROQ_API_KEY:
                    warnings.append(
                        "Scanned or image-only PDF detected, but GROQ_API_KEY is not configured; OCR skipped."
                    )
                else:
                    try:
                        ocr_triggered = True
                        extraction_method = "hybrid"
                        ocr_text = _ocr_pdf_pages(data, page_count, warnings)
                        if ocr_text:
                            text = f"{text}\n\n{ocr_text}".strip() if text.strip() else ocr_text
                        else:
                            warnings.append("OCR ran but returned no readable text.")
                    except LLMConfigurationError:
                        ocr_triggered = False
                        extraction_method = "pypdf"
                        warnings.append("AI OCR is not configured; scanned PDF was not transcribed.")
                    except LLMError as exc:
                        warnings.append(f"AI OCR failed: {exc}")
                        extraction_method = "hybrid"
                    except Exception as exc:
                        warnings.append(f"OCR pipeline failed ({type(exc).__name__}).")
                        extraction_method = "pypdf"

        elif _looks_like_image(extension):
            extraction_method = "groq-vision-ocr"
            if not Config.GROQ_API_KEY:
                raise ExtractionError(
                    "Image CVs need AI OCR, but GROQ_API_KEY is not configured on the AI platform."
                )
            try:
                with Image.open(io.BytesIO(data)) as image:
                    image.load()
                    image_bytes = _prepare_image_for_vision(image)
            except Exception as exc:
                raise ExtractionError("The image file could not be read. It may be corrupt.") from exc
            try:
                ocr_triggered = True
                text = llm_service.vision_ocr(image_bytes, mime_type="image/jpeg")
            except LLMError as exc:
                raise ExtractionError(f"AI OCR failed for this image: {exc}") from exc

        else:
            raise ExtractionError(
                f"Unsupported file type '.{extension or 'unknown'}'. Use PDF, DOCX, TXT, PNG, JPG or WEBP."
            )
    except ExtractionError:
        raise
    except OSError as exc:
        raise ExtractionError("The uploaded file could not be read from temporary storage.") from exc

    text = (text or "").replace("\x00", "").strip()
    duration_ms = int((time.perf_counter() - started) * 1000)
    return {
        "text": text,
        "extraction_method": extraction_method or "plaintext",
        "ocr_triggered": ocr_triggered,
        "warnings": warnings,
        "char_count": len(text),
        "duration_ms": duration_ms,
    }
