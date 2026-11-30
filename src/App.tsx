import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import { CheckCircle2, Download, FileSignature, FileText, LockKeyhole, Minus, PenLine, Plus, ShieldCheck, Trash2, Upload, ZoomIn, ZoomOut } from 'lucide-react'
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { pdfTaskQueue } from './lib/task-queue'
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import SignaturePad from 'signature_pad'
import { clampPlacement, getSignatureHeightRatio, toPdfImageRect } from './lib/pdf-placement'
import { movePlacementByKeyboard, POINTER_DRAG_THRESHOLD, resizePlacementByKeyboard, snapPlacement } from './lib/placement-interaction'
import './App.css'


type Placement = { id: string; pageIndex: number; x: number; y: number; width: number; signatureData: string; imageAspectRatio: number }
type DragState = {
  pointerId: number; mode: 'move' | 'resize'; startX: number; startY: number
  startPlacement: Placement; pageRect: DOMRect; dragging: boolean
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function SignaturePlacement({ placement, pageAspectRatio, imageAspectRatio, signatureData, peers, selected, onSelect, onChange, onRemove }: {
  placement: Placement; pageAspectRatio: number; imageAspectRatio: number; signatureData: string
  peers: Placement[]; selected: boolean
  onSelect: (id: string | null) => void; onChange: (next: Placement) => void; onRemove: (id: string) => void
}) {
  const [drag, setDrag] = useState<DragState | null>(null)
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({})
  const placementRef = useRef<HTMLDivElement>(null)

  const applyPointerPosition = (event: ReactPointerEvent<HTMLDivElement>, state: DragState) => {
    const dx = (event.clientX - state.startX) / state.pageRect.width
    const dy = (event.clientY - state.startY) / state.pageRect.height
    const candidate = state.mode === 'resize'
      ? { ...state.startPlacement, width: state.startPlacement.width + dx }
      : { ...state.startPlacement, x: state.startPlacement.x + dx, y: state.startPlacement.y + dy }
    const result = snapPlacement(candidate, pageAspectRatio, imageAspectRatio, peers, 0.008, event.altKey)
    setGuides(result.guides)
    onChange({ ...result.placement, id: placement.id, pageIndex: placement.pageIndex })
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    onSelect(placement.id)
    const pageRect = event.currentTarget.parentElement?.getBoundingClientRect()
    if (!pageRect) return
    const mode = event.target instanceof Element && event.target.closest('[data-resize-handle]') ? 'resize' : 'move'
    event.currentTarget.setPointerCapture(event.pointerId)
    setDrag({
      pointerId: event.pointerId, mode, startX: event.clientX, startY: event.clientY,
      startPlacement: placement, pageRect, dragging: false,
    })
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!drag || drag.pointerId !== event.pointerId) return
    const distance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY)
    if (!drag.dragging && distance < POINTER_DRAG_THRESHOLD) return
    const activeDrag = drag.dragging ? drag : { ...drag, dragging: true }
    if (!drag.dragging) setDrag(activeDrag)
    applyPointerPosition(event, activeDrag)
  }

  const finishPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag?.pointerId !== event.pointerId) return
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    setDrag(null)
    setGuides({})
  }

  const handlePlacementKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'Escape') { event.preventDefault(); onSelect(null); event.currentTarget.blur(); setGuides({}); return }
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    onSelect(placement.id)
    const next = movePlacementByKeyboard(
      placement, event.key as 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight',
      pageAspectRatio, imageAspectRatio, event.shiftKey,
    )
    const result = snapPlacement(next, pageAspectRatio, imageAspectRatio, peers, 0.008, event.altKey)
    setGuides(result.guides)
    onChange({ ...result.placement, id: placement.id, pageIndex: placement.pageIndex })
  }

  const handleResizeKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    onSelect(placement.id)
    const grow = event.key === 'ArrowUp' || event.key === 'ArrowRight'
    const next = resizePlacementByKeyboard(placement, grow ? 1 : -1, pageAspectRatio, imageAspectRatio, event.shiftKey)
    onChange({ ...next, id: placement.id, pageIndex: placement.pageIndex })
  }

  return (
    <>
      {guides.x !== undefined && <span className="alignment-guide alignment-guide-vertical" style={{ left: guides.x * 100 + '%' }} aria-hidden="true" />}
      {guides.y !== undefined && <span className="alignment-guide alignment-guide-horizontal" style={{ top: guides.y * 100 + '%' }} aria-hidden="true" />}
      <div ref={placementRef}
        className={'signature-placement' + (drag?.dragging ? ' is-dragging' : '') + (selected ? ' is-selected' : '')}
        style={{ left: placement.x * 100 + '%', top: placement.y * 100 + '%', width: placement.width * 100 + '%' }}
        onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={finishPointer} onPointerCancel={finishPointer}
        onLostPointerCapture={() => { setDrag(null); setGuides({}) }} onBlur={() => setGuides({})}
        onKeyDown={handlePlacementKeyDown} onFocus={() => onSelect(placement.id)}
        tabIndex={0} role="group" aria-label={'Signature placement on page ' + (placement.pageIndex + 1) + (selected ? ', selected' : '') + '. Use arrow keys to move, or focus the resize handle and use arrow keys to resize.'}
        aria-describedby="placement-keyboard-help">
        <img src={signatureData} alt="Signature preview" draggable={false} />
        <button type="button" className="placement-remove" aria-label="Remove signature from this page"
          onPointerDown={(event) => event.stopPropagation()} onClick={() => onRemove(placement.id)}><Minus size={12} /></button>
        <button type="button" className="placement-resize" data-resize-handle aria-label="Resize signature. Use arrow keys to resize; hold Shift for larger steps."
          onKeyDown={handleResizeKeyDown} />
      </div>
    </>
  )
}

