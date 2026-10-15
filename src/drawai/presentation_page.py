"""Native Page documents shared by Workbench parsing, processing and export.

Object geometry is always in points. Reconstruction evidence and processing
instructions live in metadata; they are never exported as PowerPoint properties.
"""

from __future__ import annotations

import hashlib
import mimetypes
import math
import shutil
import uuid
from collections.abc import Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from pptx_skill.document import Document, Object, Page, export_pptx, load_document
from drawai.v2.schema import ElementPlan, ProcessingIntent
from drawai.v2.processors import (
    CropProcessor,
    CropNoBgProcessor,
    ImageGenerateProcessor,
    ImageEditProcessor,
)

PAGE_FORMAT = "presentation.document.v1"
PT_PER_PX = 0.75
PAGE_PROCESSING_TYPES = (
    "no_process",
    "crop",
    "crop_nobg",
    "image_generate",
    "image_edit",
)


def normalize_page_processing_types(values=None) -> tuple[str, ...]:
    if values is None:
        return PAGE_PROCESSING_TYPES
    if not isinstance(values, (list, tuple)) or not values:
        raise ValueError("page_processing_types must be a non-empty array")
    if any(item not in PAGE_PROCESSING_TYPES for item in values):
        raise ValueError("Unsupported native Page processing type")
    return tuple(dict.fromkeys(values))


def walk_objects(objects):
    for obj in objects:
        yield obj
        yield from walk_objects(obj.children)


def load_page_document(path: str | Path) -> Document:
    doc = load_document(Path(path))
    if len(doc.pages) != 1:
        raise ValueError("Workbench page nodes require exactly one Page per document")
    size = doc.properties.get("document.page_size", {})
    for key in ("width", "height"):
        value = size.get(key)
        if (
            isinstance(value, bool)
            or not isinstance(value, (float, int))
            or not 72 <= value <= 4032
        ):
            raise ValueError(
                f"document.page_size.{key} must be between 72 and 4032 points"
            )
    return doc


def page_from_candidates(
    candidates: Sequence[Any],
    *,
    page_id: str,
    source_image: str,
    canvas: Mapping[str, Any],
    producer: str,
) -> Document:
    width = float(canvas.get("width_px", canvas.get("width", 0)))
    height = float(canvas.get("height_px", canvas.get("height", 0)))
    if width <= 0 or height <= 0:
        raise ValueError("Page source canvas must have positive width and height")
    # PowerPoint slide dimensions are limited to 1–56 inches. Normalize tiny
    # inputs and large scans uniformly while retaining the source-pixel mapping.
    scale = min(max(PT_PER_PX, 72 / min(width, height)), 4032 / max(width, height))
    if min(width, height) * scale < 72:
        raise ValueError(
            "Source aspect ratio exceeds PowerPoint's 1–56 inch page limits"
        )
    objects = []
    for index, candidate in enumerate(candidates):
        raw = candidate.to_dict() if hasattr(candidate, "to_dict") else dict(candidate)
        x, y, w, h = (float(v) for v in raw["bbox"])
        if w <= 0 or h <= 0:
            raise ValueError(
                f"Invalid parser candidate bbox: {raw.get('candidate_id')}"
            )
        text = raw.get("text")
        props = {
            "object.frame": {
                "left": x * scale,
                "top": y * scale,
                "width": w * scale,
                "height": h * scale,
            },
            "object.z_order": index,
        }
        if text:
            props.update(
                {
                    "text.run.font.size": max(1, h * scale * 0.8),
                    "text.body.insets": {
                        side: 0 for side in ("left", "top", "right", "bottom")
                    },
                    "text.body.paragraphs": [
                        {"content": [{"kind": "run", "text": str(text)}]}
                    ],
                }
            )
        else:
            props.update({"shape.geometry.preset": "rect", "paint.kind": "none"})
        objects.append(
            Object(
                id=str(raw.get("candidate_id") or f"{producer}_{index}"),
                kind="text_box" if text else "shape",
                properties=props,
                metadata={
                    "source_refs": [raw.get("candidate_id")],
                    "parser": producer,
                    "role": raw.get("element_type", "unknown"),
                    "confidence": raw.get("confidence"),
                    "geometry_px": raw.get("geometry"),
                    "processing": {"type": "no_process", "parameters": {}},
                    "evidence": raw,
                },
            )
        )
    return Document(
        id=page_id + "_document",
        properties={
            "document.page_size": {
                "width": round(width * scale, 6),
                "height": round(height * scale, 6),
            }
        },
        pages=[
            Page(
                id=page_id,
                objects=objects,
                metadata={
                    "source": {
                        "image": source_image,
                        "width_px": width,
                        "height_px": height,
                        "pt_per_px": scale,
                    },
                    "producer": producer,
                },
            )
        ],
    )


