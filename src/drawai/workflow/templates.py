from __future__ import annotations

import json
import re
from dataclasses import replace
from pathlib import Path
from typing import Any, Mapping

from ..prompt_plan import DEFAULT_SAM3_PROMPTS
from .agent_prompt_defaults import (
    CUSTOM_AGENT_CONSTRAINTS,
    CUSTOM_AGENT_TASK,
    PAGE_SPEC_REFINE_CONSTRAINTS,
    PAGE_SPEC_REFINE_TASK,
    RUN0_ELEMENT_REFINE_CONSTRAINTS,
    RUN0_ELEMENT_REFINE_TASK,
    SVG_GENERATION_CONSTRAINTS,
    SVG_GENERATION_TASK_ZH,
    normalize_page_spec_processing_types,
)
from .page_prompt_defaults import PAGE_REFINE_TASK, PAGE_COMPOSE_TASK, PAGE_CONSTRAINTS
from drawai.presentation_page import PAGE_PROCESSING_TYPES
from .schema import (
    WORKFLOW_TEMPLATE_SCHEMA,
    WorkflowEdge,
    WorkflowNode,
    WorkflowPort,
    WorkflowTemplate,
)
from .validation import validate_workflow_template

DEFAULT_WORKFLOW_TEMPLATE_ID = "default_drawai_dag"
SIMPLE_WORKFLOW_TEMPLATE_ID = "simple_drawai_dag"
IMAGE_TO_PPTX_ZH_WORKFLOW_TEMPLATE_ID = "image_to_pptx_zh"
PROCESSOR_TEST_WORKFLOW_TEMPLATE_ID = "processor_test_page_spec_assets"
PROCESSOR_TEST_PAGE_SPEC_PROCESSING_TYPES = (
    "no_process",
    "crop",
    "crop_nobg",
    "image_generate",
    "image_edit",
)
_BUILTIN_TEMPLATE_IDS = (
    DEFAULT_WORKFLOW_TEMPLATE_ID,
    SIMPLE_WORKFLOW_TEMPLATE_ID,
    IMAGE_TO_PPTX_ZH_WORKFLOW_TEMPLATE_ID,
    PROCESSOR_TEST_WORKFLOW_TEMPLATE_ID,
)


def _page_input(port_id: str = "page", *, required: bool = True) -> WorkflowPort:
    return _input(
        port_id,
        "Page",
        ("page",),
        formats=("presentation.document.v1",),
        required=required,
        description="Single native Page document; all geometry is in points.",
    )


def _page_output(port_id: str = "page", *, deliverable: bool = False) -> WorkflowPort:
    return _output(
        port_id,
        "Page",
        ("page",),
        formats=("presentation.document.v1",),
        deliverable=deliverable,
        description="Native Page, objects and portable document assets.",
    )


def _page_agent(
    node_id: str,
    title: str,
    preset: str,
    task: str,
    x: float,
    *,
    deliverable: bool = False,
) -> WorkflowNode:
    config = {
        "preset_id": preset,
        "provider_id": "default",
        "task": task,
        "constraints": list(PAGE_CONSTRAINTS),
        "drawai_tools": ["format", "presentation"],
        "outputs": [
            {
                "port_id": "page",
                "path": "output/page.document.json",
                "format_id": "presentation.document.v1",
                "type": "page",
                "description": "Native one-page presentation document.",
            }
        ],
    }
    if preset == "page_refine":
        config["page_processing_types"] = list(PAGE_PROCESSING_TYPES)
    return WorkflowNode(
        node_id=node_id,
        node_type="agent",
        title=title,
        inputs=(
            _input("image", "Image", ("image",), formats=("drawai.image.v1",)),
            _page_input(),
        ),
        outputs=(_page_output(deliverable=deliverable),),
        config=config,
        position={"x": x, "y": 160},
    )


