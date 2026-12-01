// App shell: toolbar, files, keyboard shortcuts, and wiring between engine, viewer and sidebar.
import { lang, langSetting, setLangSetting, t, translateTree, type LangSetting } from "./i18n";
import { createEngine, type Engine } from "./engine/client";
import type { DocInfo, SearchHit } from "./engine/engine";
import { Viewer, PALETTE, type ViewState } from "./ui/viewer";
import { Sidebar } from "./ui/sidebar";
import { icon } from "./ui/icons";
import { toast, askPassword, confirmDialog, showShortcuts, modal } from "./ui/dialogs";
import { signatureDialog } from "./ui/signature-dialog";
import { ocrDialog, runOcr, ocrMissingOffline } from "./ui/ocr";
import { offline, NEEDS_INTERNET } from "./offline";
import { OCR_LANGS } from "./core/ocrlangs";
import { Organize } from "./ui/organize";
import { ShapeOptions } from "./ui/shape-options";
import { cropDialog } from "./ui/crop";
import { esc, form, headerFooterDialog, passwordDialog, redactTextDialog, watermarkDialog } from "./ui/doc-tools";
import { canPrintPdfNatively, printPdfBytes, printAsImages } from "./ui/print";
import { loadSettings, saveSettings, newSignatureId, MAX_SIGNATURES, SPREADS, type Spread, type Settings, type Tool, type Theme, type SavedSignature } from "./storage";
import { pickPdfs, writeToHandle, saveAs, download, onLaunchFiles, fileToOpened, baseName, friendlyError, type OpenedFile } from "./files";
import { nextZoom, strokesBounds, ZOOM_STEPS } from "./core/geometry";
import { afterDelete, formatRange, movedSelection } from "./core/pages";
import { Hub } from "./hub/hub";
import { FLOWS } from "./hub/flows";
import { TOOL_LIST, type ToolId } from "./hub/registry";
import { rememberFile } from "./recent";
import type { SigReport } from "./sign/signpdf";
import { showCommands, type Command } from "./ui/commands";

const TOOLS: { id: Tool; label: string; key: string; icon: string }[] = [
  { id: "select", label: "Select", key: "V", icon: "select" },
  { id: "area", label: "Select area", key: "A", icon: "area" },
  { id: "edit", label: "Edit text", key: "E", icon: "textEdit" },
  { id: "highlight", label: "Highlight", key: "H", icon: "highlight" },
  { id: "pen", label: "Pen", key: "P", icon: "pen" },
  { id: "text", label: "Text box", key: "T", icon: "text" },
  { id: "shape", label: "Shapes", key: "R", icon: "shape" },
  { id: "note", label: "Note", key: "N", icon: "note" },
  { id: "form", label: "Form", key: "F", icon: "form" },
  { id: "eraser", label: "Eraser", key: "X", icon: "eraser" },
  { id: "sign", label: "Sign", key: "S", icon: "sign" },
];


export class App {
  engine: Engine;
  private shapeOpts!: ShapeOptions;
  settings: Settings = loadSettings();
  private viewer!: Viewer;
  private sidebar!: Sidebar;
  private hub!: Hub;
  private organize!: Organize;
  private openingSample = false;
  /** The open documents, one per tab (`tab` is the one shown; it has no document when none is open). */
  private tabs: Tab[] = [];
  private tab: Tab = { id: 0, info: null, file: null, dirty: false, sampleOpen: false, view: null };
  private nextTab = 1;
  private useTab: (id: number) => void;
  // (the document shown)
  private get info(): DocInfo | null {
    return this.tab.info;
  }
  private set info(v: DocInfo | null) {
    this.tab.info = v;
  }
  private get file(): Tab["file"] {
    return this.tab.file;
  }
  private set file(v: Tab["file"]) {
    this.tab.file = v;
  }
  private get dirty(): boolean {
    return this.tab.dirty;
  }
  private set dirty(v: boolean) {
    this.tab.dirty = v;
  }
  /** The open file is one of the samples (not added to recent files). */
  private get sampleOpen(): boolean {
    return this.tab.sampleOpen;
  }
  private set sampleOpen(v: boolean) {
    this.tab.sampleOpen = v;
  }
  private busyCount = 0;
  private hits: SearchHit[] = [];
  private hitIndex = -1;
  private searchTimer = 0;
  private ready: Promise<void>;
  private $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

  constructor(root: HTMLElement) {
    const { engine, ready, useTab } = createEngine();
    this.engine = engine;
    this.useTab = useTab;
    this.ready = ready;
    this.applyTheme();
    root.innerHTML = this.template();
    const main = this.$(".main");
    this.sidebar = new Sidebar(
      {
        engine,
        goTo: (i) => this.viewer.scrollToPage(i),
        viewerBusy: () => this.viewer?.busyWithVisible() ?? false,
        rotate: (p, d) => this.pageOp(this.engine.rotatePages(p, d), p),
        remove: (p) => this.removePages(p),
        extract: (p) => this.extractPages(p),
        insertPdf: (at) => this.insertPdf(at),
        insertBlank: (at) => this.pageOp(this.engine.insertBlankPage(at), [at], at),
        reorder: (order, moved) => this.pageOp(this.engine.reorderPages(order), movedSelection(order, moved)),
        resized: (w) => {
          this.settings.sidebarWidth = w;
          saveSettings(this.settings);
        },
        zoomed: (z) => {
          this.settings.sidebarZoom = z;
          saveSettings(this.settings);
        },
        goToPlace: (p, y) => {
          this.viewer.scrollToPage(p, true, y);
          // on a phone the panel covers the page: get it out of the way
          if (window.matchMedia("(max-width: 760px)").matches) {
            this.settings.sidebar = false;
            this.sidebar.show(false);
            this.updateUi();
          }
        },
        tabChanged: (toc) => {
          this.settings.sideToc = toc;
          saveSettings(this.settings);
        },
        readingPlace: () => this.viewer?.readingPlace() ?? { page: 0, y: 0 },
      },
      main,
    );
    this.viewer = new Viewer(
      {
        engine,
        settings: this.settings,
        edited: (info, pages) => this.edited(info, pages),
        currentPageChanged: (i) => this.currentChanged(i),
        zoomChanged: (z) => (this.$<HTMLButtonElement>("#zoom-label").textContent = `${Math.round(z * 100)}%`),
        needSignature: () => this.addSignature(),
        activeSignature: () => this.activeSignature(),
        busy: (p) => this.busy(p),
        recognize: () => void this.recognize(),
        saveSettings: () => saveSettings(this.settings),
        scrolled: () => this.sidebar.scrolled(),
        selectionChanged: () => {
          if (this.settings.tool === "select" || this.settings.tool === "area") this.renderOptions();
        },
        clipChanged: () => {
          if (this.settings.tool === "select" || this.settings.tool === "area") this.renderOptions();
        },
      },
      main,
    );
    this.viewer.el.append(this.$("#empty"));
    this.shapeOpts = new ShapeOptions({
      settings: this.settings,
      save: () => saveSettings(this.settings),
      selected: () => (this.settings.tool === "select" || this.settings.tool === "area" ? (this.viewer.selectedAnnot()?.annot.shape ? this.viewer.selectedAnnot()!.annot : null) : null),
      restyle: (st) => void this.viewer.restyleSelected(st).catch((err) => toast(err.message, "error")),
      live: (st) => this.viewer.liveRestyle(st),
      commit: () => void this.viewer.commitLive().catch((err) => toast(err.message, "error")),
      rerender: () => this.renderOptions(),
    });
    // On phones the pages panel covers the page, so start with it closed there.
    if (window.matchMedia("(max-width: 760px)").matches) this.settings.sidebar = false;
    this.sidebar.setTab(this.settings.sideToc);
    this.viewer.setSpread(this.settings.spread);
    this.showSpread();
    this.sidebar.show(this.settings.sidebar);
    addEventListener("papgi-about", () => this.menuAction("about"));
    this.sidebar.setTile(this.settings.sidebarZoom);
    this.sidebar.setWidth(this.settings.sidebarWidth);
    this.bind();
    this.setTool(this.settings.tool);
    document.querySelectorAll<HTMLElement>(".toolstrip .scroller").forEach(setupScroller);
    // the tool strip fits itself to its width (and again once the fonts are in)
    let stripWidth = 0;
    new ResizeObserver(([e]) => {
      if (Math.abs(e.contentRect.width - stripWidth) < 1) return;
      stripWidth = e.contentRect.width;
      this.fitStrip();
    }).observe(this.$(".toolstrip"));
    void document.fonts?.ready.then(() => this.fitStrip());
    this.renderOptions();
    this.updateUi();
    this.organize = new Organize(
      {
        engine,
        info: () => this.info,
        reorder: (order) => this.pageOp(this.engine.reorderPages(order)),
        rotate: (p, d) => this.pageOp(this.engine.rotatePages(p, d)),
        remove: (p) => this.removePages(p),
        insertPdf: (at) => this.insertPdf(at),
        insertBlank: (at) => this.pageOp(this.engine.insertBlankPage(at)),
        split: () => void this.gotoTool("split"),
        closed: (page) => {
          this.$("#btn-organize").classList.remove("on");
          if (page !== undefined) this.viewer.scrollToPage(page);
        },
      },
      main,
    );
    this.hub = new Hub(
      {
        engine,
        ready,
        openInEditor: (f) => this.openInEditor(f),
        editorDoc: () => (this.info && this.file ? this.file.name : null),
        showEditor: () => (location.hash = "#edit"),
        pickPdf: async () => (await pickPdfs(false))[0] ?? null,
        cycleTheme: () => this.cycleTheme(),
        themeIcon: () => this.themeIcon(),
        openSample: (name) => void this.openSample(name),
        findFunction: () => this.findFunction(),
      },
      document.body,
    );
    this.hub.bindDrag();
    window.addEventListener("hashchange", () => this.route());
    this.route();
    onLaunchFiles((f) => void this.openInEditor(f));
    ready.catch((e) => toast(`The PDF engine failed to load: ${e.message}`, "error"));
  }

