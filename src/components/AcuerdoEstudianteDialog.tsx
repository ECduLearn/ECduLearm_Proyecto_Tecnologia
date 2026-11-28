import { useEffect, useRef, useState } from "react"
import { VERSION_ACUERDO_ESTUDIANTE, type VersionAcuerdoEstudiante } from "@/models/acuerdoEstudiante"

// Se muestra después de escribir el PIN y antes de enviarlo: sin aceptar no se crea ninguna sesión
export default function AcuerdoEstudianteDialog({
  onContinuar,
  onSalir,
}: {
  onContinuar: (version: VersionAcuerdoEstudiante) => void
  onSalir: () => void
}) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [acepta, setAcepta] = useState(false)

  // showModal mantiene el foco dentro y bloquea el resto de la página
  useEffect(() => {
    const el = dialogo.current
    if (el && !el.open) el.showModal()
    return () => el?.close()
  }, [])

  return (
    <dialog
      ref={dialogo}
      aria-labelledby="acuerdo-estudiante-titulo"
      onCancel={(event) => {
        event.preventDefault()
        onSalir()
      }}
      className="m-auto max-h-[90vh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-[1.25rem] border border-sand-200 bg-white p-6 text-sand-950 shadow-2xl backdrop:bg-sand-950/60 sm:p-8"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (acepta) onContinuar(VERSION_ACUERDO_ESTUDIANTE)
        }}
      >
        <h2 id="acuerdo-estudiante-titulo" className="text-xl font-semibold">
          Antes de empezar
        </h2>
        <label className="mt-4 flex cursor-pointer items-start gap-3 text-[0.9375rem] leading-relaxed text-sand-800">
          <input
            type="checkbox"
            checked={acepta}
            onChange={(event) => setAcepta(event.target.checked)}
            className="mt-0.5 size-5 shrink-0 accent-ink-950"
          />
          <span>
            Tengo 15 años o más y acepto que ECduLearn guarde mi alias temporal, mi avance y mis mensajes con el tutor,
            para mostrar a mi docente los resultados del grupo. Mis mensajes se procesan con Google Gemini fuera del
            Ecuador.
          </span>
        </label>
        <button
          type="submit"
          disabled={!acepta}
          className="mt-6 min-h-12 w-full rounded-xl bg-ink-950 px-5 font-semibold text-sand-50 hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Continuar
        </button>
        <button
          type="button"
          onClick={onSalir}
          className="mt-2 min-h-11 w-full rounded-xl px-5 text-sm font-semibold text-sand-600 hover:bg-sand-100"
        >
          Salir
        </button>
      </form>
    </dialog>
  )
}
