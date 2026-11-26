import hmac
from urllib.parse import urlparse
from fastapi import Header, HTTPException, status
from app.core.config import get_settings


def verify_internal_api_key(
    x_ai_service_key: str | None = Header(default=None, alias="X-AI-Service-Key"),
) -> str:
    """Validate internal service-to-service secret on protected FastAPI endpoints."""
    settings = get_settings()
    expected = settings.internal_api_key.strip()

    if not expected:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={
                "code": "INTERNAL_AUTH_NOT_CONFIGURED",
                "message": "INTERNAL_API_KEY is not configured on the AI service.",
            },
        )

    if not x_ai_service_key or not hmac.compare_digest(x_ai_service_key, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": "UNAUTHORIZED_SERVICE",
                "message": "Invalid or missing X-AI-Service-Key header.",
            },
        )

    return x_ai_service_key


def validate_resume_download_url(download_url: str) -> str:
    """Allow only HTTP(S) URLs targeting configured hosts (prevents local file / SSRF access)."""
    parsed = urlparse(download_url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_RESUME_URL",
                "message": "Resume reference must be a valid HTTP or HTTPS URL.",
            },
        )

    settings = get_settings()
    allowed_hosts = settings.allowed_resume_host_list
    hostname = parsed.hostname.lower()

    if "*" not in allowed_hosts and not any(
        hostname == allowed or hostname.endswith(f".{allowed.lstrip('.')}")
        for allowed in allowed_hosts
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "RESUME_HOST_NOT_ALLOWED",
                "message": f"Resume fetch host '{hostname}' is not in ALLOWED_RESUME_HOSTS.",
            },
        )

    return download_url