  private template(): string {
    return `
    <header class="topbar">
      <div class="tb-group">
        <div class="menu-wrap">
          <button class="brand brand-btn" id="btn-tools" title="All tools" aria-haspopup="menu"><span class="logo">${icon("file")}</span><span class="brand-name">papgi</span>${icon("down", "caret")}</button>
          <div class="menu tools-menu" id="tools-menu" role="menu" hidden>
            <button data-goto="home">${icon("home")}All tools</button>
            <hr>
            ${TOOL_LIST.map((t) => `<button data-goto="${t.id}">${icon(t.icon)}${t.id === "open" ? "Open another PDF" : t.name}${FLOWS[t.id]?.takes === "pdf" ? `<span class="muted small">this PDF</span>` : ""}</button>`).join("")}
          </div>
        </div>
        <button class="icon-btn" id="btn-sidebar" title="Pages and contents panel">${icon("sidebar")}</button>
        <div class="menu-wrap">
          <button class="menu-label" id="btn-file" aria-haspopup="menu" title="Open, save, print">${icon("open", "ml-icon")}<span>File</span></button>
          <div class="menu left" id="file-menu" role="menu" hidden>
            <button data-menu="open">${icon("open")}Open…<kbd>Ctrl O</kbd></button>
            <button data-menu="save" data-needs-doc>${icon("save")}Save<kbd>Ctrl S</kbd></button>
            <button data-menu="saveas" data-needs-doc>${icon("extract")}Download a copy<kbd>Ctrl ⇧ S</kbd></button>
            <button data-menu="saveflat" data-needs-doc title="Text boxes, signatures, drawings and filled-in fields become part of the pages: they look sharp in every app (e.g. iPhone Mail) and can't be changed by others">${icon("flatten")}Download a copy for sending</button>
            <button data-menu="print" data-needs-doc>${icon("print")}Print…<kbd>Ctrl P</kbd></button>
            <hr>
            <button data-menu="keys">${icon("keyboard")}Keyboard shortcuts</button>
            <button data-menu="author">${icon("user")}Your name for comments…</button>
            <button data-menu="lang">${icon("globe")}Language: ${lang === "de" ? "Deutsch" : "English"}</button>
            <button data-menu="about">${icon("file")}About papgi</button>
          </div>
        </div>
        <div class="menu-wrap">
          <button class="menu-label" id="btn-doc" aria-haspopup="menu" title="Recognize text, sign, pages, compress…">${icon("docMenu", "ml-icon")}<span>Document</span></button>
          <div class="menu left" id="doc-menu" role="menu" hidden>
            <button data-menu="organize" data-needs-doc>${icon("pages")}Organize pages</button>
            <button data-menu="ocr" data-needs-doc>${icon("scan")}Recognize text (OCR)…</button>
            <button data-menu="signature">${icon("sign")}Add a signature…</button>
            <button data-menu="insert" data-needs-doc>${icon("insert")}Insert PDF at end…</button>
            <button data-menu="crop" data-needs-doc>${icon("crop")}Crop pages…</button>
            <button data-menu="picture" data-needs-doc>${icon("image")}Add a picture…</button>
            <button data-menu="watermark" data-needs-doc>${icon("watermark")}Watermark…</button>
            <button data-menu="numbers" data-needs-doc>${icon("pageNum")}Page numbers, header &amp; footer…</button>
            <button data-menu="redact" data-needs-doc>${icon("redact")}Redact a text everywhere…</button>
            <button data-menu="signdigital" data-needs-doc>${icon("certificate")}Sign digitally…</button>
            <button data-menu="password" data-needs-doc>${icon("lock")}Password protection…</button>
            <button data-menu="flatten" data-needs-doc>${icon("flatten")}Flatten forms &amp; annotations</button>
            <hr>
            ${TOOL_LIST.filter((t) => FLOWS[t.id]?.takes === "pdf").map((t) => `<button data-goto="${t.id}" data-needs-doc>${icon(t.icon)}${t.id === "merge" ? "Merge with other PDFs…" : `${t.name}…`}</button>`).join("")}
          </div>
        </div>
        <button class="menu-label" id="btn-organize" title="See all pages: drag to reorder, turn, remove, insert">${icon("pages", "ml-icon")}<span>Pages</span></button>
      </div>
      <div class="docname" id="docname"><span class="dirty-dot" title="Unsaved changes"></span><span class="name" translate="no"></span><button class="sig-badge" id="sig-badge" hidden></button></div>
      <button class="find-pill" id="btn-find" title="Find a function (Ctrl+K)">${icon("findFn")}<span class="lbl">Find a function…</span><kbd>Ctrl K</kbd></button>
      <div class="tb-group">
        <button class="icon-btn" id="btn-undo" title="Undo (Ctrl+Z)">${icon("undo")}</button>
        <button class="icon-btn" id="btn-redo" title="Redo (Ctrl+Y)">${icon("redo")}</button>
      </div>
      <div class="tb-group pagenav">
        <input id="page-input" class="page-input" inputmode="numeric" aria-label="Current page" value="0">
        <span class="muted" id="page-count">/ 0</span>
      </div>
      <div class="tb-group">
        <button class="icon-btn" id="btn-zoom-out" title="Zoom out (Ctrl −)">${icon("zoomOut")}</button>
        <button class="zoom-label" id="zoom-label" title="Fit width (Ctrl 0)">100%</button>
        <button class="icon-btn" id="btn-zoom-in" title="Zoom in (Ctrl +)">${icon("zoomIn")}</button>
        <button class="icon-btn" id="btn-spread" title="One page at a time">${icon("onePage")}</button>
      </div>
      <div class="tb-group">
        <button class="icon-btn" id="btn-search" title="Search (Ctrl+F)">${icon("search")}</button>
        <button class="icon-btn" id="btn-theme" title="Theme">${icon("auto")}</button>
      </div>
      <div class="searchbar" id="searchbar" hidden>
        <input id="search-input" type="search" placeholder="Search in document" aria-label="Search">
        <span class="muted" id="search-count"></span>
        <button class="icon-btn" id="search-prev" title="Previous (Shift+Enter)">${icon("up")}</button>
        <button class="icon-btn" id="search-next" title="Next (Enter)">${icon("down")}</button>
        <button class="icon-btn" id="search-close" title="Close (Esc)">${icon("close")}</button>
      </div>
      <div class="progress" id="progress"></div>
    </header>
    <div class="tabbar" id="tabbar" hidden>
      <div class="tabs" role="tablist" aria-label="Open PDFs"></div>
      <button class="icon-btn sm tab-new" id="tab-new" title="Open another PDF">${icon("plus")}</button>
    </div>
    <nav class="toolstrip" aria-label="Tools">
      <div class="scroller">
        ${scrollArrow(-1)}
        <div class="tools" role="radiogroup">
          ${TOOLS.map((t) => `<button class="tool" data-tool="${t.id}" role="radio" title="${t.label} (${t.key})">${icon(t.icon)}<span>${t.label}</span></button>`).join("")}
        </div>
        ${scrollArrow(1)}
      </div>
      <div class="scroller options-scroller">
        ${scrollArrow(-1)}
        <div class="options" id="options"></div>
        ${scrollArrow(1)}
      </div>
    </nav>
    <div class="main"></div>
    <div class="empty" id="empty">
      <div class="empty-card">
        <div class="empty-icon">${icon("file")}</div>
        <h1>Open a PDF to start</h1>
        <p class="muted">Annotate, highlight, fill forms, sign and rearrange pages. Everything stays on this device.</p>
        <button class="btn primary big" id="empty-open">${icon("open")}Open PDF</button>
        <p class="muted small">or drop a file anywhere</p>
        <button class="btn flat" id="empty-tools">${icon("tools")}All tools</button>
      </div>
    </div>
    <div class="dropzone" id="dropzone"><div>Drop files here</div></div>`;
  }

  // ---------- wiring ----------