def default_drawai_workflow_template() -> WorkflowTemplate:
    nodes = [
        WorkflowNode(
            node_id="input",
            node_type="input",
            title="Input",
            outputs=(
                _output("image", "Image", ("image",), formats=("drawai.image.v1",)),
            ),
            position={"x": 0, "y": 160},
        )
    ]
    for processor, y in (("sam_parse", 40), ("ocr_parse", 280)):
        config = {"processor_id": processor, "stage": processor}
        if processor == "sam_parse":
            config["prompts"] = _sam3_prompt_configs()
        nodes.append(
            WorkflowNode(
                node_id=processor,
                node_type="processor",
                title="SAM Parse" if processor == "sam_parse" else "OCR Parse",
                inputs=(
                    _input("image", "Image", ("image",), formats=("drawai.image.v1",)),
                ),
                outputs=(_page_output(),),
                config=config,
                position={"x": 280, "y": y},
            )
        )
    nodes.extend(
        [
            WorkflowNode(
                node_id="page_fuse",
                node_type="processor",
                title="Page Fuse",
                inputs=(_page_input("sam_page"), _page_input("ocr_page")),
                outputs=(_page_output(),),
                config={"processor_id": "page_fuse", "stage": "fuse_elements"},
                position={"x": 560, "y": 160},
            ),
            _page_agent(
                "page_refine", "Page Refine", "page_refine", PAGE_REFINE_TASK, 840
            ),
            WorkflowNode(
                node_id="asset_prepare",
                node_type="processor",
                title="Asset Prepare",
                inputs=(
                    _input("image", "Image", ("image",), formats=("drawai.image.v1",)),
                    _page_input(),
                ),
                outputs=(_page_output(),),
                config={"processor_id": "asset_prepare", "stage": "process_assets"},
                position={"x": 1120, "y": 160},
            ),
            _page_agent(
                "page_compose",
                "Page Compose",
                "page_compose",
                PAGE_COMPOSE_TASK,
                1400,
                deliverable=True,
            ),
            WorkflowNode(
                node_id="pptx_export",
                node_type="export",
                title="Export PPTX",
                inputs=(_page_input(),),
                outputs=(
                    _output(
                        "pptx",
                        "PPTX",
                        ("pptx",),
                        formats=("drawai.pptx.v1",),
                        deliverable=True,
                    ),
                ),
                config={"exporter_id": "page_to_pptx"},
                position={"x": 1680, "y": 160},
            ),
            WorkflowNode(
                node_id="output",
                node_type="output",
                title="Output",
                inputs=(
                    _input(
                        "deliverables",
                        "Deliverables",
                        ("page", "pptx"),
                        cardinality="many",
                    ),
                ),
                outputs=(
                    _output(
                        "final_outputs",
                        "Final Outputs",
                        ("final_outputs",),
                        formats=("drawai.final_outputs.v1",),
                    ),
                ),
                config={"auto_collect_deliverables": True},
                position={"x": 1960, "y": 160},
            ),
        ]
    )
    edges = [
        _edge("input", "image", node, "image")
        for node in (
            "sam_parse",
            "ocr_parse",
            "page_refine",
            "asset_prepare",
            "page_compose",
        )
    ]
    edges += [
        _edge("sam_parse", "page", "page_fuse", "sam_page"),
        _edge("ocr_parse", "page", "page_fuse", "ocr_page"),
    ]
    edges += [
        _edge(left, "page", right, "page")
        for left, right in (
            ("page_fuse", "page_refine"),
            ("page_refine", "asset_prepare"),
            ("asset_prepare", "page_compose"),
            ("page_compose", "pptx_export"),
        )
    ]
    edges += [
        _edge("page_compose", "page", "output", "deliverables"),
        _edge("pptx_export", "pptx", "output", "deliverables"),
    ]
    return WorkflowTemplate(
        template_id=DEFAULT_WORKFLOW_TEMPLATE_ID,
        name="Image-to-PPTX",
        version=2,
        description="Native Page reconstruction and direct editable PPTX export.",
        nodes=tuple(nodes),
        edges=tuple(edges),
        defaults={
            "builtin": True,
            "read_only": True,
            "agent_provider_id": "default",
            "page_format": "presentation.document.v1",
        },
    )


