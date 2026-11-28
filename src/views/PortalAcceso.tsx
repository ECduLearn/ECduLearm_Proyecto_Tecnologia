import { FormEvent, useState } from "react"
import { authController, estudianteSocraticoController } from "@/services/dbService"
import AcuerdoEstudianteDialog from "@/components/AcuerdoEstudianteDialog"
import type { VersionAcuerdoEstudiante } from "@/models/acuerdoEstudiante"
import PortalIcon, { Brand } from "@/components/PortalIcon"

export default function PortalAcceso({
  onStudentEnter,

  onTeacherEnter,

  onAdminEnter,

  onCambiarClave,

  onBackToLanding,

  initialLoginOpen = false,
}: {
  onStudentEnter: () => void

  onTeacherEnter: () => void

  onAdminEnter?: () => void

  onCambiarClave: () => void

  onBackToLanding?: () => void

  // true cuando el docente llega desde «Entrar como docente» de la landing
  initialLoginOpen?: boolean
}) {
  const [pin, setPin] = useState("")

  const [loginOpen, setLoginOpen] = useState(initialLoginOpen)

  const [pinError, setPinError] = useState("")

  const [pinLoading, setPinLoading] = useState(false)

  // Estados de Login Docente

  const [teacherEmail, setTeacherEmail] = useState("")

  const [teacherPassword, setTeacherPassword] = useState("")

  const [loginLoading, setLoginLoading] = useState(false)

  const [loginError, setLoginError] = useState("")

  // PIN escrito que espera a que el estudiante acepte el acuerdo
  const [pinPorAceptar, setPinPorAceptar] = useState<string | null>(null)

  const enterSession = (event: FormEvent) => {
    event.preventDefault()

    if (pinLoading) return

    const cleanPin = pin.trim().replace(/\s+/g, "").toUpperCase()

    if (!/^[A-Z0-9]{6}$/.test(cleanPin)) {
      setPinError("El PIN tiene 6 letras o números. Revisa el que te dio tu docente.")

      return
    }

    setPinError("")

    setPinPorAceptar(cleanPin)
  }

  const ingresar = async (cleanPin: string, acuerdo: VersionAcuerdoEstudiante) => {
    setPinPorAceptar(null)

    setPinLoading(true)

    try {
      const resultado = await estudianteSocraticoController.ingresarConPin(cleanPin, acuerdo)

      if (resultado.estado === "no_encontrada") {
        setPinError(
          `No encontramos una clase con el PIN ${cleanPin}. Revísalo con tu docente.`,
        )
      } else if (resultado.estado === "aula_llena") {
        setPinError("Esta clase ya está completa. Avísale a tu docente.")
      } else {
        localStorage.setItem("ecdulearm_active_pin", cleanPin)

        onStudentEnter()
      }
    } catch {
      setPinError("No pudimos revisar el PIN. Revisa tu internet y vuelve a intentarlo.")
    } finally {
      setPinLoading(false)
    }
  }

  const handleTeacherLogin = async (event: FormEvent) => {
    event.preventDefault()

    setLoginLoading(true)

    setLoginError("")

    try {
      const res = await authController.loginDocente(
        teacherEmail,
        teacherPassword,
      )

      if (res.success) {
        setLoginOpen(false)

        if (res.user?.debeCambiarClave) {
          onCambiarClave()
        } else if (res.user?.role === "admin" && onAdminEnter) {
          onAdminEnter()
        } else {
          onTeacherEnter()
        }
      } else {
        setLoginError(res.message)
      }
    } catch {
      setLoginError(
        "No pudimos conectarnos para revisar tus datos. Revisa tu internet y vuelve a intentarlo.",
      )
    } finally {
      setLoginLoading(false)
    }
  }

  return (
    <div className="ui-view relative min-h-screen overflow-hidden bg-sand-50 text-sand-950 font-sans">
      <div className="pointer-events-none absolute right-0 top-0 h-96 w-96 rounded-full bg-ink-100/70 blur-3xl" />
      <header className="relative z-10 flex items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBackToLanding}
            className="rounded-xl text-left transition hover:opacity-85 focus:outline-none focus:ring-2 focus:ring-ink-400"
            title="Volver a Inicio"
          >
            <Brand dark />
          </button>
          {onBackToLanding && (
            <button
              type="button"
              onClick={onBackToLanding}
              className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-sand-200 bg-sand-50 px-2.5 py-1 text-xs font-semibold text-sand-600 transition hover:bg-sand-100 hover:text-sand-900"
            >
              <span>←</span>
              <span>Inicio</span>
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setLoginError("")

            setLoginOpen(true)
          }}
          className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-sand-600 transition hover:bg-sand-100 hover:text-ink-950 focus:outline-none focus:ring-4 focus:ring-ink-100"
        >
          <PortalIcon name="lock" className="size-4" />
          Acceso Docentes
        </button>
      </header>

      <main className="relative z-10 grid min-h-[calc(100vh-10rem)] place-items-center px-5 py-12">
        <div className="w-full max-w-xl text-center">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-ink-800 text-white shadow-sm">
            <PortalIcon name="arrow" className="size-6" />
          </span>
          <p className="mt-6 text-sm font-bold uppercase tracking-[0.18em] text-ink-800">
            Acceso para estudiantes
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-sand-950 sm:text-4xl">
            ¿Cuál es el código de tu clase?
          </h1>
          <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-sand-600">
            Escribe el PIN que compartió tu docente. No necesitas cuenta ni
            datos personales.
          </p>

          <form
            onSubmit={enterSession}
            className="mt-9 rounded-2xl border border-sand-300 bg-white p-3 text-left shadow-lg shadow-sand-900/5 sm:flex sm:items-center sm:gap-3"
          >
            <label htmlFor="class-pin" className="sr-only">
              PIN o enlace de la clase
            </label>
            <div className="flex min-h-14 flex-1 items-center gap-3 px-3">
              <PortalIcon
                name="link"
                className="size-5 shrink-0 text-ink-800"
              />
              <input
                id="class-pin"
                value={pin}
                disabled={pinLoading}
                onChange={(event) => {
                  setPin(event.target.value.toUpperCase())

                  setPinError("")
                }}
                placeholder="Ej. ABC123"
                maxLength={7}
                autoCapitalize="characters"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-base font-semibold text-sand-900 outline-none placeholder:font-normal placeholder:text-sand-400 uppercase tracking-wider"
                autoComplete="off"
              />
            </div>
            <button
              type="submit"
              disabled={pinLoading}
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-ink-950 px-6 text-sm font-bold text-white transition hover:bg-ink-900 focus:outline-none focus:ring-4 focus:ring-ink-200 sm:w-auto disabled:opacity-60"
            >
              {pinLoading ? (
                <span>Buscando tu clase…</span>
              ) : (
                <>
                  <span>Entrar a la clase</span>
                  <PortalIcon name="arrow" className="size-4" />
                </>
              )}
            </button>
          </form>

          {pinError && (
            <div
              className="mt-4 rounded-xl border border-hint-300 bg-hint-50 p-3 text-sm font-medium text-hint-900 text-left"
              role="alert"
            >
              <p className="flex items-center gap-2">
                <span>⚠️</span>
                <span>{pinError}</span>
              </p>
            </div>
          )}

          <div className="mt-8 border-t border-sand-300 pt-5">
            <p className="flex items-center justify-center gap-2 text-sm font-semibold text-ink-900">
              <PortalIcon name="shield" className="size-5 text-ink-800" />
              Tu privacidad primero
            </p>
            <p className="mt-2 text-center text-xs leading-relaxed text-sand-600">
              Tu colegio administra esta experiencia. No solicitamos nombres,
              correos ni teléfonos a menores de edad.
            </p>
          </div>
        </div>
      </main>

      <footer className="relative z-10 px-5 pb-6 text-center text-xs text-sand-500">
        Tu colegio administra esta experiencia. ECduLearn no solicita datos
        personales ni crea perfiles de estudiantes.
      </footer>

      {pinPorAceptar && (
        <AcuerdoEstudianteDialog
          onContinuar={(version) => ingresar(pinPorAceptar, version)}
          onSalir={() => setPinPorAceptar(null)}
        />
      )}

      {loginOpen && (
        <div className="ui-view fixed inset-0 z-50 grid place-items-center bg-sand-950/50 p-4 backdrop-blur-sm">
          <button
            type="button"
            className="absolute inset-0"
            onClick={() => setLoginOpen(false)}
            aria-label="Cerrar acceso docente"
          />
          <section
            className="ui-pop relative w-full max-w-md rounded-2xl border border-sand-300 bg-sand-50 p-6 shadow-2xl sm:p-8"
            role="dialog"
            aria-modal="true"
            aria-labelledby="teacher-login-title"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="grid size-11 place-items-center rounded-xl bg-ink-950 text-white">
                  <PortalIcon name="lock" className="size-5" />
                </span>
                <h2
                  id="teacher-login-title"
                  className="mt-5 text-2xl font-bold text-sand-950"
                >
                  Acceso institucional
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-sand-600">
                  Entra con el correo y la contraseña que te dio tu colegio.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLoginOpen(false)}
                className="grid size-11 shrink-0 place-items-center rounded-xl text-sand-500 hover:bg-sand-100 focus:outline-none focus:ring-4 focus:ring-ink-100"
                aria-label="Cerrar"
              >
                <PortalIcon name="x" />
              </button>
            </div>

            {loginError && (
              <div
                className="mt-4 rounded-xl border border-hint-300 bg-hint-50 p-3 text-xs font-semibold text-hint-900"
                role="alert"
              >
                ⚠️ {loginError}
              </div>
            )}

            <form className="mt-6 space-y-4" onSubmit={handleTeacherLogin}>
              <div>
                <label
                  htmlFor="institutional-email"
                  className="text-xs font-bold uppercase tracking-wider text-sand-700"
                >
                  Correo institucional
                </label>
                <input
                  id="institutional-email"
                  type="email"
                  required
                  value={teacherEmail}
                  onChange={(e) => setTeacherEmail(e.target.value)}
                  placeholder="nombre@colegio.edu.ec"
                  autoComplete="username"
                  className="mt-1.5 min-h-12 w-full rounded-xl border border-sand-300 bg-white px-4 text-sm text-sand-900 outline-none placeholder:text-sand-400 focus:border-ink-700 focus:ring-4 focus:ring-ink-100"
                />
              </div>
              <div>
                <label
                  htmlFor="teacher-password"
                  className="text-xs font-bold uppercase tracking-wider text-sand-700"
                >
                  Contraseña
                </label>
                <input
                  id="teacher-password"
                  type="password"
                  required
                  value={teacherPassword}
                  onChange={(e) => setTeacherPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="mt-1.5 min-h-12 w-full rounded-xl border border-sand-300 bg-white px-4 text-sm text-sand-900 outline-none placeholder:text-sand-400 focus:border-ink-700 focus:ring-4 focus:ring-ink-100"
                />
              </div>
              <button
                type="submit"
                disabled={loginLoading}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink-950 px-5 text-sm font-bold text-white transition hover:bg-ink-900 focus:outline-none focus:ring-4 focus:ring-ink-200 disabled:opacity-60"
              >
                {loginLoading ? (
                  <span>Entrando…</span>
                ) : (
                  <>
                    <span>Ingresar al panel</span>
                    <PortalIcon name="arrow" className="size-4" />
                  </>
                )}
              </button>

            </form>
          </section>
        </div>
      )}
    </div>
  )
}
