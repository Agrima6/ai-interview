import { useEffect, useRef, useState } from 'react'

/** True once the element has scrolled into view (and stays true), so an animation can start when the person gets to it. */
export default function useInView(threshold = 0.25) {
    const ref = useRef(null)
    const [seen, setSeen] = useState(false)
    useEffect(() => {
        const el = ref.current
        if (!el || seen) return undefined
        if (!('IntersectionObserver' in window)) { const t = setTimeout(() => setSeen(true), 0); return () => clearTimeout(t) }
        const io = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setSeen(true); io.disconnect() } }, { threshold })
        io.observe(el)
        return () => io.disconnect()
    }, [seen, threshold])
    return [ref, seen]
}