def simple_drawai_workflow_template() -> WorkflowTemplate:
    base = default_drawai_workflow_template()
    removed = {"sam_parse", "ocr_parse"}
    nodes = tuple(
        replace(
            node,
            title="Page Initialize",
            inputs=(
                _input("image", "Image", ("image",), formats=("drawai.image.v1",)),
            ),
            config={"processor_id": "page_seed", "stage": "fuse_elements"},
        )
        if node.node_id == "page_fuse"
        else node
        for node in base.nodes
        if node.node_id not in removed
    )
    edges = tuple(
        edge
        for edge in base.edges
        if edge.source_node_id not in removed and edge.target_node_id not in removed
    )
    return replace(
        base,
        template_id=SIMPLE_WORKFLOW_TEMPLATE_ID,
        name="Simple",
        nodes=nodes,
        edges=(*edges, _edge("input", "image", "page_fuse", "image")),
    )


def processor_test_page_spec_assets_workflow_template() -> WorkflowTemplate:
    base = default_drawai_workflow_template()
    removed = {"page_compose", "pptx_export"}
    nodes = tuple(
        replace(node, outputs=(_page_output(deliverable=True),))
        if node.node_id == "asset_prepare"
        else node
        for node in base.nodes
        if node.node_id not in removed
    )
    edges = tuple(
        edge
        for edge in base.edges
        if edge.source_node_id not in removed and edge.target_node_id not in removed
    )
    return replace(
        base,
        template_id=PROCESSOR_TEST_WORKFLOW_TEMPLATE_ID,
        name="Processor Test: Page Assets",
        nodes=nodes,
        edges=(*edges, _edge("asset_prepare", "page", "output", "deliverables")),
    )


def image_to_pptx_zh_workflow_template() -> WorkflowTemplate:
    return replace(
        default_drawai_workflow_template(),
        template_id=IMAGE_TO_PPTX_ZH_WORKFLOW_TEMPLATE_ID,
        name="Image-to-PPTX-zh",
    )


def workflow_templates_dir(workspace: str | Path) -> Path:
    return Path(workspace).expanduser().resolve(strict=False) / ".drawai" / "workflows"


def user_workflow_template_path(workspace: str | Path, template_id: str) -> Path:
    return workflow_templates_dir(workspace) / f"{_safe_template_id(template_id)}.json"


def builtin_workflow_templates() -> tuple[WorkflowTemplate, ...]:
    return (
        default_drawai_workflow_template(),
        simple_drawai_workflow_template(),
    )


def load_workflow_template_by_id(workspace: str | Path, template_id: str) -> WorkflowTemplate:
    if template_id in _BUILTIN_TEMPLATE_IDS:
        return _builtin_workflow_template(template_id)
    return load_workflow_template(user_workflow_template_path(workspace, template_id))


def list_workflow_templates(
    workspace: str | Path,
    *,
    include_builtin: bool = True,
) -> tuple[WorkflowTemplate, ...]:
    templates: list[WorkflowTemplate] = []
    if include_builtin:
        templates.extend(builtin_workflow_templates())

    directory = workflow_templates_dir(workspace)
    if directory.exists():
        for path in sorted(directory.glob("*.json")):
            template = load_workflow_template(path)
            if template.template_id not in {item.template_id for item in templates}:
                templates.append(template)
    return tuple(templates)


def load_workflow_template(path: str | Path) -> WorkflowTemplate:
    payload = json.loads(Path(path).expanduser().read_text(encoding="utf-8"))
    if not isinstance(payload, Mapping):
        raise ValueError(f"workflow template must be a JSON object: {path}")
    template = workflow_template_from_dict(payload)
    _raise_if_invalid(template)
    return template


