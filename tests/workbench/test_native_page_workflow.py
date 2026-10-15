from __future__ import annotations

from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pptx import Presentation
from pptx_skill.document import make_connector
from pptx_skill.io import inspect_pptx

from drawai.presentation_page import (
    PAGE_FORMAT,
    copy_document_bundle,
    export_page_document,
    fuse_page_documents,
    load_page_document,
    materialize_page_assets,
    page_from_candidates,
    save_page_document,
)
from drawai.workflow.agents import agent_preset_by_id, render_agent_prompt
from drawai.workflow.formats import validate_format_file
from drawai.workflow.node_runs import begin_node_run
from drawai.workflow.runner import NodeRunContext, WorkflowRunner
from drawai.workflow.templates import (
    default_drawai_workflow_template,
    workflow_template_from_dict,
)
from drawai.workflow.validation import validate_workflow_template
from drawai.workbench.api import create_app, _workflow_viewer_elements_from_payload
from drawai.workbench.models import WorkbenchSettings
from drawai.workbench.runner import WorkbenchRunner
from drawai.workbench.store import WorkbenchStore


def source_document(tmp_path):
    image = tmp_path / "source.png"
    Image.new("RGB", (400, 240), "#336699").save(image)
    doc = page_from_candidates(
        [
            {
                "candidate_id": "title",
                "bbox": [20, 10, 240, 40],
                "text": "Editable title",
                "element_type": "text",
            },
            {
                "candidate_id": "photo",
                "bbox": [100, 80, 120, 100],
                "element_type": "image",
            },
        ],
        page_id="slide",
        source_image=str(image),
        canvas={"width_px": 400, "height_px": 240},
        producer="ocr_parse",
    )
    doc.pages[0].objects[1].metadata["processing"]["type"] = "crop"
    return image, doc


def test_native_crop_bundle_and_export_preserve_points_and_editability(tmp_path):
    image, doc = source_document(tmp_path)
    source = save_page_document(doc, tmp_path / "input" / "page.document.json")
    materialized = materialize_page_assets(
        source, tmp_path / "process" / "page.document.json", source_image_path=image
    )
    final = copy_document_bundle(
        materialized, tmp_path / "compose" / "page.document.json"
    )
    composed = load_page_document(final)
    composed.pages[0].objects.append(
        make_connector(
            "arrow",
            (20, 160),
            (250, 160),
            properties={"stroke.width": 2, "stroke.paint": "#333333"},
        )
    )
    save_page_document(composed, final)
    assert validate_format_file(PAGE_FORMAT, final).ok
    output = tmp_path / "result.pptx"
    report = export_page_document(final, output)
    assert report["validation"]["status"] == "ok"
    prs = Presentation(output)
    assert len(prs.slides) == 1
    assert prs.slide_width.pt == 300 and prs.slide_height.pt == 180
    title = next(shape for shape in prs.slides[0].shapes if shape.has_text_frame)
    photo = next(shape for shape in prs.slides[0].shapes if hasattr(shape, "image"))
    arrow = next(shape for shape in prs.slides[0].shapes if shape.shape_type == 9)
    assert title.text == "Editable title"
    assert title.left.pt == 15 and title.top.pt == 7.5
    assert photo.image.size == (120, 100)
    assert arrow.width.pt == 230
    assert not list(tmp_path.rglob("*.svg"))
    # Relocated sources remain usable without either upstream document directory.
    asset = composed.assets["asset_photo"]
    assert (final.parent / asset["path"]).is_file()
    assert not Path(asset["path"]).is_absolute()


def test_parser_fusion_retains_both_sources_and_has_unique_ids(tmp_path):
    _, doc = source_document(tmp_path)
    fused = fuse_page_documents([doc, doc])
    ids = [obj.id for obj in fused.pages[0].objects]
    assert len(set(ids)) == 4
    assert fused.pages[0].metadata["source"]["width_px"] == 400
    assert fused.pages[0].objects[2].metadata["source_refs"] == ["title"]
    other = doc.model_copy(deep=True)
    other.properties["document.page_size"]["width"] = 900
    with pytest.raises(ValueError, match="same single-page canvas"):
        fuse_page_documents([doc, other])


def test_native_page_overlay_maps_points_to_original_pixels(tmp_path):
    _, doc = source_document(tmp_path)
    items = _workflow_viewer_elements_from_payload(
        doc.model_dump(by_alias=True), "page"
    )
    assert items[0]["bbox"] == [20, 10, 240, 40]
    assert items[1]["processing_intent"]["processing_type"] == "crop"


