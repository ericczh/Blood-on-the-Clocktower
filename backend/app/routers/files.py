"""文件上传与图片服务。"""
import os
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..deps import get_db
from ..models import FileUpload
from ..config import UPLOAD_FOLDER, ALLOWED_EXTENSIONS, MAX_UPLOAD_BYTES

router = APIRouter(prefix="/api", tags=["files"])


@router.post("/files")
async def upload_file(file: UploadFile = File(...), db: Session = Depends(get_db)):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, f"不支持的文件类型(允许:{', '.join(sorted(ALLOWED_EXTENSIONS))})")

    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "文件过大(上限 16MB)")

    filename = f"{uuid.uuid4().hex[:12]}{ext}"
    UPLOAD_FOLDER.mkdir(parents=True, exist_ok=True)
    filepath = UPLOAD_FOLDER / filename
    filepath.write_bytes(content)

    rec = FileUpload(
        filename=filename,
        original_name=os.path.basename(file.filename or ""),
        file_size=len(content),
        mime_type=file.content_type,
        reference_count=1,
    )
    db.add(rec)
    db.commit()
    return {"filename": filename, "url": f"/api/images/{filename}"}


@router.get("/images/{filename}")
def get_image(filename: str):
    # 防目录穿越
    safe = os.path.basename(filename)
    filepath = UPLOAD_FOLDER / safe
    if not filepath.exists():
        raise HTTPException(404, "图片不存在")
    return FileResponse(filepath)
