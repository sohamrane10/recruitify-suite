"""Recruitify AI Platform: Flask application factory and WSGI entrypoint."""

from __future__ import annotations

import logging
import os
from datetime import datetime
from urllib.parse import urlparse

from flask import Flask, g, jsonify, render_template, request
from werkzeug.exceptions import HTTPException

from blueprints.api import api_bp
from blueprints.candidate_interview import candidate_bp
from blueprints.auth import auth_bp
from blueprints.jobs import jobs_bp
from blueprints.pages import pages_bp
from blueprints.screening import screening_bp
from blueprints.studio import studio_bp
from config import Config, WEIGHT_LABELS
from services.security import (
    apply_session_cookies,
    clear_session_cookies,
)

BAD_SECRETS = {"", "dev-only-change-me", "replace-with-random-64-char-hex"}


def create_app() -> Flask:
    if Config.FLASK_ENV == "production":
        if Config.SECRET_KEY in BAD_SECRETS or len(Config.SECRET_KEY) < 32:
            raise RuntimeError("Set a strong SECRET_KEY (at least 32 characters) in production.")

    app = Flask(__name__)
    app.config.from_object(Config)
    app.config["MAX_CONTENT_LENGTH"] = (
        Config.MAX_UPLOAD_MB * 1024 * 1024 * (Config.MAX_BATCH_FILES + 2)
    )
    app.config["JSON_SORT_KEYS"] = False

    if Config.FLASK_ENV == "production":
        app.logger.setLevel(logging.INFO)

    app.register_blueprint(auth_bp)
    app.register_blueprint(pages_bp)
    app.register_blueprint(jobs_bp)
    app.register_blueprint(screening_bp)
    app.register_blueprint(api_bp)
    app.register_blueprint(studio_bp)
    app.register_blueprint(candidate_bp)

    # ------------------------------------------------------------------
    # Template helpers
    # ------------------------------------------------------------------
    @app.template_filter("dt")
    def format_datetime(value, fmt: str = "%d %b %Y, %H:%M"):
        if not value:
            return "—"
        try:
            text = str(value).replace("Z", "+00:00")
            parsed = datetime.fromisoformat(text)
            return parsed.strftime(fmt)
        except (ValueError, TypeError):
            return str(value)[:16]

    @app.context_processor
    def inject_globals():
        return {
            "brand": Config.BRAND_NAME,
            "current_user": g.get("user"),
            "current_role": g.get("role"),
            "current_year": datetime.now().year,
            "max_upload_mb": Config.MAX_UPLOAD_MB,
            "max_batch_files": Config.MAX_BATCH_FILES,
            "weight_labels": WEIGHT_LABELS,
            "score_weights": Config.SCORE_WEIGHTS,
            "accept_threshold": Config.ACCEPT_THRESHOLD,
            "ai_configured": Config.is_ai_configured(),
            "research_configured": Config.is_research_configured(),
        }

    # ------------------------------------------------------------------
    # Response hooks: refreshed session cookies, CORS for CV auto-fill,
    # and baseline security headers.
    # ------------------------------------------------------------------
    @app.after_request
    def after_request(response):
        if g.get("refresh_cookies"):
            cookies = g.get("refresh_cookies")
            apply_session_cookies(
                response,
                cookies["access_token"],
                cookies["refresh_token"],
                cookies.get("expires_in"),
            )
        if g.get("clear_session"):
            clear_session_cookies(response)

        if request.path == "/api/cv/extract":
            origin = (request.headers.get("Origin") or "").strip().rstrip("/")
            if origin and origin in Config.allowed_origins():
                response.headers["Access-Control-Allow-Origin"] = origin
                response.headers["Vary"] = "Origin"
                response.headers["Access-Control-Allow-Methods"] = "POST, OPTIONS"
                response.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type, X-Internal-Token"
                response.headers["Access-Control-Max-Age"] = "600"

        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()")
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; "
            "script-src 'self' 'unsafe-inline'; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com data:; "
            "img-src 'self' data:; "
            "connect-src 'self'; "
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        )
        if Config.FLASK_ENV == "production":
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response

    # ------------------------------------------------------------------
    # Error handling
    # ------------------------------------------------------------------
    def _is_api_request() -> bool:
        return request.path.startswith("/api/") or request.path == "/health"

    @app.errorhandler(400)
    def bad_request(error):
        if _is_api_request():
            return jsonify({"error": "The request could not be understood.", "code": "BAD_REQUEST"}), 400
        return render_template("error.html", code=400, title="Bad request", message="The request could not be understood.", standalone=True), 400

    @app.errorhandler(403)
    def forbidden(error):
        if _is_api_request():
            return jsonify({"error": "You do not have permission to do that.", "code": "FORBIDDEN"}), 403
        return render_template("error.html", code=403, title="Access denied", message="You do not have permission to open this page.", standalone=True), 403

    @app.errorhandler(404)
    def not_found(error):
        if _is_api_request():
            return jsonify({"error": "Resource not found.", "code": "NOT_FOUND"}), 404
        return render_template("error.html", code=404, title="Page not found", message="That page or record does not exist.", standalone=True), 404

    @app.errorhandler(413)
    def too_large(error):
        message = (
            f"The upload is too large. Keep each file under {Config.MAX_UPLOAD_MB} MB "
            f"and each batch to at most {Config.MAX_BATCH_FILES} CVs."
        )
        if _is_api_request() or request.method != "GET":
            return jsonify({"error": message, "code": "PAYLOAD_TOO_LARGE"}), 413
        return render_template("error.html", code=413, title="Upload too large", message=message, standalone=True), 413

    @app.errorhandler(500)
    def server_error(error):
        app.logger.exception("Unhandled server error")
        if _is_api_request():
            return jsonify({"error": "Something went wrong on our side. Please try again.", "code": "SERVER_ERROR"}), 500
        return render_template("error.html", code=500, title="Something went wrong", message="The server could not complete that request. Please try again.", standalone=True), 500

    @app.errorhandler(Exception)
    def unhandled_exception(error):
        if isinstance(error, HTTPException):
            return error
        app.logger.exception("Unhandled exception")
        if _is_api_request():
            return jsonify({"error": "Something went wrong on our side. Please try again.", "code": "SERVER_ERROR"}), 500
        return render_template("error.html", code=500, title="Something went wrong", message="The server could not complete that request. Please try again.", standalone=True), 500

    return app


app = create_app()


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=Config.FLASK_ENV == "development")