def test_native_format_rejects_missing_assets_and_unsupported_processing(tmp_path):
    _, doc = source_document(tmp_path)
    doc.assets["missing"] = {"path": "missing.png", "content_type": "image/png"}
    path = save_page_document(doc, tmp_path / "page.document.json")
    result = validate_format_file(PAGE_FORMAT, path)
    assert not result.ok and "Missing document asset" in result.errors[0]
    doc.assets = {}
    doc.pages[0].objects[0].metadata["processing"]["type"] = "svg_self_draw"
    save_page_document(doc, path)
    assert not validate_format_file(PAGE_FORMAT, path).ok


def test_native_agent_prompt_uses_page_contract_and_respects_processor_settings(
    tmp_path,
):
    for preset in ("page_refine", "page_compose"):
        prompt = render_agent_prompt(
            agent_preset_by_id(preset),
            inputs=[
                {
                    "path": "input/page.document.json",
                    "type": "page",
                    "format_id": PAGE_FORMAT,
                }
            ],
            node_config={
                "node_id": preset,
                "page_processing_types": ["no_process", "crop"],
                "drawai_tools": ["format", "presentation"],
            },
        )
        assert PAGE_FORMAT in prompt.text and "SVG Compose" not in prompt.text
        assert (
            "page-spec-assets" not in prompt.text and "svg-validate" not in prompt.text
        )
        assert prompt.outputs[0]["format_id"] == PAGE_FORMAT
        if preset == "page_refine":
            assert (
                "### crop\n" in prompt.text and "### image_generate" not in prompt.text
            )
    custom = render_agent_prompt(
        agent_preset_by_id("page_refine"),
        inputs=[],
        node_config={"task": "Keep this custom instruction."},
    )
    assert "Keep this custom instruction." in custom.text


def test_saved_legacy_page_dag_migrates_ports_prompts_and_links():
    payload = default_drawai_workflow_template().to_dict()
    names = {
        "page_fuse": "page_spec_fuse",
        "page_refine": "page_spec_refine",
        "page_compose": "svg_compose",
        "pptx_export": "svg_to_ppt",
    }
    for node in payload["nodes"]:
        original = node["node_id"]
        node["node_id"] = names.get(original, original)
        for direction in ("inputs", "outputs"):
            for port in node[direction]:
                if "page" in port["types"]:
                    port["types"] = [
                        "page_spec" if item == "page" else item
                        for item in port["types"]
                    ]
                    port["formats"] = ["drawai.page_spec.v1"]
                    port["port_id"] = {
                        "page": "page_spec",
                        "sam_page": "sam_page_spec",
                        "ocr_page": "ocr_page_spec",
                    }.get(port["port_id"], port["port_id"])
        if original in {"page_refine", "page_compose"}:
            node["config"]["preset_id"] = (
                "page_spec_refine" if original == "page_refine" else "svg_generation"
            )
            node["config"]["task"] = "User's old PageSpec/SVG instructions"
        if original == "page_fuse":
            node["config"]["processor_id"] = "page_spec_fuse"
        if original == "pptx_export":
            node["config"]["exporter_id"] = "svg_to_ppt"
            node["inputs"][0].update(
                port_id="semantic_svg",
                types=["semantic_svg"],
                formats=["drawai.semantic_svg.v1"],
            )
    # Recreate the legacy composer and parser output ports and their actual links.
    for node in payload["nodes"]:
        if node["node_id"] == "svg_compose":
            node["outputs"][0].update(
                port_id="semantic_svg",
                types=["semantic_svg"],
                formats=["drawai.semantic_svg.v1"],
            )
        if node["node_id"] in {"sam_parse", "ocr_parse"}:
            node["outputs"][0]["port_id"] = (
                "sam_page_spec" if node["node_id"] == "sam_parse" else "ocr_page_spec"
            )
    for edge in payload["edges"]:
        old_source, old_target = edge["source_node_id"], edge["target_node_id"]
        edge["source_node_id"] = names.get(old_source, old_source)
        edge["target_node_id"] = names.get(old_target, old_target)
        edge["source_port_id"] = {"page": "page_spec"}.get(
            edge["source_port_id"], edge["source_port_id"]
        )
        edge["target_port_id"] = {
            "page": "page_spec",
            "sam_page": "sam_page_spec",
            "ocr_page": "ocr_page_spec",
        }.get(edge["target_port_id"], edge["target_port_id"])
        if old_source in {"sam_parse", "ocr_parse"}:
            edge["source_port_id"] = (
                "sam_page_spec" if old_source == "sam_parse" else "ocr_page_spec"
            )
        if old_source == "page_compose":
            edge["source_port_id"] = "semantic_svg"
        if old_target == "pptx_export":
            edge["target_port_id"] = "semantic_svg"
    migrated = workflow_template_from_dict(payload)
    assert validate_workflow_template(migrated).ok
    nodes = {node.node_id: node for node in migrated.nodes}
    assert nodes["pptx_export"].config["exporter_id"] == "page_to_pptx"
    assert (
        nodes["page_compose"].config["page_migration_source"]["task"]
        == "User's old PageSpec/SVG instructions"
    )
    assert nodes["page_compose"].config["outputs"][0]["format_id"] == PAGE_FORMAT
    assert (
        workflow_template_from_dict(migrated.to_dict()).to_dict() == migrated.to_dict()
    )