function PdfPage({ document, pageNumber, zoom, placements, signatureData, imageAspectRatio, selectedPlacementId, onSelectPlacement, onAddSignature, onChangePlacement, onRemovePlacement, onPageDimensions }: {
  document: PDFDocumentProxy; pageNumber: number; zoom: number; placements: Placement[]; signatureData: string; imageAspectRatio: number
  selectedPlacementId: string | null; onSelectPlacement: (id: string | null) => void
  onAddSignature: (pageIndex: number, pageWidth: number, pageHeight: number) => void
  onChangePlacement: (placement: Placement) => void; onRemovePlacement: (id: string) => void
  onPageDimensions: (pageIndex: number, width: number, height: number) => void
}) {
  const articleRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [nearViewport, setNearViewport] = useState(false)
  const [page, setPage] = useState<PDFPageProxy | null>(null)
  const [aspectRatio, setAspectRatio] = useState(1 / 1.414)
  const [pageError, setPageError] = useState('')

  useEffect(() => {
    const article = articleRef.current
    if (!article) return
    if (!('IntersectionObserver' in window)) {
      setNearViewport(true)
      return
    }
    const root = article.closest('.pdf-document-viewer')
    const observer = new IntersectionObserver((entries) => {
      setNearViewport(entries.some((entry) => entry.isIntersecting))
    }, { root, rootMargin: '900px 0px', threshold: 0 })
    observer.observe(article)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!nearViewport) {
      setPage(null)
      return
    }
    const controller = new AbortController()
    setPageError('')
    void pdfTaskQueue.run(() => document.getPage(pageNumber), controller.signal)
      .then((loadedPage) => {
        if (controller.signal.aborted) return
        const base = loadedPage.getViewport({ scale: 1 })
        setAspectRatio(base.width / base.height)
        onPageDimensions(pageNumber - 1, base.width, base.height)
        setPage(loadedPage)
      })
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name === 'AbortError') return
        setPageError(cause instanceof Error ? cause.message : 'This page could not be loaded.')
      })
    return () => {
      controller.abort()
      setPage(null)
    }
  }, [document, pageNumber, nearViewport])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!page || !canvas) return
    const context = canvas.getContext('2d')
    if (!context) {
      setPageError('Your browser could not create a PDF preview canvas.')
      return
    }
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: Math.min(1.35, 860 / base.width) * zoom })
    const outputScale = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.ceil(viewport.width * outputScale)
    canvas.height = Math.ceil(viewport.height * outputScale)
    context.setTransform(outputScale, 0, 0, outputScale, 0, 0)
    const controller = new AbortController()
    let renderTask: ReturnType<PDFPageProxy['render']> | null = null
    void pdfTaskQueue.run(() => {
      if (controller.signal.aborted) throw Object.assign(new Error('Rendering cancelled.'), { name: 'AbortError' })
      renderTask = page.render({ canvasContext: context, viewport })
      return renderTask.promise
    }, controller.signal).catch((cause: unknown) => {
      if (cause instanceof Error && (cause.name === 'AbortError' || cause.name === 'RenderingCancelledException')) return
      setPageError(cause instanceof Error ? cause.message : 'This page could not be rendered.')
    })
    return () => {
      controller.abort()
      if (renderTask) {
        renderTask.cancel()
        void renderTask.promise.catch(() => undefined).then(() => page.cleanup())
      } else {
        page.cleanup()
      }
      canvas.width = 0
      canvas.height = 0
    }
  }, [page, zoom])

  const base = page?.getViewport({ scale: 1 })
  return (
    <article className="pdf-page-card" id={'pdf-page-' + pageNumber} data-page-number={pageNumber} ref={articleRef}>
      <div className="pdf-page-heading"><span>Page {pageNumber}</span>
        <button type="button" className="add-signature-button" onClick={() => base && onAddSignature(pageNumber - 1, base.width, base.height)} disabled={!signatureData || !base}>
          <Plus size={14} /> Add signature
        </button>
      </div>
      <div className="pdf-page-stage">
        <div className="page-canvas-wrap" onPointerDown={(event) => { if (event.target === event.currentTarget || event.target instanceof HTMLCanvasElement) onSelectPlacement(null) }} style={{ aspectRatio, width: (zoom * 100) + '%', maxWidth: zoom <= 1 ? '860px' : 'none' }}>
          {page ? <>
            <canvas ref={canvasRef} aria-label={'PDF page ' + pageNumber + ' preview'} />
            {placements.map((item) => <SignaturePlacement key={item.id} placement={item} pageAspectRatio={base ? base.width / base.height : aspectRatio}
              imageAspectRatio={item.imageAspectRatio} signatureData={item.signatureData} peers={placements.filter((peer) => peer.id !== item.id)}
              selected={selectedPlacementId === item.id} onSelect={onSelectPlacement} onChange={onChangePlacement} onRemove={onRemovePlacement} />)}
            {pageError && <div className="page-render-error" role="alert">Page preview error: {pageError}</div>}
          </> : <div className="page-render-placeholder" role="status" aria-live="polite">
            {pageError ? <><strong>Page {pageNumber} unavailable</strong><span>{pageError}</span></> : <span>{nearViewport ? 'Loading page…' : 'Page preview loads as you scroll'}</span>}
          </div>}
        </div>
      </div>
    </article>
  )
}

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const signaturePadRef = useRef<SignaturePad | null>(null)
  const [pdfFile, setPdfFile] = useState<File | null>(null)
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null)
  const [pdfDocument, setPdfDocument] = useState<PDFDocumentProxy | null>(null)
  const [pageCount, setPageCount] = useState(0)
  const [pageAspectRatios, setPageAspectRatios] = useState<Record<number, number>>({})
  const [placements, setPlacements] = useState<Placement[]>([])
  const [selectedPlacementId, setSelectedPlacementId] = useState<string | null>(null)
  const [activePage, setActivePage] = useState(1)
  const [confirmClearAll, setConfirmClearAll] = useState(false)
  const [showExportReview, setShowExportReview] = useState(false)
  const [hasSignature, setHasSignature] = useState(false)
  const [signatureData, setSignatureData] = useState('')
  const [imageAspectRatio, setImageAspectRatio] = useState(3)
  const [zoom, setZoom] = useState(1)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('Choose a PDF to open your signing workspace.')
  const [error, setError] = useState('')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const pad = new SignaturePad(canvas, { minWidth: 0.8, maxWidth: 2.4, penColor: '#211b1c' })
    const syncSignature = () => {
      if (pad.isEmpty()) return
      setHasSignature(true)
      setSignatureData(pad.toDataURL('image/png'))
      setImageAspectRatio(canvas.width / canvas.height)
    }
    pad.addEventListener('endStroke', syncSignature)
    signaturePadRef.current = pad
    const resize = () => {
      const data = pad.toData()
      const bounds = canvas.getBoundingClientRect()
      const ratio = Math.max(window.devicePixelRatio || 1, 1)
      canvas.width = Math.round(bounds.width * ratio)
      canvas.height = Math.round(bounds.height * ratio)
      canvas.getContext('2d')?.setTransform(ratio, 0, 0, ratio, 0, 0)
      pad.clear()
      if (data.length) pad.fromData(data)
      setHasSignature(data.length > 0)
      if (data.length) syncSignature()
    }
    resize()
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      pad.off()
      signaturePadRef.current = null
    }
  }, [])

  useEffect(() => () => { void pdfDocument?.destroy() }, [pdfDocument])

  const handlePdfUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(''); setBusy(true); setMessage('Opening your PDF and preparing its page list…')
    setPlacements([]); setSelectedPlacementId(null); setPageCount(0); setPageAspectRatios({}); setPdfDocument(null)
    setActivePage(1); setConfirmClearAll(false); setShowExportReview(false)
    try {
      if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) throw new Error('Please choose a PDF file.')
      const bytes = new Uint8Array(await file.arrayBuffer())
      const pdfjsLib = await import('pdfjs-dist')
      pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker
      const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() })
      const documentProxy = await loadingTask.promise
      if (!documentProxy.numPages) throw new Error('This PDF does not contain any pages.')
      setPdfBytes(bytes); setPdfFile(file); setPdfDocument(documentProxy); setPageCount(documentProxy.numPages)
      setMessage('PDF ready. ' + documentProxy.numPages + ' pages. Pages load as you scroll. Draw a signature, then add it to a page.')
    } catch (cause) {
      setPdfBytes(null); setPdfFile(null); setPdfDocument(null); setPageCount(0); setPageAspectRatios({})
      setError(cause instanceof Error ? cause.message : 'We could not read this PDF.')
      setMessage('Choose another PDF to continue.')
    } finally { setBusy(false) }
  }

  const clearSignature = () => {
    signaturePadRef.current?.clear()
    setHasSignature(false)
    setSignatureData('')
    setMessage(placements.length
      ? 'Active signature cleared. Existing placements are preserved in the document.'
      : 'Active signature cleared.')
  }

  const addSignatureToPage = (pageIndex: number, pageWidth: number, pageHeight: number) => {
    if (!signatureData) return
    const width = 0.28
    const aspect = pageWidth / pageHeight
    const height = getSignatureHeightRatio(width, aspect, imageAspectRatio)
    const item: Placement = { id: crypto.randomUUID(), pageIndex, x: 0.66, y: Math.max(0.04, 0.78 - height), width, signatureData, imageAspectRatio }
    setPlacements((current) => [...current, clampPlacement(item, aspect, imageAspectRatio)])
    setSelectedPlacementId(item.id)
    setActivePage(pageIndex + 1)
    setMessage('Signature added to page ' + (pageIndex + 1) + '. Drag it to position and use its corner handle to resize.')
  }

  const updatePlacement = (next: Placement) => {
    const aspectRatio = pageAspectRatios[next.pageIndex]
    if (!aspectRatio) return
    setPlacements((current) => current.map((item) => item.id === next.id ? clampPlacement(next, aspectRatio, next.imageAspectRatio) : item))
  }

  const selectPlacement = (id: string | null) => {
    setSelectedPlacementId(id)
    setMessage(id ? 'Signature placement selected. Use arrow keys to move it, hold Shift for larger movement, and hold Alt to snap to alignment guides.' : 'Signature placement deselected.')
  }

  const removePlacement = (id: string) => {
    setPlacements((items) => items.filter((item) => item.id !== id))
    setSelectedPlacementId((current) => current === id ? null : current)
  }

  const goToPage = (number: number) => {
    if (!pageCount || number < 1 || number > pageCount) return
    setActivePage(number)
    document.getElementById('pdf-page-' + number)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const addSignatureToSelectedPage = async () => {
    if (!pdfDocument || !signatureData || !activePage || busy) return
    setBusy(true)
    setError('')
    try {
      const page = await pdfDocument.getPage(activePage)
      const viewport = page.getViewport({ scale: 1 })
      setPageAspectRatios((current) => ({ ...current, [activePage - 1]: viewport.width / viewport.height }))
      addSignatureToPage(activePage - 1, viewport.width, viewport.height)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The selected page could not be prepared for a signature.')
    } finally {
      setBusy(false)
    }
  }

  const clearAllPlacements = () => {
    setPlacements([])
    setSelectedPlacementId(null)
    setConfirmClearAll(false)
    setMessage('All signature placements have been cleared. Your active signature is still available.')
  }

  const exportSignedPdf = async () => {
    if (!pdfBytes || !placements.length || placements.some((item) => !item.signatureData || item.imageAspectRatio <= 0 || item.width <= 0)) {
      setError('Add at least one valid signature placement before exporting.')
      return
    }
    setBusy(true); setError(''); setMessage('Preparing your signed PDF…')
    try {
      const { degrees, PDFDocument } = await import('pdf-lib')
      const output = await PDFDocument.load(pdfBytes)
      const embeddedImages = new Map<string, Awaited<ReturnType<typeof output.embedPng>>>()
      const outputPages = output.getPages()
      if (!pdfDocument) throw new Error('The PDF is no longer available. Please reopen it and try again.')
      const pageIndexes = [...new Set(placements.map((item) => item.pageIndex))]
      const loadedPdfPages = await Promise.all(pageIndexes.map(async (index) => [index, await pdfDocument.getPage(index + 1)] as const))
      const pdfPageMap = new Map(loadedPdfPages)
      for (const item of placements) {
        const page = outputPages[item.pageIndex]
        if (page) {
          const pdfPage = pdfPageMap.get(item.pageIndex)
          if (!pdfPage) throw new Error('A page required for export could not be loaded.')
          const viewport = pdfPage.getViewport({ scale: 1 })
          let image = embeddedImages.get(item.signatureData)
          if (!image) {
            image = await output.embedPng(item.signatureData)
            embeddedImages.set(item.signatureData, image)
          }
          page.drawImage(image, { ...toPdfImageRect(item, viewport, item.imageAspectRatio), rotate: degrees(-pdfPage.rotate) })
        }
      }
      const bytes = await output.save()
      const copy = new Uint8Array(bytes.length); copy.set(bytes)
      const url = URL.createObjectURL(new Blob([copy.buffer], { type: 'application/pdf' }))
      const link = document.createElement('a')
      link.href = url
      link.download = (pdfFile?.name.replace(/\.pdf$/i, '') || 'document') + '-signed.pdf'
      document.body.appendChild(link); link.click(); link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1500)
      setShowExportReview(false)
      setMessage('Signed PDF downloaded with ' + placements.length + ' signature ' + (placements.length === 1 ? 'placement.' : 'placements.'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The PDF could not be exported.')
      setMessage('Export did not complete. Please try again.')
    } finally { setBusy(false) }
  }

  const canExport = Boolean(pdfBytes && pdfDocument && placements.length > 0 && placements.every((item) => item.signatureData && item.width > 0 && item.pageIndex >= 0 && item.pageIndex < pageCount) && !busy)
  const placementsByPage = Array.from(new Set(placements.map((item) => item.pageIndex))).sort((a, b) => a - b)

  useEffect(() => {
    const viewer = document.querySelector('.pdf-document-viewer')
    if (!viewer || !pdfDocument || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
      const number = visible ? Number((visible.target as HTMLElement).dataset.pageNumber) : 0
      if (number > 0) setActivePage(number)
    }, { root: viewer, threshold: [0.2, 0.5, 0.75] })
    viewer.querySelectorAll('[data-page-number]').forEach((page) => observer.observe(page))
    return () => observer.disconnect()
  }, [pdfDocument, pageCount])

  return (
    <main className="app-shell app-shell-wide">
      <header className="topbar">
        <a className="brand" href="/" aria-label="PaperSign home"><span className="brand-mark"><FileSignature size={22} strokeWidth={1.8} /></span><span>Paper<span>Sign</span></span></a>
        <div className="privacy-note"><LockKeyhole size={15} /> Private by design</div>
      </header>
      <section className="intro intro-compact">
        <div className="eyebrow"><span /> PAPERSIGN 0.2 · DOCUMENT WORKSPACE</div>
        <h1>Your document.<br /><em>Your signature. Your place.</em></h1>
        <p>Preview every page, place your signature where it belongs, and export a copy. Your PDF stays on this device.</p>
      </section>
      <section className="workspace workspace-wide" aria-label="PDF signing workspace">
        <div className="workspace-topline">
          <div className="step-heading"><span className="step-number">01</span><div><h2>Open your document</h2><p>Choose a PDF to preview all its pages.</p></div></div>
          <label className="primary-upload-button"><Upload size={16} /> {pdfFile ? 'Choose another PDF' : 'Choose PDF'}
            <input type="file" accept="application/pdf,.pdf" onChange={handlePdfUpload} disabled={busy} />
          </label>
        </div>
        {pdfFile && <div className="document-meta"><FileText size={17} /><div><strong>{pdfFile.name}</strong><small>{formatFileSize(pdfFile.size)} · {pageCount} pages</small></div><CheckCircle2 size={18} className="success-icon" /></div>}
        <div className="signature-studio">
          <div className="studio-copy">
            <div className="step-heading"><span className="step-number">02</span><div><h2>Create your signature</h2><p>Draw once, then place it on any page.</p></div></div>
            <p className="studio-hint">Your signature stays in this browser session. Add it to as many pages as you need.</p>
          </div>
          <div className="signature-card">
            <div className="signature-toolbar"><span><PenLine size={15} /> Signature canvas</span>
              <button type="button" className="text-button" onClick={clearSignature} disabled={!hasSignature}><Trash2 size={14} /> Clear signature</button>
            </div>
            <canvas ref={canvasRef} className="signature-canvas" aria-label="Draw your signature here" />
            <div className="signature-baseline"><span>Sign above this line</span><span>✦</span></div>
          </div>
        </div>
        <p id="placement-keyboard-help" className="visually-hidden">Select a signature and use arrow keys to move it. Hold Shift for larger movements. Hold Alt while moving to snap to alignment guides. Press Escape to deselect. Focus the resize handle and use arrow keys to resize.</p>
        <div className="document-toolbar">
          <div className="toolbar-title"><span className="step-number">03</span><div><h2>Place your signature</h2>
            <p>{placements.length ? placements.length + ' placement(s) · drag to move · corner handle to resize' : 'Add your signature to any page below.'}</p></div></div>
          <div className="viewer-controls">
            <button type="button" aria-label="Zoom out" onClick={() => setZoom((v) => Math.max(0.65, Number((v - 0.1).toFixed(2))))} disabled={!pdfDocument || zoom <= 0.65}><ZoomOut size={16} /></button>
            <span>{Math.round(zoom * 100)}%</span>
            <button type="button" aria-label="Zoom in" onClick={() => setZoom((v) => Math.min(1.5, Number((v + 0.1).toFixed(2))))} disabled={!pdfDocument || zoom >= 1.5}><ZoomIn size={16} /></button>
          </div>
        </div>
        {pageCount ? <>
          <div className="workflow-toolbar" aria-label="Page and signature actions">
            <div className="page-stepper">
              <button type="button" onClick={() => goToPage(activePage - 1)} disabled={activePage <= 1} aria-label="Previous page">Previous</button>
              <label>Page <input type="number" min={1} max={pageCount} value={activePage} onChange={(event) => {
                const next = Number(event.target.value)
                if (Number.isInteger(next) && next >= 1 && next <= pageCount) goToPage(next)
              }} aria-label="Current page number" /> of {pageCount}</label>
              <button type="button" onClick={() => goToPage(activePage + 1)} disabled={activePage >= pageCount} aria-label="Next page">Next</button>
            </div>
            <button type="button" className="add-signature-primary" onClick={addSignatureToSelectedPage} disabled={!signatureData || busy}>
              <Plus size={15} /> Add signature to page {activePage}
            </button>
          </div>
          <div className="pdf-document-viewer">
            {Array.from({ length: pageCount }, (_, i) => <PdfPage key={i} document={pdfDocument!} pageNumber={i + 1} zoom={zoom}
              placements={placements.filter((item) => item.pageIndex === i)} signatureData={signatureData}
              imageAspectRatio={imageAspectRatio} onAddSignature={addSignatureToPage}
              onPageDimensions={(pageIndex, width, height) => setPageAspectRatios((current) => ({ ...current, [pageIndex]: width / height }))}
              onChangePlacement={updatePlacement} selectedPlacementId={selectedPlacementId} onSelectPlacement={selectPlacement}
              onRemovePlacement={removePlacement} />)}
          </div>
        </> : <div className="empty-document"><FileText size={30} /><strong>{busy ? 'Preparing your document…' : 'Your PDF preview will appear here'}</strong>
          <span>Choose a PDF to see every page and place signatures directly on the document.</span></div>}
        <section className="placement-review" aria-labelledby="placement-review-title">
          <div className="review-heading"><div><h3 id="placement-review-title">Placement review</h3><p>Check every signature and jump directly to its page.</p></div><strong>{placements.length} {placements.length === 1 ? 'placement' : 'placements'}</strong></div>
          {placements.length ? <ol className="placement-review-list">
            {placements.map((item, index) => <li key={item.id}>
              <button type="button" className="placement-review-link" onClick={() => { goToPage(item.pageIndex + 1); setSelectedPlacementId(item.id) }}>
                <span>Signature {index + 1}</span><small>Page {item.pageIndex + 1}</small>
              </button>
              <button type="button" className="review-remove" aria-label={'Remove signature ' + (index + 1) + ' on page ' + (item.pageIndex + 1)} onClick={() => removePlacement(item.id)}><Minus size={14} /></button>
            </li>)}
          </ol> : <p className="review-empty">No signatures have been placed yet.</p>}
          <div className="review-actions">
            <button type="button" className="text-button" onClick={() => setConfirmClearAll(true)} disabled={!placements.length || busy}><Trash2 size={14} /> Clear all placements</button>
            {confirmClearAll && <div className="clear-all-confirm" role="alertdialog" aria-label="Confirm clearing all placements">
              <span>Remove all {placements.length} placements? Your active signature drawing will remain available.</span>
              <button type="button" onClick={clearAllPlacements}>Yes, clear all</button>
              <button type="button" onClick={() => setConfirmClearAll(false)}>Cancel</button>
            </div>}
          </div>
        </section>
        <div className="export-row"><div className="export-summary"><strong>{placements.length} signature {placements.length === 1 ? 'placement' : 'placements'}</strong><small>{pageCount ? pageCount + ' document pages' : 'No document loaded'}</small></div>
          <button type="button" className="export-button" onClick={() => setShowExportReview(true)} disabled={!canExport}><Download size={18} /> Review &amp; export</button>
        </div>
        {showExportReview && <section className="export-review" aria-labelledby="export-review-title">
          <div className="review-heading"><div><h3 id="export-review-title">Ready to export?</h3><p>Review the document and signature placements before downloading.</p></div><CheckCircle2 size={20} className="success-icon" /></div>
          <dl className="export-review-details"><div><dt>Document</dt><dd>{pdfFile?.name || 'PDF document'}</dd></div><div><dt>Pages</dt><dd>{pageCount}</dd></div><div><dt>Signature placements</dt><dd>{placements.length}</dd></div><div><dt>Pages with signatures</dt><dd>{placementsByPage.map((page) => page + 1).join(', ')}</dd></div></dl>
          <p className="export-review-note">This creates a separate PDF with visual signature marks. It does not apply a certificate-backed digital signature.</p>
          <div className="export-review-actions"><button type="button" className="secondary-action" onClick={() => setShowExportReview(false)} disabled={busy}>Back to editing</button><button type="button" className="export-button" onClick={exportSignedPdf} disabled={!canExport}><Download size={17} /> {busy ? 'Preparing PDF…' : 'Confirm & download'}</button></div>
        </section>}
        <p className={'status-message' + (error ? ' is-error' : '')} role="status" aria-live="polite">{error || message}</p>
      </section>
      <footer className="trust-footer">
        <div><ShieldCheck size={17} /><span><strong>Your files stay on your device.</strong><small>PDF preview, signature placement and export run locally in your browser.</small></span></div>
        <p>A drawn signature is a visual mark, not a certificate-backed digital signature.</p>
      </footer>
    </main>
  )
}

export default App
