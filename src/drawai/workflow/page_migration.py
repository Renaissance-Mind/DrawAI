"""Upgrade saved reconstruction graphs to native Page ports without changing files on read."""

from dataclasses import replace
from .schema import WorkflowPort, WorkflowTemplate
from .page_prompt_defaults import PAGE_REFINE_TASK, PAGE_COMPOSE_TASK, PAGE_CONSTRAINTS
from drawai.presentation_page import PAGE_PROCESSING_TYPES, PAGE_FORMAT


def migrate_page_workflow(template: WorkflowTemplate) -> WorkflowTemplate:
    legacy = any(
        node.config.get("preset_id") in {"page_spec_refine"}
        or node.config.get("processor_id") in {"page_spec_fuse", "page_spec_seed"}
        for node in template.nodes
    )
    if not legacy:
        return template
    names = {
        "page_spec_fuse": "page_fuse",
        "page_spec_refine": "page_refine",
        "svg_compose": "page_compose",
        "svg_to_ppt": "pptx_export",
    }
    # Avoid silently merging two user-created nodes when choosing new IDs.
    node_ids = {node.node_id for node in template.nodes}
    names = {key: value for key, value in names.items() if value not in node_ids}
    export_nodes = {
        node.node_id
        for node in template.nodes
        if node.config.get("exporter_id") == "svg_to_ppt"
    }
    parsers = {
        node.node_id
        for node in template.nodes
        if node.config.get("processor_id") in {"sam_parse", "ocr_parse"}
    }

    def port_id(node_id, value):
        if node_id in export_nodes:
            return "page" if value == "semantic_svg" else value
        if node_id in parsers and value in {"sam_page_spec", "ocr_page_spec"}:
            return "page"
        return {
            "page_spec": "page",
            "sam_page_spec": "sam_page",
            "ocr_page_spec": "ocr_page",
            "semantic_svg": "page",
        }.get(value, value)

    def port(node_id, item):
        return replace(
            item,
            port_id=port_id(node_id, item.port_id),
            label=item.label.replace("Page Spec", "Page").replace(
                "Semantic SVG", "Page"
            ),
            types=tuple(
                dict.fromkeys(
                    "page" if t in {"page_spec", "semantic_svg"} else t
                    for t in item.types
                )
            ),
            formats=tuple(
                dict.fromkeys(
                    PAGE_FORMAT
                    if f in {"drawai.page_spec.v1", "drawai.semantic_svg.v1"}
                    else f
                    for f in item.formats
                )
            ),
            description=item.description.replace("PageSpec", "Page").replace(
                "semantic SVG", "native Page"
            ),
        )

    nodes = []
    for node in template.nodes:
        config = dict(node.config)
        preset = config.get("preset_id")
        title = (
            node.title.replace("PageSpec", "Page")
            .replace("SVG Compose", "Page Compose")
            .replace("SVG to PPT", "Export PPTX")
        )
        inputs = tuple(port(node.node_id, item) for item in node.inputs)
        outputs = tuple(
            port(node.node_id, item)
            for item in node.outputs
            if item.port_id != "processor_preview"
        )
        if node.node_id in export_nodes:
            config["exporter_id"] = "page_to_pptx"
            inputs = (WorkflowPort("page", "Page", ("page",), formats=(PAGE_FORMAT,)),)
        processor = config.get("processor_id")
        config["processor_id"] = (
            {"page_spec_fuse": "page_fuse", "page_spec_seed": "page_seed"}.get(
                processor, processor
            )
            if processor
            else config.get("processor_id")
        )
        if config.get("processor_id") is None:
            config.pop("processor_id", None)
        if preset in {"page_spec_refine", "svg_generation"}:
            # Preserve the user's previous prompt for inspection; its SVG/element contract cannot run against a Page.
            config["page_migration_source"] = {
                key: config[key]
                for key in ("task", "constraints", "outputs", "drawai_tools")
                if key in config
            }
            config["preset_id"] = (
                "page_refine" if preset == "page_spec_refine" else "page_compose"
            )
            config["task"] = (
                PAGE_REFINE_TASK if preset == "page_spec_refine" else PAGE_COMPOSE_TASK
            )
            config["constraints"] = list(PAGE_CONSTRAINTS)
            config["drawai_tools"] = ["format", "presentation"]
            declarations = []
            previous_outputs = {
                item.get("port_id"): item for item in config.get("outputs", [])
            }
            for output_port in outputs:
                original = next(
                    (
                        old
                        for old in node.outputs
                        if port_id(node.node_id, old.port_id) == output_port.port_id
                    ),
                    None,
                )
                declaration = (
                    dict(previous_outputs.get(original.port_id, {})) if original else {}
                )
                if "page" in output_port.types:
                    declaration.update(
                        port_id=output_port.port_id,
                        path=f"output/{output_port.port_id}.document.json",
                        format_id=PAGE_FORMAT,
                        type="page",
                        description="Native one-page presentation document.",
                    )
                elif declaration:
                    declaration["port_id"] = output_port.port_id
                if declaration:
                    declarations.append(declaration)
            config["outputs"] = declarations
            if preset == "page_spec_refine":
                config["page_processing_types"] = [
                    t
                    for t in config.get(
                        "page_spec_processing_types", PAGE_PROCESSING_TYPES
                    )
                    if t in PAGE_PROCESSING_TYPES
                ] or ["no_process"]
            for key in (
                "page_spec_processing_types",
                "page_spec_processing_operations",
                "page_spec_task_customized",
            ):
                config.pop(key, None)
        nodes.append(
            replace(
                node,
                node_id=names.get(node.node_id, node.node_id),
                title=title,
                inputs=inputs,
                outputs=outputs,
                config=config,
            )
        )
    edges = []
    for edge in template.edges:
        # Page export consumes the composed document, so the former asset-only context edge is obsolete.
        if edge.target_node_id in export_nodes and edge.target_port_id == "page_spec":
            continue
        if edge.source_port_id == "processor_preview":
            continue
        edges.append(
            replace(
                edge,
                edge_id=names.get(edge.source_node_id, edge.source_node_id)
                + ":"
                + port_id(edge.source_node_id, edge.source_port_id)
                + "->"
                + names.get(edge.target_node_id, edge.target_node_id)
                + ":"
                + port_id(edge.target_node_id, edge.target_port_id),
                source_node_id=names.get(edge.source_node_id, edge.source_node_id),
                target_node_id=names.get(edge.target_node_id, edge.target_node_id),
                source_port_id=port_id(edge.source_node_id, edge.source_port_id),
                target_port_id=port_id(edge.target_node_id, edge.target_port_id),
                enabled_types=tuple(
                    dict.fromkeys(
                        "page" if t in {"page_spec", "semantic_svg"} else t
                        for t in edge.enabled_types
                    )
                ),
            )
        )
    return replace(
        template,
        nodes=tuple(nodes),
        edges=tuple(edges),
        version=max(2, template.version),
        defaults={
            **template.defaults,
            "page_format": PAGE_FORMAT,
            "migrated_from_page_spec": True,
        },
    )