def ready_case(tmp_path):
    image, doc = source_document(tmp_path)
    config = tmp_path / "base.yaml"
    config.write_text(
        f"input:\n  image: {image}\n  output_dir: {tmp_path / 'out'}\n",
        encoding="utf-8",
    )
    store = WorkbenchStore(tmp_path / "workspace")
    batch = store.create_batch(
        name="Native Page",
        input_mode="local_dir",
        max_concurrent_cases=1,
        auto_run_svg_after_analysis=True,
        config_path=config,
    )
    case = store.create_case(
        batch_id=batch.batch_id,
        name="page.png",
        source_image_path=image,
        config_path=config,
    )
    source = save_page_document(
        doc, Path(case.run_root) / "input" / "page.document.json"
    )
    materialize_page_assets(
        source, Path(case.run_root) / "page.document.json", source_image_path=image
    )
    store.update_case_status(
        case.case_id, status="completed", phase="reconstruction", stage="completed"
    )
    settings = WorkbenchSettings(workspace=store.workspace, default_config=config)
    return store, store.get_case(case.case_id), settings


def test_workbench_direct_native_export_and_page_edit_api(tmp_path):
    store, case, settings = ready_case(tmp_path)
    runner = WorkbenchRunner(store, settings)
    template = default_drawai_workflow_template()
    node = next(node for node in template.nodes if node.node_id == "pptx_export")
    record = begin_node_run(case.run_root, node.node_id, node_type="export")
    context = NodeRunContext(
        template=template, node=node, run_root=Path(case.run_root), record=record
    )
    outputs = runner._run_workflow_export_node(
        case,
        context,
        ({"path": "page.document.json", "type": "page", "format_id": PAGE_FORMAT},),
        {},
    )
    assert outputs[0]["type"] == "pptx"
    assert (Path(case.run_root) / "exports" / "slide_deck.pptx").is_file()
    assert not (Path(case.run_root) / "svg_to_ppt").exists()
    store.update_case_status(
        case.case_id, status="completed", phase="reconstruction", stage="completed"
    )
    client = TestClient(create_app(settings, store=store, runner=runner))
    payload = client.get(f"/api/cases/{case.case_id}/page-document").json()
    document = payload["document"]
    document["pages"][0]["objects"][0]["properties"]["text.body.paragraphs"][0][
        "content"
    ][0]["text"] = "Edited title"
    response = client.patch(f"/api/cases/{case.case_id}/page-document", json=document)
    assert response.status_code == 200, response.text
    exported = inspect_pptx(Path(case.run_root) / "exports" / "slide_deck.pptx")
    assert exported["slides"][0]["shapes"][0]["text"] == "Edited title"
    # The source from the executed export node remains available after editing.
    assert (
        Presentation(record.workdir / "output" / "slide_deck.pptx")
        .slides[0]
        .shapes[0]
        .text
        == "Editable title"
    )
    runner.shutdown()


def test_output_node_mirrors_portable_page_assets(tmp_path):
    image, doc = source_document(tmp_path)
    source = save_page_document(doc, tmp_path / "input" / "page.document.json")
    materialize_page_assets(
        source, tmp_path / "node" / "page.document.json", source_image_path=image
    )
    template = default_drawai_workflow_template()
    compose = next(node for node in template.nodes if node.node_id == "page_compose")
    output = next(node for node in template.nodes if node.node_id == "output")
    compose = replace(compose, inputs=())
    template = replace(
        template,
        nodes=(compose, output),
        edges=tuple(
            edge
            for edge in template.edges
            if edge.source_node_id == "page_compose" and edge.target_node_id == "output"
        ),
    )

    def provide_native_document(context, inputs):
        final = copy_document_bundle(
            tmp_path / "node" / "page.document.json",
            context.output_dir / "page.document.json",
        )
        return [
            {
                "port_id": "page",
                "path": context.relative_path(final),
                "type": "page",
                "format_id": PAGE_FORMAT,
                "deliverable": True,
            }
        ]

    result = WorkflowRunner(template, handlers={"agent": provide_native_document}).run(
        tmp_path
    )
    assert result.ok
    mirrored = tmp_path / "exports" / "page.document.json"
    assert validate_format_file(PAGE_FORMAT, mirrored).ok
    assert result.final_outputs[0]["mirror_path"] == "exports/page.document.json"


