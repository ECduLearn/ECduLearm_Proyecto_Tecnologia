-- ==============================================================================
-- ECduLearn · Eliminación de la cuenta por el propio docente
-- Archivo: supabase/migrations/20261128_eliminar_cuenta_docente.sql
--
-- Migración para bases que ya tienen schema.sql v2. La misma definición vive en
-- schema.sql, que sigue siendo la fuente de verdad. No borra nada al aplicarse.
--
-- Se elimina: acceso, perfil, planificaciones y ejercicios privados sin usar.
-- Se conserva sin autor: aulas (cerradas), ejercicios usados o públicos y resultados anónimos.
-- Todo queda a nombre de un único registro inactivo por colegio, «Cuenta eliminada», para que
-- los reportes sigan cuadrando sin poder saber de quién era cada aula.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_eliminar_cuenta_docente(p_auth_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_usuario public.usuarios_institucionales%ROWTYPE;
    v_archivo uuid;
    v_plan    uuid;
    v_correo  text;
BEGIN
    -- El bloqueo impide que se creen aulas o ejercicios suyos mientras se elimina
    SELECT * INTO v_usuario
      FROM public.usuarios_institucionales u
     WHERE u.auth_user_id = p_auth_user_id
       FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Usuario no encontrado' USING ERRCODE = 'P0002';
    END IF;
    IF v_usuario.rol <> 'DOCENTE' THEN
        RAISE EXCEPTION 'Solo un docente puede eliminar su cuenta' USING ERRCODE = '42501';
    END IF;

    -- Registro «Cuenta eliminada» del colegio: inactivo, sin acceso y compartido
    v_correo := 'cuenta-eliminada+' || v_usuario.institucion_id || '@cuentas.invalid';
    INSERT INTO public.usuarios_institucionales (institucion_id, nombre_completo, email_institucional, rol, activo)
    VALUES (v_usuario.institucion_id, 'Cuenta eliminada', v_correo, 'DOCENTE', FALSE)
    ON CONFLICT (email_institucional) DO NOTHING;
    SELECT u.id INTO v_archivo
      FROM public.usuarios_institucionales u
     WHERE u.email_institucional = v_correo;

    -- Las guías usadas por un aula conservan solo curso y asignatura, que el reporte necesita
    DELETE FROM public.planificacion_ejercicios pe
     USING public.planificaciones_erca p
     WHERE p.id = pe.planificacion_id AND p.docente_id = v_usuario.id;
    DELETE FROM public.planificaciones_erca p
     WHERE p.docente_id = v_usuario.id
       AND NOT EXISTS (SELECT 1 FROM public.aulas_virtuales a WHERE a.planificacion_id = p.id);
    UPDATE public.planificaciones_erca p
       SET docente_id = v_archivo,
           titulo_guia = 'Guía archivada',
           destreza_dcd = 'Archivado',
           fase_experiencia = 'Archivado',
           fase_reflexion = 'Archivado',
           fase_conceptualizacion = 'Archivado',
           fase_aplicacion_texto = 'Archivado',
           archivo_silabo_url = NULL
     WHERE p.docente_id = v_usuario.id;

    -- Un aula sin guía toma la asignatura del perfil del docente: se guarda antes de borrarlo
    IF v_usuario.asignatura_principal_id IS NOT NULL
       AND EXISTS (SELECT 1 FROM public.aulas_virtuales a
                    WHERE a.docente_id = v_usuario.id AND a.planificacion_id IS NULL) THEN
        INSERT INTO public.planificaciones_erca (
            docente_id, titulo_guia, curso_bgu, asignatura_id, destreza_dcd,
            fase_experiencia, fase_reflexion, fase_conceptualizacion, fase_aplicacion_texto)
        VALUES (v_archivo, 'Guía archivada', '2do BGU', v_usuario.asignatura_principal_id, 'Archivado',
                'Archivado', 'Archivado', 'Archivado', 'Archivado')
        RETURNING id INTO v_plan;
        UPDATE public.aulas_virtuales a
           SET planificacion_id = v_plan
         WHERE a.docente_id = v_usuario.id AND a.planificacion_id IS NULL;
    END IF;

    UPDATE public.aulas_virtuales a
       SET docente_id = v_archivo, titulo_sesion = 'Aula archivada', activa = FALSE
     WHERE a.docente_id = v_usuario.id;

    DELETE FROM public.ejercicios_pisa e
     WHERE e.docente_creador_id = v_usuario.id
       AND NOT e.es_publico
       AND NOT EXISTS (SELECT 1 FROM public.aula_ejercicios ae WHERE ae.ejercicio_id = e.id)
       AND NOT EXISTS (SELECT 1 FROM public.planificacion_ejercicios pe WHERE pe.ejercicio_id = e.id)
       AND NOT EXISTS (SELECT 1 FROM public.intentos_y_bloqueos_ejercicio i WHERE i.ejercicio_id = e.id);
    UPDATE public.ejercicios_pisa e
       SET docente_creador_id = v_archivo
     WHERE e.docente_creador_id = v_usuario.id;

    DELETE FROM public.usuarios_institucionales u WHERE u.id = v_usuario.id;

    -- El registro compartido solo se queda si guarda algo
    IF NOT EXISTS (SELECT 1 FROM public.aulas_virtuales a WHERE a.docente_id = v_archivo)
       AND NOT EXISTS (SELECT 1 FROM public.ejercicios_pisa e WHERE e.docente_creador_id = v_archivo)
       AND NOT EXISTS (SELECT 1 FROM public.planificaciones_erca p WHERE p.docente_id = v_archivo) THEN
        DELETE FROM public.usuarios_institucionales u WHERE u.id = v_archivo;
    END IF;

    -- En la misma transacción: si la cuenta de acceso no se puede borrar, no se borra nada
    DELETE FROM auth.users au WHERE au.id = p_auth_user_id;
END;
$$;

-- Solo el servidor (api/usuarios), después de comprobar la contraseña
REVOKE ALL ON FUNCTION public.fn_eliminar_cuenta_docente(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_eliminar_cuenta_docente(uuid) TO service_role;

COMMIT;
