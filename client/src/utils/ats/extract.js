// Turns an uploaded file into text, in the browser. Nothing is sent anywhere: the file is read on the person's own computer.
// Besides the text it reports what a parser would stumble over: columns, tables, text boxes, pictures, contact details in a page header.
import { normalizeText } from './text.js'

export const MAX_BYTES = 6 * 1024 * 1024
export const ACCEPT = '.pdf,.docx,.txt,.md,.rtf'

const extOf = (name) => (String(name).toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || ''

// ---------------------------------------------------------------- PDF
let pdfjsPromise
const loadPdfjs = () => {
    if (!pdfjsPromise) {
        pdfjsPromise = (async () => {
            // The worker is bundled as an ordinary script (?worker) rather than loaded by address: some servers do not send .mjs files with a
            // JavaScript content type, and then the browser refuses to run them ("Setting up fake worker failed").
            const [lib, worker] = await Promise.all([import('pdfjs-dist/build/pdf.mjs'), import('pdfjs-dist/build/pdf.worker.min.mjs?worker')])
            lib.GlobalWorkerOptions.workerPort = new worker.default()
            return lib
        })()
    }
    return pdfjsPromise
}

// Rebuild the lines of one page from the loose pieces of text a PDF holds, and notice when the page is set in columns.
function pageToLines(items, pageWidth) {
    const pieces = items.filter((i) => i.str && i.str.trim()).map((i) => ({ x: i.transform[4], y: i.transform[5], w: i.width || 0, h: Math.abs(i.transform[3]) || 10, s: i.str }))
    if (!pieces.length) return { lines: [], columns: false }
    pieces.sort((a, b) => b.y - a.y || a.x - b.x)
    const rows = []
    for (const p of pieces) {
        const row = rows.find((r) => Math.abs(r.y - p.y) <= Math.max(2.5, p.h * 0.35))
        if (row) row.items.push(p); else rows.push({ y: p.y, items: [p] })
    }
    rows.sort((a, b) => b.y - a.y)
    for (const r of rows) r.items.sort((a, b) => a.x - b.x)

    // a gap far wider than a word space inside a row means two blocks side by side
    const GAP = pageWidth * 0.045
    const segmented = rows.map((r) => {
        const segs = []
        let cur = { x: r.items[0].x, text: r.items[0].s, end: r.items[0].x + r.items[0].w }
        for (let i = 1; i < r.items.length; i += 1) {
            const it = r.items[i]
            if (it.x - cur.end > GAP) { segs.push(cur); cur = { x: it.x, text: it.s, end: it.x + it.w } }
            else { cur.text += (it.x - cur.end > it.h * 0.18 ? ' ' : '') + it.s; cur.end = it.x + it.w }
        }
        segs.push(cur)
        return { y: r.y, segs }
    })
    // columns: many rows have a block that starts in the right half while another block starts in the left, and the right blocks line up
    const twoBlock = segmented.filter((r) => r.segs.length >= 2 && r.segs[0].x < pageWidth * 0.4 && r.segs[r.segs.length - 1].x > pageWidth * 0.45)
    const rightStarts = twoBlock.map((r) => Math.round(r.segs[r.segs.length - 1].x / 8))
    const mode = rightStarts.length ? Math.max(...Object.values(rightStarts.reduce((m, v) => ({ ...m, [v]: (m[v] || 0) + 1 }), {}))) : 0
    const columns = twoBlock.length >= 8 && mode >= 6 && twoBlock.length / Math.max(1, segmented.length) > 0.25
    if (!columns) return { lines: segmented.map((r) => r.segs.map((s) => s.text.trim()).join('   ')), columns: false }
    // read the left block of every row first, then the right: the order a person reads, and the order a system might not use
    const splitX = (() => { const xs = twoBlock.map((r) => r.segs[r.segs.length - 1].x); return xs.reduce((a, b) => a + b, 0) / xs.length - 4 })()
    const left = []; const right = []
    for (const r of segmented) for (const s of r.segs) (s.x >= splitX ? right : left).push({ y: r.y, text: s.text.trim() })
    return { lines: [...left.map((l) => l.text), ...right.map((l) => l.text)], columns: true }
}

async function readPdf(buffer) {
    const pdfjs = await loadPdfjs()
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), useSystemFonts: true, isEvalSupported: false }).promise
    const pages = []; let columns = false; let images = false
    for (let n = 1; n <= doc.numPages; n += 1) {
        const page = await doc.getPage(n)
        const view = page.getViewport({ scale: 1 })
        const content = await page.getTextContent()
        const out = pageToLines(content.items, view.width)
        columns = columns || out.columns
        pages.push(out.lines.join('\n'))
        try {
            const ops = await page.getOperatorList()
            const paint = pdfjs.OPS
            if (ops.fnArray.some((f) => f === paint.paintImageXObject || f === paint.paintInlineImageXObject)) images = true
        } catch { /* not needed to read the text */ }
    }
    return { text: pages.join('\n'), meta: { fileType: 'pdf', pages: doc.numPages, columns, images: images && pages.join('').length < 400 } }
}

