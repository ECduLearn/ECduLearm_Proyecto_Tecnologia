import { FormEvent, useState } from "react"
import { authController } from "@/services/dbService"

const PALABRA = "ELIMINAR"

// Ajustes del docente: por ahora, solo la eliminación de su propia cuenta
export default function AjustesDocente({ onVolver }: { onVolver: () => void }) {
  const [usuario] = useState(() => authController.getCurrentUser())
  const [clave, setClave] = useState("")
  const [palabra, setPalabra] = useState("")
  const [error, setError] = useState("")
  const [eliminando, setEliminando] = useState(false)

  const puedeEliminar = usuario?.role === "docente" && !usuario.isDemo
  const listo = clave.length > 0 && palabra.trim() === PALABRA

  const eliminar = async (event: FormEvent) => {
    event.preventDefault()
    if (!listo || eliminando) return
    setError("")
    setEliminando(true)
    // Si sale bien, la página se recarga en el inicio
    const res = await authController.eliminarCuentaDocente(clave)
    if (!res.success) {
      setError(res.message)
      setEliminando(false)
    }
  }

  return (
    <div className="ui-view min-h-screen bg-sand-50 px-4 py-8 text-sand-950 sm:py-12">
      <main className="mx-auto w-full max-w-xl">
        <button
          type="button"
          onClick={onVolver}
          disabled={eliminando}
          className="min-h-11 rounded-xl px-3 text-sm font-semibold text-sand-700 hover:bg-sand-100"
        >
          ← Volver al panel
        </button>
        <h1 className="mt-4 text-2xl font-semibold">Ajustes</h1>

        <section className="mt-6 rounded-[1.25rem] border border-sand-200 bg-white p-6 shadow-sm sm:p-8" aria-labelledby="eliminar-titulo">
          <h2 id="eliminar-titulo" className="text-lg font-semibold">
            Eliminar mi cuenta
          </h2>

          {!puedeEliminar ? (
            <p className="mt-3 text-sm leading-relaxed text-sand-700">
              {usuario?.isDemo
                ? "La cuenta de demostración no se puede eliminar."
                : "Esta opción es solo para docentes. Contacta con la administración de la plataforma."}
            </p>
          ) : (
            <>
              <div className="mt-3 space-y-3 text-sm leading-relaxed text-sand-700">
                <p>
                  <strong>Se elimina:</strong> tu acceso, tu nombre, tu correo, tus planificaciones y los ejercicios
                  privados que no usaste en clase.
                </p>
                <p>
                  <strong>Se conserva sin tu nombre:</strong> tus aulas (quedan cerradas), los ejercicios usados o
                  públicos y los resultados anónimos de tus estudiantes, para el reporte de tu colegio.
                </p>
                <p className="rounded-xl border border-hint-200 bg-hint-50 p-3 text-hint-900">
                  Esta acción no se puede deshacer. Si escribiste nombres dentro de un ejercicio usado o público, ese
                  texto se conserva: revísalo antes.
                </p>
              </div>

              <form onSubmit={eliminar} className="mt-6">
                <label htmlFor="eliminar-clave" className="block text-sm font-medium text-sand-800">
                  Tu contraseña actual
                </label>
                <input
                  id="eliminar-clave"
                  type="password"
                  autoComplete="current-password"
                  maxLength={72}
                  value={clave}
                  onChange={(event) => setClave(event.target.value)}
                  className="mt-2 min-h-12 w-full rounded-xl border border-sand-300 px-4 focus:border-ink-700 focus:outline-none focus:ring-4 focus:ring-ink-100"
                />
                <label htmlFor="eliminar-palabra" className="mt-4 block text-sm font-medium text-sand-800">
                  Escribe {PALABRA} para confirmar
                </label>
                <input
                  id="eliminar-palabra"
                  type="text"
                  autoComplete="off"
                  value={palabra}
                  onChange={(event) => setPalabra(event.target.value)}
                  className="mt-2 min-h-12 w-full rounded-xl border border-sand-300 px-4 focus:border-ink-700 focus:outline-none focus:ring-4 focus:ring-ink-100"
                />
                {error && (
                  <p className="mt-4 rounded-xl border border-hint-200 bg-hint-50 p-3 text-sm text-hint-900" role="alert">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={!listo || eliminando}
                  className="mt-6 min-h-12 w-full rounded-xl bg-red-700 px-5 font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {eliminando ? "Eliminando…" : "Eliminar mi cuenta definitivamente"}
                </button>
              </form>
            </>
          )}
        </section>
      </main>
    </div>
  )
}
