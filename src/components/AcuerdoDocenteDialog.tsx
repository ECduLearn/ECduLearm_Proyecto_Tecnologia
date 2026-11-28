import { useEffect, useRef } from "react"
import TextoAcuerdoDocente from "@/components/TextoAcuerdoDocente"

// Consulta del acuerdo desde el panel: solo lectura, no se puede rechazar desde aquí
export default function AcuerdoDocenteDialog({ onClose }: { onClose: () => void }) {
  const cerrar = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null
    cerrar.current?.focus({ preventScroll: true })
    return () => anterior?.focus()
  }, [])

  useEffect(() => {
    const cerrarConEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", cerrarConEscape)
    return () => window.removeEventListener("keydown", cerrarConEscape)
  }, [onClose])

  return (
    <div className="ui-view fixed inset-0 z-50 grid place-items-center bg-sand-950/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="acuerdo-docente-titulo"
        onClick={(event) => event.stopPropagation()}
        className="ui-pop max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[1.25rem] border border-sand-200 bg-white p-6 text-sand-950 shadow-2xl sm:p-8"
      >
        <h2 id="acuerdo-docente-titulo" className="text-xl font-semibold">
          Acuerdo de privacidad
        </h2>
        <TextoAcuerdoDocente />
        <button
          ref={cerrar}
          type="button"
          onClick={onClose}
          className="mt-6 min-h-12 w-full rounded-xl bg-ink-950 px-5 font-semibold text-sand-50 hover:bg-ink-800"
        >
          Cerrar
        </button>
      </section>
    </div>
  )
}