def page_pt_per_px(document: Document) -> float:
    source = document.pages[0].metadata.get("source", {})
    if not isinstance(source, Mapping):
        raise ValueError("Page.metadata.source must be an object")
    value = source.get("pt_per_px", PT_PER_PX)
    if (
        isinstance(value, bool)
        or not isinstance(value, (float, int))
        or not math.isfinite(value)
        or value <= 0
    ):
        raise ValueError("Page.metadata.source.pt_per_px must be finite and positive")
    return float(value)


def fuse_page_documents(documents: Sequence[Document]) -> Document:
    if not documents:
        raise ValueError("Page Fuse needs at least one document")
    result = documents[0].model_copy(deep=True)
    result.pages[0].objects = []
    seen = {result.pages[0].id}
    for document in documents:
        if len(document.pages) != 1 or document.properties.get(
            "document.page_size"
        ) != result.properties.get("document.page_size"):
            raise ValueError("Page Fuse inputs must have the same single-page canvas")
        if document.assets:
            raise ValueError(
                "Page Fuse accepts parser evidence before asset processing"
            )
        for obj in document.pages[0].objects:
            obj = obj.model_copy(deep=True)
            for child in walk_objects([obj]):
                base = child.id
                number = 2
                while child.id in seen:
                    child.id = f"{base}_{number}"
                    number += 1
                seen.add(child.id)
            obj.properties["object.z_order"] = len(result.pages[0].objects)
            result.pages[0].objects.append(obj)
    result.pages[0].metadata["producer"] = "page_fuse"
    return Document.model_validate(result.model_dump(by_alias=True))


def validate_document_assets(document: Document, base_dir: Path) -> None:
    if len(document.pages) != 1:
        raise ValueError("Workbench page nodes require exactly one Page")
    page_pt_per_px(document)
    for asset_id, asset in document.assets.items():
        if "path" in asset and not (base_dir / asset["path"]).is_file():
            raise FileNotFoundError(
                f"Missing document asset {asset_id}: {asset['path']}"
            )
        if "path" not in asset and "data" not in asset:
            raise ValueError(f"Document asset {asset_id} needs path or data")
    for obj in walk_objects(document.pages[0].objects):
        for key in (
            "picture.asset_ref",
            "picture.svg_asset",
            "embedded.asset_ref",
            "media.asset_ref",
        ):
            ref = obj.properties.get(key)
            if ref and ref not in document.assets:
                raise ValueError(f"Object {obj.id}: unresolved {key} {ref}")
        processing = obj.metadata.get("processing", {})
        if not isinstance(processing, Mapping):
            raise ValueError(f"Object {obj.id}: metadata.processing must be an object")
        if processing.get("type", "no_process") not in PAGE_PROCESSING_TYPES:
            raise ValueError(
                f"Object {obj.id}: unsupported Page processing type {processing.get('type')}"
            )


def save_page_document(document: Document, path: str | Path) -> Path:
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    validated = Document.model_validate(document.model_dump(by_alias=True))
    temporary = target.with_name(target.name + "." + uuid.uuid4().hex + ".tmp")
    temporary.write_text(
        validated.model_dump_json(by_alias=True, exclude_none=True, indent=2) + "\n",
        encoding="utf-8",
    )
    temporary.replace(target)
    return target


def copy_document_bundle(source: str | Path, target: str | Path) -> Path:
    source, target = Path(source), Path(target)
    doc = load_page_document(source)
    validate_document_assets(doc, source.parent)
    for asset_id, asset in doc.assets.items():
        if "path" not in asset:
            continue
        original = (source.parent / asset["path"]).resolve()
        key = hashlib.sha256(asset_id.encode()).hexdigest()[:16]
        relative = Path("assets") / (key + original.suffix.lower())
        destination = target.parent / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        if original != destination.resolve():
            shutil.copy2(original, destination)
        asset["path"] = relative.as_posix()
    # Imported native documents may also carry a template package.
    if doc.template and "path" in doc.template:
        original = (source.parent / doc.template["path"]).resolve()
        relative = Path("assets") / ("template" + original.suffix)
        destination = target.parent / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        if original != destination.resolve():
            shutil.copy2(original, destination)
        doc.template["path"] = relative.as_posix()
    return save_page_document(doc, target)


