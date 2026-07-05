import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Eye,
  Image as ImageIcon,
  LogIn,
  Palette as PaletteIcon,
  RotateCcw,
  RotateCw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  ColorBlindnessMode,
  ContrastResult,
  ExtractionMode,
  HarmonyRule,
  Palette,
  PaletteColor,
  SourceType,
} from "./types";
import {
  contrastRatio,
  createHarmony,
  findColorConflicts,
  hslColor,
  makePaletteColor,
  normalizeHex,
  paletteToCssVariables,
  readableTextColor,
  simulateColorBlindness,
} from "./lib/color";
import { drawImageToCanvas, extractPaletteFromCanvas, loadImage, pickColorAt } from "./lib/image";
import {
  deletePalette,
  fetchPalettes,
  isSupabaseConfigured,
  savePalette,
  signInWithEmail,
  supabase,
} from "./lib/supabase";

type Tool = "generator" | "image" | "gradient" | "blindness" | "contrast" | "library";

const tools: Array<{ id: Tool; label: string; icon: typeof PaletteIcon }> = [
  { id: "generator", label: "色卡生成器", icon: PaletteIcon },
  { id: "image", label: "图片提色", icon: ImageIcon },
  { id: "gradient", label: "渐变提取", icon: Sparkles },
  { id: "blindness", label: "色盲模拟", icon: Eye },
  { id: "contrast", label: "对比度检查", icon: SlidersHorizontal },
  { id: "library", label: "我的色卡", icon: Save },
];

const extractionLabels: Record<ExtractionMode, string> = {
  balanced: "平衡",
  vivid: "鲜艳",
  soft: "柔和",
  dark: "深色",
  light: "亮色",
};

const ruleLabels: Record<HarmonyRule, string> = {
  free: "自由",
  complementary: "互补",
  triadic: "三分",
  analogous: "类似",
  monochrome: "单色",
  compound: "复合",
};

const blindnessLabels: Record<ColorBlindnessMode, string> = {
  normal: "普通视觉",
  deuteranopia: "Deuteranopia",
  protanopia: "Protanopia",
  tritanopia: "Tritanopia",
};

const starterColors = createHarmony("#4B75FF", "free");

