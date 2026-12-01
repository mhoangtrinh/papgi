# papgi

PDF tools that run in your browser: edit text, annotate, fill and sign, merge, split, compress, and convert between PDFs and pictures. Files never leave your device, and it works offline once loaded. Two parts download the first time they're used and then work offline too: the fonts for editing text (8 MB in all, a few per document) and text recognition (the program and each language, 1–3 MB each). Offline before that, papgi says so up front.

**Live:** https://mhoangtrinh.github.io/papgi/

## Install

- **Windows (Edge or Chrome):** open the link, then click the install icon in the address bar (or menu → *Apps* → *Install papgi*). Once installed, you can right-click a PDF → *Open with* → *papgi*.
- **iPhone:** open the link in Safari → Share → *Add to Home Screen*.

In Edge/Chrome, **Save (Ctrl+S) writes back to the file you opened**. In other browsers, Save downloads a copy.

The start screen lists all tools and your recent files. In the editor, the top-left bar has the papgi button (switch tools), **File** (open, save, print) and **Document** (recognize text, signatures, insert, flatten, send this PDF to Merge/Split/Compress/PDF to images). Tools have their own addresses (e.g. `…/papgi/#merge`) to bookmark, and an installed papgi offers them on right-click of its icon (Windows).

Saving: results of the tools, copies and extracted pages are normal browser downloads (they show in the browser's downloads and land in the Downloads folder). Save (Ctrl+S) updates the PDF itself when it was opened from this computer in Chrome or Edge; otherwise it downloads it too.

Updates: when a new version is ready, papgi switches to it right away if no document is open; otherwise it shows a small "Reload" bar so unsaved work isn't lost.

## Language

English or German (Deutsch). It follows the browser's language; File → *Language* switches it. In German, new form fields, the watermark and page numbers are written in German too ("Seite 1 von 9").

## Tools

| Tool | |
|---|---|
| Open PDF | Drop or browse for a PDF; it opens in the editor (below): edit text, highlight and draw, text boxes, fill forms, sign, recognize scans (OCR), pages, print |
| Merge PDFs | All pages of the added files as thumbnails (each file its own colour): drag pages into any order (long-press on a phone), turn or remove single pages, *Reset order* to start again. The size slider makes the thumbnails bigger; *View* (or double-click a page) shows every page full size in the current order (↑/↓ to move, Esc to close). The same viewer is in Split, Images to PDF and PDF to images. Form fields, annotations and signatures come along. Password-protected files ask for the password |
| Split PDF | Single pages, every N pages, or custom ranges (“1-3, 4, 5-”). A preview shows each file it will make: click ✂ between two pages to cut there, *Join* to put a file back together with the one before, turn or leave out pages. Several files come as one ZIP |
| Compress PDF | Light (clean-up only), Recommended (pictures to 150 dpi) or Strong (96 dpi): pictures sharper than the page needs are scaled down and saved as JPEG; text and drawings stay sharp. Never returns a bigger file. The resulting size of each level shows before you press Compress (worked out in the background; pressing Compress then reuses it) |
| Images to PDF | JPG, PNG, GIF, BMP, TIFF (and HEIC/WebP where the browser can read them) on A4, Letter or picture-sized pages; phone photos keep the right way up. A preview shows one page per picture: drag to reorder, turn or remove |
| PDF to images | PNG or JPG at 72/150/300 dpi. A preview shows every page: remove the ones you don't need, turn or reorder the rest; ZIP, or Share (e.g. to Photos) on a phone |
| PDF to Word | A .docx you can edit in Word. **Editable text** rebuilds paragraphs (fonts mapped to Word fonts, sizes, bold/italic, underline, strike-through, highlight, colours, super-/subscript, alignment, indents, spacing, line breaks), headings (Word's navigation pane), page headers and footers as Word headers/footers, two-column layouts as Word columns, lists and references with hanging indents. Tables with lines become Word tables (merged cells, borders, cell colours); text, tables and pictures side by side become a borderless table. Pictures stay pictures: in the line (icons), beside the text with the text flowing around them, or behind text that sits on them. Formulas, drawings, turned text and text without real letters become pictures of their area; other lines and boxes sit behind the text as one see-through picture per page. Lines keep their PDF length (letters a little tighter where Word's font is wider, Word hyphenates when the PDF does). Pages that are only a scan go in as pictures (use Recognize text in the editor first). **As pictures**: every page as one picture, looks exactly like the PDF |

From the editor, the tools menu sends the open PDF straight to Merge, Split, Compress, PDF to images or PDF to Word. Results can be downloaded, shared, or opened in the editor.

**Recent files** are kept in this browser only. In Edge/Chrome on a computer papgi remembers the file itself and reopens it from disk; elsewhere it keeps a copy (files up to 40 MB). Samples aren't listed. Remove single files with × or all with *Clear*.

## The editor

| | |
|---|---|
| **Edit text** | Click any paragraph and change the words right on the page. The old text is really removed; the new text is set in the closest bundled font (Latin Modern for LaTeX papers, Carlito/Caladea for Calibri/Cambria, Liberation for Arial/Helvetica/Times/Courier — same letter widths as the originals), re-wrapped and justified like before. Highlights follow their words. **Bold / italic**: select words and press Ctrl+B / Ctrl+I or the **B** / *I* buttons above the paragraph (with nothing selected, for what you type next); they use the same font family's bold or italic. |
| View | Fast, sharp rendering (MuPDF in WebAssembly), thumbnails, zoom, search (upper/lower case and accents don't matter: "muller" finds "Müller"). The page-layout button next to the zoom switches between one page at a time, two pages side by side, and two side by side with the cover alone (on wide screens) |
| **Find a function** | Ctrl+K, the *Find a function…* field in the top bar (a blue button when the bar is crowded or on phones), or *Find a function* on the start screen: type what you want to do ("ocr", "smaller", "unterschrift", "two pages"…) and press Enter. Finds every tool, menu item and view setting, in English or German words |
| **Tabs** | Open several PDFs at once (File → Open, the + of the tab row, or drop several files): each gets a tab with its own undo, and shows again where you left it. A dot marks unsaved changes; closing such a tab asks first. Copy in one PDF, paste in another. Opening a file that's already open goes to its tab |
| Text | Select and copy text; highlight, underline, strike out; or *Freehand*: a highlighter pen to draw with (see-through, darkens like a real marker, own width) |
| Draw | Pen, text boxes, and shapes: rectangle, ellipse, triangle, diamond, line, arrow, double arrow. **Outline**: colour, width, solid / dashed / dotted, or none; a cloud is a shape of its own (round puffs); **Fill**: any colour or none, and opacity. Shift keeps squares and circles round and lines at 45° steps. Select a shape to restyle it from the toolbar |
| Sign | Keep up to 5 signatures, drawn or from a photo/scan (paper removed automatically, crop, recolour, or drop/paste the image); saved on this device, pick one and click to place |
| Forms | Fill text fields, tick boxes, radios and drop-downs; flatten. Adobe XFA forms (often official forms): a *dynamic* one only works in Adobe Acrobat/Reader, which papgi says when it opens; a *hybrid* one is filled through its normal fields, and its XFA part is dropped so Adobe shows the filled values too |
| Print | Ctrl+P or File → Print: prints the document as it is now (edits, annotations, signatures, filled forms). Chrome/Edge use their PDF print dialog (sharp vector output); iPhone, Safari and Firefox print the rendered pages (about 200 dpi). |
| Pages | **Pages** button: all pages as a grid to drag into order, turn, remove, insert other PDFs, add blank pages (double-click a page to go to it). Also in the sidebar: reorder, rotate, delete, insert, save pages as a new PDF |
| Edit | Move, resize (corner handles; hold Shift to keep the proportions), recolour, copy, duplicate, delete annotations; full undo/redo for everything |
| **Copy & paste** | Ctrl+C / Ctrl+X / Ctrl+V for anything you added (text boxes, drawings, signatures, pictures), also into another PDF; Ctrl+D duplicates. Pastes go where the mouse is (or a long press / right-click → Paste; the Paste button on phones). Screenshots and pictures from other apps paste as pictures, text as a text box |
| **Select area** | Drag a box around any part of a page, then **Copy**, **Cut**, **Erase**, or drag it somewhere else (also onto another page). Everything in the box goes: the page's content, form fields (moved fields stay the same fields; copied ones become new fields with their own name) and added items. The copy is the real content (text stays text, drawings stay sharp), not a picture; letters belong where their middle is. A cut is filled with the colour around it. Moved and pasted parts can be moved again; they become ordinary page content when the file is saved |
| **Eraser** | *Added items*: rubs out drawings where you pass (the rest of the stroke stays) and removes highlights, shapes, text boxes it touches. *Everything*: also really removes the PDF's own text, pictures and lines under the brush (not just covered up), and form fields it touches. Size slider |
| **Form fields** | Form tool (F): click or drag on the page to add a text field, several-line text, check box, radio buttons (one choice per group; *New group* starts another), drop-down, date (a date picker; written as dd.mm.yyyy or your format) or signature box. Click a field to move it, resize it by a corner, or open its settings (name, choices, text size, required); Ctrl+D copies, Delete removes. They're real PDF form fields that Acrobat and other apps fill in too. A signature box says *Sign here*: click it (or use the Sign tool inside it) to put your signature in, sized to fit |
| **Sending** | File → *Download a copy for sending*: text boxes, signatures, drawings, notes and filled-in fields become part of the pages. Some apps (Apple's Mail and Preview in particular) draw annotations as blurry pictures; page content is sharp everywhere, and others can't move or change it. The open document stays editable |
| **Crop** | Document → *Crop pages…*: drag the box's edges (or type the margins in mm) on this page, all pages or a range; *Trim white margins* cuts each page to what's printed on it; *Remove crop* shows the whole page again. Nothing is deleted: the hidden parts come back with Remove crop |
| **Notes** | Note tool (N): click to add a sticky note, click a note to read or change it (also from the Select tool). **Replies**: write under a note in its card (Enter sends, Shift+Enter a new line); each shows who wrote it and when. Saved as real PDF replies, so Acrobat and other apps show the thread too. Your name: asked the first time, or File → *Your name for comments…* |
| **Pictures** | Document → *Add a picture…* (or paste one): placed on the current page, then move and resize it |
| **Watermark** | Document → *Watermark…*: text, size, opacity, colour, bold, diagonal or across, on all pages or a range, with a preview. Written into the pages (Vietnamese and other Latin letters work) |
| **Page numbers** | Document → *Page numbers, header & footer…*: "1", "Page 1 of 9", "1 / 9"… in any corner, a header and footer text ({page}, {pages}, {date}, {file}), start number, skip a title page, page range, with a preview |
| **Redact** | Select area → *Redact*, or Document → *Redact a text everywhere…* (in any upper/lower case; shows how many places first): black boxes, and the text, pictures and drawings under them are really removed from the file |
| **Digital signatures** | Document → *Sign digitally…*: a real cryptographic signature (PAdES-style, adbe.pkcs7.detached, SHA-256) that Acrobat, Preview and others check. Sign with a certificate you make in papgi (kept on this device, valid 5 years; others see who signed and that nothing changed since, but nobody vouches for the name) or one from a .p12/.pfx file (e.g. from a trust service; RSA or EC keys). The key stays on the device and can't be read back out. Sign into a signature box (add one with the Form tool) or invisibly; the signed PDF is saved as a new file. Signing an unchanged signed PDF again keeps the earlier signatures valid. Opening a signed PDF checks its signatures: the **Signed** mark next to the name shows who signed and whether the PDF was changed since (the certificate chain isn't checked against trusted issuers). A signed PDF saved unchanged is written byte for byte as it was |
| **Password** | Document → *Password protection…*: AES-256 password on the saved file, or remove one. Takes effect when you save |
| **Contents** | Sidebar → *Contents*: the PDF's bookmarks, or, when it has none, its headings (found from their size, bold and numbering; running headers and table headers are skipped). Click to jump; the section you're reading is marked |
| **Scans (OCR)** | Recognize text on scanned pages (Document → Recognize text, or the button shown when a scan opens). The words become hidden, selectable text: select, copy, search, highlight. Edit text then works on scans too: the old words are painted over in the paper colour and the new text is written in the ink colour (Sans or Serif). Runs on the device; languages: English, German, Vietnamese, French, Spanish, Italian, Portuguese, Dutch, Polish, Czech, Hungarian, Turkish, Russian, Ukrainian (up to 3 at once). Each language downloads once (1–3 MB) and then works offline. |

Text editing limits: formulas and sub/superscripts inside an edited paragraph are flattened onto one line; rotated text can't be edited yet. On scans, edit only after recognizing the text; Chinese, Japanese, Korean, Arabic and other scripts aren't supported for recognition.

## Controls

| Key | Action |
|---|---|
| V / A / E / H / P / T / R / N / F / X / S | Select, Select area, Edit text, Highlight, Pen, Text box, Shapes, Note, Form, Eraser, Sign |
| Ctrl+P | Print |
| Shift while drawing a shape | Square / circle, lines at 45° steps |
| Edit text: Ctrl+Enter / Esc | Finish / cancel editing a paragraph (clicking outside also finishes) |
| Edit text: Ctrl+B / Ctrl+I | Bold / italic for the selected words |
| Ctrl+O, Ctrl+S, Ctrl+Shift+S | Open, Save, Download a copy |
| Ctrl+Z, Ctrl+Y | Undo, redo |
| Ctrl+F | Search (Enter / Shift+Enter to step) |
| Ctrl+C / Ctrl+X / Ctrl+V | Copy, cut, paste (selected text, an item, an area; pictures and text from other apps) |
| Ctrl+D | Duplicate the selected item |
| Ctrl + wheel, Ctrl +/−, Ctrl+0 | Zoom, fit width |
| Delete | Delete the selected annotation, erase the selected area (or delete selected pages in the sidebar) |
| Double-click a text box | Edit it (Ctrl+Enter to finish, Esc to cancel) |
| Drag an annotation | Move it, also onto another page |

In the sidebar: click a page to jump, Ctrl/Shift-click to select several, drag to reorder. Drag its right edge to resize it: pages grow up to their size, and once a second page fits beside them they sit side by side, left to right (arrow keys then move by page and by row). Pages never get smaller when you widen the panel, and a few pages grow as big as they can while all still fit. The ⊖/⊕ buttons, Ctrl + scroll or a trackpad pinch over the panel change the page size (smaller = more columns). Width and size are remembered; double-click the edge to reset the width.

## Development

```bash
npm install
npm run dev        # dev server
npm test           # unit tests (engine runs MuPDF in Node against the samples)
npm run build      # production build into dist/
npm run e2e        # browser check with Playwright (run after build); screenshots in e2e/shots/
npm run e2e:de     # the interface in German: every screen and dialog, no text left untranslated
COLLECT=1 npm run e2e   # list every interface text shown (e2e/shots/strings.json); copy it to
                        # tests/fixtures/ui-strings.json so the unit tests check each has German
npm run icons      # regenerate PNG icons from public/favicon.svg
npm run samples    # regenerate the sample PDFs (needs pdflatex + python3 with reportlab, Pillow)
```

## Structure

```
src/
  engine/engine.ts   all PDF work on top of MuPDF (no DOM, unit-tested in Node)
  engine/worker.ts   runs the engine in a Web Worker
  engine/client.ts   promise-based proxy to the worker
  core/geometry.ts   coordinates, stroke simplification, zoom steps (pure, tested)
  core/pages.ts      page selection, reorder and range logic (pure, tested)
  core/signature.ts  turns a signature photo into transparent, cropped ink (pure, tested)
  core/textlayout.ts line breaking / justification for edited paragraphs (pure, tested)
  core/fontmatch.ts  picks the closest bundled font for a PDF font (pure, tested)
  engine/textedit.ts finds paragraphs, removes old text, writes the new text into the page
  engine/ocr.ts      writes recognised words as a hidden text layer on a scanned page
  core/ocrwords.ts   recognition output -> words in page space (columns, sizes, skew; pure, tested)
  core/ocrlangs.ts   the recognition languages on offer
  ui/ocr.ts          recognition dialog, progress, and the tesseract.js runner
  ui/print.ts        printing (browser PDF viewer, or rendered pages)
  engine/toword.ts   PDF -> Word: text, layout and pictures (unit-tested in Node)
  core/docx.ts       small .docx writer (sections, columns, paragraphs, tabs, pictures)
  engine/tools.ts    merge, split, images <-> PDF, compress (work on copies; unit-tested in Node)
  engine/clip.ts     copy/cut/paste of items and page areas, erasing, baking pasted areas on save
  engine/comments.ts note replies (comment threads)
  engine/sigfield.ts digital signatures in the PDF: the signature field and dictionary, listing signatures
  sign/pdfsig.ts     the bytes around a signature (byte ranges, its room in the file)
  sign/cms.ts        making and checking signatures (CMS via PKI.js and WebCrypto), own certificates, .p12 files
  sign/signpdf.ts    signing a prepared file; checking a file's signatures
  sign/identities.ts certificates kept on this device (IndexedDB)
  ui/sign-digital.ts "Sign digitally" dialog and the signature details
  engine/forms.ts    making form fields (text, check box, radio, drop-down, date, signature box) and their appearances
  i18n.ts            interface language: swaps shown English texts for German as they appear
  i18n-de.ts         the German texts (dictionary + patterns for texts with numbers and names)
  ui/crop.ts         crop dialog (drag the box, margins in mm, trim white margins)
  engine/stamp.ts    watermarks, page numbers, headers and footers written into the pages
  ui/doc-tools.ts    watermark, page-number, password, redact and note dialogs
  core/erase.ts      eraser geometry: brush coverage, rubbing strokes (pure, tested)
  core/toc.ts        table of contents from headings (pure, tested)
  core/shapes.ts     shape kinds, styles and geometry (pure, tested)
  ui/shape-options.ts the shape toolbar: kinds, outline and fill panels
  ui/clipboard.ts    the system clipboard (text, pictures)
  hub/registry.ts    the list of tools
  hub/flows.ts       each stand-alone tool's options and what it runs
  hub/hub.ts         start screen (tools, recent files) and the tool pages
  hub/viewer.ts      full-size page viewer for the tool previews
  hub/images.ts      recognising dropped files; HEIC/WebP -> JPEG via the browser
  core/zip.ts        small ZIP writer (pure, tested)
  core/exif.ts       camera orientation of JPEG photos (pure, tested)
  recent.ts          recent files in IndexedDB
  ui/viewer.ts       pages, rendering, tools, form fields, search highlights
  ui/sidebar.ts      thumbnails, page actions, table of contents
  ui/dialogs.ts      toasts and modals
  ui/signature-dialog.ts  draw or picture signature
  ui/text-editor.ts  the in-page paragraph editor
  ui/icons.ts        icons
  app.ts             toolbar, files, shortcuts, wiring
  files.ts           open/save (File System Access API with download fallback)
  storage.ts         settings in localStorage
public/samples/      sample PDFs (paper, form, scan, pages); generators in samples/src/
public/fonts/        fonts for text editing, loaded only when needed (licences in LICENSES.txt)
public/ocr/          tesseract.js engine + language data, copied from node_modules on build (scripts/copy-ocr.mjs)
tests/               Vitest unit tests
e2e/check.mjs        Playwright browser check
```

## License

AGPL-3.0-or-later, because it is built on [MuPDF](https://mupdf.com) (AGPL).