def materialize_page_assets(
    source: str | Path,
    target: str | Path,
    *,
    source_image_path: str | Path,
    rmbg_config=None,
    rmbg_client=None,
    image_generate=None,
    image_edit=None,
    allowed_processing_types=None,
) -> Path:
    allowed = normalize_page_processing_types(allowed_processing_types)
    target = copy_document_bundle(source, target)
    doc = load_page_document(target)
    processors = {
        "crop": CropProcessor(),
        "crop_nobg": CropNoBgProcessor(rmbg_client=rmbg_client),
        "image_generate": ImageGenerateProcessor(image_generate=image_generate),
        "image_edit": ImageEditProcessor(image_edit=image_edit),
    }
    objects = list(walk_objects(doc.pages[0].objects))

    def materialize(obj):
        processing = obj.metadata.get("processing", {})
        operation = processing.get("type", "no_process")
        if operation not in allowed:
            raise ValueError(f"Object {obj.id}: processor {operation} is disabled")
        if operation == "image_generate" and image_generate is None:
            raise RuntimeError(
                "Page image_generate requires a configured image provider"
            )
        if operation == "image_edit" and image_edit is None:
            raise RuntimeError("Page image_edit requires a configured image provider")
        if operation == "no_process":
            return None
        if operation not in processors:
            raise ValueError(
                f"Object {obj.id}: unsupported Page processing type {operation}"
            )
        if obj.children:
            raise ValueError(f"Object {obj.id}: process leaf objects before grouping")
        if operation == "crop_nobg" and (
            rmbg_config is None or not rmbg_config.enabled
        ):
            raise RuntimeError(
                "Page crop_nobg requires an enabled background removal processor"
            )
        frame = obj.properties["object.frame"]
        bbox = tuple(
            float(frame[key]) / page_pt_per_px(doc)
            for key in ("left", "top", "width", "height")
        )
        x, y, w, h = bbox
        params = dict(processing.get("parameters", {}))
        params.setdefault(
            "prompt",
            f"Reconstruct the {obj.metadata.get('role', 'illustration')} in this region faithfully.",
        )
        if rmbg_config is not None:
            params.setdefault("timeout_s", rmbg_config.timeout_seconds)
            params.setdefault("model_path", rmbg_config.model_path)
        plan = ElementPlan(
            element_id=obj.id,
            source_candidate_ids=tuple(obj.metadata.get("source_refs") or [obj.id]),
            element_type=str(obj.metadata.get("role", obj.kind)),
            bbox=bbox,
            geometry=obj.metadata.get("geometry_px")
            or {"kind": "bbox", "bbox": [x, y, x + w, y + h]},
            z_order=int(obj.properties.get("object.z_order", 0)),
            confidence="medium",
            processing_intent=ProcessingIntent(
                object_type=obj.kind, processing_type=operation, parameters=params
            ),
            review_status="agent_refined",
            created_by_stage="asset_prepare",
            change_reason="Native Page asset processing",
        )
        package = processors[operation].process(
            target.parent, plan, source_image_path=source_image_path
        )
        active = package.active_result
        if package.status != "ok" or not active or not active.get("path"):
            raise RuntimeError(
                f"Object {obj.id}: processor did not produce an active asset"
            )
        asset_path = str(active["path"])
        asset_id = "asset_" + obj.id
        obj.kind = "picture"
        obj.properties = {
            key: value
            for key, value in obj.properties.items()
            if key.startswith("object.")
        }
        obj.properties.update(
            {"picture.asset_ref": asset_id, "picture.aspect_fit": "stretch"}
        )
        obj.metadata["materialization"] = {
            "status": "ok",
            "processing_type": operation,
            "asset_ref": asset_id,
            "result_id": active.get("result_id"),
        }
        return asset_id, {
            "path": asset_path,
            "content_type": mimetypes.guess_type(asset_path)[0] or "image/png",
        }

    with ThreadPoolExecutor(max_workers=min(4, max(1, len(objects)))) as executor:
        for result in executor.map(materialize, objects):
            if result:
                doc.assets[result[0]] = result[1]
    validate_document_assets(doc, target.parent)
    return save_page_document(doc, target)


def export_page_document(
    source: str | Path, target: str | Path, *, preview_dir: str | Path | None = None
) -> dict:
    source, target = Path(source), Path(target)
    doc = load_page_document(source)
    validate_document_assets(doc, source.parent)
    report = export_pptx(doc, target, asset_root=source.parent)
    report.update(
        status="ok",
        export_backend="drawai_native_shapes",
        effective_export_mode="native_shapes",
        editable_surface="native_objects",
    )
    if preview_dir is not None:
        from pptx_skill.io import render_pptx

        if shutil.which("soffice") and shutil.which("pdftoppm"):
            report["preview"] = render_pptx(target, Path(preview_dir))
        else:
            report["preview"] = {
                "status": "unavailable",
                "reason": "PPTX preview requires soffice and pdftoppm",
            }
    return report
