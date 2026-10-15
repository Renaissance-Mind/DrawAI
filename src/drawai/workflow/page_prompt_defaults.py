"""Agent contracts for native Page reconstruction."""

from .agent_prompt_defaults import render_page_spec_processing_operations
from drawai.presentation_page import normalize_page_processing_types

PAGE_CONSTRAINTS = (
    "Read the original image as visual evidence and preserve all visible content and layout.",
    "Write exactly one presentation.document.v1 document containing one Page; use points for all native geometry.",
    "Keep text, shapes, connectors, tables and charts editable using native objects.",
    "Write the declared output, validate it with format validate, and report actual validation failures.",
)

PAGE_REFINE_PREFIX = """DrawAI 原生 Page 精修任务。
对照原图校正已连接的 presentation.document.v1。页面位于 pages[0]，对象位于 objects，分组用 children。
保留 document.page_size 与原图比例。位置、尺寸、字号、线宽均为 pt，96 DPI 通常像素乘 0.75；以 Page.metadata.source.pt_per_px 为实际缩放比，小图或超大图会按 PowerPoint 画布范围等比缩放。
校正缺失、重复、类型、层级、对象边界、文字、颜色、字号、线条和 z-order；最终决定直接写入 Page.objects。
对象属性严格使用 presentation schema 与属性目录，如 object.frame、object.z_order、shape.geometry.preset、
paint.kind、paint.solid.color、stroke.paint、text.body.paragraphs。查询 presentation schema / capabilities。
Object.metadata 保存解析证据 source_refs、role、geometry_px，以及 processing: {type, parameters}。
原生几何一律 pt；geometry_px 只用于素材裁剪，必须与当前 object.frame 对应的原图像素坐标一致，边界调整后更新或删除过期 geometry_px。
可编辑结构选择 no_process；照片、复杂插图使用明确的素材处理策略。
裁剪或生成素材的对象先保留 object.frame 与 metadata.processing；Asset Prepare 会将其变成 picture 并登记 Document.assets。
Page.metadata.source 保存原图路径与 width_px/height_px。不要把证据或处理指令塞入 native properties。
保留已连接文档的素材引用。写入新目录时复制素材或正确重定位相对路径，确保 assets.path 相对于输出 JSON 所在目录可解析。
"""


def render_page_refine_task(processing_types=None, *, operation_catalog=None):
    selected = normalize_page_processing_types(processing_types)
    operations = render_page_spec_processing_operations(
        selected, operation_catalog=operation_catalog
    )
    operations = operations.replace("SVG Compose", "Page Compose").replace(
        "PageSpec", "Page"
    )
    return (
        PAGE_REFINE_PREFIX
        + "\n"
        + operations
        + "\n结束前运行 format validate --format-id presentation.document.v1 --path <declared output>。"
    )


PAGE_REFINE_TASK = render_page_refine_task()
PAGE_COMPOSE_TASK = """DrawAI 原生 Page 组合任务。
根据原图与已连接的 presentation.document.v1，完成一个可直接导出原生 PPTX 的 Page。
最终制作源必须为 presentation.document.v1，包含 pages[0].objects、properties、assets。
这一步负责页面构建和视觉校正：完整重建文字、形状、连接线、图表、表格与分组，保持布局、层叠、颜色与比例。
位置、尺寸、字号与线宽均为 pt；原图 px 按 Page.metadata.source.pt_per_px（通常 0.75）转换，小图和超大图以初始化的文档画布为准。文档用 properties.document.page_size 设置画布。
使用 presentation schema / capabilities 查询原生属性。常见属性：object.frame、object.z_order、
shape.geometry.preset、shape.geometry.paths、paint.kind、paint.solid.color、stroke.width、stroke.paint、
text.body.paragraphs、text.run.font.size、text.run.font.latin/east_asian、picture.asset_ref、picture.aspect_fit。
文字用 text_box 和原生富文本；线条用 connector（Python 可用 pptx_skill.make_connector）；表格用 table；
有真实数据的图表用 chart。复杂局部插图使用已处理的 picture。不要将整页图片作为重建结果。
Asset Prepare 已把素材登记到 Document.assets，并为相应 picture 写入 picture.asset_ref。
保留这些素材，正确复制或重定位 assets.path，使其相对于输出 JSON 所在目录可解析。
没有 Page 输入时直接根据原图创建 Document、Page 和 Objects。
可以使用当前安装的 pptx_skill Python API 或写 JSON；辅助构建脚本和检查报告保存在本节点 output 目录。
先完成整个页面，然后用 presentation export <document> --pptx <new preview.pptx> 直接导出并检查实际原生对象。
可用渲染器时运行 presentation render <preview.pptx> --output-dir <new preview directory>，查看实际 PPTX 的 PNG 后修正。
默认进行一轮有依据的视觉校正；仅在导出校验失败或明显缺失时继续修正。导出失败必须修复。
最终只把完整 Page 文档写入声明的输出 JSON，供下游直接导出 PPTX。
结束前运行 format validate --format-id presentation.document.v1 --path <declared output>。
"""