@pytest.mark.parametrize("size", [(24, 24), (12000, 3000)])
def test_source_canvas_fits_powerpoint_and_retains_pixel_mapping(tmp_path, size):
    width, height = size
    document = page_from_candidates(
        [{"candidate_id": "region", "bbox": [2, 3, 10, 12]}],
        page_id="slide",
        source_image="source.png",
        canvas={"width_px": width, "height_px": height},
        producer="sam_parse",
    )
    canvas = document.properties["document.page_size"]
    assert 72 <= min(canvas.values()) <= max(canvas.values()) <= 4032
    items = _workflow_viewer_elements_from_payload(
        document.model_dump(by_alias=True), "page"
    )
    assert items[0]["bbox"] == pytest.approx([2, 3, 10, 12])
    source = save_page_document(document, tmp_path / "page.document.json")
    assert validate_format_file(PAGE_FORMAT, source).ok
    export_page_document(source, tmp_path / "slide.pptx")


def test_native_page_rejects_unavailable_image_processor(tmp_path):
    image, document = source_document(tmp_path)
    document.pages[0].objects[1].metadata["processing"]["type"] = "image_edit"
    source = save_page_document(document, tmp_path / "page.document.json")
    with pytest.raises(RuntimeError, match="configured image provider"):
        materialize_page_assets(
            source, tmp_path / "output/page.document.json", source_image_path=image
        )


def test_custom_native_graph_is_marked_for_native_reruns():
    payload = default_drawai_workflow_template().to_dict()
    payload["template_id"] = "custom_pages"
    payload["defaults"] = {"builtin": False, "read_only": False}
    assert workflow_template_from_dict(payload).defaults["page_format"] == PAGE_FORMAT


def test_native_node_processing_selection_is_intersected_with_enabled_processors():
    from drawai.workbench.runner import _workflow_template_with_agent_settings
    from drawai.workbench.agent_settings import WorkbenchAgentSettings

    template = default_drawai_workflow_template()
    template = replace(
        template,
        nodes=tuple(
            replace(
                node,
                config={
                    **node.config,
                    "page_processing_types": ["no_process", "crop_nobg"],
                },
            )
            if node.node_id == "page_refine"
            else node
            for node in template.nodes
        ),
    )
    effective = _workflow_template_with_agent_settings(
        template,
        WorkbenchAgentSettings(),
        processor_operation_config={
            "page_spec_processing_types": ["no_process", "crop", "image_edit"],
            "page_spec_processing_operations": {},
        },
    )
    node = next(node for node in effective.nodes if node.node_id == "page_refine")
    assert node.config["page_processing_types"] == ["no_process"]
    assert "page_spec_processing_types" not in node.config


def test_native_batch_merge_fits_different_canvas_sizes(tmp_path):
    from drawai.workbench.api import _merge_pptx_files

    image, first = source_document(tmp_path)
    first.pages[0].objects = first.pages[0].objects[:1]
    first.pages[0].objects[0].properties["text.body.insets"] = {
        "left": 6,
        "top": 4,
        "right": 0,
        "bottom": 0,
    }
    first.pages[0].objects.append(
        make_connector(
            "line",
            (20, 100),
            (250, 100),
            properties={"stroke.width": 2, "stroke.paint": "#333333"},
        )
    )
    second = first.model_copy(deep=True)
    second.properties["document.page_size"] = {"width": 600, "height": 360}
    for obj in second.pages[0].objects:
        obj.properties["object.frame"] = {
            key: value * 2 for key, value in obj.properties["object.frame"].items()
        }
        if "text.run.font.size" in obj.properties:
            obj.properties["text.run.font.size"] *= 2
        if "stroke.width" in obj.properties:
            obj.properties["stroke.width"] *= 2
        if "text.body.insets" in obj.properties:
            obj.properties["text.body.insets"] = {
                key: value * 2
                for key, value in obj.properties["text.body.insets"].items()
            }
    paths = []
    for index, doc in enumerate((first, second)):
        source = save_page_document(doc, tmp_path / f"page-{index}.document.json")
        pptx = tmp_path / f"page-{index}.pptx"
        export_page_document(source, pptx)
        paths.append(pptx)
    merged = tmp_path / "merged.pptx"
    _merge_pptx_files(paths, merged)
    presentation = Presentation(merged)
    assert len(presentation.slides) == 2
    group = presentation.slides[1].shapes[0]
    assert group.shape_type == 6
    assert (group.width.pt, group.height.pt) == (300, 180)
    assert group.shapes[0].text == "Editable title"
    assert group.shapes[0].text_frame.paragraphs[0].font.size.pt == 24
    assert (group.shapes[0].left.pt, group.shapes[0].top.pt) == (30, 15)
    assert group.shapes[0].text_frame.margin_left.pt == 6
    assert group.shapes[1].line.width.pt == 2
