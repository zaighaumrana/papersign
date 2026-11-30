# PaperSign

PaperSign is a local-first PDF visual-signing tool. Its core workflow runs in the user's browser without uploading the document to a PaperSign server.

## Stable baseline: v0.2 Document Workspace

The v0.2 baseline has been locally validated for typecheck, lint, unit tests, production build, and manual multi-page signing acceptance.

- Select and validate a PDF locally.
- Preview pages using PDF.js.
- Jump to pages and zoom the preview.
- Draw a handwritten signature and add it to any page.
- Drag and resize signature placements.
- Add multiple placements across pages and remove individual placements.
- Export a separate PDF with placements embedded in their selected pages.

The original PDF remains unchanged. The signed copy is generated locally and downloaded separately.

## Planned milestone: v0.3 Usability and Performance

The complete approved scope is tracked in [docs/V0.3_SPECIFICATION.md](docs/V0.3_SPECIFICATION.md), and implementation/validation status is tracked in [docs/V0.3_PROGRESS.md](docs/V0.3_PROGRESS.md). It includes:

- Lazy page loading and rendering, bounded render concurrency, cancellation, and cleanup for large PDFs.
- More precise placement with selection, alignment guides, keyboard movement, and accessible resizing.
- Improved page navigation, placement review, and safe clear-all workflow.
- Signature color and thickness controls, plus local PNG/JPEG signature import and transparent-margin trimming.
- More robust export for rotation, mixed page dimensions, progress, safe filenames, and controlled failure handling.
- Responsive UI, accessibility, and clearer first-use guidance.
- Expanded unit, PDF-service, Playwright browser, privacy, performance, and manual acceptance tests.

All v0.3 items remain release requirements. A checklist or commit is not proof of completion; each feature must be implemented and validated.

## Signature terminology

A drawn or imported signature image embedded into a PDF is a visual signature mark. It is not a certificate-backed cryptographic PDF digital signature and does not independently establish signer identity or document integrity.

## Technology

- React 19 + TypeScript + Vite
- PDF rendering: PDF.js (`pdfjs-dist`)
- PDF modification and export: `pdf-lib`
- Handwritten signature capture: `signature_pad`
- Unit tests: Vitest
- Browser tests: Playwright

## Requirements

- Node.js 20.19+ or 22.12+
- npm 10+

## Local setup

~~~powershell
npm ci
npm run dev
~~~

Open the local URL printed by Vite.

## Quality checks

~~~powershell
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
~~~

## Privacy model

- PDF parsing, page rendering, signature capture/import, embedding, and export are performed locally in the browser.
- Basic signing has no account requirement and no server upload workflow.
- Original PDF bytes are not persisted by default.
- Do not describe this visual signature workflow as a qualified, advanced, or certificate-backed digital-signature service.

See [docs/IMPLEMENTATION_BLUEPRINT.md](docs/IMPLEMENTATION_BLUEPRINT.md) for architecture boundaries and [docs/V0.3_SPECIFICATION.md](docs/V0.3_SPECIFICATION.md) for the complete approved v0.3 release scope.