def save_workflow_template(
    workspace: str | Path,
    template: WorkflowTemplate,
    *,
    overwrite: bool = True,
    validate: bool = True,
) -> Path:
    if validate:
        _raise_if_invalid(template)
    path = user_workflow_template_path(workspace, template.template_id)
    if path.exists() and not overwrite:
        raise FileExistsError(f"workflow template already exists: {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(template.to_dict(), ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return path


def copy_builtin_template_to_workspace(
    workspace: str | Path,
    template_id: str,
    *,
    name: str,
    overwrite: bool = True,
) -> WorkflowTemplate:
    template = copy_builtin_template(template_id, name=name)
    save_workflow_template(workspace, template, overwrite=overwrite)
    return template


def copy_builtin_template(template_id: str, *, name: str) -> WorkflowTemplate:
    if template_id not in _BUILTIN_TEMPLATE_IDS:
        raise ValueError(f"unknown built-in workflow template: {template_id}")
    copied_id = f"custom_{_safe_template_id(name).replace('-', '_')}"
    source_template = _builtin_workflow_template(template_id)
    defaults = dict(source_template.defaults)
    defaults["builtin"] = False
    defaults["read_only"] = False
    defaults["source_template_id"] = template_id
    return replace(
        source_template,
        template_id=copied_id,
        name=name,
        defaults=defaults,
    )


def workflow_template_from_dict(payload: Mapping[str, Any]) -> WorkflowTemplate:
    schema = _string(payload.get("schema", WORKFLOW_TEMPLATE_SCHEMA), "schema")
    if schema != WORKFLOW_TEMPLATE_SCHEMA:
        raise ValueError(f"unsupported workflow template schema: {schema}")
    template = WorkflowTemplate(
        schema=schema,
        template_id=_string(payload.get("template_id"), "template_id"),
        name=_string(payload.get("name"), "name"),
        description=_string(payload.get("description", ""), "description"),
        version=_integer(payload.get("version", 1), "version"),
        nodes=tuple(_node_from_dict(item, f"nodes[{index}]") for index, item in enumerate(_sequence(payload.get("nodes"), "nodes"))),
        edges=tuple(_edge_from_dict(item, f"edges[{index}]") for index, item in enumerate(_sequence(payload.get("edges"), "edges"))),
        defaults=dict(_mapping(payload.get("defaults", {}), "defaults")),
    )

    from .page_migration import migrate_page_workflow
    template = migrate_page_workflow(template)
    if any("presentation.document.v1" in port.formats for node in template.nodes for port in (*node.inputs, *node.outputs)):
        template = replace(template, defaults={**template.defaults, "page_format": "presentation.document.v1"})
    return template


def _builtin_workflow_template(template_id: str) -> WorkflowTemplate:
    if template_id == DEFAULT_WORKFLOW_TEMPLATE_ID:
        return default_drawai_workflow_template()
    if template_id == SIMPLE_WORKFLOW_TEMPLATE_ID:
        return simple_drawai_workflow_template()
    if template_id == IMAGE_TO_PPTX_ZH_WORKFLOW_TEMPLATE_ID:
        return image_to_pptx_zh_workflow_template()
    if template_id == PROCESSOR_TEST_WORKFLOW_TEMPLATE_ID:
        return processor_test_page_spec_assets_workflow_template()
    raise ValueError(f"unknown built-in workflow template: {template_id}")


def _sam3_prompt_configs() -> list[dict[str, Any]]:
    return [
        {
            "id": prompt.id,
            "text": prompt.text,
            "confidence_threshold": prompt.confidence_threshold,
        }
        for prompt in DEFAULT_SAM3_PROMPTS
    ]


def _node_from_dict(payload: object, field_name: str) -> WorkflowNode:
    data = _mapping(payload, field_name)
    node_type = _string(data.get("node_type"), f"{field_name}.node_type")
    config = dict(_mapping(data.get("config", {}), f"{field_name}.config"))
    config = _normalized_node_config(node_type, config)
    title = _normalized_node_title(
        node_type,
        _string(data.get("title"), f"{field_name}.title"),
        config,
    )
    return WorkflowNode(
        node_id=_string(data.get("node_id"), f"{field_name}.node_id"),
        node_type=node_type,
        title=title,
        inputs=tuple(
            _port_from_dict(item, f"{field_name}.inputs[{index}]")
            for index, item in enumerate(_sequence(data.get("inputs", ()), f"{field_name}.inputs"))
        ),
        outputs=tuple(
            _port_from_dict(item, f"{field_name}.outputs[{index}]")
            for index, item in enumerate(_sequence(data.get("outputs", ()), f"{field_name}.outputs"))
        ),
        config=config,
        position=_number_mapping(data.get("position", {}), f"{field_name}.position"),
        description=_string(data.get("description", ""), f"{field_name}.description"),
    )


_LEGACY_AGENT_TASK_TEXTS: dict[str, set[str]] = {
    "run0_element_refine": {
        "Refine element bbox, size, and type. Preserve IDs unless merge/delete is declared.",
        "Refine element positions, types, and processing intent.",
        "Refine element positions, sizes, and object types from connected parser or fusion outputs. Preserve the DrawAI element plan format.",
    },
    "svg_generation": {
        "Generate an editable SVG using connected element plans and confirmed assets.",
        "Generate editable semantic SVG from element plans and asset packages.",
        "Generate an editable semantic SVG from connected element plans and asset packages. Preserve raster assets only through declared package references.",
    },
    "custom_agent": {
        "Use the connected files as context and write the declared outputs exactly.",
        "Use the connected input files as context and produce exactly the output files declared by this node configuration.",
    },
}

_AGENT_TASK_DEFAULTS = {
    "run0_element_refine": RUN0_ELEMENT_REFINE_TASK,
    "page_spec_refine": PAGE_SPEC_REFINE_TASK,
    "svg_generation": SVG_GENERATION_TASK_ZH,
    "custom_agent": CUSTOM_AGENT_TASK,
    "page_refine": PAGE_REFINE_TASK,
    "page_compose": PAGE_COMPOSE_TASK,
}

_AGENT_CONSTRAINT_DEFAULTS = {
    "run0_element_refine": RUN0_ELEMENT_REFINE_CONSTRAINTS,
    "page_spec_refine": PAGE_SPEC_REFINE_CONSTRAINTS,
    "svg_generation": SVG_GENERATION_CONSTRAINTS,
    "custom_agent": CUSTOM_AGENT_CONSTRAINTS,
    "page_refine": PAGE_CONSTRAINTS,
    "page_compose": PAGE_CONSTRAINTS,
}


def _normalized_node_config(node_type: str, config: dict[str, Any]) -> dict[str, Any]:
    if node_type != "agent":
        return config
    preset_id = str(config.get("preset_id") or "")
    default_task = _AGENT_TASK_DEFAULTS.get(preset_id)
    if default_task is None:
        return config
    normalized = dict(config)
    raw_task = _config_text(
        normalized.get("task")
        or normalized.get("prompt_role")
        or normalized.get("prompt_fragments")
        or normalized.get("user_prompt")
    )
    if not raw_task or raw_task in _LEGACY_AGENT_TASK_TEXTS.get(preset_id, set()):
        normalized["task"] = default_task
        normalized.pop("prompt_role", None)
        normalized.pop("prompt_fragments", None)
    raw_constraints = normalized.get("constraints")
    if raw_constraints in (None, "", []):
        normalized["constraints"] = list(_AGENT_CONSTRAINT_DEFAULTS[preset_id])
    if preset_id == "page_spec_refine":
        normalized["page_spec_processing_types"] = list(
            normalize_page_spec_processing_types(
                normalized.get("page_spec_processing_types")
            )
        )
    return normalized


def _config_text(value: object) -> str:
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, list | tuple):
        return "\n\n".join(item.strip() for item in value if isinstance(item, str)).strip()
    return ""


