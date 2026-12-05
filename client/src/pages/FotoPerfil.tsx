import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { useLanguage } from "@/contexts/LanguageContext";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { SIZE, constrain, fitScale, zoomAt, type CropState, type Point } from "@/lib/profileCrop";
import {
  Download,
  Facebook,
  ImagePlus,
  Instagram,
  Lock,
  Menu,
  Minus,
  Plus,
  RefreshCcw,
  RotateCw,
  Ticket,
  Trash2,
  X,
  Youtube,
} from "lucide-react";
import { motion } from "framer-motion";

// Approved frame "02 — Penas em movimento, v2" (1080×1080, transparent corners) and the archive example photo.
const FRAME_URL = "/foto-perfil/moldura-02.png";
const EXAMPLE_URL = "/foto-perfil/exemplo.jpg";
const MAX_BYTES = 20 * 1024 * 1024;
const INITIAL: CropState = { x: 0, y: 0, zoom: 1, turns: 0 };

type Drawable = HTMLImageElement | ImageBitmap;
type Message = [pt: string, en: string];

function imageFromURL(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = async () => {
      try {
        await image.decode();
        resolve(image);
      } catch (err) {
        reject(err);
      }
    };
    image.onerror = reject;
    image.src = url;
  });
}

function release(image?: Drawable) {
  if (image && "close" in image) image.close();
}

