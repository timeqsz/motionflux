# 参考视频拆解与同步分轨 · `inspect-video` & `breakdown`

当用户需要「拆解参考视频 / 分析某段动作是怎么动的」时，MotionFlux 通过两步交付可复核的证据化拆解（不默认重画新片）：

1. **`inspect-video`**：调用本地 `ffprobe` 与 FFmpeg `scdet` 自动探测镜头切点、输出 `source-sheet.png` 原片联版图并生成合法的 `breakdown.template.json`。
2. **`breakdown`**：按原片时间码截取指定片段（≤ 30 秒），在真实 Chrome 中逐帧绘制下方同步高亮的原子分轨面板，经 FFmpeg 纵向拼合导出 `.mp4`、`.gif` 或 `.webm`。

---

## 1. 标准工作流

```sh
# 1. 自动探测参考片切镜、生成原片联版图与拆解模板
node scripts/motion.mjs inspect-video ref.mp4 --out work/study --tiles 9

# 2. 查看 work/study/source-sheet.png 与原片时间码，编辑 work/study/breakdown.json 后导出拆解成片
node scripts/motion.mjs breakdown work/study/breakdown.json --out work/study/breakdown.mp4
node scripts/motion.mjs breakdown work/study/breakdown.json --out work/study/breakdown.gif --fps 25 --width 640
```

若通过内置 MCP 服务接入宿主客户端（见 [mcp.md](mcp.md)），可直接依次调用 `motionflux_inspect_video` 与 `motionflux_breakdown`。

---

## 2. `breakdown.json` 结构规范

```json
{
  "title": "转场与主体落定 · 00:01.20–00:04.80",
  "source": {
    "video": "./ref.mp4",
    "from": 1.2,
    "to": 4.8
  },
  "tracks": [
    { "atom": "prop.move", "name": "主标题·左滑入场", "spans": [[1.2, 1.75]] },
    { "atom": "timing.overshoot", "name": "主标题·过冲回落", "spans": [[1.2, 1.75]] },
    { "atom": "prop.move", "name": "副标题·上移跟进", "spans": [[1.45, 2.0]] },
    { "atom": "prop.opacity", "name": "徽章·显现与隐去", "spans": [[1.6, 2.0], [4.2, 4.6]] }
  ]
}
```

### 字段约束

| 字段 | 规则 |
|---|---|
| `title` | 可选标题，显示在下方时间轴顶部 |
| `source.video` | 相对于当前 `breakdown.json` 所在目录的原视频路径 |
| `source.from` / `source.to` | 原片起止秒数（`0 <= from < to`，单段时长 `to - from <= 30` 秒，`to` 不得超过原片总长） |
| `tracks[].atom` | 必须为 [原子清单](../assets/catalog.md) 中的真实原子 ID（如 `prop.move`、`timing.spring`、`text.decode`）；原片中无对应二维原子的三维实拍/流体动作在文字拆解表中注明“宿主另做”，不强塞进轨道 |
| `tracks[].name` | 非空文本，遵循「稳定对象名 · 本次动作」约定，区分观察（observed）、推断（inferred）与未知（unknown） |
| `tracks[].spans` | 原片秒数区间数组 `[[start, end], ...]`，需落在 `[source.from, source.to]` 范围内；同一原子上的多个独立动作或重叠动作各自成块、自动错层排布，绝不合并为一条静止长条 |

---

## 3. 输出格式与成片复核

- **格式与帧率**：由 `--out` 扩展名决定：`.mp4`（H.264，默认 `30 fps`、最大宽 `960 px`）、`.webm`（VP9）、`.gif`（调色板自适应量化，默认 `25 fps`、最大宽 `640 px`；GIF 仅接受 `10`、`20`、`25`、`50` fps）。
- **回读校验**：CLI 与 MCP 返回结果中的 `verified: true` 表示已通过 `ffprobe` 读回核对最终成片的帧数、尺寸与时长；交付前应从导出的 `.mp4` / `.gif` 抽帧确认轨道高亮与原片动作同步。