  private bind(): void {
    const on = (id: string, fn: () => void) => this.$(id).addEventListener("click", fn);
    on("#empty-open", () => this.openPicker());
    on("#empty-tools", () => (location.hash = ""));
    on("#btn-tools", () => this.toggleMenu(undefined, "#tools-menu"));
    this.$("#tools-menu").addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-goto]");
      if (!b) return;
      this.toggleMenu(false, "#tools-menu");
      void this.gotoTool(b.dataset.goto as ToolId | "home");
    });
    on("#btn-undo", () => this.undo());
    on("#btn-redo", () => this.redo());
    on("#btn-zoom-in", () => this.viewer.setZoom(nextZoom(this.viewer.zoom, 1)));
    on("#btn-zoom-out", () => this.viewer.setZoom(nextZoom(this.viewer.zoom, -1)));
    on("#zoom-label", () => this.viewer.setFitWidth());
    // tabs: click to show, × (or a middle click) to close
    const tabbar = this.$("#tabbar");
    tabbar.addEventListener("click", (e) => {
      const el = e.target as HTMLElement;
      const close = el.closest<HTMLElement>("[data-close]");
      const tab = this.tabs.find((t) => String(t.id) === (close ?? el.closest<HTMLElement>("[data-tab]"))?.dataset[close ? "close" : "tab"]);
      if (!tab) return;
      if (close) void this.closeTab(tab);
      else void this.switchTab(tab);
    });
    tabbar.addEventListener("auxclick", (e) => {
      const id = (e.target as HTMLElement).closest<HTMLElement>("[data-tab]")?.dataset.tab;
      const tab = this.tabs.find((t) => String(t.id) === id);
      if (e.button === 1 && tab) {
        e.preventDefault();
        void this.closeTab(tab);
      }
    });
    on("#tab-new", () => void this.openPicker());
    on("#sig-badge", () => void this.signatureDetails());
    on("#btn-spread", () => {
      this.settings.spread = SPREADS[(SPREADS.indexOf(this.settings.spread) + 1) % SPREADS.length];
      saveSettings(this.settings);
      this.viewer.setSpread(this.settings.spread);
      this.showSpread();
      toast(SPREAD_NAMES[this.settings.spread]);
    });
    on("#btn-search", () => this.openSearch());
    on("#btn-find", () => this.findFunction());
    on("#btn-theme", () => this.cycleTheme());
    on("#btn-sidebar", () => {
      this.settings.sidebar = !this.settings.sidebar;
      saveSettings(this.settings);
      this.sidebar.show(this.settings.sidebar);
      this.updateUi();
    });
    on("#btn-file", () => this.toggleMenu(undefined, "#file-menu"));
    on("#btn-organize", () => this.toggleOrganize());
    on("#btn-doc", () => this.toggleMenu(undefined, "#doc-menu"));
    for (const id of ["#file-menu", "#doc-menu"])
      this.$(id).addEventListener("click", (e) => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-menu], button[data-goto]");
        if (!b) return;
        this.toggleMenu(false, id);
        if (b.dataset.goto) void this.gotoTool(b.dataset.goto as ToolId);
        else this.menuAction(b.dataset.menu!);
      });
    document.addEventListener("pointerdown", (e) => {
      if (!(e.target as HTMLElement).closest(".menu-wrap")) this.closeMenus();
    });
    this.$(".tools").addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-tool]");
      if (b) this.setTool(b.dataset.tool as Tool);
    });
    this.$("#options").addEventListener("click", (e) => this.onOption(e));
    this.$("#options").addEventListener("input", (e) => this.onOption(e));
    this.$("#options").addEventListener("change", (e) => this.onOption(e));

    const pageInput = this.$<HTMLInputElement>("#page-input");
    pageInput.addEventListener("change", () => {
      const n = parseInt(pageInput.value, 10);
      if (this.info && n >= 1 && n <= this.info.pageCount) this.viewer.scrollToPage(n - 1);
      else pageInput.value = String(this.viewer.currentPage() + 1);
    });
    pageInput.addEventListener("keydown", (e) => e.key === "Enter" && pageInput.blur());

    const si = this.$<HTMLInputElement>("#search-input");
    si.addEventListener("input", () => {
      clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => this.runSearch(si.value), 220);
    });
    si.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        this.stepSearch(e.shiftKey ? -1 : 1);
      } else if (e.key === "Escape") this.closeSearch();
    });
    on("#search-next", () => this.stepSearch(1));
    on("#search-prev", () => this.stepSearch(-1));
    on("#search-close", () => this.closeSearch());

    // drag & drop
    const dz = this.$("#dropzone");
    let depth = 0;
    const dialogOpen = () => !!document.querySelector(".modal-back");
    window.addEventListener("dragenter", (e) => {
      if (!e.dataTransfer?.types.includes("Files") || dialogOpen() || this.hub.draggingRow()) return;
      depth++;
      dz.classList.add("show");
    });
    window.addEventListener("dragleave", () => {
      if (--depth <= 0) {
        depth = 0;
        dz.classList.remove("show");
      }
    });
    window.addEventListener("dragover", (e) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    });
    window.addEventListener("drop", async (e) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      depth = 0;
      dz.classList.remove("show");
      if (dialogOpen()) return;
      const items = [...e.dataTransfer.items].filter((it) => it.kind === "file");
      // (read everything now: the drop data is gone after the first await)
      const pending = items.map((item) => {
        const withHandle = item as DataTransferItem & { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> };
        return { file: item.getAsFile(), handle: withHandle.getAsFileSystemHandle?.().catch(() => null) };
      });
      const files: OpenedFile[] = [];
      for (const p of pending) {
        if (!p.file) continue;
        const h = await p.handle;
        files.push(await fileToOpened(p.file, h && h.kind === "file" ? (h as FileSystemFileHandle) : null));
      }
      if (!files.length) return;
      if (this.hub.visible()) return void this.hub.drop(files);
      const pdfs = files.filter((f) => /\.pdf$/i.test(f.name));
      for (const f of pdfs.length ? pdfs : files.slice(0, 1)) await this.openInEditor(f);
    });

    document.addEventListener("keydown", (e) => this.onKey(e));
    document.addEventListener("paste", (e) => {
      if (!this.info || this.isTyping(e.target) || document.querySelector(".modal-back") || this.hub?.visible() || this.organize.isOpen()) return;
      e.preventDefault();
      void this.viewer.pasteEvent(e).catch((err) => toast(err.message, "error"));
    });
    document.addEventListener("copy", (e) => {
      if (this.viewer.hasTextSelection() && !this.isTyping(e.target)) {
        e.preventDefault();
        void this.viewer.copySelection();
      }
    });
    window.addEventListener("beforeunload", (e) => {
      if (this.tabs.some((t) => t.dirty)) e.preventDefault();
    });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => this.applyTheme());
  }

  /** Typing into something (a slider, tick box or colour picker isn't: keys still work then). */
  private isTyping(t: EventTarget | null): boolean {
    const el = t as HTMLElement | null;
    return !!el && ((el.tagName === "INPUT" && !NOT_TYPING.has((el as HTMLInputElement).type)) || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
  }

  private onKey(e: KeyboardEvent): void {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (document.querySelector(".modal-back")) return;
    if (mod && k === "k" && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      return void this.findFunction();
    }
    if (this.hub?.visible()) return;
    if (mod && k === "s") {
      e.preventDefault();
      return void (e.shiftKey ? this.saveCopy() : this.save());
    }
    if (mod && k === "p") {
      e.preventDefault();
      return void this.print();
    }
    if (mod && k === "o") {
      e.preventDefault();
      return void this.openPicker();
    }
    if (mod && k === "f") {
      e.preventDefault();
      return this.openSearch();
    }
    if (this.isTyping(e.target)) return;
    if (mod && (k === "=" || k === "+")) {
      e.preventDefault();
      return this.viewer.setZoom(nextZoom(this.viewer.zoom, 1));
    }
    if (mod && k === "-") {
      e.preventDefault();
      return this.viewer.setZoom(nextZoom(this.viewer.zoom, -1));
    }
    if (mod && k === "0") {
      e.preventDefault();
      return this.viewer.setFitWidth();
    }
    if (mod && k === "z") {
      e.preventDefault();
      return void (e.shiftKey ? this.redo() : this.undo());
    }
    if (mod && k === "y") {
      e.preventDefault();
      return void this.redo();
    }
    // (copy, paste and duplicate act on the page: not while the page grid covers it)
    if (mod && "cxdv".includes(k) && k.length === 1 && this.organize.isOpen()) return;
    if (mod && (k === "c" || k === "x")) {
      if (k === "c" && this.viewer.hasTextSelection()) {
        e.preventDefault();
        void this.viewer.copySelection();
      } else if (this.viewer.canCopy()) {
        e.preventDefault();
        void this.viewer.copy(k === "x").catch((err) => toast(err.message, "error"));
      }
      return;
    }
    if (mod && k === "d") {
      if (this.viewer.selectedField()) {
        e.preventDefault();
        void this.viewer.duplicateField().catch((err) => toast(err.message, "error"));
      } else if (this.viewer.selectedAnnot()) {
        e.preventDefault();
        void this.viewer.duplicate().catch((err) => toast(err.message, "error"));
      }
      return;
    }
    if (mod && k === "v") {
      // (the paste event brings what's on the clipboard; not preventing it)
      if (this.info) this.viewer.expectPaste();
      return;
    }
    if (mod || e.altKey) return;
    // (the page grid has its own keys: arrows, R, Delete)
    if (this.organize.isOpen()) {
      if (e.key === "Escape") this.organize.close();
      return;
    }
    if (e.key === "Escape") {
      // (out of a slider or button too: back to the page with the Select tool)
      const f = document.activeElement;
      if (f instanceof HTMLElement && f !== document.body && !this.isTyping(f)) f.blur();
      this.closeMenus();
      this.viewer.clearSelection();
      this.viewer.selectAnnot(null);
      this.viewer.closeNotes();
      this.viewer.setArea(null);
      if (this.settings.tool !== "select") this.setTool("select");
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      if (this.viewer.selectedField()) {
        e.preventDefault();
        void this.viewer.deleteSelectedField().catch((err) => toast(err.message, "error"));
      } else if (this.viewer.selectedAnnot()) {
        e.preventDefault();
        void this.viewer.deleteSelectedAnnot().catch((err) => toast(err.message, "error"));
      } else if (this.viewer.hasArea()) {
        e.preventDefault();
        void this.viewer.eraseArea().catch((err) => toast(err.message, "error"));
      } else if (this.sidebar.focused() && this.sidebar.hasSelection()) {
        e.preventDefault();
        this.removePages(this.sidebar.targetPages());
      }
      return;
    }
    const tool = TOOLS.find((t) => t.key.toLowerCase() === k);
    if (tool && this.info) {
      e.preventDefault();
      this.setTool(tool.id);
    }
  }

  // ---------- tools & options ----------

  private setTool(tool: Tool): void {
    this.settings.tool = tool;
    saveSettings(this.settings);
    this.viewer.setTool(tool);
    document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((b) => {
      b.classList.toggle("on", b.dataset.tool === tool);
      b.setAttribute("aria-checked", String(b.dataset.tool === tool));
    });
    this.renderOptions();
  }

  private fitPending = 0;

  /**
   * Fit the tool strip to its width, the same way whichever tool is chosen (so the tools
   * don't jump about): the tools' names show if there's room for them next to the widest
   * set of options; else only the chosen tool's name; else icons only; and if even that's
   * too wide, the options go on a row of their own under the tools. The hint shows when it
   * fits. (A frame later, once the texts are in their final language.)
   */
  private fitStrip(): void {
    cancelAnimationFrame(this.fitPending);
    this.fitPending = requestAnimationFrame(() => {
      const strip = this.$(".toolstrip");
      const tools = strip.querySelector<HTMLElement>(".tools")!;
      const cs = getComputedStyle(strip);
      const room = strip.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - parseFloat(cs.columnGap || "0") - 2;
      strip.dataset.rows = "1";
      strip.dataset.labels = "all";
      const all = tools.scrollWidth;
      const longest = Math.max(0, ...[...tools.querySelectorAll<HTMLElement>(".tool span")].map((e) => e.offsetWidth));
      strip.dataset.labels = "none";
      const none = tools.scrollWidth;
      const active = none + longest + 6;
      const opts = this.widestOptions();
      if (all + opts <= room) strip.dataset.labels = "all";
      else if (active + opts <= room) strip.dataset.labels = "active";
      else if (none + opts <= room) strip.dataset.labels = "none";
      else {
        strip.dataset.labels = "active";
        strip.dataset.rows = "2";
      }
      // the top bar: words on the File/Document/Pages buttons, then the words of Find a function,
      // only as long as the file name keeps room
      const top = this.$(".topbar");
      const name = top.querySelector<HTMLElement>(".docname");
      const crowded = () => top.scrollWidth > top.clientWidth + 1 || (!!name && !!this.info && name.clientWidth < 150);
      top.dataset.compact = "0";
      if (crowded()) top.dataset.compact = "1";
      if (crowded()) top.dataset.compact = "2";
      // the hint, when the whole of it fits (on two rows it's cut short instead)
      strip.dataset.hint = "on";
      if (strip.dataset.rows === "1" && strip.scrollWidth > strip.clientWidth + 1) strip.dataset.hint = "off";
      // (the chosen tool in view when the tools scroll)
      const on = tools.querySelector<HTMLElement>(".tool.on");
      if (on && tools.scrollWidth > tools.clientWidth) tools.scrollLeft = Math.max(0, on.offsetLeft - tools.clientWidth / 2 + on.offsetWidth / 2);
    });
  }

  /** The width of the widest tool options (without hints), in the interface language. */
  private widestOptions(): number {
    const probe = document.createElement("div");
    probe.className = "options";
    probe.style.cssText = "position:absolute;left:-10000px;top:0;visibility:hidden";
    probe.setAttribute("aria-hidden", "true");
    this.$(".toolstrip").append(probe);
    let max = 0;
    try {
      for (const t of TOOLS) {
        probe.innerHTML = this.optionsHtml(t.id);
        probe.querySelectorAll(".hint").forEach((h) => h.remove());
        translateTree(probe);
        max = Math.max(max, probe.scrollWidth);
      }
    } finally {
      probe.remove();
    }
    return max;
  }

  private renderOptions(): void {
    const el = this.$("#options");
    el.innerHTML = this.optionsHtml(this.settings.tool);
    this.shapeOpts?.place(el);
    this.fitStrip();
  }

  /** The settings shown next to the tools for a tool. */
  private optionsHtml(t: Tool): string {
    const s = this.settings;
    const swatches = () =>
      `<div class="swatches">${PALETTE.map((c) => `<button class="swatch ${s.colors[t] === c ? "on" : ""}" data-color="${c}" style="--c:${c}" title="${c}"></button>`).join("")}
       <label class="swatch custom" title="Custom colour" style="--c:${s.colors[t]}"><input type="color" data-color-input value="${s.colors[t]}"></label></div>`;
    const seg = (name: string, items: [string, string, string][], value: string) =>
      `<div class="seg">${items.map(([v, ic, label]) => `<button data-${name}="${v}" class="${v === value ? "on" : ""}" title="${label}">${icon(ic)}</button>`).join("")}</div>`;
    const range = (name: string, min: number, max: number, step: number, value: number, label: string, unit = "pt") =>
      `<label class="range"><span class="muted">${label}</span><input type="range" data-range="${name}" min="${min}" max="${max}" step="${step}" value="${value}"><output>${value}${unit}</output></label>`;
    const pasteBtn = () => (this.viewer?.hasClip() ? `<button class="btn flat small" data-act="paste" title="Paste (Ctrl+V)">${icon("paste")}<span>Paste</span></button>` : "");
    let html = "";
    switch (t) {
      case "select":
        html = this.viewer?.selectedAnnot()?.annot.shape
          ? this.shapeOpts.html(false)
          : pasteBtn() + `<span class="muted hint">Drag over text to select it · click an item to move, copy or delete it · drag empty space to scroll</span>`;
        break;
      case "area":
        html = this.viewer?.selectedAnnot()?.annot.shape
          ? this.shapeOpts.html(false)
          : pasteBtn() + `<span class="muted hint">Drag a box around part of the page, then copy, cut or erase it, or drag it somewhere else</span>`;
        break;
      case "eraser":
        html =
          `<div class="seg text-seg" role="radiogroup" aria-label="What the eraser erases"><button data-erase="0" class="${s.eraserAll ? "" : "on"}" title="Only what was added: drawings, text boxes, highlights…">Added items</button><button data-erase="1" class="${s.eraserAll ? "on" : ""}" title="Also the page's own text and pictures">Everything</button></div>` +
          range("eraserSize", 4, 60, 1, s.eraserSize, "Size") +
          `<span class="muted hint">${s.eraserAll ? "Rubs out anything on the page, the PDF's own text and pictures too" : "Rubs out drawings, highlights and other added items"}</span>`;
        break;
      case "edit":
        html = `<span class="muted hint">Click a paragraph to change its text · Ctrl+Enter or click outside to finish · Esc to cancel</span>`;
        break;
      case "highlight":
        html =
          seg("mark", [["Highlight", "highlight", "Highlight"], ["Underline", "underline", "Underline"], ["StrikeOut", "strike", "Strike out"], ["Freehand", "marker", "Freehand"]], s.markKind) +
          swatches() +
          (s.markKind === "Freehand" ? range("markerWidth", 4, 30, 1, s.markerWidth, "Width") + `<span class="muted hint">Draw freely, like a highlighter pen</span>` : `<span class="muted hint">Drag over text — or over any area on scans</span>`);
        break;
      case "pen":
        html = swatches() + range("penWidth", 0.5, 12, 0.5, s.penWidth, "Width");
        break;
      case "text":
        html = swatches() + range("textSize", 6, 48, 1, s.textSize, "Size") + `<span class="muted hint">Click to add a text box · Ctrl+Enter to finish</span>`;
        break;
      case "shape":
        html = this.shapeOpts.html(true);
        break;
      case "form": {
        const kinds: [string, string, string][] = [["text", "fText", "Text"], ["multiline", "fMulti", "Several lines"], ["checkbox", "fCheck", "Check box"], ["radio", "fRadio", "Radio button"], ["combobox", "fCombo", "Drop-down"], ["date", "fDate", "Date"], ["signature", "fSign", "Signature"]];
        const cur = kinds.find((k) => k[0] === s.fieldKind)!;
        html =
          seg("field", kinds, s.fieldKind) +
          `<span class="field-kind-label">${cur[2]}</span>` +
          (s.fieldKind === "radio" ? `<button class="btn flat small" data-act="radio-group" title="The next radio button starts a new choice">${icon("plus")}<span>New group</span></button>` : "") +
          `<span class="muted hint">${s.fieldKind === "radio" ? "Click to add buttons to one choice" : "Click or drag on the page to add a field"} · click a field to move, resize or change it</span>`;
        break;
      }
      case "note":
        html = swatches() + `<span class="muted hint">Click to add a sticky note · click a note to read or change it</span>`;
        break;
      case "sign": {
        const active = this.activeSignature();
        const chips = s.signatures
          .map((sig, i) => `<button class="sig-chip ${sig.id === active?.id ? "on" : ""}" data-sigid="${sig.id}" title="Signature ${i + 1}">${this.signatureThumb(sig)}</button>`)
          .join("");
        const add =
          s.signatures.length < MAX_SIGNATURES
            ? `<button class="sig-chip add" data-act="sig-add" title="Add a signature (up to ${MAX_SIGNATURES})">${icon("plus")}${s.signatures.length ? "" : "<span>Add signature</span>"}</button>`
            : "";
        html =
          `<div class="sig-chips" role="radiogroup" aria-label="Saved signatures">${chips}${add}</div>` +
          (active
            ? `<button class="icon-btn sm" data-act="sig-edit" title="Edit this signature">${icon("edit")}</button><button class="icon-btn sm" data-act="sig-delete" title="Delete this signature">${icon("trash")}</button>`
            : "") +
          (active?.kind === "drawn" ? swatches() : "") +
          range("signatureWidth", 60, 300, 5, s.signatureWidth, "Size", "") +
          `<span class="muted hint">${active ? "Click on the page to place it" : `Save up to ${MAX_SIGNATURES} signatures`}</span>`;
        break;
      }
    }
    return html;
  }

  private onOption(e: Event): void {
    if (this.shapeOpts.handle(e)) return;
    if (e.type === "change") return;
    const target = e.target as HTMLElement;
    const s = this.settings;
    const t = s.tool;
    if (e.type === "input") {
      const input = target as HTMLInputElement;
      if (input.dataset.range) {
        (s as unknown as Record<string, number>)[input.dataset.range] = Number(input.value);
        const out = input.parentElement!.querySelector("output")!;
        out.textContent = `${input.value}${input.dataset.range === "signatureWidth" ? "" : "pt"}`;
        saveSettings(s);
      } else if (input.dataset.colorInput !== undefined) {
        s.colors[t] = input.value;
        saveSettings(s);
        this.renderOptions();
      }
      return;
    }
    const b = target.closest<HTMLButtonElement>("button");
    if (!b) return;
    if (b.dataset.color) s.colors[t] = b.dataset.color;
    else if (b.dataset.mark) s.markKind = b.dataset.mark as Settings["markKind"];
    else if (b.dataset.sigid) s.activeSignature = b.dataset.sigid;
    else if (b.dataset.erase) s.eraserAll = b.dataset.erase === "1";
    else if (b.dataset.field) {
      if (s.fieldKind !== b.dataset.field) this.viewer.newRadioGroup();
      s.fieldKind = b.dataset.field as Settings["fieldKind"];
    } else if (b.dataset.act === "radio-group") {
      this.viewer.newRadioGroup();
      return void toast("The next radio button starts a new group");
    }
    else if (b.dataset.act === "paste") return void this.viewer.pasteButton(null).catch((err) => toast(err.message, "error"));
    else if (b.dataset.act === "sig-add") return void this.addSignature();
    else if (b.dataset.act === "sig-edit") return void this.editSignature();
    else if (b.dataset.act === "sig-delete") return void this.deleteSignature();
    else return;
    saveSettings(s);
    this.renderOptions();
  }

  /** The signature the Sign tool places. */
  private activeSignature(): SavedSignature | null {
    const list = this.settings.signatures;
    return list.find((x) => x.id === this.settings.activeSignature) ?? list[0] ?? null;
  }

  /** Small preview for the signature picker. */
  private signatureThumb(sig: SavedSignature): string {
    if (sig.kind === "image") return `<img src="${sig.image.src}" alt="">`;
    const b = strokesBounds(sig.strokes);
    if (!b) return "";
    const pad = Math.max(b[2] - b[0], b[3] - b[1]) * 0.06 + 2;
    const vb = `${b[0] - pad} ${b[1] - pad} ${b[2] - b[0] + 2 * pad} ${b[3] - b[1] + 2 * pad}`;
    const w = Math.max(b[2] - b[0], 1) / 60;
    return `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet">${sig.strokes
      .map((st) => `<polyline points="${st.map((q) => q.join(",")).join(" ")}" fill="none" stroke="${this.settings.colors.sign}" stroke-width="${w * 3}" stroke-linecap="round" stroke-linejoin="round"/>`)
      .join("")}</svg>`;
  }

  private async addSignature(): Promise<boolean> {
    const s = this.settings;
    if (s.signatures.length >= MAX_SIGNATURES) {
      toast(`You can keep up to ${MAX_SIGNATURES} signatures. Delete one first.`, "error");
      return false;
    }
    const res = await signatureDialog({ title: "New signature", color: s.colors.sign, strokes: null, image: null, start: "drawn" });
    if (!res) return false;
    const sig: SavedSignature = res.kind === "drawn" ? { id: newSignatureId(), kind: "drawn", strokes: res.strokes } : { id: newSignatureId(), kind: "image", image: res.image };
    s.signatures.push(sig);
    s.activeSignature = sig.id;
    saveSettings(s);
    if (s.tool !== "sign") this.setTool("sign");
    else this.renderOptions();
    toast("Signature saved on this device");
    return true;
  }

  private async editSignature(): Promise<void> {
    const s = this.settings;
    const cur = this.activeSignature();
    if (!cur) return void this.addSignature();
    const res = await signatureDialog({
      title: "Edit signature",
      color: s.colors.sign,
      strokes: cur.kind === "drawn" ? cur.strokes : null,
      image: cur.kind === "image" ? cur.image : null,
      start: cur.kind,
    });
    if (!res) return;
    const next: SavedSignature = res.kind === "drawn" ? { id: cur.id, kind: "drawn", strokes: res.strokes } : { id: cur.id, kind: "image", image: res.image };
    s.signatures = s.signatures.map((x) => (x.id === cur.id ? next : x));
    saveSettings(s);
    this.renderOptions();
    toast("Signature updated");
  }

  private async deleteSignature(): Promise<void> {
    const s = this.settings;
    const cur = this.activeSignature();
    if (!cur) return;
    if (!(await confirmDialog("Delete signature?", "This removes the selected signature from this device. Signatures already placed in documents stay.", "Delete", true))) return;
    s.signatures = s.signatures.filter((x) => x.id !== cur.id);
    s.activeSignature = s.signatures[0]?.id ?? null;
    saveSettings(s);
    this.renderOptions();
  }

  // ---------- theme & menu ----------

  private applyTheme(): void {
    const t = this.settings.theme;
    const dark = t === "dark" || (t === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#16181d" : "#f6f7f9");
    const btn = document.querySelector("#btn-theme");
    if (btn) {
      btn.innerHTML = icon(this.themeIcon());
      btn.setAttribute("title", `Theme: ${t}`);
    }
  }

  private cycleTheme(): void {
    const order: Theme[] = ["auto", "light", "dark"];
    this.settings.theme = order[(order.indexOf(this.settings.theme) + 1) % 3];
    saveSettings(this.settings);
    this.applyTheme();
    toast(`Theme: ${this.settings.theme}`);
  }

  private toggleMenu(force: boolean | undefined, sel: string): void {
    const m = this.$(sel);
    const show = force === undefined ? m.hidden === true : force;
    // (one menu at a time)
    if (show) this.closeMenus();
    m.hidden = !show;
    m.previousElementSibling?.classList.toggle("open", show);
  }

  /** The page grid over the editor (Pages button). */
  private toggleOrganize(force?: boolean): void {
    if (!this.info) return;
    const open = force ?? !this.organize.isOpen();
    if (open) {
      this.viewer.closeEditor(true);
      void this.viewer.closeParagraph(true);
      this.organize.open();
      this.$("#btn-organize").classList.add("on");
    } else this.organize.close();
  }

  private closeMenus(): void {
    for (const id of ["#tools-menu", "#file-menu", "#doc-menu"]) {
      this.$(id).hidden = true;
      this.$(id).previousElementSibling?.classList.remove("open");
    }
  }

  private themeIcon(): string {
    const t = this.settings.theme;
    return t === "auto" ? "auto" : t === "dark" ? "moon" : "sun";
  }

  // ---------- views: start screen, tool pages, editor ----------

  /** Show what the address says: "" = start screen, #edit = editor, #merge etc. = tool pages. */
  private route(): void {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h === "edit") {
      this.hub.hide();
      document.title = this.file && this.info ? `${this.file.name} · papgi` : "papgi";
      return;
    }
    this.viewer.closeEditor(true);
    void this.viewer.closeParagraph(true);
    this.hub.show(FLOWS[h] || h === "open" ? (h as ToolId) : "home");
  }

  /** Open a file in the editor and show it. */
  async openInEditor(f: OpenedFile): Promise<void> {
    await this.open(f);
    if (!this.info || this.file?.name !== f.name) return;
    if (location.hash !== "#edit") location.hash = "#edit";
    else this.route();
  }

  /** From the editor's tools menu: the start screen, an action here, or a tool with this PDF. */
  private async gotoTool(id: ToolId | "home"): Promise<void> {
    if (id === "home") return void (location.hash = "");
    if (id === "open") return void (location.hash = "#open");
    if (!FLOWS[id]) return;
    let file: OpenedFile | null = null;
    if (this.info && this.file && FLOWS[id].takes === "pdf") {
      this.viewer.closeEditor(true);
      await this.viewer.closeParagraph(true);
      file = { name: this.file.name, bytes: await this.busy(this.engine.save(false)), handle: null };
    }
    this.hub.go(id);
    if (file) await this.hub.drop([file]);
  }

  /** Remember the open file in "Recent files", with a small picture of page 1. */
  private async remember(bytes: Uint8Array): Promise<void> {
    if (!this.info || !this.file || this.sampleOpen) return;
    const file = this.file;
    let thumb = "";
    try {
      const p = this.info.pages[0];
      const bmp = await this.engine.renderBitmap(0, 120 / Math.max(p.w, p.h));
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      c.getContext("2d")!.drawImage(bmp, 0, 0);
      bmp.close();
      thumb = c.toDataURL("image/jpeg", 0.72);
    } catch {
      /* no picture */
    }
    await rememberFile({ name: file.name, bytes, handle: file.handle, pages: this.info.pageCount, thumb });
  }

  private menuAction(a: string): void {
    switch (a) {
      case "open": return void this.openPicker();
      case "save": return void this.save();
      case "saveas": return void this.saveCopy();
      case "saveflat": return void this.saveCopy(true);
      case "insert": return void (this.info && this.insertPdf(this.info.pageCount));
      case "flatten": return void this.flatten();
      case "crop": return void this.crop();
      case "picture": return void this.viewer.pickPicture().catch((err) => toast(err.message, "error"));
      case "watermark": return void this.watermark();
      case "numbers": return void this.pageNumbers();
      case "redact": return void this.redactText();
      case "password": return void this.password();
      case "signdigital": return void this.signDigitally();
      case "organize": return this.toggleOrganize(true);
      case "ocr": return void this.recognize();
      case "print": return void this.print();
      case "signature": return void this.addSignature();
      case "keys": return showShortcuts();
      case "lang": return void this.chooseLanguage();
      case "author": return void this.chooseAuthor();
      case "about":
        return void modal({
          title: "About papgi",
          body: `<p>papgi is a PDF editor and toolbox that runs entirely in your browser. Your files are never uploaded: opening, editing, converting and text recognition all happen on this device, and it works offline once loaded.</p>
                 <p>Found a problem or have an idea? <a href="https://github.com/mhoangtrinh/papgi/issues" target="_blank" rel="noopener">Tell us on GitHub</a>.</p>
                 <p class="muted small">Version ${__APP_VERSION__} · ${__BUILD_DATE__} · <span translate="no">${__BUILD_ID__}</span><br>Free software under the AGPL-3.0. Built on <a href="https://mupdf.com" target="_blank" rel="noopener">MuPDF</a> (AGPL) and <a href="https://github.com/naptha/tesseract.js" target="_blank" rel="noopener">Tesseract</a> (Apache-2.0). Source and licenses: <a href="https://github.com/mhoangtrinh/papgi" target="_blank" rel="noopener">github.com/mhoangtrinh/papgi</a></p>`,
          actions: [{ label: "Close", value: "", primary: true }],
        });
    }
  }

  // ---------- files ----------

  private async openPicker(): Promise<void> {
    // (several at once: each in a tab of its own)
    for (const f of await pickPdfs(true)) await this.open(f);
  }

  private async openSample(name: string): Promise<void> {
    try {
      const res = await fetch(`./samples/${name}`);
      if (!res.ok) throw new Error(`Couldn't load the sample (${res.status})`);
      this.openingSample = true;
      await this.openInEditor({ name, bytes: new Uint8Array(await res.arrayBuffer()), handle: null });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  /**
   * Open a PDF in a tab of its own (or in the empty editor). The same file already open:
   * unchanged, it's opened again in its tab; with changes, its tab is just shown.
   */
  async open(f: OpenedFile): Promise<void> {
    const sample = this.openingSample;
    this.openingSample = false;
    await this.ready;
    const same = this.tabs.find((t) => t.file?.name === f.name);
    if (same?.dirty) {
      await this.switchTab(same);
      toast(`${f.name} is already open`);
      return;
    }
    if (!same && this.info && this.tabs.length >= MAX_TABS) {
      toast(`Up to ${MAX_TABS} PDFs can be open at once. Close one first.`, "error");
      return;
    }
    const prev = this.tab;
    // (a fresh tab: the same file's tab is replaced only once this one opened)
    const target = this.info || same ? this.blankTab() : this.tab;
    if (target !== prev) {
      if (!(await this.settle())) return;
      await this.leaveTab();
      this.useTab(target.id);
    }
    // back to the document shown before (nothing was opened)
    const back = () => {
      if (target === prev) return;
      if (!target.info) void this.engine.dropTab(target.id);
      this.useTab(prev.id);
    };
    // (the engine takes over the bytes; keep a copy for "Recent files")
    const keep = f.bytes.slice();
    try {
      let info = await this.busy(this.engine.open(f.bytes, f.name));
      let wrong = false;
      while (!info) {
        const pw = await askPassword(f.name, wrong);
        if (pw === null) {
          await this.engine.close();
          back();
          return;
        }
        info = await this.engine.authenticate(pw);
        wrong = true;
      }
      this.tab = target;
      if (same) {
        // the file opened again: in place of its old tab
        this.tabs.splice(this.tabs.indexOf(same), 1, target);
        void this.engine.dropTab(same.id);
      } else if (!this.tabs.includes(target)) this.tabs.splice(this.tabs.indexOf(prev) + 1 || this.tabs.length, 0, target);
      this.file = { name: f.name, handle: f.handle };
      this.sampleOpen = sample;
      target.view = null;
      target.original = target.sigs = undefined;
      target.sigWarned = false;
      this.setDoc(info);
      void this.remember(keep);
      void this.checkSigned(target, keep);
      void this.checkXfa();
      if (info.pageCount > 0 && !(await this.engine.pageText(0)).trim()) {
        const scanned = info.pageCount === 1 || !(await this.engine.pageText(Math.min(1, info.pageCount - 1))).trim();
        if (scanned) toast("This looks like a scan: there's no text to select yet.", "info", { label: "Recognize text", run: () => void this.recognize() });
      }
    } catch (e) {
      back();
      toast(`Couldn't open ${f.name}: ${friendlyError((e as Error).message)}`, "error");
    }
  }

  /**
   * The document as a file. A signed PDF that wasn't changed is written exactly as it was
   * opened, so its signatures stay valid.
   */
  private async fileBytes(saving = false): Promise<Uint8Array> {
    const tab = this.tab;
    if (tab.original && !this.dirty) return tab.original.slice();
    const bytes = await this.busy(this.engine.save(false));
    // a signed PDF saved with changes: its signatures are checked again (they no longer fit)
    if (saving && tab.original) {
      tab.original = undefined;
      tab.sigs = undefined;
      void this.checkSigned(tab, bytes.slice(), true);
    }
    return bytes;
  }

  // ---------- digital signatures ----------

  /** A just-opened PDF: are there digital signatures, and are they valid? */
  private async checkSigned(tab: Tab, bytes: Uint8Array, quiet = false): Promise<void> {
    try {
      const sigs = await this.engine.signatures();
      if (!sigs.length) return this.showSigBadge();
      tab.original = bytes;
      const { checkSignatures } = await import("./sign/signpdf");
      tab.sigs = await checkSignatures(bytes, sigs);
      if (tab !== this.tab) return;
      this.showSigBadge();
      if (quiet) return;
      const details = { label: "Details", run: () => void this.signatureDetails() };
      const names = [...new Set(tab.sigs.filter((x) => x.status === "valid").map((x) => x.signer || x.info.name).filter(Boolean))];
      if (tab.sigs.some((x) => x.status === "invalid")) toast(tab.sigs.length === 1 ? "This PDF's digital signature isn't valid." : "Some of this PDF's digital signatures aren't valid.", "error", details);
      // (e.g. a time stamp, or an old kind of signature)
      else if (tab.sigs.some((x) => x.status === "unknown")) toast("Signed, but not every signature could be checked here.", "info", details);
      else toast(names.length ? `Signed by ${names.join(", ")}.` : "Signed.", "info", details);
    } catch {
      /* (only extra information) */
    }
  }

  /**
   * A dynamic Adobe XFA form (often official forms): only Adobe apps can build its pages;
   * here, like in every other app, its placeholder page shows ("Please wait…"). Say so.
   */
  private async checkXfa(): Promise<void> {
    try {
      if ((await this.engine.xfaKind()) !== "dynamic") return;
      toast("This is an Adobe XFA form: only Adobe Acrobat or Reader can show and fill it in.", "info", {
        label: "Why?",
        run: () =>
          void modal({
            title: "Adobe XFA form",
            body: `<p>${esc(t("This form was made with Adobe's form designer (XFA). Its pages are only built when it's opened in Adobe Acrobat or the free Adobe Acrobat Reader; every other app, papgi included, gets the placeholder page it carries instead."))}</p><p>${esc(t("Open it in Adobe Acrobat Reader to fill it in. If you need it in papgi afterwards, print it from Reader to PDF first."))}</p>`,
            actions: [{ label: "OK", value: "ok", primary: true }],
          }),
      });
    } catch {
      /* (only extra information) */
    }
  }

  /** The "Signed" mark next to the file name. */
  private showSigBadge(): void {
    const b = this.$<HTMLButtonElement>("#sig-badge");
    const sigs = this.tab.sigs;
    b.hidden = !sigs?.length;
    if (!sigs?.length) return;
    const bad = sigs.some((x) => x.status === "invalid");
    const unchecked = sigs.some((x) => x.status === "unknown");
    const state = bad ? "bad" : this.dirty || unchecked ? "warn" : "ok";
    b.dataset.state = state;
    b.innerHTML = `${icon(bad ? "close" : "certificate")}<span>${bad ? "Signature not valid" : this.dirty ? "Signed · changed" : "Signed"}</span>`;
    b.title = this.dirty ? "You changed this digitally signed PDF: saving makes its signatures invalid" : unchecked ? "Not every signature could be checked here: details" : "Digital signatures: details";
  }

  private async signatureDetails(): Promise<void> {
    if (!this.tab.sigs?.length) return;
    const { showSignatures } = await import("./ui/sign-digital");
    await showSignatures(this.tab.sigs, this.dirty);
  }

  /** Document → Sign digitally: sign with a certificate, save the signed PDF and show it. */
  private async signDigitally(): Promise<void> {
    if (!this.info || !this.file) return;
    this.viewer.closeEditor(true);
    await this.viewer.closeParagraph(true);
    const tab = this.tab;
    try {
      const [{ signDialog }, { finishSignature, checkSignatures }] = await Promise.all([import("./ui/sign-digital"), import("./sign/signpdf")]);
      // the empty signature boxes
      const boxes: { page: number; widget: number; name: string }[] = [];
      for (let i = 0; i < this.info.pageCount; i++)
        for (const w of await this.engine.listWidgets(i)) if (w.kind === "signature" && !w.signed) boxes.push({ page: i, widget: w.index, name: w.name });
      const warn = tab.sigs?.length && this.dirty ? t("You changed this signed PDF: its earlier signatures won't be valid anymore.") : "";
      const c = await signDialog(boxes, this.settings.author, warn);
      if (!c) return;
      const now = new Date();
      const when = now.toLocaleString(lang === "de" ? "de-DE" : "en-GB", { dateStyle: "short", timeStyle: "short" });
      const off = -now.getTimezoneOffset();
      const zone = `${off >= 0 ? "+" : "-"}${String(Math.floor(Math.abs(off) / 60)).padStart(2, "0")}:${String(Math.abs(off) % 60).padStart(2, "0")}`;
      const lines = [t("Digitally signed by"), c.identity.name, `${t("Date")}: ${when} ${zone}`, ...(c.reason ? [`${t("Reason")}: ${c.reason}`] : []), ...(c.location ? [`${t("Place")}: ${c.location}`] : [])];
      const prepared = await this.busy(this.engine.prepareSign({ field: c.field, name: c.identity.name, reason: c.reason, location: c.location, time: now.getTime(), lines }, tab.original && !this.dirty ? tab.original.slice() : null));
      const signed = await this.busy(finishSignature(prepared, c.identity, now));
      const name = `${baseName(this.file.name).replace(/ \((signed|signiert)\)$/, "")} (${t("signed")}).pdf`;
      await saveAs(signed.slice(), name);
      // show the signed PDF (it's a new file: its history starts here)
      const info = await this.busy(this.engine.open(signed.slice(), name));
      if (!info || tab !== this.tab) return;
      this.file = { name, handle: null };
      tab.original = signed;
      tab.sigWarned = false;
      this.setDoc(info);
      tab.sigs = await checkSignatures(signed, await this.engine.signatures());
      this.showSigBadge();
      toast(`Signed and saved as ${name}`, "info");
    } catch (e) {
      toast(`Couldn't sign: ${friendlyError((e as Error).message)}`, "error");
    }
  }

  private setDoc(info: DocInfo | null): void {
    this.organize?.close();
    this.info = info;
    this.dirty = false;
    this.closeSearch();
    this.sidebar.setDocument(info);
    this.viewer.setDocument(info);
    this.$("#empty").hidden = !!info;
    document.body.classList.toggle("has-doc", !!info);
    this.updateUi({ canUndo: false, canRedo: false, dirty: false, undoName: "", redoName: "" });
  }

  // ---------- tabs: several documents open ----------

  private blankTab(): Tab {
    return { id: this.nextTab++, info: null, file: null, dirty: false, sampleOpen: false, view: null };
  }

  /** Before another tab is shown: finish edits in progress and remember where the reader was. */
  private async leaveTab(): Promise<void> {
    const t = this.tab;
    this.viewer.closeEditor(true);
    await this.viewer.closeParagraph(true);
    if (t.info) {
      t.view = this.viewer.viewState();
      // (an edit just finished counts too)
      try {
        t.dirty = (await this.engine.state()).dirty;
      } catch {
        /* closed */
      }
    }
    this.closeSearch();
    this.organize?.close();
    this.viewer.closeNotes();
  }

  /**
   * Before leaving the PDF shown: short work on it is waited for; text recognition (long)
   * keeps it in front, since its results go into this PDF. False: stay.
   */
  private async settle(): Promise<boolean> {
    if (this.ocrRunning) {
      toast("Text recognition is still running on this PDF. Wait until it's done, or stop it first.", "info");
      return false;
    }
    for (let i = 0; this.busyCount > 0 && i < 300; i++) await new Promise((r) => setTimeout(r, 50));
    return true;
  }

  /** Show another open document. */
  private async switchTab(t: Tab): Promise<void> {
    if (t === this.tab || !(await this.settle())) return;
    await this.leaveTab();
    this.tab = t;
    this.useTab(t.id);
    await this.showTab();
  }

  /** Show the active tab's document as it was left. */
  private async showTab(): Promise<void> {
    const t = this.tab;
    this.sidebar.setDocument(t.info);
    this.viewer.setDocument(t.info);
    if (t.view) this.viewer.restoreView(t.view);
    this.$("#empty").hidden = !!t.info;
    document.body.classList.toggle("has-doc", !!t.info);
    if (t.info) this.updateUi(await this.engine.state());
    else this.updateUi({ canUndo: false, canRedo: false, dirty: false, undoName: "", redoName: "" });
  }

  /** Close a tab (asks first if it has unsaved changes). */
  private async closeTab(t: Tab): Promise<void> {
    if (t === this.tab && !(await this.settle())) return;
    if (t === this.tab) this.viewer.closeEditor(true), await this.viewer.closeParagraph(true);
    if (t === this.tab && t.info) {
      try {
        t.dirty = (await this.engine.state()).dirty;
      } catch {
        /* closed */
      }
    }
    if (t.dirty && !(await confirmDialog("Close without saving?", `${t.file?.name ?? "This PDF"} has unsaved changes.`, "Close", true))) return;
    await this.dropTab(t, true);
  }

  /** Remove a tab and its document; `show`: show the tab next to it (or the empty editor). */
  private async dropTab(t: Tab, show: boolean): Promise<void> {
    const i = this.tabs.indexOf(t);
    if (i >= 0) this.tabs.splice(i, 1);
    void this.engine.dropTab(t.id);
    if (t !== this.tab) {
      // (calls go to the tab shown again)
      this.useTab(this.tab.id);
      return this.renderTabs();
    }
    this.tab = this.tabs[Math.min(Math.max(i, 0), this.tabs.length - 1)] ?? this.blankTab();
    this.useTab(this.tab.id);
    if (show) await this.showTab();
  }

  /** Some open document has unsaved changes. */
  private anyDirty(): boolean {
    return this.tabs.some((t) => t.dirty) || this.dirty;
  }

  /** The tab row (shown when more than one document is open). */
  private renderTabs(): void {
    const bar = this.$("#tabbar");
    const show = this.tabs.length > 1;
    bar.hidden = !show;
    document.body.classList.toggle("has-tabs", show);
    if (!show) return;
    const row = bar.querySelector<HTMLElement>(".tabs")!;
    row.innerHTML = this.tabs
      .map((t) => {
        const name = t.file?.name ?? "";
        return `<div class="tab${t === this.tab ? " on" : ""}${t.dirty ? " dirty" : ""}" role="tab" aria-selected="${t === this.tab}" data-tab="${t.id}" title="${esc(name)}"><span class="tab-dot" title="Unsaved changes"></span><span class="tab-name" translate="no">${esc(name.replace(/\.pdf$/i, ""))}</span><button class="tab-close" data-close="${t.id}" title="Close">${icon("close")}</button></div>`;
      })
      .join("");
    // the shown tab in view (only the row scrolls)
    const on = row.querySelector<HTMLElement>(".tab.on");
    if (on) {
      const l = on.offsetLeft - row.offsetLeft;
      if (l < row.scrollLeft) row.scrollLeft = l;
      else if (l + on.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = l + on.offsetWidth - row.clientWidth;
    }
  }

  private async save(): Promise<void> {
    if (!this.info || !this.file) return;
    this.viewer.closeEditor(true);
    await this.viewer.closeParagraph(true);
    try {
      if (this.file.handle) {
        const bytes = await this.fileBytes(true);
        await writeToHandle(this.file.handle, bytes);
        await this.engine.markSaved();
        toast(`Saved ${this.file.name}`);
        void this.remember(bytes);
      } else {
        const bytes = await this.fileBytes(true);
        await saveAs(bytes, this.file.name);
        await this.engine.markSaved();
        toast(`Downloaded ${this.file.name}`);
        void this.remember(bytes);
      }
      this.updateUi(await this.engine.state());
      const note = await this.engine.takeNote();
      if (note) toast(note, "info");
    } catch (e) {
      toast(`Couldn't save: ${friendlyError((e as Error).message)}`, "error");
    }
  }

  /** A copy to download; `flat`: everything added made part of the pages (for sending). */
  private async saveCopy(flat = false): Promise<void> {
    if (!this.info || !this.file) return;
    this.viewer.closeEditor(true);
    await this.viewer.closeParagraph(true);
    try {
      const bytes = flat ? await this.busy(this.engine.save(false, true)) : await this.fileBytes();
      const name = `${baseName(this.file.name)} (${t(flat ? "for sending" : "copy")}).pdf`;
      await saveAs(bytes, name);
      toast(`Downloaded ${name}`);
      const note = await this.engine.takeNote();
      if (note) toast(note, "info");
      this.updateUi(await this.engine.state());
    } catch (e) {
      toast(`Couldn't save: ${friendlyError((e as Error).message)}`, "error");
    }
  }

  // ---------- editing ----------

  private async edited(info: DocInfo | null, pages: number[]): Promise<void> {
    if (info) this.info = info;
    this.sidebar.refresh(pages);
    this.updateUi(await this.engine.state());
    if (this.tab.sigs?.length && this.dirty && !this.tab.sigWarned) {
      this.tab.sigWarned = true;
      toast("This PDF is digitally signed: saving your changes makes its signatures invalid.", "info");
    }
  }

  private async undo(): Promise<void> {
    if (!this.info) return;
    this.viewer.closeEditor(true);
    const r = await this.busy(this.engine.undoStep());
    if (r) await this.afterHistory(r.info, `Undid: ${r.name}`);
  }

  private async redo(): Promise<void> {
    if (!this.info) return;
    const r = await this.busy(this.engine.redoStep());
    if (r) await this.afterHistory(r.info, `Redid: ${r.name}`);
  }

  private async afterHistory(info: DocInfo, msg: string): Promise<void> {
    const structural = !this.info || info.pageCount !== this.info.pageCount || info.pages.some((p, i) => p.rotation !== this.info!.pages[i]?.rotation);
    this.info = info;
    this.viewer.refresh(info);
    if (structural) this.sidebar.setDocument(info);
    else this.sidebar.refresh("all");
    this.organize.docChanged(info);
    this.updateUi(await this.engine.state());
    if (msg.trim().endsWith(":")) return;
    toast(msg);
  }

  /** Run a page operation, then rebuild views. */
  private async pageOp(job: Promise<DocInfo>, select: number[] = [], goTo?: number): Promise<void> {
    try {
      const info = await this.busy(job);
      this.info = info;
      this.viewer.refresh(info);
      this.sidebar.setDocument(info, select.filter((i) => i < info.pageCount));
      this.organize.docChanged(info);
      if (goTo !== undefined && !this.organize.isOpen()) this.viewer.scrollToPage(Math.min(goTo, info.pageCount - 1));
      this.updateUi(await this.engine.state());
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  private async removePages(pages: number[]): Promise<void> {
    if (!this.info) return;
    if (pages.length >= this.info.pageCount) return toast("A PDF needs at least one page", "error");
    if (pages.length > 1 && !(await confirmDialog("Delete pages?", `Delete pages ${formatRange(pages)}? You can undo this.`, "Delete", true))) return;
    const next = afterDelete(this.info.pageCount, pages);
    await this.pageOp(this.engine.deletePages(pages), [], next);
  }

  private async extractPages(pages: number[]): Promise<void> {
    if (!this.file) return;
    try {
      const bytes = await this.busy(this.engine.extractPages(pages));
      const name = `${baseName(this.file.name)} (p${formatRange(pages).replace(/\s/g, "")}).pdf`;
      download(bytes, name);
      toast(`Downloaded ${pages.length} page${pages.length > 1 ? "s" : ""} as ${name}`);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  private async insertPdf(at: number): Promise<void> {
    const files = await pickPdfs(true);
    let pos = at;
    for (const f of files) {
      const n = this.info?.pageCount ?? 0;
      await this.pageOp(this.engine.insertPdf(f.bytes, pos), [], pos);
      pos += (this.info?.pageCount ?? n) - n;
    }
    if (files.length) toast(`Inserted ${files.map((f) => f.name).join(", ")}`);
  }

  // ---------- printing ----------

  /** Print the document as it is now (edits, annotations, signatures, filled forms). */
  async print(): Promise<void> {
    if (!this.info) return toast("Open a PDF first");
    this.viewer.closeEditor(true);
    await this.viewer.closeParagraph(true);
    try {
      if (canPrintPdfNatively()) {
        try {
          const bytes = await this.busy(this.engine.save(false));
          await this.busy(printPdfBytes(bytes));
          return;
        } catch {
          // the PDF viewer is blocked or failed: print page images instead
        }
      }
      await this.busy(printAsImages(this.engine, this.info));
    } catch (e) {
      toast(`Couldn't print: ${(e as Error).message}`, "error");
    }
  }

  // ---------- text recognition ----------

  private ocrRunning = false;

  /** Recognise the text on scanned pages (asks which pages and languages first). */
  async recognize(): Promise<void> {
    if (!this.info || this.ocrRunning) return;
    this.viewer.closeEditor(true);
    const scanned: number[] = [];
    for (let i = 0; i < this.info.pageCount; i++) if (!(await this.engine.pageHasText(i))) scanned.push(i);
    if (!scanned.length) return toast("Every page already has text that can be selected.");
    // (offline, and never downloaded: say so now, not after a progress bar)
    if ((await ocrMissingOffline(document.baseURI)) === "program") return toast(NEEDS_INTERNET.ocr, "error");
    const choice = await ocrDialog({ pageCount: this.info.pageCount, current: this.viewer.currentPage(), scanned, langs: this.settings.ocrLangs });
    if (!choice) return;
    const missing = await ocrMissingOffline(document.baseURI, choice.langs);
    if (missing) {
      const names = Array.isArray(missing) ? missing.map((c) => t(OCR_LANGS.find((l) => l.code === c)?.name ?? c)).join(", ") : "";
      return toast(names ? t("{langs}: not downloaded yet. Each language downloads once, the first time it's used. Connect and try again, or choose a language you've used before.", { langs: names }) : NEEDS_INTERNET.ocr, "error");
    }
    this.settings.ocrLangs = choice.langs;
    saveSettings(this.settings);
    this.ocrRunning = true;
    try {
      const res = await runOcr(this.engine, choice, document.baseURI);
      if (!res.pages.length) return void toast(res.stopped ? "Stopped. Nothing was added." : "No text was found on these pages.");
      const info = await this.engine.info();
      this.viewer.refresh(info, res.pages);
      await this.edited(info, res.pages);
      const pages = res.pages.length === 1 ? `page ${res.pages[0] + 1}` : `${res.pages.length} pages`;
      toast(`${res.stopped ? "Stopped. " : ""}Recognized ${res.words} words on ${pages}. Select, search or edit them now.`);
    } catch (e) {
      // (the recognition library rejects with a string, or nothing at all, when its files can't be loaded)
      const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "";
      if (offline()) toast(NEEDS_INTERNET.ocr, "error");
      else toast(`Text recognition failed: ${msg && !/fetch|network/i.test(msg) ? msg : "its files couldn't be loaded. Check the internet connection and try again."}`, "error");
    } finally {
      this.ocrRunning = false;
    }
  }

  private async flatten(): Promise<void> {
    if (!this.info) return;
    if (!(await confirmDialog("Flatten?", "Annotations and form fields become part of the page and can no longer be edited. You can undo this until you close the file.", "Flatten"))) return;
    await this.pageOp(this.engine.flatten());
  }

  // ---------- language ----------

  private async chooseLanguage(): Promise<void> {
    const cur = langSetting();
    const opts: [LangSetting, string][] = [["auto", "Automatic (from the browser)"], ["en", "English"], ["de", "Deutsch"]];
    const body = `<p class="muted">The page reloads in the chosen language. Unsaved changes stay until you close the file.</p><div class="lang-list" role="radiogroup">${opts
      .map(([v, label]) => `<button class="lang-opt ${v === cur ? "on" : ""}" data-v="${v}" role="radio" aria-checked="${v === cur}"><span ${v === "auto" ? "" : 'translate="no"'}>${label}</span></button>`)
      .join("")}</div>`;
    const v = (await modal({ title: "Language", body, actions: [{ label: "Cancel", value: "" }] })) as LangSetting | "";
    if (!v || v === cur) return;
    if (this.anyDirty() && !(await confirmDialog("Reload now?", "You have unsaved changes. Save first, or they will be lost.", "Reload anyway", true))) return;
    for (const t of this.tabs) t.dirty = false;
    setLangSetting(v);
    location.reload();
  }

  // ---------- document tools ----------

  private currentPage(): number {
    const n = Number(this.$<HTMLInputElement>("#page-input").value) - 1;
    return this.info ? Math.max(0, Math.min(this.info.pageCount - 1, Number.isFinite(n) ? n : 0)) : 0;
  }

  /** Run a change to page content, then repaint everything. */
  private async contentOp(job: Promise<unknown>, msg: string): Promise<void> {
    try {
      await this.busy(job);
      await this.afterHistory(await this.engine.info(), msg);
    } catch (e) {
      toast(friendlyError((e as Error).message), "error");
    }
  }

  private async crop(): Promise<void> {
    if (!this.info) return;
    const r = await cropDialog(this.engine, this.currentPage(), this.info.pageCount);
    if (!r) return;
    const job = this.engine.cropPages(r.pages, r.spec);
    // (pages change size: stay on the same page)
    await this.pageOp(job, [], this.currentPage());
    const res = await job.catch(() => null);
    if (!res) return;
    const n = res.changed;
    const pages = `${n} page${n === 1 ? "" : "s"}`;
    toast(!n ? "Nothing to change on these pages" : "reset" in r.spec ? `Crop removed from ${pages}` : `Cropped ${pages}. Undo with Ctrl+Z`);
  }

  private async watermark(): Promise<void> {
    if (!this.info) return;
    const o = await watermarkDialog(this.info.pageCount, this.info.pages[this.currentPage()]);
    if (!o) return;
    const n = o.pages.length;
    await this.contentOp(this.engine.addWatermark(o, new URL("fonts/", document.baseURI).href), `Watermark added to ${n === this.info.pageCount ? "every page" : `${n} page${n > 1 ? "s" : ""}`}`);
  }

  private async pageNumbers(): Promise<void> {
    if (!this.info || !this.file) return;
    const o = await headerFooterDialog(this.info.pageCount, this.info.pages[this.currentPage()], this.file.name);
    if (!o) return;
    try {
      const n = await this.busy(this.engine.addHeaderFooter(o, new URL("fonts/", document.baseURI).href));
      await this.afterHistory(await this.engine.info(), n ? `Added to ${n} page${n > 1 ? "s" : ""}` : "Nothing was added: no pages left to number");
    } catch (e) {
      toast(friendlyError((e as Error).message), "error");
    }
  }

  private async redactText(): Promise<void> {
    if (!this.info) return;
    const q = await redactTextDialog((t) => this.engine.redactCount(t));
    if (!q) return;
    try {
      const r = await this.busy(this.engine.redactText(q));
      if (!r.count) return void toast("Not found in this file.");
      await this.afterHistory(await this.engine.info(), `Redacted ${r.count} place${r.count > 1 ? "s" : ""} on ${r.pages.length} page${r.pages.length > 1 ? "s" : ""}`);
    } catch (e) {
      toast(friendlyError((e as Error).message), "error");
    }
  }

  private async password(): Promise<void> {
    if (!this.info) return;
    const p = await passwordDialog(await this.engine.protection());
    if (!p) return;
    try {
      await this.engine.setProtection(p);
      this.updateUi(await this.engine.state());
      toast(p === "none" ? "Password removed. Save to keep the change." : "Password set. Save to protect the file.", "info", { label: "Save", run: () => void this.save() });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  // ---------- search ----------

  private openSearch(): void {
    if (!this.info) return;
    const bar = this.$("#searchbar");
    bar.hidden = false;
    const si = this.$<HTMLInputElement>("#search-input");
    si.focus();
    si.select();
  }

  private closeSearch(): void {
    this.$("#searchbar").hidden = true;
    this.hits = [];
    this.hitIndex = -1;
    this.viewer.setSearchHits([], -1);
    this.$("#search-count").textContent = "";
  }

  private async runSearch(q: string): Promise<void> {
    if (!this.info) return;
    const hits = q.trim().length ? await this.engine.search(q) : [];
    this.hits = hits;
    const cur = this.viewer.currentPage();
    this.hitIndex = hits.length ? Math.max(0, hits.findIndex((h) => h.page >= cur)) : -1;
    this.viewer.setSearchHits(hits, this.hitIndex);
    this.updateSearchCount(q);
  }

  private stepSearch(dir: 1 | -1): void {
    if (!this.hits.length) return;
    this.hitIndex = (this.hitIndex + dir + this.hits.length) % this.hits.length;
    this.viewer.setSearchHits(this.hits, this.hitIndex);
    this.updateSearchCount(this.$<HTMLInputElement>("#search-input").value);
  }

  private updateSearchCount(q: string): void {
    this.$("#search-count").textContent = !q.trim() ? "" : this.hits.length ? `${this.hitIndex + 1} / ${this.hits.length}` : "No results";
  }

  // ---------- status ----------

  private currentChanged(i: number): void {
    const input = this.$<HTMLInputElement>("#page-input");
    if (document.activeElement !== input) input.value = String(i + 1);
    this.sidebar.setCurrent(i);
  }

  private updateUi(st?: { canUndo: boolean; canRedo: boolean; dirty: boolean; undoName: string; redoName: string }): void {
    const has = !!this.info;
    if (st) {
      this.dirty = st.dirty;
      this.$<HTMLButtonElement>("#btn-undo").disabled = !st.canUndo;
      this.$<HTMLButtonElement>("#btn-redo").disabled = !st.canRedo;
      this.$("#btn-undo").title = st.canUndo ? `Undo ${st.undoName} (Ctrl+Z)` : "Undo (Ctrl+Z)";
      this.$("#btn-redo").title = st.canRedo ? `Redo ${st.redoName} (Ctrl+Y)` : "Redo (Ctrl+Y)";
    }
    for (const id of ["#btn-search", "#btn-zoom-in", "#btn-zoom-out", "#zoom-label", "#page-input"]) {
      this.$<HTMLButtonElement>(id).disabled = !has;
    }
    document.querySelectorAll<HTMLButtonElement>(".menu [data-needs-doc]").forEach((b) => (b.disabled = !has));
    if (!has) {
      this.$<HTMLButtonElement>("#btn-undo").disabled = true;
      this.$<HTMLButtonElement>("#btn-redo").disabled = true;
    }
    this.$("#btn-sidebar").classList.toggle("on", this.settings.sidebar);
    document.querySelectorAll<HTMLButtonElement>(".toolstrip [data-tool]").forEach((b) => (b.disabled = !has));
    const name = this.file?.name ?? "";
    const shown = has ? name : "";
    if (this.$("#docname .name").textContent !== shown) {
      this.$("#docname .name").textContent = shown;
      this.fitStrip();
    }
    this.$("#docname").classList.toggle("dirty", has && this.dirty);
    this.$("#page-count").textContent = `/ ${this.info?.pageCount ?? 0}`;
    if (!has) this.$<HTMLInputElement>("#page-input").value = "0";
    document.title = has ? `${this.dirty ? "• " : ""}${name} — papgi` : "papgi";
    this.renderTabs();
    this.showSigBadge();
  }

  // ---------- find a function ----------

  private findFunction(): void {
    showCommands(this.commands(), !!this.info);
  }

  /** Everything papgi can do, for "Find a function". */
  private commands(): Command[] {
    // (editor things: the editor is shown first)
    const inEditor = (fn: () => void) => () => {
      if (location.hash !== "#edit") location.hash = "#edit";
      fn();
    };
    const menu = (a: string) => inEditor(() => this.menuAction(a));
    const TOOL_WORDS: Record<string, string> = {
      select: "mouse pointer move choose auswählen zeiger",
      area: "region copy cut move part rectangle bereich ausschneiden kopieren",
      edit: "change words typo correct fix text bearbeiten ändern korrigieren tippfehler",
      highlight: "mark underline strike out squiggly markieren unterstreichen durchstreichen textmarker",
      pen: "draw freehand ink scribble zeichnen stift freihand",
      text: "type write add text textfeld schreiben tippen",
      shape: "rectangle square circle ellipse arrow line triangle cloud rechteck kreis pfeil linie wolke form",
      note: "comment sticky reply annotation notiz kommentar antwort",
      form: "form fields checkbox radio dropdown date fill fillable formular felder ausfüllen kontrollkästchen",
      eraser: "delete remove rub white out radieren löschen entfernen",
      sign: "signature handwritten unterschrift unterschreiben",
    };
    const list: Command[] = TOOLS.map((tl) => ({ id: `tool-${tl.id}`, label: tl.label, icon: tl.icon, where: "Tools", words: TOOL_WORDS[tl.id], key: tl.key, needsDoc: true, run: inEditor(() => this.setTool(tl.id)) }));
    // (settings and information open where you are; the rest in the editor)
    const here = new Set(["keys", "lang", "author", "about"]);
    const m = (id: string, label: string, ic: string, where: string, words: string, needsDoc = true, key?: string) =>
      list.push({ id, label, icon: ic, where, words, needsDoc, key, run: here.has(id) ? () => this.menuAction(id) : menu(id) });
    m("ocr", "Recognize text (OCR)…", "scan", "Document menu", "ocr scan scanned searchable select text recognise texterkennung erkennen gescannt durchsuchbar");
    m("signature", "Add a signature…", "sign", "Document menu", "signature handwritten draw photo unterschrift unterschreiben", false);
    m("signdigital", "Sign digitally…", "certificate", "Document menu", "digital signature certificate e-signature electronic qualified p12 pfx zertifikat elektronisch signieren signatur digitale unterschrift");
    m("organize", "Organize pages", "pages", "Document menu", "reorder rotate turn delete remove move pages grid sortieren drehen löschen seiten verschieben");
    m("insert", "Insert PDF at end…", "insert", "Document menu", "append add combine another pdf anhängen einfügen");
    m("crop", "Crop pages…", "crop", "Document menu", "trim margins cut edges zuschneiden ränder beschneiden");
    m("picture", "Add a picture…", "image", "Document menu", "image photo logo stamp insert bild foto einfügen");
    m("watermark", "Watermark…", "watermark", "Document menu", "confidential draft stamp wasserzeichen vertraulich entwurf");
    m("numbers", "Page numbers, header & footer…", "pageNum", "Document menu", "page numbers numbering header footer date seitenzahlen nummerierung kopfzeile fußzeile");
    m("redact", "Redact a text everywhere…", "redact", "Document menu", "black out hide censor remove private schwärzen zensieren verbergen");
    m("password", "Password protection…", "lock", "Document menu", "encrypt lock protect secure unlock remove password passwort verschlüsseln schützen");
    m("flatten", "Flatten forms & annotations", "flatten", "Document menu", "flatten burn in fixed reduzieren");
    m("open", "Open…", "open", "File menu", "open file load another new tab öffnen datei laden", false, "Ctrl O");
    m("save", "Save", "save", "File menu", "save store speichern", true, "Ctrl S");
    m("saveas", "Download a copy", "extract", "File menu", "download copy save as export herunterladen kopie speichern unter", true, "Ctrl ⇧ S");
    m("saveflat", "Download a copy for sending", "flatten", "File menu", "email mail send share sharp blurry flatten iphone senden teilen verschicken");
    m("print", "Print…", "print", "File menu", "print printer paper drucken drucker", true, "Ctrl P");
    m("keys", "Keyboard shortcuts", "keyboard", "File menu", "keys shortcuts hotkeys tastenkürzel tastatur", false);
    m("lang", "Language", "globe", "File menu", "language german english deutsch englisch sprache", false);
    m("author", "Your name for comments…", "user", "File menu", "name author comments notes replies autor kommentare", false);
    m("about", "About papgi", "file", "File menu", "about version help license info hilfe lizenz", false);
    // the start screen's tools
    const TOOL_HUB_WORDS: Record<string, string> = {
      merge: "combine join several multiple files zusammenführen kombinieren verbinden",
      split: "separate extract pages cut into teilen aufteilen trennen extrahieren",
      compress: "smaller reduce size shrink email upload komprimieren verkleinern kleiner größe",
      "images-to-pdf": "jpg jpeg png photos pictures scan convert bilder fotos umwandeln",
      "pdf-to-images": "png jpg export pictures convert bilder exportieren umwandeln",
      "pdf-to-word": "docx word doc convert editable umwandeln konvertieren bearbeitbar",
    };
    for (const tl of TOOL_LIST) {
      if (tl.id === "open") continue;
      list.push({ id: `hub-${tl.id}`, label: tl.name, icon: tl.icon, where: "All tools", words: `${tl.desc} ${TOOL_HUB_WORDS[tl.id] ?? ""}`, run: () => void this.gotoTool(tl.id) });
    }
    // the view and the rest of the toolbar
    const v = (id: string, label: string, ic: string, words: string, run: () => void, key?: string, needsDoc = true) => list.push({ id, label, icon: ic, where: "View", words, key, needsDoc, run: inEditor(run) });
    v("undo", "Undo", "undo", "back revert rückgängig zurück", () => void this.undo(), "Ctrl Z");
    v("redo", "Redo", "redo", "again wiederholen", () => void this.redo(), "Ctrl Y");
    v("find-text", "Search in document", "search", "find text word search suchen finden", () => this.openSearch(), "Ctrl F");
    v("zoom-in", "Zoom in", "zoomIn", "bigger larger magnify vergrößern", () => this.viewer.setZoom(nextZoom(this.viewer.zoom, 1)), "Ctrl +");
    v("zoom-out", "Zoom out", "zoomOut", "smaller verkleinern", () => this.viewer.setZoom(nextZoom(this.viewer.zoom, -1)), "Ctrl −");
    v("fit", "Fit width", "zoomIn", "fit page width breite anpassen", () => this.viewer.setFitWidth(), "Ctrl 0");
    for (const sp of SPREADS) v(`spread-${sp}`, SPREAD_NAMES[sp], sp === "single" ? "onePage" : sp === "two" ? "twoPages" : "coverPage", "page layout spread book side by side doppelseite nebeneinander seitenansicht", () => this.setSpread(sp));
    v("sidebar", "Pages and contents panel", "sidebar", "thumbnails bookmarks contents outline sidebar miniaturen lesezeichen inhalt", () => this.$("#btn-sidebar").click());
    v("theme", "Theme", this.themeIcon(), "dark light mode night dunkel hell nachtmodus design", () => this.cycleTheme(), undefined, false);
    if (this.tabs.length) v("close-tab", "Close this PDF", "close", "close tab schließen", () => void this.closeTab(this.tab));
    list.push({ id: "home", label: "All tools", icon: "home", where: "Start screen", words: "home start screen recent files startseite zuletzt", run: () => void (location.hash = "") });
    return list;
  }

  private setSpread(sp: Spread): void {
    this.settings.spread = sp;
    saveSettings(this.settings);
    this.viewer.setSpread(sp);
    this.showSpread();
  }

  /** The name written with new notes and replies. */
  private async chooseAuthor(): Promise<void> {
    const r = await form(
      "Your name for comments",
      `<label class="dt-row"><span>Name</span><input class="field" data-k="author" maxlength="60" autocomplete="name" value="${esc(this.settings.author)}"></label><p class="muted dt-note">Shown with the notes and replies you write, also in other apps.</p>`,
      "Save",
      (root) => requestAnimationFrame(() => root.querySelector<HTMLInputElement>("input")!.select()),
      (root) => root.querySelector<HTMLInputElement>("input")!.value.trim(),
    );
    if (!r) return;
    this.settings.author = r.value;
    saveSettings(this.settings);
  }

  /** The page layout button shows the layout in use. */
  private showSpread(): void {
    const b = this.$<HTMLButtonElement>("#btn-spread");
    const m = this.settings.spread;
    b.innerHTML = icon(m === "single" ? "onePage" : m === "two" ? "twoPages" : "coverPage");
    b.title = `${SPREAD_NAMES[m]} (click to change)`;
  }

  /** A new version of the app is ready to use. */
  updateReady(apply: () => void): void {
    // (switch right away only when nothing would be lost: no document, no files in a tool,
    // nothing running and no dialog open)
    if (!this.tabs.length && !this.hub?.hasWork() && !this.busyCount && !document.querySelector(".modal-back")) return apply();
    let bar = document.querySelector<HTMLDivElement>(".update-bar");
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "update-bar";
      bar.setAttribute("role", "status");
      document.body.append(bar);
    }
    bar.innerHTML = `<span>A new version of papgi is ready.</span><button class="btn small primary" data-act="reload">Reload</button><button class="icon-btn sm" data-act="later" title="Later">${icon("close")}</button>`;
    bar.onclick = async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
      if (!b) return;
      if (b.dataset.act === "later") return bar!.remove();
      if (this.anyDirty() && !(await confirmDialog("Reload now?", "You have unsaved changes. Save first, or they will be lost.", "Reload anyway", true))) return;
      for (const t of this.tabs) t.dirty = false;
      apply();
    };
  }

  private async busy<T>(p: Promise<T>): Promise<T> {
    this.busyCount++;
    const timer = setTimeout(() => this.$("#progress").classList.add("on"), 250);
    try {
      return await p;
    } finally {
      clearTimeout(timer);
      if (--this.busyCount === 0) this.$("#progress").classList.remove("on");
    }
  }
}

export { ZOOM_STEPS };

/** An open document. */
interface Tab {
  /** Which engine in the worker holds it. */
  id: number;
  info: DocInfo | null;
  file: { name: string; handle: FileSystemFileHandle | null } | null;
  dirty: boolean;
  sampleOpen: boolean;
  /** Where the reader was when another tab was shown. */
  view: ViewState | null;
  /** Digitally signed: the file as it was opened (saved as it is while unchanged) and its signatures, checked. */
  original?: Uint8Array;
  sigs?: SigReport[];
  /** Told that changes make the signatures invalid. */
  sigWarned?: boolean;
}

/** Inputs that aren't typed into. */
const NOT_TYPING = new Set(["range", "checkbox", "radio", "color", "button", "submit", "reset", "file", "image"]);

/** How many documents can be open at once (each takes memory). */
const MAX_TABS = 10;

const SPREAD_NAMES: Record<Spread, string> = {
  single: "One page at a time",
  two: "Two pages side by side",
  cover: "Two pages side by side, cover alone",
};

/** A ‹ or › button at the edge of a row that scrolls sideways. */
function scrollArrow(dir: -1 | 1): string {
  return `<button class="scroll-arrow ${dir < 0 ? "left" : "right"}" data-dir="${dir}" tabindex="-1" hidden aria-label="${dir < 0 ? "Scroll left" : "Scroll right"}" title="${dir < 0 ? "More to the left" : "More to the right"}">${icon(dir < 0 ? "chevLeft" : "chevRight")}</button>`;
}

/** Show the arrows of a sideways-scrolling row when there's more that way; they scroll it. */
function setupScroller(wrap: HTMLElement): void {
  const row = wrap.querySelector<HTMLElement>(".tools, .options")!;
  const [left, right] = [...wrap.querySelectorAll<HTMLButtonElement>(":scope > .scroll-arrow")];
  const update = () => {
    const max = row.scrollWidth - row.clientWidth;
    left.hidden = max <= 1 || row.scrollLeft <= 1;
    right.hidden = max <= 1 || row.scrollLeft >= max - 1;
  };
  for (const b of [left, right])
    b.addEventListener("click", () => row.scrollBy({ left: Number(b.dataset.dir) * Math.max(80, row.clientWidth * 0.7), behavior: "smooth" }));
  row.addEventListener("scroll", update, { passive: true });
  new ResizeObserver(update).observe(row);
  // (new options, or the strip switching between one and two rows)
  new MutationObserver(() => requestAnimationFrame(update)).observe(row, { childList: true, subtree: true });
  new MutationObserver(() => requestAnimationFrame(update)).observe(wrap.closest(".toolstrip")!, { attributes: true, attributeFilter: ["data-rows", "data-labels"] });
  update();
}