// ---------------------------------------------------------------- DOCX
async function readDocx(buffer) {
    const { unzipSync, strFromU8 } = await import('fflate')
    const files = unzipSync(new Uint8Array(buffer), { filter: (f) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(f.name) })
    const docXml = files['word/document.xml']
    if (!docXml) throw new Error('This does not look like a Word document.')
    const parse = (xml) => new DOMParser().parseFromString(strFromU8(xml), 'application/xml')
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
    const doc = parse(docXml)
    const paragraphText = (p) => {
        let out = ''
        const walk = (node) => {
            for (const c of node.childNodes) {
                if (c.nodeType !== 1) continue
                if (c.localName === 't') out += c.textContent
                else if (c.localName === 'tab') out += '   '
                else if (c.localName === 'br' || c.localName === 'cr') out += '\n'
                else walk(c)
            }
        }
        walk(p)
        const numbered = p.getElementsByTagNameNS(W, 'numPr').length > 0
        return numbered && out.trim() ? `• ${out}` : out
    }
    const paras = [...doc.getElementsByTagNameNS(W, 'p')].map(paragraphText)
    const tables = doc.getElementsByTagNameNS(W, 'tbl').length
    const textBoxes = doc.getElementsByTagNameNS(W, 'txbxContent').length
    const images = doc.getElementsByTagNameNS(W, 'drawing').length + doc.getElementsByTagNameNS(W, 'pict').length
    const headerText = Object.entries(files).filter(([name]) => /header|footer/.test(name)).map(([, xml]) => parse(xml).documentElement.textContent).join(' ')
    const headerContact = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\+?\d[\d\s-]{8,}\d/.test(headerText)
    return { text: paras.join('\n'), meta: { fileType: 'docx', tables: tables > 0, textBoxes: textBoxes > 0, images: images > 2, headerContact, pages: 0 } }
}

/** Read a resume or job description from a file. Resolves { text, meta, fileName }; rejects with a message fit to show the person. */
export async function extractFile(file) {
    if (!file) throw new Error('Choose a file first.')
    if (file.size > MAX_BYTES) throw new Error('That file is larger than 6 MB. Export a smaller PDF or DOCX.')
    const ext = extOf(file.name)
    let result
    try {
        if (ext === 'pdf' || file.type === 'application/pdf') result = await readPdf(await file.arrayBuffer())
        else if (ext === 'docx') result = await readDocx(await file.arrayBuffer())
        else if (ext === 'doc') throw new Error('Old .doc files cannot be read here. Save it as .docx or PDF and try again.')
        else if (['txt', 'md', 'rtf', ''].includes(ext) || file.type.startsWith('text/')) result = { text: await file.text(), meta: { fileType: 'txt' } }
        else throw new Error('Use a PDF, DOCX or TXT file.')
    } catch (error) {
        if (error?.name === 'PasswordException') throw new Error('This PDF is password protected. Remove the password and try again.')
        throw error instanceof Error ? error : new Error('The file could not be read.')
    }
    return { text: normalizeText(result.text), meta: { ...result.meta, fileName: file.name, size: file.size }, fileName: file.name, file }
}