function App() {
  const [activeTool, setActiveTool] = useState<Tool>("generator");
  const [paletteName, setPaletteName] = useState("My Color Theme");
  const [colors, setColors] = useState<PaletteColor[]>(starterColors);
  const [sourceType, setSourceType] = useState<SourceType>("manual");
  const [sourceMetadata, setSourceMetadata] = useState<Record<string, unknown>>({});
  const [history, setHistory] = useState<PaletteColor[][]>([]);
  const [future, setFuture] = useState<PaletteColor[][]>([]);
  const [rule, setRule] = useState<HarmonyRule>("free");
  const [selectedColor, setSelectedColor] = useState(0);
  const [extractionMode, setExtractionMode] = useState<ExtractionMode>("balanced");
  const [gradientStops, setGradientStops] = useState(5);
  const [blindnessMode, setBlindnessMode] = useState<ColorBlindnessMode>("deuteranopia");
  const [foregroundIndex, setForegroundIndex] = useState(0);
  const [backgroundIndex, setBackgroundIndex] = useState(4);
  const [email, setEmail] = useState("");
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [savedPalettes, setSavedPalettes] = useState<Palette[]>([]);
  const [currentPaletteId, setCurrentPaletteId] = useState<string | undefined>();
  const [notice, setNotice] = useState("本地工作区已准备好");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageWrapRef = useRef<HTMLDivElement | null>(null);

  const pushColors = (next: PaletteColor[], nextSource: SourceType = sourceType, metadata = sourceMetadata) => {
    setHistory((items) => [...items, colors]);
    setFuture([]);
    setColors(next);
    setSourceType(nextSource);
    setSourceMetadata(metadata);
    setCurrentPaletteId(undefined);
  };

  useEffect(() => {
    const stored = window.localStorage.getItem("palette-studio-current");
    if (stored) {
      const parsed = JSON.parse(stored) as { name: string; colors: PaletteColor[] };
      setPaletteName(parsed.name);
      setColors(parsed.colors);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem("palette-studio-current", JSON.stringify({ name: paletteName, colors }));
  }, [paletteName, colors]);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setUserEmail(data.session?.user.email ?? null);
      if (data.session?.user.email) refreshLibrary();
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user.email ?? null);
      if (session?.user.email) refreshLibrary();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const contrastResult: ContrastResult = useMemo(() => {
    const foreground = colors[foregroundIndex]?.hex ?? "#000000";
    const background = colors[backgroundIndex]?.hex ?? "#FFFFFF";
    const ratio = contrastRatio(foreground, background);
    return {
      foreground,
      background,
      ratio,
      aaNormal: ratio >= 4.5,
      aaaNormal: ratio >= 7,
      aaLarge: ratio >= 3,
      aaaLarge: ratio >= 4.5,
    };
  }, [backgroundIndex, colors, foregroundIndex]);

  const conflicts = useMemo(
    () => findColorConflicts(colors.map((color) => color.hex), blindnessMode),
    [colors, blindnessMode],
  );

  const gradientCss = useMemo(
    () => `linear-gradient(90deg, ${colors.slice(0, gradientStops).map((color) => color.hex).join(", ")})`,
    [colors, gradientStops],
  );

  async function refreshLibrary() {
    try {
      setSavedPalettes(await fetchPalettes());
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "读取云端色卡失败");
    }
  }

  function undo() {
    const previous = history[history.length - 1];
    if (!previous) return;
    setFuture((items) => [colors, ...items]);
    setColors(previous);
    setHistory((items) => items.slice(0, -1));
  }

  function redo() {
    const next = future[0];
    if (!next) return;
    setHistory((items) => [...items, colors]);
    setColors(next);
    setFuture((items) => items.slice(1));
  }

  function updateColor(index: number, hex: string) {
    const normalized = normalizeHex(hex);
    if (!normalized) return;
    const next = colors.map((color, colorIndex) => (colorIndex === index ? makePaletteColor(normalized, color.position) : color));
    pushColors(next, "manual", { rule });
  }

  function updateHsl(channel: "h" | "s" | "l", value: number) {
    const current = colors[selectedColor];
    const nextColor = hslColor({ ...current.hsl, [channel]: value });
    const next = colors.map((color, index) => (index === selectedColor ? nextColor : color));
    pushColors(next, "manual", { rule });
  }

  function updateFromWheel(event: React.PointerEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const x = event.clientX - centerX;
    const y = event.clientY - centerY;
    const radius = Math.min(rect.width, rect.height) / 2;
    const distance = Math.min(Math.hypot(x, y), radius);
    const hue = Math.round((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    const saturation = Math.round((distance / radius) * 100);
    const light = colors[selectedColor]?.hsl.l ?? 54;
    const baseColor = hslColor({ h: hue, s: saturation, l: light });

    if (rule === "free") {
      const next = colors.map((color, index) => (index === selectedColor ? baseColor : color));
      pushColors(next, "manual", { rule, colorWheel: true });
    } else {
      pushColors(createHarmony(baseColor.hex, rule), "manual", { rule, colorWheel: true });
    }
    setNotice(`色轮已选择 ${baseColor.hex}`);
  }

  function applyRule(nextRule: HarmonyRule) {
    setRule(nextRule);
    if (nextRule === "free") return;
    pushColors(createHarmony(colors[selectedColor].hex, nextRule), "manual", { rule: nextRule });
  }

  async function handleImage(file: File | null, target: "image" | "gradient") {
    if (!file) return;
    try {
      const image = await loadImage(file);
      const canvas = drawImageToCanvas(image);
      canvasRef.current = canvas;
      setImageUrl(canvas.toDataURL("image/jpeg", 0.86));
      const extracted = extractPaletteFromCanvas(canvas, extractionMode, target === "gradient" ? gradientStops : 5);
      pushColors(extracted.length ? extracted : starterColors, target, {
        mode: extractionMode,
        fileName: file.name,
        stops: target === "gradient" ? gradientStops : undefined,
      });
      setNotice("图片已在浏览器内完成提色");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "图片处理失败");
    }
  }

  function handleImagePick(event: React.MouseEvent<HTMLDivElement>) {
    if (!canvasRef.current || !imageWrapRef.current || activeTool !== "image") return;
    const rect = imageWrapRef.current.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    const picked = pickColorAt(canvasRef.current, x, y);
    if (!picked) return;
    const next = colors.map((color, index) => (index === selectedColor ? picked : color));
    pushColors(next, "image", { ...sourceMetadata, manualPick: true });
  }

  async function copyText(text: string, message: string) {
    await navigator.clipboard.writeText(text);
    setNotice(message);
  }

  function exportPng() {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 420;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#FAFAF7";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#171717";
    context.font = "700 34px Inter, sans-serif";
    context.fillText(paletteName, 48, 72);
    const width = (canvas.width - 96) / colors.length;
    colors.forEach((color, index) => {
      context.fillStyle = color.hex;
      context.fillRect(48 + index * width, 120, width, 220);
      context.fillStyle = readableTextColor(color.hex);
      context.font = "700 24px Inter, sans-serif";
      context.fillText(color.hex, 72 + index * width, 300);
    });
    const link = document.createElement("a");
    link.download = `${paletteName || "palette"}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  async function saveCurrentPalette() {
    const palette: Palette = {
      id: currentPaletteId,
      name: paletteName,
      colors,
      source_type: sourceType,
      source_metadata: sourceMetadata,
    };
    if (!isSupabaseConfigured || !userEmail) {
      const local = JSON.parse(window.localStorage.getItem("palette-studio-library") ?? "[]") as Palette[];
      const saved = { ...palette, id: crypto.randomUUID(), updated_at: new Date().toISOString() };
      window.localStorage.setItem("palette-studio-library", JSON.stringify([saved, ...local]));
      setSavedPalettes([saved, ...savedPalettes]);
      setNotice(isSupabaseConfigured ? "请登录后保存到云端，当前已保存到本地" : "未配置 Supabase，当前已保存到本地");
      return;
    }
    try {
      const saved = await savePalette(palette);
      setCurrentPaletteId(saved.id);
      setNotice("已保存到云端");
      refreshLibrary();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "保存失败");
    }
  }

  async function signIn() {
    try {
      await signInWithEmail(email);
      setNotice("登录链接已发送到邮箱");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "登录失败");
    }
  }

  function loadPalette(palette: Palette) {
    setPaletteName(palette.name);
    setColors(palette.colors);
    setSourceType(palette.source_type);
    setSourceMetadata(palette.source_metadata);
    setCurrentPaletteId(palette.id);
    setActiveTool("generator");
  }

  async function removePalette(id?: string) {
    if (!id) return;
    if (isSupabaseConfigured && userEmail) await deletePalette(id);
    const next = savedPalettes.filter((palette) => palette.id !== id);
    setSavedPalettes(next);
    window.localStorage.setItem("palette-studio-library", JSON.stringify(next));
    setNotice("色卡已删除");
  }

  useEffect(() => {
    if (!userEmail) {
      setSavedPalettes(JSON.parse(window.localStorage.getItem("palette-studio-library") ?? "[]") as Palette[]);
    }
  }, [userEmail]);

  return (
    <main className="appShell">
      <header className="topbar">
        <div className="brand">
          <div className="brandMark"><PaletteIcon size={22} /></div>
          <div>
            <strong>色卡工作室</strong>
            <span>创建、提取、检查和同步你的配色</span>
          </div>
        </div>
        <nav className="toolTabs" aria-label="工具导航">
          {tools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button className={activeTool === tool.id ? "active" : ""} key={tool.id} onClick={() => setActiveTool(tool.id)}>
                <Icon size={18} />
                <span>{tool.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <section className="workspace">
        <aside className="panel">{renderPanel()}</aside>
        <section className="stage">{renderStage()}</section>
      </section>

      <footer className="bottomBar">
        <div className="miniPalette">
          {colors.map((color) => <button key={color.hex} style={{ background: color.hex }} onClick={() => copyText(color.hex, `已复制 ${color.hex}`)} />)}
        </div>
        <input value={paletteName} onChange={(event) => setPaletteName(event.target.value)} aria-label="色卡名称" />
        <button className="iconButton" onClick={undo} disabled={!history.length} title="撤销"><RotateCcw size={20} /></button>
        <button className="iconButton" onClick={redo} disabled={!future.length} title="重做"><RotateCw size={20} /></button>
        <button className="iconButton" onClick={() => copyText(colors.map((color) => color.hex).join(", "), "已复制 HEX 色值")} title="复制"><Copy size={20} /></button>
        <button className="iconButton" onClick={exportPng} title="下载 PNG"><Download size={20} /></button>
        <button className="primaryButton" onClick={saveCurrentPalette}><Save size={18} />保存色卡</button>
      </footer>
      <div className="toast">{notice}</div>
    </main>
  );

  function renderPanel() {
    if (activeTool === "generator") {
      return (
        <>
          <h1>色卡生成器</h1>
          <p>从一个基准色开始，选择规则并微调每个颜色。</p>
          <label>色彩规则</label>
          <div className="segmented">
            {(Object.keys(ruleLabels) as HarmonyRule[]).map((item) => (
              <button className={rule === item ? "active" : ""} key={item} onClick={() => applyRule(item)}>{ruleLabels[item]}</button>
            ))}
          </div>
          {renderColorControls()}
        </>
      );
    }

    if (activeTool === "image" || activeTool === "gradient") {
      return (
        <>
          <h1>{activeTool === "image" ? "图片提色" : "渐变提取"}</h1>
          <p>图片只在浏览器内处理，提取结果可继续手动调整。</p>
          <label>提取模式</label>
          <div className="segmented">
            {(Object.keys(extractionLabels) as ExtractionMode[]).map((mode) => (
              <button className={extractionMode === mode ? "active" : ""} key={mode} onClick={() => setExtractionMode(mode)}>{extractionLabels[mode]}</button>
            ))}
          </div>
          {activeTool === "gradient" && (
            <>
              <label>渐变节点：{gradientStops}</label>
              <input type="range" min="3" max="7" value={gradientStops} onChange={(event) => setGradientStops(Number(event.target.value))} />
            </>
          )}
          <label className="uploadBox">
            <ImageIcon size={22} />
            <span>上传 JPG / PNG / WebP</span>
            <input type="file" accept="image/*" onChange={(event) => handleImage(event.target.files?.[0] ?? null, activeTool)} />
          </label>
          {activeTool === "image" && renderColorControls()}
        </>
      );
    }

    if (activeTool === "blindness") {
      return (
        <>
          <h1>色盲模拟</h1>
          <p>查看当前色卡在不同视觉条件下的区分度。</p>
          <label>模拟类型</label>
          <div className="segmented vertical">
            {(Object.keys(blindnessLabels) as ColorBlindnessMode[]).map((mode) => (
              <button className={blindnessMode === mode ? "active" : ""} key={mode} onClick={() => setBlindnessMode(mode)}>{blindnessLabels[mode]}</button>
            ))}
          </div>
          <div className={conflicts.length ? "status danger" : "status ok"}>
            {conflicts.length ? `发现 ${conflicts.length} 组潜在冲突` : "未发现明显冲突"}
          </div>
        </>
      );
    }

    if (activeTool === "contrast") {
      return (
        <>
          <h1>对比度检查</h1>
          <p>按 WCAG 规则检查任意两色的文本可读性。</p>
          <label>文字色</label>
          <select value={foregroundIndex} onChange={(event) => setForegroundIndex(Number(event.target.value))}>
            {colors.map((color, index) => <option key={color.hex} value={index}>{index + 1}. {color.hex}</option>)}
          </select>
          <label>背景色</label>
          <select value={backgroundIndex} onChange={(event) => setBackgroundIndex(Number(event.target.value))}>
            {colors.map((color, index) => <option key={color.hex} value={index}>{index + 1}. {color.hex}</option>)}
          </select>
          <div className="contrastScore">{contrastResult.ratio.toFixed(2)}:1</div>
          <div className="checks">
            {[
              ["AA 正文", contrastResult.aaNormal],
              ["AAA 正文", contrastResult.aaaNormal],
              ["AA 大字", contrastResult.aaLarge],
              ["AAA 大字", contrastResult.aaaLarge],
            ].map(([label, ok]) => <span className={ok ? "pass" : "fail"} key={String(label)}>{ok ? <Check size={15} /> : null}{label}</span>)}
          </div>
        </>
      );
    }

    return (
      <>
        <h1>我的色卡</h1>
        <p>{isSupabaseConfigured ? "登录后可同步到云端。" : "填写 Supabase 环境变量后可启用云同步。"}</p>
        {isSupabaseConfigured && !userEmail && (
          <div className="loginRow">
            <input placeholder="邮箱" value={email} onChange={(event) => setEmail(event.target.value)} />
            <button className="primaryButton" onClick={signIn}><LogIn size={18} />登录</button>
          </div>
        )}
        {userEmail && <div className="status ok">已登录：{userEmail}</div>}
        <button onClick={refreshLibrary}>刷新色卡库</button>
      </>
    );
  }

  function renderColorControls() {
    const current = colors[selectedColor];
    return (
      <div className="controlGroup">
        <label>色轮辅助</label>
        <button className="colorWheel" onPointerDown={updateFromWheel} aria-label="色轮辅助">
          <span className="wheelCrosshair" />
          {colors.map((color, index) => {
            const angle = (color.hsl.h * Math.PI) / 180;
            const distance = color.hsl.s * 0.43;
            return (
              <span
                className={selectedColor === index ? "wheelMarker selected" : "wheelMarker"}
                key={`${color.hex}-wheel-${index}`}
                style={{
                  background: color.hex,
                  color: readableTextColor(color.hex),
                  left: `${50 + Math.cos(angle) * distance}%`,
                  top: `${50 + Math.sin(angle) * distance}%`,
                }}
              >
                {index + 1}
              </span>
            );
          })}
        </button>
        <div className="wheelMeta">
          <span>H {current.hsl.h}</span>
          <span>S {current.hsl.s}%</span>
          <span>L {current.hsl.l}%</span>
        </div>
        <label>当前颜色</label>
        <div className="colorList">
          {colors.map((color, index) => (
            <button className={selectedColor === index ? "selected" : ""} key={`${color.hex}-${index}`} onClick={() => setSelectedColor(index)}>
              <span style={{ background: color.hex }} />
              {color.hex}
            </button>
          ))}
        </div>
        <input type="color" value={current.hex} onChange={(event) => updateColor(selectedColor, event.target.value)} />
        <input value={current.hex} onChange={(event) => updateColor(selectedColor, event.target.value)} />
        <label>色相 {current.hsl.h}</label>
        <input type="range" min="0" max="359" value={current.hsl.h} onChange={(event) => updateHsl("h", Number(event.target.value))} />
        <label>饱和度 {current.hsl.s}%</label>
        <input type="range" min="0" max="100" value={current.hsl.s} onChange={(event) => updateHsl("s", Number(event.target.value))} />
        <label>亮度 {current.hsl.l}%</label>
        <input type="range" min="0" max="100" value={current.hsl.l} onChange={(event) => updateHsl("l", Number(event.target.value))} />
      </div>
    );
  }

  function renderStage() {
    if (activeTool === "blindness") {
      const modes: ColorBlindnessMode[] = ["normal", "deuteranopia", "protanopia", "tritanopia"];
      return (
        <div className="blindnessGrid">
          {modes.map((mode) => (
            <div className="blindnessRow" key={mode}>
              <strong>{blindnessLabels[mode]}</strong>
              <div className="swatchGrid">
                {colors.map((color) => {
                  const simulated = simulateColorBlindness(color.hex, mode);
                  return <ColorSwatch key={`${mode}-${color.hex}`} color={simulated} label={simulated} />;
                })}
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (activeTool === "contrast") {
      return (
        <div className="contrastPreview" style={{ color: contrastResult.foreground, background: contrastResult.background }}>
          <span>配色预览</span>
          <strong>Readable color systems make products feel calmer.</strong>
          <p>正文文字需要足够的明暗差，按钮和状态标签也应该在不同屏幕上保持清晰。</p>
        </div>
      );
    }

    if (activeTool === "library") {
      return (
        <div className="libraryGrid">
          {savedPalettes.map((palette) => (
            <article className="paletteCard" key={palette.id}>
              <button className="cardPreview" onClick={() => loadPalette(palette)}>
                {palette.colors.map((color, index) => <span key={`${color.hex}-${index}`} style={{ background: color.hex }} />)}
              </button>
              <div>
                <strong>{palette.name}</strong>
                <span>{palette.source_type} · {palette.updated_at?.slice(0, 10) ?? "本地"}</span>
              </div>
              <button className="iconButton" onClick={() => removePalette(palette.id)}><Trash2 size={18} /></button>
            </article>
          ))}
        </div>
      );
    }

    return (
      <div className="mainPreview">
        {(activeTool === "image" || activeTool === "gradient") && imageUrl && (
          <div className="imagePreview" ref={imageWrapRef} onClick={handleImagePick}>
            <img src={imageUrl} alt="上传图片预览" />
            {activeTool === "image" && colors.map((color, index) => color.position && (
              <button
                className={selectedColor === index ? "pickPoint selected" : "pickPoint"}
                key={`${color.hex}-${index}`}
                style={{ left: `${color.position.x * 100}%`, top: `${color.position.y * 100}%`, background: color.hex }}
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedColor(index);
                }}
              />
            ))}
          </div>
        )}
        {activeTool === "gradient" && <div className="gradientPreview" style={{ background: gradientCss }} />}
        <div className="swatchGrid large">
          {colors.map((color) => <ColorSwatch key={color.hex} color={color.hex} label={color.hex} onCopy={() => copyText(color.hex, `已复制 ${color.hex}`)} />)}
        </div>
        <div className="exportGrid">
          <button onClick={() => copyText(paletteToCssVariables(colors), "已复制 CSS 变量")}>CSS 变量</button>
          <button onClick={() => copyText(JSON.stringify(colors, null, 2), "已复制 JSON")}>JSON</button>
          <button onClick={() => copyText(gradientCss, "已复制渐变 CSS")}>渐变 CSS</button>
        </div>
      </div>
    );
  }
}

function ColorSwatch({ color, label, onCopy }: { color: string; label: string; onCopy?: () => void }) {
  return (
    <button className="swatch" style={{ background: color, color: readableTextColor(color) }} onClick={onCopy}>
      <span>{label}</span>
      {onCopy && <Copy size={18} />}
    </button>
  );
}

export default App;
