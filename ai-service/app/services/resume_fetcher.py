import httpx
from fastapi import HTTPException, status
from app.core.config import get_settings
from app.core.security import validate_resume_download_url
from app.schemas.application import ResumeReference


async def fetch_authorized_resume_bytes(resume_ref: ResumeReference) -> bytes:
    """Fetch resume bytes from an authorized HTTP(S) reference with SSRF & size guards."""
    settings = get_settings()
    download_url = validate_resume_download_url(str(resume_ref.downloadUrl))

    headers = {"X-AI-Service-Key": settings.internal_api_key}
    if resume_ref.authToken:
        headers["X-Resume-Token"] = resume_ref.authToken

    try:
        async with httpx.AsyncClient(timeout=20.0, follow_redirects=False) as client:
            response = await client.get(download_url, headers=headers)
    except httpx.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "RESUME_FETCH_FAILED",
                "message": f"Failed to fetch resume from authorized reference: {exc}",
            },
        ) from exc

    if response.status_code >= 400:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "RESUME_FETCH_REJECTED",
                "message": f"Authorized resume endpoint returned HTTP {response.status_code}.",
            },
        )

    if len(response.content) > settings.max_resume_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail={
                "code": "FILE_TOO_LARGE",
                "message": "Fetched resume exceeds maximum allowed size.",
            },
        )

    return response.content