def _normalized_node_title(
    node_type: str,
    title: str,
    config: Mapping[str, Any],
) -> str:
    if (
        node_type == "agent"
        and config.get("preset_id") == "run0_element_refine"
        and title in {"Run0 Agent", "Run0 元素校正"}
    ):
        return "Asset Refine Agent"
    return title


def _port_from_dict(payload: object, field_name: str) -> WorkflowPort:
    data = _mapping(payload, field_name)
    cardinality = _string(data.get("cardinality", "single"), f"{field_name}.cardinality")
    if cardinality not in {"single", "many"}:
        raise ValueError(f"{field_name}.cardinality must be single or many")
    return WorkflowPort(
        port_id=_string(data.get("port_id"), f"{field_name}.port_id"),
        label=_string(data.get("label"), f"{field_name}.label"),
        types=_string_tuple(data.get("types"), f"{field_name}.types"),
        required=_boolean(data.get("required", True), f"{field_name}.required"),
        cardinality=cardinality,  # type: ignore[arg-type]
        formats=_string_tuple(data.get("formats", ()), f"{field_name}.formats"),
        description=_string(data.get("description", ""), f"{field_name}.description"),
    )


def _edge_from_dict(payload: object, field_name: str) -> WorkflowEdge:
    data = _mapping(payload, field_name)
    return WorkflowEdge(
        edge_id=_string(data.get("edge_id"), f"{field_name}.edge_id"),
        source_node_id=_string(data.get("source_node_id"), f"{field_name}.source_node_id"),
        source_port_id=_string(data.get("source_port_id"), f"{field_name}.source_port_id"),
        target_node_id=_string(data.get("target_node_id"), f"{field_name}.target_node_id"),
        target_port_id=_string(data.get("target_port_id"), f"{field_name}.target_port_id"),
        enabled_types=_string_tuple(data.get("enabled_types", ()), f"{field_name}.enabled_types"),
    )


