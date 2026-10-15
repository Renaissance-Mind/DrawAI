# Workbench 原生 Page 流程

Workbench 与当前会话使用同一个 `presentation.document.v1` 文档模型。每个图片任务对应一个只含一页的文档；多图任务按原始页序合并最终 PPTX。

默认 DAG 为：

```text
SAM Parse ─┐
           ├─ Page Fuse → Page Refine → Asset Prepare → Page Compose → Export PPTX → Output
OCR Parse ─┘
```

原图同时连接到精修、素材处理和组合节点。Simple 流程用 Page Initialize 初始化画布，再进入相同的下游节点。

所有页面端口的 type 为 `page`，format 为 `presentation.document.v1`。解析器直接生成 `Page.objects`，精修 Agent 校正这些对象，素材处理器登记 `Document.assets`，组合 Agent 产出完整原生页面，导出节点直接调用 `pptx_skill.export_pptx`。最终制作源保存在 `page.document.json`，PPTX 保存在 `exports/slide_deck.pptx`。每个节点的输出与日志按运行次数保存在独立目录，重跑保留之前的制作源。

## 单位与素材

`document.page_size`、`object.frame`、字号和线宽使用 pt；96 DPI 下原图像素通常乘 0.75。小图和超大图会等比缩放到 PowerPoint 支持的 1–56 英寸画布范围，实际转换比记录在 `metadata.source.pt_per_px`。Page 的 `metadata.source` 保存原图路径、`width_px` 和 `height_px`。Object 的 `metadata` 保存解析证据、语义角色和处理指令，不写进 PowerPoint 属性目录。

```json
{
  "id": "illustration",
  "kind": "shape",
  "properties": {
    "object.frame": {"left": 75, "top": 60, "width": 150, "height": 90},
    "shape.geometry.preset": "rect"
  },
  "metadata": {
    "role": "illustration",
    "source_refs": ["sam3:region-1"],
    "processing": {"type": "crop", "parameters": {}}
  }
}
```

支持 `no_process`、`crop`、`crop_nobg`、`image_generate` 和 `image_edit`，Agent 只获得当前工作台中已启用且配置有效的选项。`no_process` 由组合 Agent 构建为原生对象。其余操作产生独立图片，处理器将对象改为 `picture` 并填写 `picture.asset_ref`，资源记录进入文档的 `assets`。

`metadata.geometry_px` 是可选的原图像素裁剪几何；调整对象边界后应同步更新或删除过期几何。图片路径相对于其文档 JSON 所在目录。跨节点复制与交付时，工作台会复制素材并重写相对路径，保证文档包可单独导出。

## 检查与修改

Page Refine 和 Page Compose 可调用 `format` 与 `presentation` 工具，分别验证文件契约，以及查询属性、导出、检查和渲染原生 PPTX。页面预览来自 LibreOffice 对实际 PPTX 的渲染；预览工具未安装时仍可导出 PPTX，界面显示缺少的预览依赖。

任务完成后可打开 Page 结果页，检查预览、编辑 Page JSON，并保存为新的制作版本和 PPTX。原始节点输出保留在运行目录。页面对象的具体字段见 [文档 API](document-api.md)。

## 已保存流程

加载使用旧 PageSpec 节点的自定义流程时，工作台自动转换页面端口、标准节点和连线，并更新原生 Page 的 Agent 任务。模型、Provider 和运行设置继续按节点及任务配置解析。旧任务文本保存在节点配置的 `page_migration_source`，方便将自定义要求整理到新提示词中。迁移读取不会覆盖磁盘上的原流程，保存时才写入新格式。

旧执行记录与 SVG 文件可以继续查阅；迁移后从上游重新运行以生成新的 Page 输入，再使用节点重跑或断点续跑。
