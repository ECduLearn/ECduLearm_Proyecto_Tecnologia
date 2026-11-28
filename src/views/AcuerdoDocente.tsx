import { FormEvent, useEffect, useState } from "react"
import TextoAcuerdoDocente from "@/components/TextoAcuerdoDocente"
import { authController } from "@/services/dbService"

// Primer ingreso del docente: acepta el acuerdo antes de crear su contraseña
export default function AcuerdoDocente({ onAceptado, onSalir }: { onAceptado: () => void; onSalir: () => void }) {
  const [usuario] = useState(() => authController.getCurrentUser())
  const [acepta, setAcepta] = useState(false)
  const [estudios, setEstudios] = useState(false)
  const [error, setError] = useState("")
  const [guardando, setGuardando] = useState(false)

  useEffect(() => {
    if (!usuario) onSalir()
    else if (!usuario.debeAceptarAcuerdo) onAceptado()
  }, [])

  const continuar = async (event: FormEvent) => {
    event.preventDefault()
    if (!acepta) return
    setError("")
    setGuardando(true)
    const res = await authController.aceptarAcuerdoDocente(estudios)
    setGuardando(false)
    if (res.success) onAceptado()
    else setError(res.message)
  }

  const salir = async () => {
    await authController.logoutDocente()
    onSalir()
  }

  if (!usuario?.debeAceptarAcuerdo) return null

  return (
    <div className="ui-view grid min-h-screen place-items-center bg-sand-50 px-4 py-10 text-sand-950">
      <section className="ui-pop w-full max-w-lg rounded-[1.25rem] border border-sand-200 bg-white p-6 shadow-xl sm:p-8">
        <form onSubmit={continuar}>
          <h1 className="text-xl font-semibold">Antes de empezar</h1>

          <TextoAcuerdoDocente />

          <div className="mt-6 space-y-1 text-[0.9375rem] text-sand-800">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
              <input
                type="checkbox"
                required
                checked={acepta}
                onChange={(event) => setAcepta(event.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-ink-950"
              />
              <span>
                Leí y acepto la <strong>Política de Privacidad</strong>
              </span>
            </label>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
              <input
                type="checkbox"
                checked={estudios}
                onChange={(event) => setEstudios(event.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-ink-950"
              />
              <span>(Opcional) El contenido que creo, sin mi nombre, puede usarse en estudios académicos</span>
            </label>
          </div>

          {error && (
            <p className="mt-4 rounded-xl border border-hint-200 bg-hint-50 p-3 text-sm text-hint-900" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!acepta || guardando}
            className="mt-6 min-h-12 w-full rounded-xl bg-ink-950 px-5 font-semibold text-sand-50 hover:bg-ink-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {guardando ? "Guardando…" : "Continuar"}
          </button>
          <button
            type="button"
            onClick={salir}
            className="mt-2 min-h-11 w-full rounded-xl px-5 text-sm font-semibold text-sand-600 hover:bg-sand-100"
          >
            Cerrar sesión
          </button>
        </form>
      </section>
    </div>
  )
}