def _raise_if_invalid(template: WorkflowTemplate) -> None:
    result = validate_workflow_template(template)
    if not result.ok:
        codes = ", ".join(error.code for error in result.errors)
        raise ValueError(f"workflow template is invalid: {codes}")


def _input(
    port_id: str,
    label: str,
    types: tuple[str, ...],
    *,
    required: bool = True,
    cardinality: str = "single",
    formats: tuple[str, ...] = (),
    description: str = "",
) -> WorkflowPort:
    return WorkflowPort(
        port_id=port_id,
        label=label,
        types=types,
        required=required,
        cardinality=cardinality,  # type: ignore[arg-type]
        formats=formats,
        description=description,
    )


def _output(
    port_id: str,
    label: str,
    types: tuple[str, ...],
    *,
    formats: tuple[str, ...] = (),
    deliverable: bool = False,
    description: str = "",
) -> WorkflowPort:
    port_description = description
    if deliverable:
        port_description = f"deliverable; {description}" if description else "deliverable"
    return WorkflowPort(
        port_id=port_id,
        label=label,
        types=types,
        required=False,
        formats=formats,
        description=port_description,
    )


def _edge(
    source_node_id: str,
    source_port_id: str,
    target_node_id: str,
    target_port_id: str,
) -> WorkflowEdge:
    return WorkflowEdge(
        edge_id=f"{source_node_id}:{source_port_id}->{target_node_id}:{target_port_id}",
        source_node_id=source_node_id,
        source_port_id=source_port_id,
        target_node_id=target_node_id,
        target_port_id=target_port_id,
    )


def _safe_template_id(value: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", value.strip()).strip("_").lower()
    if not slug:
        raise ValueError("template id must contain at least one safe character")
    return slug


def _mapping(value: object, field_name: str) -> Mapping[str, Any]:
    if not isinstance(value, Mapping):
        raise ValueError(f"{field_name} must be an object")
    return value


def _sequence(value: object, field_name: str) -> tuple[object, ...]:
    if not isinstance(value, list | tuple):
        raise ValueError(f"{field_name} must be an array")
    return tuple(value)


def _string(value: object, field_name: str) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string")
    return value


def _string_tuple(value: object, field_name: str) -> tuple[str, ...]:
    items = _sequence(value, field_name)
    strings: list[str] = []
    for index, item in enumerate(items):
        if not isinstance(item, str):
            raise ValueError(f"{field_name}[{index}] must be a string")
        strings.append(item)
    return tuple(strings)


def _boolean(value: object, field_name: str) -> bool:
    if not isinstance(value, bool):
        raise ValueError(f"{field_name} must be a boolean")
    return value


def _integer(value: object, field_name: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool):
        raise ValueError(f"{field_name} must be an integer")
    return value


def _number_mapping(value: object, field_name: str) -> Mapping[str, float]:
    data = _mapping(value, field_name)
    result: dict[str, float] = {}
    for key, item in data.items():
        if not isinstance(key, str):
            raise ValueError(f"{field_name} keys must be strings")
        if not isinstance(item, int | float) or isinstance(item, bool):
            raise ValueError(f"{field_name}.{key} must be numeric")
        result[key] = float(item)
    return result