export default function FotoPerfil() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // UI state
  const [frameReady, setFrameReady] = useState(false);
  const [ownPhoto, setOwnPhoto] = useState(false);
  const [loading, setLoading] = useState(false);
  const [zoomValue, setZoomValue] = useState(1);
  const [resultURL, setResultURL] = useState<string>();
  const [status, setStatus] = useState<Message>(["A preparar a moldura…", "Preparing the frame…"]);
  const [error, setError] = useState<Message | null>(null);
  const [fatal, setFatal] = useState(false);
  const [downloadHelp, setDownloadHelp] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Editor state read by the canvas handlers (refs avoid stale closures during gestures)
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLImageElement | undefined>(undefined);
  const example = useRef<HTMLImageElement | undefined>(undefined);
  const photo = useRef<Drawable | undefined>(undefined);
  const own = useRef(false);
  const busy = useRef(false);
  const crop = useRef<CropState>(INITIAL);
  const pointers = useRef(new Map<number, Point>());
  const loadId = useRef(0);
  const renderId = useRef(0);
  const exportTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const result = useRef<string | undefined>(undefined);

  function clearResult() {
    if (result.current) URL.revokeObjectURL(result.current);
    result.current = undefined;
    setResultURL(undefined);
    setDownloadHelp(false);
  }

  function render() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const id = ++renderId.current;
    clearTimeout(exportTimer.current);
    clearResult();
    ctx.clearRect(0, 0, SIZE, SIZE);
    const visible = own.current ? photo.current : example.current;
    ctx.save();
    ctx.beginPath();
    ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, Math.PI * 2);
    ctx.clip();
    if (visible) {
      const current = own.current ? crop.current : INITIAL;
      const scale = fitScale(visible.width, visible.height, current.turns) * current.zoom;
      ctx.translate(SIZE / 2 + current.x, SIZE / 2 + current.y);
      ctx.rotate((current.turns * Math.PI) / 2);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(visible, (-visible.width * scale) / 2, (-visible.height * scale) / 2, visible.width * scale, visible.height * scale);
    } else {
      ctx.fillStyle = "#c1ded1";
      ctx.fillRect(0, 0, SIZE, SIZE);
    }
    ctx.restore();
    if (frame.current) ctx.drawImage(frame.current, 0, 0, SIZE, SIZE);
    setZoomValue(crop.current.zoom);
    if (own.current && !busy.current) {
      exportTimer.current = setTimeout(() => {
        try {
          canvas.toBlob(blob => {
            if (id !== renderId.current) return;
            if (!blob) {
              setError(["Não foi possível preparar o PNG. Tenta uma fotografia mais pequena.", "Could not prepare the PNG. Try a smaller photo."]);
              return;
            }
            result.current = URL.createObjectURL(blob);
            setResultURL(result.current);
          }, "image/png");
        } catch {
          setError(["Não foi possível preparar a fotografia. Volta a escolher a imagem.", "Could not prepare the photo. Choose the image again."]);
        }
      }, 120);
    }
  }

  function adjust(next: CropState) {
    if (!own.current || busy.current || !photo.current) return;
    crop.current = constrain(next, photo.current.width, photo.current.height);
    render();
  }

  async function readPhoto(file?: File) {
    if (!file) return;
    const id = ++loadId.current;
    if (!/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name) && !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) {
      setError(["Escolhe uma fotografia JPG, PNG ou WebP.", "Choose a JPG, PNG or WebP photo."]);
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(["Esta fotografia tem mais de 20 MB. Escolhe uma versão mais leve.", "This photo is larger than 20 MB. Choose a lighter version."]);
      return;
    }
    busy.current = true;
    setLoading(true);
    setError(null);
    setStatus(["A abrir a tua fotografia…", "Opening your photo…"]);
    render();
    let decoded: Drawable | undefined;
    let localURL: string | undefined;
    try {
      try {
        decoded = await createImageBitmap(file, { imageOrientation: "from-image" });
      } catch {
        localURL = URL.createObjectURL(file);
        decoded = await imageFromURL(localURL);
      }
      if (id !== loadId.current) {
        release(decoded);
        return;
      }
      if (decoded.width * decoded.height > 64_000_000 || Math.max(decoded.width, decoded.height) > 16384) throw new Error("dimensions");
      release(photo.current);
      photo.current = decoded;
      own.current = true;
      setOwnPhoto(true);
      crop.current = INITIAL;
      pointers.current.clear();
      if (window.matchMedia("(max-width: 1023px)").matches) {
        editorRef.current?.scrollIntoView({
          block: "start",
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        });
      }
      setStatus(
        Math.min(decoded.width, decoded.height) < 540
          ? ["Fotografia adicionada. Uma imagem maior dará mais nitidez.", "Photo added. A larger image will look sharper."]
          : ["Ajusta a fotografia e descarrega quando estiver como queres.", "Adjust the photo and download it when you are happy."]
      );
    } catch (err) {
      release(decoded);
      if (id === loadId.current) {
        setError(
          (err as Error)?.message === "dimensions"
            ? ["Esta imagem é demasiado grande. Escolhe uma versão com menor resolução.", "This image is too large. Choose a lower-resolution version."]
            : /hei[cf]/i.test(file.name + file.type)
              ? ["O teu navegador não abriu o formato HEIC. Exporta a fotografia como JPG ou PNG e volta a escolher.", "Your browser could not open the HEIC format. Export the photo as JPG or PNG and choose it again."]
              : ["Não foi possível abrir esta fotografia. Escolhe outra imagem JPG, PNG ou WebP.", "Could not open this photo. Choose another JPG, PNG or WebP image."]
        );
        setStatus(own.current ? ["A fotografia anterior foi mantida.", "Your previous photo was kept."] : ["", ""]);
      }
    } finally {
      if (localURL) URL.revokeObjectURL(localURL);
      if (id === loadId.current) {
        busy.current = false;
        setLoading(false);
        render();
      }
    }
  }

  function removePhoto() {
    ++loadId.current;
    busy.current = false;
    setLoading(false);
    own.current = false;
    setOwnPhoto(false);
    release(photo.current);
    photo.current = undefined;
    pointers.current.clear();
    crop.current = INITIAL;
    setError(null);
    setStatus(["Fotografia removida. Podes escolher outra.", "Photo removed. You can choose another one."]);
    render();
    chooseRef.current?.focus();
  }

  // Pointer gestures: one finger/mouse drags, two fingers pinch-zoom around their midpoint.
  function point(event: PointerEvent<HTMLCanvasElement>): Point {
    const r = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - r.left) * SIZE) / r.width - SIZE / 2, y: ((event.clientY - r.top) * SIZE) / r.height - SIZE / 2 };
  }
  function metrics() {
    const p = Array.from(pointers.current.values());
    return p.length < 2
      ? { mid: p[0], distance: 0 }
      : { mid: { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }, distance: Math.hypot(p[1].x - p[0].x, p[1].y - p[0].y) };
  }
  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!own.current || busy.current || (event.pointerType === "mouse" && event.button !== 0) || pointers.current.size >= 2) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, point(event));
    event.currentTarget.classList.add("cursor-grabbing");
  }
  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    const before = metrics();
    pointers.current.set(event.pointerId, point(event));
    const after = metrics();
    const state = crop.current;
    if (pointers.current.size === 2 && before.distance > 0) {
      const z = Math.max(1, Math.min(4, (state.zoom * after.distance) / before.distance));
      adjust(zoomAt(state, z, before.mid, after.mid));
    } else {
      adjust({ ...state, x: state.x + after.mid.x - before.mid.x, y: state.y + after.mid.y - before.mid.y });
    }
  }
  function onPointerEnd(event: PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(event.pointerId);
    if (!pointers.current.size) event.currentTarget.classList.remove("cursor-grabbing");
  }
  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (!own.current || busy.current) return;
    const step = event.shiftKey ? 40 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const state = crop.current;
    if (moves[event.key]) {
      event.preventDefault();
      const [x, y] = moves[event.key];
      adjust({ ...state, x: state.x + x, y: state.y + y });
    }
    if (["+", "=", "-"].includes(event.key)) {
      event.preventDefault();
      adjust(zoomAt(state, Math.max(1, Math.min(4, state.zoom + (event.key === "-" ? -0.1 : 0.1))), { x: 0, y: 0 }));
    }
  }

  function onDownloadClick(event: React.MouseEvent<HTMLAnchorElement>) {
    if (!result.current || busy.current || !own.current) {
      event.preventDefault();
      setStatus(
        own.current
          ? ["A preparar o PNG. Tenta novamente dentro de um instante.", "Preparing the PNG. Try again in a moment."]
          : ["Adiciona primeiro a tua fotografia.", "Add your photo first."]
      );
      return;
    }
    setDownloadHelp(true);
    setStatus(["Download iniciado. A tua fotografia não foi enviada para nenhum servidor.", "Download started. Your photo was not sent to any server."]);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const loaded = await imageFromURL(FRAME_URL);
        if (loaded.width !== SIZE || loaded.height !== SIZE) throw new Error("frame-size");
        frame.current = loaded;
        try {
          example.current = await imageFromURL(EXAMPLE_URL);
        } catch {
          /* The photo chooser works even if the optional example fails. */
        }
        if (cancelled) return;
        setFrameReady(true);
        render();
        setStatus(["Escolhe a tua fotografia para começar.", "Choose your photo to get started."]);
      } catch {
        if (cancelled) return;
        setError(["Não foi possível carregar a moldura. Recarrega a página para tentar novamente.", "Could not load the frame. Reload the page to try again."]);
        setFatal(true);
        setStatus(["", ""]);
      }
    })();
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && frame.current) render();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", onPageShow);
      clearTimeout(exportTimer.current);
      if (result.current) URL.revokeObjectURL(result.current);
      release(photo.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editable = ownPhoto && !loading;
  const toolsDisabled = !ownPhoto || loading;
  const navLinks: [string, string, string][] = [
    ["/#sobre", "Sobre", "About"],
    ["/#experiencia", "Experiência", "Experience"],
    ["/#historia", "História", "History"],
    ["/#merch", "Loja", "Store"],
    ["/#imprensa", "Imprensa", "Press"],
    ["/#contacto", "Contacto", "Contact"],
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-md border-b border-border">
        <div className="container mx-auto flex items-center justify-between py-4">
          <a href="/" className="flex items-center">
            <img src="/logo-canjala.svg" alt="Canjala" className="h-12 w-auto" />
          </a>

          <div className="hidden md:flex items-center gap-8">
            {navLinks.map(([href, pt, en]) => (
              <a key={href} href={href} className="text-sm font-semibold hover:text-primary transition-colors">{t(pt, en)}</a>
            ))}
            <LanguageSwitcher />
            {user?.role === "admin" && (
              <Button size="sm" variant="outline" onClick={() => (window.location.href = "/admin")}>Admin</Button>
            )}
            <a href="/convocatoria">
              <Button size="lg" className="bg-primary hover:bg-primary/90">
                <Ticket className="mr-2 h-4 w-4" />
                {t("Convocatórias", "Tickets 2025")}
              </Button>
            </a>
          </div>

          <button className="md:hidden p-2" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label="Toggle menu">
            {mobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="md:hidden bg-background border-t border-border">
            <div className="container mx-auto flex flex-col gap-4 py-4">
              {navLinks.map(([href, pt, en]) => (
                <a key={href} href={href} className="text-sm font-semibold hover:text-primary transition-colors py-2" onClick={() => setMobileMenuOpen(false)}>{t(pt, en)}</a>
              ))}
              <div className="border-t border-border pt-4 mt-4">
                <div className="flex items-center gap-4 mb-4">
                  <LanguageSwitcher />
                </div>
                <a href="/convocatoria">
                  <Button size="lg" className="bg-primary hover:bg-primary/90 w-full">
                    <Ticket className="mr-2 h-4 w-4" />
                    {t("Convocatórias", "Tickets 2025")}
                  </Button>
                </a>
              </div>
            </div>
          </motion.div>
        )}
      </nav>

      {/* Main */}
      <main>
        <section className="pt-24 bg-gradient-to-b from-muted/70 to-background">
          <div className="container grid lg:grid-cols-2 gap-12 lg:gap-16 items-center py-12 md:py-20">
            {/* Intro and photo chooser */}
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
              <span className="inline-block text-sm font-bold uppercase tracking-widest text-primary mb-4">
                {t("Foto de perfil", "Profile photo")}
              </span>
              <h1 className="text-4xl md:text-6xl font-black leading-tight mb-6">
                {t("Com os nossos.", "With our people.")}
                <br />
                {t("Com o que é ", "With what is ")}
                <span className="text-primary">{t("nosso.", "ours.")}</span>
              </h1>
              <p className="text-lg md:text-xl text-muted-foreground mb-8 max-w-xl">
                {t(
                  "Leva a Canjala para o teu perfil. Escolhe a tua fotografia, ajusta o enquadramento e faz parte.",
                  "Take Canjala to your profile. Choose your photo, adjust the framing and be part of it."
                )}
              </p>

              <Button
                ref={chooseRef}
                type="button"
                size="lg"
                className="bg-primary hover:bg-primary/90 text-lg px-8 py-6"
                disabled={!frameReady || loading}
                onClick={() => inputRef.current?.click()}
              >
                <ImagePlus className="mr-2 h-5 w-5" />
                {loading
                  ? t("A abrir fotografia…", "Opening photo…")
                  : ownPhoto
                    ? t("Trocar fotografia", "Change photo")
                    : t("Adicionar fotografia", "Add photo")}
              </Button>
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"
                hidden
                onChange={event => {
                  readPhoto(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />

              <div className="mt-6 space-y-2 text-sm text-muted-foreground">
                <p>{t("JPG, PNG ou WebP. Até 20 MB.", "JPG, PNG or WebP. Up to 20 MB.")}</p>
                <p className="flex items-center gap-2">
                  <Lock className="h-4 w-4 shrink-0" />
                  {t("A fotografia fica no teu dispositivo. Nada é enviado para o servidor.", "Your photo stays on your device. Nothing is uploaded.")}
                </p>
              </div>

              <p className="mt-6 min-h-6 font-semibold" role="status" aria-live="polite">{t(...status)}</p>
              {error && (
                <p className="mt-2 font-semibold text-destructive" role="alert">{t(...error)}</p>
              )}
              {fatal && (
                <Button type="button" variant="link" className="px-0" onClick={() => location.reload()}>
                  {t("Recarregar a página", "Reload the page")}
                </Button>
              )}
            </motion.div>

            {/* Editor */}
            <motion.div
              ref={editorRef}
              id="editor"
              className="scroll-mt-28"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15, duration: 0.5 }}
            >
              <Card className="p-6 md:p-8 gap-0 shadow-xl">
                <p className={cn("text-center text-xs font-bold uppercase tracking-widest text-muted-foreground mb-4", ownPhoto && "invisible")}>
                  {t("Fotografia de exemplo", "Example photo")}
                </p>
                <div
                  className={cn(
                    "relative mx-auto w-full max-w-[440px] aspect-square rounded-full bg-muted ring-1 ring-border ring-offset-4 ring-offset-card transition-shadow",
                    dragOver && "ring-4 ring-primary"
                  )}
                  onDragOver={event => {
                    event.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={event => {
                    event.preventDefault();
                    setDragOver(false);
                    if (frame.current && !busy.current) readPhoto(event.dataTransfer.files[0]);
                  }}
                >
                  <canvas
                    ref={canvasRef}
                    width={SIZE}
                    height={SIZE}
                    tabIndex={0}
                    role="img"
                    aria-label={
                      ownPhoto
                        ? t("A tua fotografia com a moldura Canjala. Usa as setas para mover e mais ou menos para ajustar o zoom.", "Your photo with the Canjala frame. Use the arrow keys to move and plus or minus to zoom.")
                        : t("Fotografia de exemplo com a moldura Canjala", "Example photo with the Canjala frame")
                    }
                    aria-describedby="gesture-help"
                    className={cn(
                      "block w-full h-full rounded-full focus-visible:outline-3 focus-visible:outline-primary focus-visible:outline-offset-4",
                      editable ? "cursor-grab touch-none" : "touch-pan-y"
                    )}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerEnd}
                    onPointerCancel={onPointerEnd}
                    onLostPointerCapture={onPointerEnd}
                    onKeyDown={onKeyDown}
                  />
                </div>
                <p id="gesture-help" className="mt-5 text-center text-sm text-muted-foreground">
                  {ownPhoto
                    ? t("Arrasta para enquadrar. Usa dois dedos ou o controlo de zoom.", "Drag to frame. Use two fingers or the zoom control.")
                    : t("Adiciona a tua fotografia para ajustar o enquadramento.", "Add your photo to adjust the framing.")}
                </p>

                <fieldset disabled={toolsDisabled} className={cn("mt-6 space-y-4", toolsDisabled && "opacity-50")}>
                  <legend className="sr-only">{t("Ajustar fotografia", "Adjust photo")}</legend>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold w-12">Zoom</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={t("Diminuir zoom", "Zoom out")}
                      onClick={() => adjust(zoomAt(crop.current, Math.max(1, crop.current.zoom - 0.1), { x: 0, y: 0 }))}
                    >
                      <Minus className="h-4 w-4" />
                    </Button>
                    <Slider
                      min={1}
                      max={4}
                      step={0.01}
                      value={[zoomValue]}
                      disabled={toolsDisabled}
                      aria-label={t("Zoom da fotografia", "Photo zoom")}
                      onValueChange={([value]) => adjust(zoomAt(crop.current, value, { x: 0, y: 0 }))}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      aria-label={t("Aumentar zoom", "Zoom in")}
                      onClick={() => adjust(zoomAt(crop.current, Math.min(4, crop.current.zoom + 0.1), { x: 0, y: 0 }))}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                    <output className="text-sm font-semibold tabular-nums w-12 text-right">{Math.round(zoomValue * 100)}%</output>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" onClick={() => adjust({ ...INITIAL, zoom: crop.current.zoom, turns: (crop.current.turns + 1) % 4 })}>
                      <RotateCw className="mr-1 h-4 w-4" />
                      {t("Rodar", "Rotate")}
                    </Button>
                    <Button type="button" variant="outline" onClick={() => adjust(INITIAL)}>
                      <RefreshCcw className="mr-1 h-4 w-4" />
                      {t("Repor enquadramento", "Reset framing")}
                    </Button>
                    <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={removePhoto}>
                      <Trash2 className="mr-1 h-4 w-4" />
                      {t("Remover", "Remove")}
                    </Button>
                  </div>
                </fieldset>

                <Button
                  asChild
                  size="lg"
                  className={cn("mt-8 w-full bg-primary hover:bg-primary/90 text-lg py-6", !resultURL && "opacity-50")}
                >
                  <a
                    href={resultURL}
                    download="Canjala_A_Minha_Fotografia.png"
                    aria-disabled={!resultURL}
                    onClick={onDownloadClick}
                  >
                    <Download className="mr-2 h-5 w-5" />
                    {t("Descarregar fotografia", "Download photo")}
                  </a>
                </Button>
                <p className="mt-3 text-center text-xs text-muted-foreground">
                  {t("PNG de 1080 × 1080 px, pronto para o teu perfil.", "1080 × 1080 px PNG, ready for your profile.")}
                </p>
                {downloadHelp && resultURL && (
                  <p className="mt-3 text-center text-sm text-muted-foreground">
                    {t("Se o navegador abrir a imagem, mantém premido para guardar. ", "If your browser opens the image, press and hold to save it. ")}
                    <a href={resultURL} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">
                      {t("Abrir a imagem", "Open the image")}
                    </a>
                  </p>
                )}
              </Card>
            </motion.div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-foreground text-background py-16">
        <div className="container">
          <div className="grid md:grid-cols-5 gap-12 mb-12">
            <div className="md:col-span-1">
              <img src="/logo-canjala-branco.svg" alt="Canjala" className="h-14 w-auto mb-4" />
              <p className="opacity-80">{t("A Kitota virou Festival", "The Kitota became Festival")}</p>
            </div>
            <div>
              <h4 className="font-bold mb-4">{t("Links Rápidos", "Quick Links")}</h4>
              <ul className="space-y-2 opacity-80">
                <li><a href="/#sobre" className="hover:opacity-100 transition-opacity">{t("Sobre", "About")}</a></li>
                <li><a href="/#experiencia" className="hover:opacity-100 transition-opacity">{t("Experiência", "Experience")}</a></li>
                <li><a href="/#historia" className="hover:opacity-100 transition-opacity">{t("História", "History")}</a></li>
                <li><a href="/#imprensa" className="hover:opacity-100 transition-opacity">{t("Imprensa", "Press")}</a></li>
                <li><a href="/perfil" className="hover:opacity-100 transition-opacity">{t("Foto de perfil Canjala", "Canjala profile photo")}</a></li>
                <li><a href="/termos-e-condicoes" className="hover:opacity-100 transition-opacity font-semibold">{t("Termos e Condições", "Terms and Conditions")}</a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold mb-4">{t("Festivais", "Festivals")}</h4>
              <ul className="space-y-2 opacity-80">
                <li>{t("Canjala Festival", "Canjala Festival")}</li>
                <li>{t("Acordos de Bicesse", "Acordos de Bicesse")}</li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold mb-4">{t("Contactos", "Contact")}</h4>
              <ul className="space-y-2 opacity-80">
                <li><a href="mailto:info@mysteriumgroup.com" className="hover:opacity-100 transition-opacity">info@mysteriumgroup.com</a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold mb-4">{t("Redes Sociais", "Social Media")}</h4>
              <div className="flex gap-4">
                <a href="https://www.instagram.com/teamarrogancia/" target="_blank" rel="noopener noreferrer" className="hover:opacity-80 transition-opacity"><Instagram className="h-6 w-6" /></a>
                <a href="https://www.facebook.com/AcordosDeBicesse/" target="_blank" rel="noopener noreferrer" className="hover:opacity-80 transition-opacity"><Facebook className="h-6 w-6" /></a>
                <a href="https://www.tiktok.com/@teamarrogancia" target="_blank" rel="noopener noreferrer" className="hover:opacity-80 transition-opacity">
                  <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
                  </svg>
                </a>
                <a href="https://www.youtube.com/@teamarrogancia" target="_blank" rel="noopener noreferrer" className="hover:opacity-80 transition-opacity"><Youtube className="h-6 w-6" /></a>
              </div>
            </div>
          </div>
          <div className="border-t border-background/20 pt-8 text-center text-sm opacity-60">
            <p className="mb-2">
              {t("Ao navegar neste site ou adquirir uma convocatória, o utilizador aceita os ", "By navigating this site or purchasing a ticket, the user accepts the ")}
              <a href="/termos-e-condicoes" className="underline hover:text-primary">{t("Termos e Condições", "Terms and Conditions")}</a>
              {t(" e as Regras do Festival Canjala. Evento privado. Direito de admissão reservado.", " and the Rules of the Canjala Festival. Private event. Right of admission reserved.")}
            </p>
            <p>&copy; 2026 {t("Team Arrogância. Todos os direitos reservados.", "Team Arrogância. All rights reserved.")}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
