import { EQUIPO_ACUERDO, TUTOR_ACUERDO } from "@/models/acuerdoDocente"

function Correo({ correo }: { correo: string }) {
  return (
    <a href={`mailto:${correo}`} className="text-ink-700 underline underline-offset-2 [overflow-wrap:anywhere] hover:text-ink-950">
      {correo}
    </a>
  )
}

// Texto del acuerdo: lo comparten el primer ingreso y la consulta desde el panel docente
export default function TextoAcuerdoDocente() {
  return (
    <div className="mt-4 space-y-4 text-[0.9375rem] leading-relaxed text-sand-700">
      <p>ECduLearn es un proyecto académico estudiantil en versión beta.</p>
      <p>
        Profesor tutor: {TUTOR_ACUERDO.nombre} · <Correo correo={TUTOR_ACUERDO.correo} />
      </p>
      <div>
        <p>Equipo:</p>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          {EQUIPO_ACUERDO.map((p) => (
            <li key={p.correo}>
              {p.nombre} · <Correo correo={p.correo} />
            </li>
          ))}
        </ul>
      </div>
      <p>
        Guardamos los datos de tu cuenta (nombre, correo, rol, asignatura y último acceso) y el contenido que
        creas (ejercicios, planificaciones y aulas) solo para que la app funcione. Tus textos se procesan con
        Google Gemini fuera del Ecuador.
      </p>
      <p>Puedes borrar tu cuenta cuando quieras en Ajustes.</p>
    </div>
  )
}
