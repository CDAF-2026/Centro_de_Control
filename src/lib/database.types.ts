// Tipos de la base de datos del Centro de Control CDAF.
// NOTA: mantenidos a mano por ahora (gen types vía CLI requiere Docker o un
// SUPABASE_ACCESS_TOKEN del proyecto). Formato compatible con `supabase gen types`.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type AppRole =
  | "superadmin"
  | "coord_admin"
  | "coord_deportivo"
  | "recepcion"
  | "profesor"
  /** Maneja los torneos y nada más: eventos (control total) + notas. Migración 0068. */
  | "gestion_eventos"
  /** El vigilante: abre y cierra el club. NO ve ningún módulo, solo marca su turno. Migración 0078. */
  | "seguridad"
  /** NO es una persona: es el PC de recepción. Solo pinta la pantalla de marcar turno. Migración 0078. */
  | "quiosco";

export type ClienteEstado = "activo" | "retirado";

/** Tipo del documento de identidad. Desde EasyCancha: NI→CC, PP→PP.
 *  RC = registro civil (< 7 años) · TI = tarjeta de identidad (7–17) ·
 *  CC = cédula (18+) · CE/PP/PPT = extranjeros · NIT = jurídica. */
export type TipoDocumento = "CC" | "TI" | "CE" | "PP" | "NIT" | "PPT" | "RC";

/** Grupo sanguíneo (ABO × Rh). Lista cerrada. */
export type Rh = "O+" | "O-" | "A+" | "A-" | "B+" | "B-" | "AB+" | "AB-";

/** Tipo de quien recibe la factura. */
export type FacturaTipo = "natural" | "juridica";

export type ClienteDocumentoTipo = "consentimiento" | "certificado_medico" | "otro";
/** Registro público y consentimiento digital (1-oct-2026). */
export type RegistroTipo = "datos" | "consentimiento";
export type RegistroEstado = "recibida" | "aplicada" | "en_revision" | "rechazada" | "expirada";
export type CambioEstado = "pendiente" | "aprobado" | "rechazado";
export type FirmaEstado = "asignada" | "pendiente_asignar" | "anulada";
export type FirmaMetodo = "dibujada" | "escrita";
/** De dónde salió un documento de la ficha: lo subió el personal o lo generó una firma. */
export type DocumentoOrigen = "subido" | "firma_digital";
export type EmpleadoDocumentoTipo = "contrato" | "hoja_vida" | "otro";

export type Deporte = "tenis" | "padel";
/** Papel del acudiente en la familia (ficha unificada, 1-oct-2026). */
export type AcudienteRol = "padre" | "madre" | "otro";
/** Las academias son 4 fijas: categoría × deporte. No es un enum de Postgres, es un CHECK. */
export type AcademiaCategoria = "recreativa" | "competencia";
/** Niveles nuevos de academia (ago-2026). Reemplazan a los de bola y a principiantes/iniciados. */
export type ClaseTipo = "academia" | "individual";
export type ClaseEstado = "programada" | "realizada" | "cancelada" | "no_show";
export type PaqueteEstado = "activo" | "agotado" | "vencido" | "anulado";
export type ServicioCategoriaSaldo = "academia" | "paquete" | "particular";
export type PagoEstado = "sin_asignar" | "asignado";
export type CompensacionTipo = "por_clase" | "fijo_comision" | "fisico";
export type AsistenciaEstado = "presente" | "ausente" | "excusa_medica" | "reposicion";
export type NotaPrioridad = "normal" | "alta";
export type NotaEstado = "pendiente" | "resuelta";
export type ReglaConcepto = "clase_particular" | "paquete" | "academia" | "siigo" | "clase" | "salario";
export type ReglaMetodo =
  | "pct_facturado"
  | "fijo_por_clase"
  | "escalonado_asistentes"
  | "por_alumno"
  | "pct_siigo_servicio"
  | "salario_fijo"
  | "comision_umbral";
/** Un escalón del método `escalonado_asistentes`: desde `min` asistentes, se cobra `valor`. */
export type ReglaEscalon = { min: number; valor: number };

/** De dónde salió el turno. `ajuste` = lo creó o corrigió el superadministrador. */
export type TurnoOrigen = "app" | "quiosco" | "ajuste";

/** Las cuatro marcaciones del día. */
export type TurnoAccion = "entrada" | "salida" | "pausa_inicio" | "pausa_fin";

/**
 * Minutos trabajados de una persona en UN día, ya clasificados según la
 * normativa laboral colombiana (migración 0081).
 *
 * Van en MINUTOS, no en horas: son exactos y la pantalla los formatea. Y van por
 * día —no por semana— para que el reporte pueda sumar cualquier periodo sin
 * recalcular; cada minuto ya se clasificó teniendo en cuenta la semana completa
 * a la que pertenece, que es lo que decide el tope de las 42 h.
 */
export type TurnoHoras = {
  perfil_id: string;
  dia: string;
  /** Lunes de la semana a la que pertenece el día. */
  semana: string;
  diurnas: number;
  /** 7 p.m. a 6 a.m., recargo del 35%. */
  nocturnas: number;
  /** Recargo del 25%. */
  extra_diurnas: number;
  /** Recargo del 75%. */
  extra_nocturnas: number;
  /** Domingo o festivo, recargo del 90%. Los recargos se acumulan si además es de noche. */
  dom_diurnas: number;
  dom_nocturnas: number;
  dom_extra_diurnas: number;
  dom_extra_nocturnas: number;
  total: number;
};

/** Un turno con sus minutos ya descontado el almuerzo. */
export type TurnoListado = {
  id: number;
  perfil_id: string;
  dia: string;
  inicio_el: string;
  fin_el: string | null;
  /** null = turno todavía abierto. */
  minutos: number | null;
  minutos_pausa: number;
  n_pausas: number;
  pausa_abierta: boolean;
  foto_inicio_path: string | null;
  foto_fin_path: string | null;
  origen: TurnoOrigen;
  ajustado_por: string | null;
  ajuste_motivo: string | null;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          role: AppRole;
          nombre: string | null;
          telefono: string | null;
          documento: string | null;
          avatar_path: string | null;
          activo: boolean;
          /** Registra entrada y salida por horas. Solo lo mueve el superadministrador. */
          marca_turno: boolean;
          /** Deportes que dicta. Vacío = sin marcar. Solo lo mueve el superadministrador. */
          deportes: Deporte[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          role?: AppRole;
          nombre?: string | null;
          telefono?: string | null;
          documento?: string | null;
          avatar_path?: string | null;
          activo?: boolean;
          marca_turno?: boolean;
          deportes?: Deporte[];
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          role?: AppRole;
          nombre?: string | null;
          telefono?: string | null;
          documento?: string | null;
          avatar_path?: string | null;
          activo?: boolean;
          marca_turno?: boolean;
          deportes?: Deporte[];
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profesor_valor_clase: {
        Row: {
          id: number;
          profesor_id: string;
          valor: number;
          vigente_desde: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          profesor_id: string;
          valor: number;
          vigente_desde?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          profesor_id?: string;
          valor?: number;
          vigente_desde?: string;
          created_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      profesor_compensacion: {
        Row: {
          profesor_id: string;
          tipo: CompensacionTipo;
          pct_clase: number;
          salario_fijo: number;
          pago_asistencia: number;
          comision_quincenal: number;
          valor_alumno_academia: number;
          updated_at: string;
        };
        Insert: {
          profesor_id: string;
          tipo?: CompensacionTipo;
          pct_clase?: number;
          salario_fijo?: number;
          pago_asistencia?: number;
          comision_quincenal?: number;
          valor_alumno_academia?: number;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profesor_compensacion"]["Insert"]>;
        Relationships: [];
      };
      profesor_regla: {
        Row: {
          id: number;
          profesor_id: string;
          nombre: string;
          concepto: ReglaConcepto;
          metodo: ReglaMetodo;
          pct: number;
          valor: number;
          servicio_id: number | null;
          escalones: ReglaEscalon[] | null;
          dias: number[] | null;
          hora_desde: string | null;
          hora_hasta: string | null;
          umbral: number | null;
          orden: number;
          activo: boolean;
          /** Primer día en que paga (ver 20260924160000_reglas_vigencia.sql). */
          vigente_desde: string;
          /** Último día en que paga; null = sigue vigente. */
          vigente_hasta: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          profesor_id: string;
          nombre: string;
          concepto: ReglaConcepto;
          metodo: ReglaMetodo;
          pct?: number;
          valor?: number;
          servicio_id?: number | null;
          escalones?: ReglaEscalon[] | null;
          dias?: number[] | null;
          hora_desde?: string | null;
          hora_hasta?: string | null;
          umbral?: number | null;
          orden?: number;
          activo?: boolean;
          vigente_desde?: string;
          vigente_hasta?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profesor_regla"]["Insert"]>;
        Relationships: [];
      };
      easycancha_profesor_alias: {
        Row: {
          clave: string;
          profesor_id: string;
          created_at: string;
        };
        Insert: {
          clave: string;
          profesor_id: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["easycancha_profesor_alias"]["Insert"]>;
        Relationships: [];
      };
      acudientes: {
        Row: {
          id: number;
          nombre: string;
          documento: string | null;
          telefono: string | null;
          email: string | null;
          parentesco: string | null;
          /** Ficha a la que pertenece. El principal es además `clientes.acudiente_id`. */
          cliente_id: number | null;
          rol: AcudienteRol;
          created_at: string;
        };
        Insert: {
          id?: number;
          nombre: string;
          documento?: string | null;
          telefono?: string | null;
          email?: string | null;
          parentesco?: string | null;
          cliente_id?: number | null;
          rol?: AcudienteRol;
          created_at?: string;
        };
        Update: {
          id?: number;
          nombre?: string;
          documento?: string | null;
          telefono?: string | null;
          email?: string | null;
          parentesco?: string | null;
          cliente_id?: number | null;
          rol?: AcudienteRol;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "acudientes_cliente_id_fkey";
            columns: ["cliente_id"];
            isOneToOne: false;
            referencedRelation: "clientes";
            referencedColumns: ["id"];
          },
        ];
      };
      cliente_miembros: {
        Row: {
          id: number;
          cliente_id: number;
          nombres: string;
          apellidos: string;
          fecha_nacimiento: string | null;
          lugar_nacimiento: string | null;
          documento: string | null;
          tipo_documento: TipoDocumento | null;
          eps: string | null;
          rh: Rh | null;
          deportes: Deporte[];
          es_titular: boolean;
          activo: boolean;
          created_at: string;
        };
        Insert: {
          id?: number;
          cliente_id: number;
          nombres: string;
          apellidos: string;
          fecha_nacimiento?: string | null;
          lugar_nacimiento?: string | null;
          documento?: string | null;
          tipo_documento?: TipoDocumento | null;
          eps?: string | null;
          rh?: Rh | null;
          deportes?: Deporte[];
          es_titular?: boolean;
          activo?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["cliente_miembros"]["Insert"]>;
        Relationships: [];
      };
      clientes: {
        Row: {
          id: number;
          nombres: string;
          apellidos: string;
          documento: string | null;
          tipo_documento: TipoDocumento | null;
          eps: string | null;
          rh: Rh | null;
          fecha_nacimiento: string | null;
          lugar_nacimiento: string | null;
          es_menor: boolean;
          celular: string | null;
          email: string | null;
          direccion: string | null;
          emergencia_nombre: string | null;
          emergencia_celular: string | null;
          emergencia_parentesco: string | null;
          emergencia_documento: string | null;
          emergencia_email: string | null;
          factura_a_nombre: string | null;
          factura_a_nit: string | null;
          factura_tipo: FacturaTipo | null;
          factura_email: string | null;
          acudiente_id: number | null;
          deportes: Deporte[];
          estado: ClienteEstado;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          nombres: string;
          apellidos: string;
          documento?: string | null;
          tipo_documento?: TipoDocumento | null;
          eps?: string | null;
          rh?: Rh | null;
          fecha_nacimiento?: string | null;
          lugar_nacimiento?: string | null;
          es_menor?: boolean;
          celular?: string | null;
          email?: string | null;
          direccion?: string | null;
          emergencia_nombre?: string | null;
          emergencia_celular?: string | null;
          emergencia_parentesco?: string | null;
          emergencia_documento?: string | null;
          emergencia_email?: string | null;
          factura_a_nombre?: string | null;
          factura_a_nit?: string | null;
          factura_tipo?: FacturaTipo | null;
          factura_email?: string | null;
          acudiente_id?: number | null;
          deportes?: Deporte[];
          estado?: ClienteEstado;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: number;
          nombres?: string;
          apellidos?: string;
          documento?: string | null;
          tipo_documento?: TipoDocumento | null;
          eps?: string | null;
          rh?: Rh | null;
          fecha_nacimiento?: string | null;
          lugar_nacimiento?: string | null;
          es_menor?: boolean;
          celular?: string | null;
          email?: string | null;
          direccion?: string | null;
          emergencia_nombre?: string | null;
          emergencia_celular?: string | null;
          emergencia_parentesco?: string | null;
          emergencia_documento?: string | null;
          emergencia_email?: string | null;
          factura_a_nombre?: string | null;
          factura_a_nit?: string | null;
          factura_tipo?: FacturaTipo | null;
          factura_email?: string | null;
          acudiente_id?: number | null;
          deportes?: Deporte[];
          estado?: ClienteEstado;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clientes_acudiente_id_fkey";
            columns: ["acudiente_id"];
            referencedRelation: "acudientes";
            referencedColumns: ["id"];
          },
        ];
      };
      empleado_documentos: {
        Row: {
          id: number;
          empleado_id: string;
          tipo: EmpleadoDocumentoTipo;
          nombre_archivo: string;
          storage_path: string;
          uploaded_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          empleado_id: string;
          tipo?: EmpleadoDocumentoTipo;
          nombre_archivo: string;
          storage_path: string;
          uploaded_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          empleado_id?: string;
          tipo?: EmpleadoDocumentoTipo;
          nombre_archivo?: string;
          storage_path?: string;
          uploaded_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      cliente_documentos: {
        Row: {
          id: number;
          cliente_id: number;
          /** De qué persona de la ficha es (null = de la familia). */
          miembro_id: number | null;
          tipo: ClienteDocumentoTipo;
          nombre_archivo: string;
          storage_path: string;
          /** Bucket donde vive `storage_path`: cliente-docs (subidos) o consentimientos (firmas). */
          bucket: string;
          origen: DocumentoOrigen;
          uploaded_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          cliente_id: number;
          miembro_id?: number | null;
          tipo?: ClienteDocumentoTipo;
          nombre_archivo: string;
          storage_path: string;
          bucket?: string;
          origen?: DocumentoOrigen;
          uploaded_by?: string | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          cliente_id?: number;
          miembro_id?: number | null;
          tipo?: ClienteDocumentoTipo;
          nombre_archivo?: string;
          storage_path?: string;
          bucket?: string;
          origen?: DocumentoOrigen;
          uploaded_by?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      // Datos de facturación ADICIONALES de una ficha (21-oct-2026). El primero vive en
      // clientes.factura_*; estos son los demás. Un NIT, una ficha (índice único en `nit`).
      cliente_facturacion_extra: {
        Row: {
          id: number;
          cliente_id: number;
          nit: string;
          nombre: string | null;
          tipo: FacturaTipo | null;
          email: string | null;
          created_at: string;
          created_by: string | null;
        };
        Insert: {
          cliente_id: number;
          nit: string;
          nombre?: string | null;
          tipo?: FacturaTipo | null;
          email?: string | null;
          created_at?: string;
          created_by?: string | null;
        };
        Update: {
          cliente_id?: number;
          nit?: string;
          nombre?: string | null;
          tipo?: FacturaTipo | null;
          email?: string | null;
        };
        Relationships: [];
      };
      // ─── Registro público y consentimiento digital (1-oct-2026) ───
      // Ninguna de estas tablas tiene privilegios para anon/authenticated salvo
      // los SELECT que dan sus políticas: se escriben solo por RPC o service_role.
      consentimiento_version: {
        Row: {
          id: number;
          codigo: string;
          titulo: string;
          texto: string;
          texto_sha256: string;
          vigente_desde: string | null;
          vigente_hasta: string | null;
          creado_por: string | null;
          created_at: string;
          /** 'menores' (firma el acudiente) | 'adultos' (firma en nombre propio). Una vigente por público. */
          publico: string;
        };
        Insert: {
          id?: number;
          codigo: string;
          publico?: string;
          titulo: string;
          texto: string;
          texto_sha256?: string;
          vigente_desde?: string | null;
          vigente_hasta?: string | null;
          creado_por?: string | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          codigo?: string;
          publico?: string;
          titulo?: string;
          texto?: string;
          texto_sha256?: string;
          vigente_desde?: string | null;
          vigente_hasta?: string | null;
          creado_por?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      registro_sesion: {
        Row: {
          id: string;
          firmante: Json | null;
          miembros: Json;
          cerrada: boolean;
          created_at: string;
          expira_el: string;
        };
        Insert: {
          id?: string;
          firmante?: Json | null;
          miembros?: Json;
          cerrada?: boolean;
          created_at?: string;
          expira_el?: string;
        };
        Update: {
          id?: string;
          firmante?: Json | null;
          miembros?: Json;
          cerrada?: boolean;
          created_at?: string;
          expira_el?: string;
        };
        Relationships: [];
      };
      registro_solicitud: {
        Row: {
          id: string;
          sesion_id: string | null;
          tipo: RegistroTipo;
          estado: RegistroEstado;
          payload: Json | null;
          resultado: Json | null;
          cliente_id: number | null;
          miembro_id: number | null;
          ip_hash: string | null;
          user_agent: string | null;
          revisada_por: string | null;
          revisada_el: string | null;
          nota_revision: string | null;
          created_at: string;
          expira_el: string;
        };
        Insert: {
          id?: string;
          sesion_id?: string | null;
          tipo: RegistroTipo;
          estado?: RegistroEstado;
          payload?: Json | null;
          resultado?: Json | null;
          cliente_id?: number | null;
          miembro_id?: number | null;
          ip_hash?: string | null;
          user_agent?: string | null;
          revisada_por?: string | null;
          revisada_el?: string | null;
          nota_revision?: string | null;
          created_at?: string;
          expira_el?: string;
        };
        Update: {
          id?: string;
          sesion_id?: string | null;
          tipo?: RegistroTipo;
          estado?: RegistroEstado;
          payload?: Json | null;
          resultado?: Json | null;
          cliente_id?: number | null;
          miembro_id?: number | null;
          ip_hash?: string | null;
          user_agent?: string | null;
          revisada_por?: string | null;
          revisada_el?: string | null;
          nota_revision?: string | null;
          created_at?: string;
          expira_el?: string;
        };
        Relationships: [];
      };
      registro_cambio: {
        Row: {
          id: number;
          solicitud_id: string;
          cliente_id: number;
          campo: string;
          valor_actual: string | null;
          valor_nuevo: string | null;
          estado: CambioEstado;
          decidido_por: string | null;
          decidido_el: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          solicitud_id: string;
          cliente_id: number;
          campo: string;
          valor_actual?: string | null;
          valor_nuevo?: string | null;
          estado?: CambioEstado;
          decidido_por?: string | null;
          decidido_el?: string | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          solicitud_id?: string;
          cliente_id?: number;
          campo?: string;
          valor_actual?: string | null;
          valor_nuevo?: string | null;
          estado?: CambioEstado;
          decidido_por?: string | null;
          decidido_el?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      registro_intento: {
        Row: { id: number; ip_hash: string; created_at: string };
        Insert: { id?: number; ip_hash: string; created_at?: string };
        Update: { id?: number; ip_hash?: string; created_at?: string };
        Relationships: [];
      };
      consentimiento_firma: {
        Row: {
          id: string;
          solicitud_id: string | null;
          sesion_id: string | null;
          version_id: number;
          reglamento_version_id: number | null;
          /** Reglamento de Academias aceptado (solo firmas por menores, desde el documento de oct-2026). */
          academias_version_id: number | null;
          cliente_id: number | null;
          miembro_id: number | null;
          estado: FirmaEstado;
          firmante_nombre: string;
          firmante_documento: string;
          firmante_parentesco: string | null;
          firmante_celular: string | null;
          firmante_email: string | null;
          menor_nombre: string;
          menor_documento: string | null;
          menor_rh: string | null;
          eps: string | null;
          metodo: FirmaMetodo;
          /** Hora del servidor (now() de Postgres), nunca del celular. */
          firmado_el: string;
          ip: string | null;
          user_agent: string | null;
          firma_png_path: string | null;
          pdf_path: string | null;
          pdf_sha256: string | null;
          documento_id: number | null;
          anulada_por: string | null;
          anulada_el: string | null;
          motivo_anulacion: string | null;
          /** SÍ/NO del documento de oct-2026 (null en firmas anteriores). */
          autoriza_salud: boolean | null;
          autoriza_imagen: boolean | null;
          autoriza_informacion: boolean | null;
          created_at: string;
        };
        // Se escribe solo por RPC (consentimiento_firmar / _adjuntar / _anular).
        Insert: never;
        Update: never;
        Relationships: [];
      };
      academias: {
        Row: {
          id: number;
          codigo: string;
          nombre: string;
          deporte: Deporte;
          /** recreativa | competencia — las 4 academias fijas son categoría × deporte. */
          categoria: AcademiaCategoria | null;
          /** Servicio de Siigo con el que se factura. El ingreso sale de ahí, NO de `precio`. */
          servicio_id: number | null;
          /** Solo referencia para quien contesta el teléfono. NO se usa para calcular. */
          precio: number;
          matricula: number;
          activa: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          codigo: string;
          nombre: string;
          deporte: Deporte;
          categoria?: AcademiaCategoria | null;
          servicio_id?: number | null;
          precio?: number;
          matricula?: number;
          activa?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["academias"]["Insert"]>;
        Relationships: [];
      };
      /** Una celda del planeador del club: profesor + día + hora + duración.
       *  NO cuelga de una academia — recreativa/competencia es del NIÑO (ver
       *  `inscripciones`), porque en el planeador una misma clase mezcla las dos. */
      clase_semanal: {
        Row: {
          id: number;
          profesor_id: string;
          deporte: Deporte;
          dia_semana: number;
          hora_inicio: string;
          duracion_min: number;
          cancha: string | null;
          /** Clase de colegio (p. ej. "Montessori"): sin niños inscritos. */
          colegio: string | null;
          /** Desde qué fecha se le puede exigir esta clase (piso del cierre derivado). */
          vigente_desde: string;
          activa: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          profesor_id: string;
          deporte?: Deporte;
          dia_semana: number;
          hora_inicio: string;
          duracion_min: number;
          cancha?: string | null;
          colegio?: string | null;
          vigente_desde?: string;
          activa?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["clase_semanal"]["Insert"]>;
        Relationships: [];
      };
      /** Periodos en que las academias no dictan (vacaciones). `hasta` null = en pausa
       *  ahora. Guarda FECHAS y no un booleano: pausar no esconde lo anterior y
       *  reactivar no resucita las clases de las vacaciones. */
      academia_pausa: {
        Row: { id: number; desde: string; hasta: string | null; creada_por: string | null; reactivada_por: string | null; created_at: string };
        Insert: { id?: number; desde: string; hasta?: string | null; creada_por?: string | null; reactivada_por?: string | null; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["academia_pausa"]["Insert"]>;
        Relationships: [];
      };
      /** Un semestre de preinscripciones. UNA abierta a la vez (`cerrada_el` null). */
      preinscripcion_temporada: {
        Row: {
          id: number;
          nombre: string;
          /** Id de la hoja de respuestas de Google (entre /d/ y /edit). */
          hoja_id: string | null;
          abierta_el: string;
          abierta_por: string | null;
          cerrada_el: string | null;
          /** Última lectura BUENA de la hoja. */
          revisada_el: string | null;
          /** Último fallo al leerla; null si la última lectura fue buena. */
          revision_error: string | null;
        };
        Insert: { id?: number; nombre: string; hoja_id?: string | null; abierta_por?: string | null };
        Update: Partial<Database["public"]["Tables"]["preinscripcion_temporada"]["Insert"]>;
        Relationships: [];
      };
      /** Cada deportista de cada respuesta del formulario. `por_revisar` = la bandeja. */
      preinscripcion_respuesta: {
        Row: {
          id: number;
          temporada_id: number;
          clave: string;
          marca_temporal: string | null;
          acudiente: string | null;
          deportista: string;
          deporte: Deporte | null;
          respuesta: string | null;
          continua: boolean;
          /** aplicada · por_revisar · descartada */
          estado: string;
          /** sin_cruce · varios · deporte */
          motivo: string | null;
          miembro_id: number | null;
          resuelta_por: string | null;
          resuelta_el: string | null;
          created_at: string;
        };
        Insert: { id?: number; temporada_id: number; clave: string; deportista: string; continua: boolean };
        Update: Partial<Database["public"]["Tables"]["preinscripcion_respuesta"]["Insert"]>;
        Relationships: [];
      };
      /** La marca por inscripción y temporada. Se escribe SOLO por función. */
      preinscripcion: {
        Row: {
          id: number;
          temporada_id: number;
          inscripcion_id: number;
          /** preinscrito · no_continua · sin (quitada a mano). Sin fila = sin preinscribir. */
          estado: string;
          /** formulario · manual */
          origen: string;
          respuesta_id: number | null;
          marcada_por: string | null;
          marcada_el: string;
        };
        Insert: { id?: number; temporada_id: number; inscripcion_id: number; estado: string; origen: string };
        Update: Partial<Database["public"]["Tables"]["preinscripcion"]["Insert"]>;
        Relationships: [];
      };
      inscripcion_clase: {
        Row: { id: number; inscripcion_id: number; clase_id: number; desde: string; created_at: string };
        Insert: { id?: number; inscripcion_id: number; clase_id: number; desde?: string; created_at?: string };
        Update: Partial<Database["public"]["Tables"]["inscripcion_clase"]["Insert"]>;
        Relationships: [];
      };
      inscripciones: {
        Row: {
          id: number;
          academia_id: number;
          cliente_id: number;
          miembro_id: number | null;
          descuento_pct: number;
          fecha_inscripcion: string;
          activa: boolean;
          /** Cuándo se retiró. Retirar apaga `activa` y sella la fecha; NO borra,
           *  porque la asistencia pasada tiene que poder explicarse. */
          retirada_el: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          academia_id: number;
          cliente_id: number;
          miembro_id?: number | null;
          descuento_pct?: number;
          fecha_inscripcion?: string;
          activa?: boolean;
          retirada_el?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["inscripciones"]["Insert"]>;
        Relationships: [];
      };
      lista_espera: {
        Row: {
          id: number;
          academia_id: number | null;
          cliente_id: number | null;
          miembro_id: number | null;
          nombre: string;
          contacto: string | null;
          deporte: Deporte | null;
          nivel: string | null;
          edad: number | null;
          disponibilidad: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          academia_id?: number | null;
          cliente_id?: number | null;
          miembro_id?: number | null;
          nombre: string;
          contacto?: string | null;
          deporte?: Deporte | null;
          nivel?: string | null;
          edad?: number | null;
          disponibilidad?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["lista_espera"]["Insert"]>;
        Relationships: [];
      };
      // ── Cafetería: carta administrable + historial de pedidos (20-nov-2026) ──
      cafeteria_categorias: {
        Row: {
          id: number;
          nombre: string;
          /** Posición en la carta: menor va primero. */
          orden: number;
          created_at: string;
        };
        Insert: {
          id?: number;
          nombre: string;
          orden?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["cafeteria_categorias"]["Insert"]>;
        Relationships: [];
      };
      cafeteria_productos: {
        Row: {
          id: number;
          categoria_id: number;
          nombre: string;
          descripcion: string | null;
          /** Pesos colombianos. 0 = todavía sin precio (y entonces no puede estar disponible). */
          precio: number;
          /** Variantes que el comprador escoge (Milo: Frío / Caliente). */
          opciones: string[];
          /** Ruta dentro del bucket público `cafeteria`. Null = sin foto. */
          foto_path: string | null;
          /** El único interruptor de la carta: false = no le aparece al comprador. */
          disponible: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          categoria_id: number;
          nombre: string;
          descripcion?: string | null;
          precio?: number;
          opciones?: string[];
          foto_path?: string | null;
          disponible?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["cafeteria_productos"]["Insert"]>;
        Relationships: [];
      };
      cafeteria_pedidos: {
        Row: {
          id: number;
          codigo: string;
          recibido_el: string;
          nombre: string;
          /** Dónde está la persona, como lo escribió. */
          ubicacion: string;
          detalle_ubicacion: string | null;
          notas: string | null;
          /** qr · datafono · efectivo. Nulo en los pedidos de antes del 23-nov-2026. */
          pago: string | null;
          /** Solo efectivo: con qué billete paga (para llevar el cambio). */
          devuelta_de: number | null;
          /** Foto del pedido: [{ producto_id, nombre, opcion, cantidad, precio, subtotal }]. */
          lineas: Json;
          total: number;
          mensaje: string;
          /** pendiente · en_preparacion · entregado · cancelado. Se cambia con `cafeteria_pedido_estado`. */
          estado: string;
          estado_el: string | null;
          estado_por: string | null;
        };
        Insert: {
          id?: number;
          codigo: string;
          recibido_el?: string;
          nombre: string;
          ubicacion: string;
          detalle_ubicacion?: string | null;
          notas?: string | null;
          pago?: string | null;
          devuelta_de?: number | null;
          lineas: Json;
          total: number;
          mensaje: string;
          estado?: string;
          estado_el?: string | null;
          estado_por?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["cafeteria_pedidos"]["Insert"]>;
        Relationships: [];
      };
      cafeteria_ajustes: {
        Row: {
          /** Una sola fila: la llave siempre es `true`. */
          id: boolean;
          /** Indicativo + número, solo dígitos. Vacío = WhatsApp deja escoger el contacto. */
          whatsapp: string;
          updated_at: string;
          actualizado_por: string | null;
        };
        Insert: {
          id?: boolean;
          whatsapp?: string;
          updated_at?: string;
          actualizado_por?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["cafeteria_ajustes"]["Insert"]>;
        Relationships: [];
      };
      /** Agente IA: una conversación guardada. La lee solo su dueño (superadministrador);
       *  escribe solo el servidor con service_role (migración 20261124100000). */
      agente_conversacion: {
        Row: {
          id: number;
          perfil_id: string;
          titulo: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: never;
          perfil_id: string;
          titulo?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["agente_conversacion"]["Insert"]>;
        Relationships: [];
      };
      /** Agente IA: una pregunta o una respuesta. `herramientas` = qué consultó el agente
       *  (de ahí sale "Cómo lo calculé"); tokens y costo, para medir el gasto real. */
      agente_mensaje: {
        Row: {
          id: number;
          conversacion_id: number;
          rol: "usuario" | "agente";
          contenido: string;
          herramientas: Json;
          modelo: string | null;
          tokens_entrada: number | null;
          tokens_cache: number | null;
          tokens_salida: number | null;
          costo_usd: number | null;
          created_at: string;
        };
        Insert: {
          id?: never;
          conversacion_id: number;
          rol: "usuario" | "agente";
          contenido: string;
          herramientas?: Json;
          modelo?: string | null;
          tokens_entrada?: number | null;
          tokens_cache?: number | null;
          tokens_salida?: number | null;
          costo_usd?: number | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["agente_mensaje"]["Insert"]>;
        Relationships: [];
      };
      paquetes_catalogo: {
        Row: {
          id: number;
          nombre: string;
          deporte: Deporte | null;
          num_clases: number;
          activo: boolean;
          created_at: string;
        };
        Insert: {
          id?: number;
          nombre: string;
          deporte?: Deporte | null;
          num_clases: number;
          activo?: boolean;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["paquetes_catalogo"]["Insert"]>;
        Relationships: [];
      };
      paquetes_cliente: {
        Row: {
          id: number;
          cliente_id: number;
          miembro_id: number | null;
          catalogo_id: number | null;
          num_clases: number;
          clases_consumidas: number;
          /** Valor total que ESTE cliente paga por ESTE paquete (COP). Siempre > 0 (check en la base). */
          precio: number;
          estado: PaqueteEstado;
          inicia_el: string;
          vence_el: string | null;
          anulado_el: string | null;
          anulado_por: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          cliente_id: number;
          miembro_id?: number | null;
          catalogo_id?: number | null;
          num_clases: number;
          clases_consumidas?: number;
          precio: number;
          estado?: PaqueteEstado;
          inicia_el?: string;
          vence_el?: string | null;
          anulado_el?: string | null;
          anulado_por?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["paquetes_cliente"]["Insert"]>;
        Relationships: [];
      };
      clases: {
        Row: {
          id: number;
          tipo: ClaseTipo;
          academia_id: number | null;
          /** Grupo de academia. Null en particulares y paquetes. */
          /** De qué celda del planeador salió. Con esto el roster de /cierre es exacto. */
          clase_semanal_id: number | null;
          cliente_id: number | null;
          miembro_id: number | null;
          paquete_cliente_id: number | null;
          profesor_id: string | null;
          deporte: Deporte | null;
          nivel: string | null;
          cancha: string | null;
          fecha: string;
          hora_inicio: string | null;
          hora_fin: string | null;
          precio: number | null;
          valor_facturado: number | null;
          descuento_pct: number;
          estado: ClaseEstado;
          registrada_por: string | null;
          /** Por qué no se dictó. Obligatorio al cerrar como `cancelada`. */
          motivo_cancelacion: string | null;
          asistentes_no_registrados: string | null;
          num_asistentes: number | null;
          easycancha_booking_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          tipo: ClaseTipo;
          academia_id?: number | null;
          clase_semanal_id?: number | null;
          cliente_id?: number | null;
          miembro_id?: number | null;
          paquete_cliente_id?: number | null;
          profesor_id?: string | null;
          deporte?: Deporte | null;
          nivel?: string | null;
          cancha?: string | null;
          fecha: string;
          hora_inicio?: string | null;
          hora_fin?: string | null;
          precio?: number | null;
          valor_facturado?: number | null;
          descuento_pct?: number;
          estado?: ClaseEstado;
          registrada_por?: string | null;
          motivo_cancelacion?: string | null;
          asistentes_no_registrados?: string | null;
          num_asistentes?: number | null;
          easycancha_booking_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["clases"]["Insert"]>;
        Relationships: [];
      };
      asistencias: {
        Row: {
          id: number;
          clase_id: number;
          cliente_id: number;
          miembro_id: number | null;
          presente: boolean;
          estado: AsistenciaEstado;
          registrado_por: string | null;
          registrado_at: string;
        };
        Insert: {
          id?: number;
          clase_id: number;
          cliente_id: number;
          miembro_id?: number | null;
          presente?: boolean;
          estado?: AsistenciaEstado;
          registrado_por?: string | null;
          registrado_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["asistencias"]["Insert"]>;
        Relationships: [];
      };
      servicios: {
        Row: {
          id: number;
          clave: string;
          nombre: string;
          color: string | null;
          categoria_saldo: ServicioCategoriaSaldo | null;
          siigo_grupo: string | null;
          /** Id del grupo en Siigo: la llave del emparejamiento, no cambia al renombrar (migración 20260925110000). */
          siigo_grupo_id: number | null;
          /** Códigos de producto de Siigo que este servicio reclama por encima del grupo (migración 0072). */
          siigo_codigos: string[] | null;
          activo: boolean;
          orden: number;
          created_at: string;
        };
        Insert: {
          id?: number;
          clave: string;
          nombre: string;
          color?: string | null;
          categoria_saldo?: ServicioCategoriaSaldo | null;
          siigo_grupo?: string | null;
          siigo_grupo_id?: number | null;
          siigo_codigos?: string[] | null;
          activo?: boolean;
          orden?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["servicios"]["Insert"]>;
        Relationships: [];
      };
      eventos: {
        Row: {
          id: number;
          nombre: string;
          tipo: string;
          deporte: Deporte | null;
          servicio_id: number | null;
          fecha_inicio: string;
          fecha_fin: string | null;
          hora_inicio: string | null;
          lugar: string | null;
          cupo: number | null;
          precio_inscripcion: number;
          estado: string;
          notas: string | null;
          created_at: string;
          /** Cierre financiero: hasta que no esté, el evento no aporta nada al dashboard. */
          cerrado_el: string | null;
          cerrado_por: string | null;
          /** Snapshot congelado al cerrar (para que el histórico no se mueva). */
          cierre_ingreso: number | null;
          cierre_costo: number | null;
          cierre_utilidad: number | null;
        };
        Insert: {
          id?: number;
          nombre: string;
          tipo?: string;
          deporte?: Deporte | null;
          servicio_id?: number | null;
          fecha_inicio: string;
          fecha_fin?: string | null;
          hora_inicio?: string | null;
          lugar?: string | null;
          cupo?: number | null;
          precio_inscripcion?: number;
          estado?: string;
          notas?: string | null;
          created_at?: string;
          cerrado_el?: string | null;
          cerrado_por?: string | null;
          cierre_ingreso?: number | null;
          cierre_costo?: number | null;
          cierre_utilidad?: number | null;
        };
        Update: Partial<Database["public"]["Tables"]["eventos"]["Insert"]>;
        Relationships: [];
      };
      evento_participantes: {
        Row: {
          id: number;
          evento_id: number;
          cliente_id: number | null;
          miembro_id: number | null;
          nombre_externo: string | null;
          telefono_externo: string | null;
          email_externo: string | null;
          monto: number;
          estado: string;
          created_at: string;
        };
        Insert: {
          id?: number;
          evento_id: number;
          cliente_id?: number | null;
          miembro_id?: number | null;
          nombre_externo?: string | null;
          telefono_externo?: string | null;
          email_externo?: string | null;
          monto?: number;
          estado?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["evento_participantes"]["Insert"]>;
        Relationships: [];
      };
      evento_profesores: {
        Row: {
          id: number;
          evento_id: number;
          profesor_id: string;
          rol: string | null;
          pago: number;
          created_at: string;
        };
        Insert: {
          id?: number;
          evento_id: number;
          profesor_id: string;
          rol?: string | null;
          pago?: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["evento_profesores"]["Insert"]>;
        Relationships: [];
      };
      evento_gastos: {
        Row: {
          id: number;
          evento_id: number;
          concepto: string;
          /** refrigerios | premios | logistica | publicidad | arbitraje | staff_externo | otro */
          categoria: string;
          monto: number;
          proveedor: string | null;
          fecha: string;
          /** Soporte en el bucket `evento-docs` (factura del proveedor, foto del recibo). */
          soporte_path: string | null;
          registrado_por: string | null;
          notas: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          evento_id: number;
          concepto: string;
          categoria?: string;
          monto?: number;
          proveedor?: string | null;
          fecha?: string;
          soporte_path?: string | null;
          registrado_por?: string | null;
          notas?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["evento_gastos"]["Insert"]>;
        Relationships: [];
      };
      siigo_facturas: {
        Row: {
          id: number;
          siigo_id: string;
          numero: string | null;
          fecha: string;
          cliente_identificacion: string | null;
          cliente_nombre_siigo: string | null;
          cliente_id: number | null;
          evento_id: number | null;
          total: number;
          saldo: number;
          estado_conciliacion: string;
          nota_credito: number;
          nc_numero: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          siigo_id: string;
          numero?: string | null;
          fecha: string;
          cliente_identificacion?: string | null;
          cliente_nombre_siigo?: string | null;
          cliente_id?: number | null;
          evento_id?: number | null;
          total?: number;
          saldo?: number;
          estado_conciliacion?: string;
          nota_credito?: number;
          nc_numero?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["siigo_facturas"]["Insert"]>;
        Relationships: [];
      };
      siigo_factura_lineas: {
        Row: {
          id: number;
          factura_id: number;
          codigo: string | null;
          descripcion: string | null;
          servicio_id: number | null;
          monto: number;
          cantidad: number;
        };
        Insert: {
          id?: number;
          factura_id: number;
          codigo?: string | null;
          descripcion?: string | null;
          servicio_id?: number | null;
          monto?: number;
          cantidad?: number;
        };
        Update: Partial<Database["public"]["Tables"]["siigo_factura_lineas"]["Insert"]>;
        Relationships: [];
      };
      siigo_productos: {
        Row: {
          codigo: string;
          nombre: string | null;
          account_group: string | null;
          account_group_id: number | null;
          servicio_id: number | null;
          updated_at: string;
        };
        Insert: {
          codigo: string;
          nombre?: string | null;
          account_group?: string | null;
          account_group_id?: number | null;
          servicio_id?: number | null;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["siigo_productos"]["Insert"]>;
        Relationships: [];
      };
      siigo_sync: {
        Row: { id: number; last_cursor: string | null; updated_at: string };
        Insert: { id?: number; last_cursor?: string | null; updated_at?: string };
        Update: Partial<Database["public"]["Tables"]["siigo_sync"]["Insert"]>;
        Relationships: [];
      };
      audit_log: {
        Row: {
          id: number;
          actor_id: string | null;
          action: string;
          entity: string;
          entity_id: string | null;
          before: Json | null;
          after: Json | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          actor_id?: string | null;
          action: string;
          entity: string;
          entity_id?: string | null;
          before?: Json | null;
          after?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          actor_id?: string | null;
          action?: string;
          entity?: string;
          entity_id?: string | null;
          before?: Json | null;
          after?: Json | null;
          created_at?: string;
        };
        Relationships: [];
      };
      notas: {
        Row: {
          id: number;
          texto: string;
          /** null = aviso automático del sistema (migración 20260925110000). */
          autor_id: string | null;
          prioridad: NotaPrioridad;
          estado: NotaEstado;
          para_todos: boolean;
          cliente_id: number | null;
          clase_id: number | null;
          evento_id: number | null;
          resuelta_por: string | null;
          resuelta_el: string | null;
          editada_el: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: number;
          texto: string;
          autor_id?: string | null;
          prioridad?: NotaPrioridad;
          estado?: NotaEstado;
          para_todos?: boolean;
          cliente_id?: number | null;
          clase_id?: number | null;
          evento_id?: number | null;
          resuelta_por?: string | null;
          resuelta_el?: string | null;
          editada_el?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: number;
          texto?: string;
          autor_id?: string;
          prioridad?: NotaPrioridad;
          estado?: NotaEstado;
          para_todos?: boolean;
          cliente_id?: number | null;
          clase_id?: number | null;
          evento_id?: number | null;
          resuelta_por?: string | null;
          resuelta_el?: string | null;
          editada_el?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      nota_comentarios: {
        Row: {
          id: number;
          nota_id: number;
          autor_id: string;
          texto: string;
          editado_el: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          nota_id: number;
          autor_id: string;
          texto: string;
          editado_el?: string | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          nota_id?: number;
          autor_id?: string;
          texto?: string;
          editado_el?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      nota_destinatarios: {
        Row: {
          id: number;
          nota_id: number;
          perfil_id: string;
          leida_el: string | null;
          created_at: string;
        };
        Insert: {
          id?: number;
          nota_id: number;
          perfil_id: string;
          leida_el?: string | null;
          created_at?: string;
        };
        Update: {
          id?: number;
          nota_id?: number;
          perfil_id?: string;
          leida_el?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      /**
       * Turno de un empleado (migración 0080).
       *
       * ⚠️ Solo se puede LEER desde el cliente. Insert y Update están declarados
       * porque el tipo lo exige, pero la tabla no tiene permiso de escritura
       * para nadie: se escribe únicamente por las funciones `turno_marcar`,
       * `quiosco_marcar` y las correcciones del superadministrador, que son las
       * que estampan la hora del servidor.
       */
      turno: {
        Row: {
          id: number;
          perfil_id: string;
          inicio_el: string;
          /** null = turno abierto. Aporta CERO horas al reporte: no se inventa la salida. */
          fin_el: string | null;
          foto_inicio_path: string | null;
          foto_fin_path: string | null;
          origen: TurnoOrigen;
          ajustado_por: string | null;
          ajuste_motivo: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Almuerzo o descanso: NO es tiempo trabajado y se descuenta del turno. */
      turno_pausa: {
        Row: {
          id: number;
          turno_id: number;
          inicio_el: string;
          fin_el: string | null;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      /** Festivos de Colombia; se pagan como dominicales. Solo lectura (van por migración). */
      festivo: {
        Row: { fecha: string; nombre: string };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      // `turno_pin` existe en la base pero NO se declara aquí a propósito: no
      // tiene permiso de lectura para nadie, ni para el superadministrador.
      // Declararla invitaría a consultarla y siempre devolvería un error.
    };
    Views: Record<string, never>;
    Functions: {
      /** Marca desde el celular, con la sesión propia. Devuelve el id del turno. */
      turno_marcar: {
        Args: { p_accion: TurnoAccion; p_foto_path?: string | null };
        Returns: number;
      };
      /**
       * Marca desde el PC de recepción por cuenta de otro, validando su PIN.
       * ⚠️ Devuelve un ESTADO en vez de reventar cuando el PIN está mal: una
       * excepción revertiría la transacción y con ella el contador de intentos
       * fallidos, así que el bloqueo nunca llegaría a activarse.
       */
      quiosco_marcar: {
        Args: {
          p_perfil: string;
          p_pin: string;
          p_accion: TurnoAccion;
          p_foto_path?: string | null;
        };
        Returns: { ok: boolean; mensaje: string | null; turno_id: number | null }[];
      };
      /** Comprueba el PIN sin marcar nada, para fallar antes de abrir la cámara. */
      quiosco_pin_verificar: {
        Args: { p_perfil: string; p_pin: string };
        Returns: { ok: boolean; mensaje: string | null }[];
      };
      /** Lista para la pantalla del quiósco: quién marca turno y cómo va. */
      quiosco_estado: {
        Args: Record<string, never>;
        Returns: {
          perfil_id: string;
          nombre: string;
          turno_id: number | null;
          inicio_el: string | null;
          pausa_abierta: boolean;
          tiene_pin: boolean;
        }[];
      };
      /** Minutos por persona y día, ya clasificados según la normativa. */
      turnos_horas: {
        Args: { p_desde: string; p_hasta: string; p_perfil?: string | null };
        Returns: TurnoHoras[];
      };
      /** Detalle turno por turno. `minutos` null = todavía abierto. */
      turnos_listar: {
        Args: { p_desde: string; p_hasta: string; p_perfil?: string | null };
        Returns: TurnoListado[];
      };
      // Correcciones — todas solo del superadministrador y con rastro en audit_log.
      turno_ajustar: {
        Args: { p_turno: number; p_inicio: string; p_fin: string | null; p_motivo: string };
        Returns: void;
      };
      turno_crear_manual: {
        Args: { p_perfil: string; p_inicio: string; p_fin: string; p_motivo: string };
        Returns: number;
      };
      turno_eliminar: {
        Args: { p_turno: number; p_motivo: string };
        Returns: void;
      };
      turno_pausa_fijar: {
        Args: { p_turno: number; p_inicio: string; p_fin: string; p_motivo: string };
        Returns: number;
      };
      turno_pausa_eliminar: {
        Args: { p_pausa: number; p_motivo: string };
        Returns: void;
      };
      turno_pin_asignar: {
        Args: { p_perfil: string; p_pin: string };
        Returns: void;
      };
      /** ¿Tiene PIN? Nunca devuelve el hash: la tabla no la lee nadie. */
      turno_pin_estado: {
        Args: { p_perfil: string };
        Returns: boolean;
      };
      turno_pin_borrar: {
        Args: { p_perfil: string };
        Returns: void;
      };
      staff_directorio: {
        Args: { p_solo_activos?: boolean; p_role?: AppRole | null };
        Returns: { id: string; nombre: string | null; role: AppRole; activo: boolean }[];
      };
      /** Quién puede dictar clases: rol profesor O con compensación configurada
       *  (Willington es coord. deportivo y da las clases de 7 a.m.). Migración 0061. */
      /** Cartera pendiente por tramos de antigüedad. `desde`/`hasta` son los
       *  límites de fecha que usó cada tramo, para que el listado filtre con los
       *  mismos valores y no se desfase un día. Migración cartera_antiguedad. */
      siigo_cartera_antiguedad: {
        Args: { p_servicio?: number | null };
        Returns: { tramo: string; n: number; total: number; desde: string | null; hasta: string | null }[];
      };
      /** Aplica en una transacción el plan de `planGuardarReglas` (reglas-vigencia.ts). */
      profesor_reglas_aplicar: {
        Args: { p_profesor: string; p_cerrar: Json; p_borrar: number[]; p_insertar: Json };
        Returns: undefined;
      };
      staff_docentes: {
        Args: { p_solo_activos?: boolean };
        Returns: { id: string; nombre: string | null; role: AppRole; activo: boolean; deportes: Deporte[] }[];
      };
      /** La semana entera del club: una fila por clase del planeador. */
      planeador_semana: {
        Args: { p_deporte?: Deporte };
        Returns: {
          clase_id: number;
          profesor_id: string;
          dia_semana: number;
          hora_inicio: string;
          duracion_min: number;
          cancha: string | null;
          ninos: number;
          recreativa: number;
          competencia: number;
          colegio: string | null;
        }[];
      };
      /** Quiénes vienen a una clase. `otras_clases` = cuántas MÁS tiene ese niño
       *  a la semana, para no retirarlo creyendo que era su único día. */
      clase_semanal_roster: {
        Args: { p_clase: number };
        Returns: {
          inscripcion_id: number;
          miembro_id: number;
          cliente_id: number;
          nombre: string;
          edad: number | null;
          academia_id: number;
          categoria: AcademiaCategoria;
          otras_clases: number;
        }[];
      };
      /** La matrícula de una academia, con las clases de cada niño en jsonb. */
      academia_matricula: {
        Args: { p_academia: number };
        Returns: {
          inscripcion_id: number;
          miembro_id: number;
          cliente_id: number;
          nombre: string;
          edad: number | null;
          desde: string;
          n_clases: number;
          clases: { id: number; dia: number; hora: string; profesorId: string | null }[];
        }[];
      };
      /** Lo que el planeador dice que debió dictarse y nadie ha cerrado. Se saltan
       *  los festivos y los días de una pausa de academias. */
      academia_pendientes: {
        Args: { p_desde: string; p_hasta: string; p_profesor?: string | null };
        Returns: {
          clase_id: number;
          profesor_id: string;
          fecha: string;
          hora_inicio: string;
          duracion_min: number;
          cancha: string | null;
          ninos: number;
          deporte: Deporte;
          colegio: string | null;
        }[];
      };
      /** Crea la fila de `clases` de una celda del planeador en una fecha, y
       *  devuelve su id. Idempotente. SECURITY DEFINER: `clases_write` no cubre
       *  al profesor, que es quien más cierra. */
      clase_abrir_del_planeador: {
        Args: { p_clase_semanal: number; p_fecha: string };
        Returns: number;
      };
      /** Las clases de academia de un niño, para su ficha. */
      miembro_clases_academia: {
        Args: { p_miembro: number };
        Returns: {
          inscripcion_id: number;
          academia_id: number;
          academia: string;
          categoria: AcademiaCategoria;
          clase_id: number | null;
          dia_semana: number | null;
          hora_inicio: string | null;
          duracion_min: number | null;
          profesor_id: string | null;
        }[];
      };
      notas_listar: {
        Args: { p_filtro?: string; p_cliente?: number | null; p_limite?: number };
        Returns: {
          id: number;
          texto: string;
          autor_id: string | null;
          autor_nombre: string | null;
          prioridad: NotaPrioridad;
          estado: NotaEstado;
          para_todos: boolean;
          cliente_id: number | null;
          cliente_nombre: string | null;
          clase_id: number | null;
          clase_etiqueta: string | null;
          evento_id: number | null;
          evento_nombre: string | null;
          resuelta_por_nombre: string | null;
          resuelta_el: string | null;
          editada_el: string | null;
          created_at: string;
          destinatarios: { id: string; nombre: string | null; leida: boolean }[];
          soy_destinatario: boolean;
          leida_por_mi: boolean;
          n_comentarios: number;
        }[];
      };
      nota_comentar: {
        Args: { p_nota_id: number; p_texto: string; p_destinatarios?: string[] };
        Returns: number;
      };
      nota_comentarios_listar: {
        Args: { p_nota_id: number };
        Returns: {
          id: number;
          autor_id: string;
          autor_nombre: string | null;
          texto: string;
          editado_el: string | null;
          created_at: string;
        }[];
      };
      /** P&G del evento (sin `p_evento` = todos). Ingreso = facturas de Siigo con ese evento_id. */
      eventos_pyg: {
        Args: { p_evento?: number | null };
        Returns: {
          evento_id: number;
          ingreso_facturado: number;
          ingreso_cobrado: number;
          pendiente_cobro: number;
          gastos: number;
          pago_profesores: number;
          costo_total: number;
          utilidad: number;
          facturas: number;
        }[];
      };
      /**
       * Facturas que podrían ser del evento (±15 días) y aún no están atadas.
       * NO filtra por estado_conciliacion a propósito: las `auto` y `mostrador` nunca pasan
       * por la cola de /pagos, así que este es el único sitio donde se pueden atar.
       * `p_solo_servicio` en false trae todo lo facturado en la ventana (consumo de asistentes).
       */
      evento_facturas_candidatas: {
        Args: { p_evento: number; p_solo_servicio?: boolean; p_dias_antes?: number; p_dias_despues?: number };
        Returns: {
          id: number;
          numero: string | null;
          fecha: string;
          cliente_nombre_siigo: string | null;
          cliente_identificacion: string | null;
          cliente_id: number | null;
          total: number;
          saldo: number;
          estado_conciliacion: string;
          detalle: string | null;
          /** Parte de la factura que es del servicio del evento. Informativo: se ata completa. */
          monto_evento: number;
          /** Totales de TODO el conjunto candidato, no solo de las filas devueltas. */
          n_candidatas: number;
          monto_candidatas: number;
        }[];
      };
      /**
       * Ata facturas a un evento abierto y devuelve cuántas quedaron atadas.
       * SECURITY DEFINER a propósito: quien gestiona eventos NO tiene escritura sobre
       * `siigo_facturas` (una política de UPDATE no puede limitarse a una columna).
       */
      evento_atar_facturas: {
        Args: { p_evento: number; p_facturas: number[] };
        Returns: number;
      };
      /** Cambia el estado de un pedido de la cafetería y devuelve el que tenía. Valida el rol por dentro. */
      cafeteria_pedido_estado: {
        Args: { p_pedido: number; p_estado: string };
        Returns: string;
      };
      /** Marca a mano la preinscripción de una inscripción (preinscrito · no_continua · sin).
       *  Solo quien edita academias. Devuelve el estado que tenía. */
      preinscripcion_marcar: {
        Args: { p_inscripcion: number; p_estado: string };
        Returns: string;
      };
      /** Resuelve una respuesta de la bandeja: a qué inscripción corresponde, o null = descartarla. */
      preinscripcion_resolver: {
        Args: { p_respuesta: number; p_inscripcion: number | null };
        Returns: undefined;
      };
      /** Abre la temporada siguiente y cierra la actual. Solo el superadministrador. */
      preinscripcion_temporada_abrir: {
        Args: { p_nombre: string; p_hoja: string };
        Returns: number;
      };
      /** La bandeja «Por revisar» de la temporada abierta, con los niños que se parecen. */
      preinscripcion_por_revisar: {
        Args: Record<string, never>;
        Returns: {
          id: number;
          marca_temporal: string | null;
          acudiente: string | null;
          deportista: string;
          deporte: Deporte | null;
          continua: boolean;
          motivo: string | null;
          candidatos: { inscripcionId: number; nombre: string; academia: string }[];
        }[];
      };
      /** Avance de la temporada abierta por academia. */
      preinscripcion_resumen: {
        Args: Record<string, never>;
        Returns: {
          academia_id: number;
          academia: string;
          deporte: Deporte;
          inscritos: number;
          preinscritos: number;
          no_continua: number;
        }[];
      };
      /** Recibe la hoja del formulario (filas tal cual) y cruza. Solo service_role. */
      preinscripcion_procesar: {
        Args: { p_valores: Json; p_simulacro?: boolean };
        Returns: Json;
      };
      /** Deja escrito que la lectura de la hoja falló. Solo service_role. */
      preinscripcion_fallo: {
        Args: { p_error: string };
        Returns: undefined;
      };
      /** Quita la factura de su evento. Falla si el evento ya está cerrado. */
      evento_soltar_factura: {
        Args: { p_factura: number };
        Returns: number;
      };
      /** Utilidad congelada de los eventos CERRADOS imputados al periodo (lo que suma el dashboard). */
      eventos_resultado_periodo: {
        Args: { p_desde: string; p_hasta: string };
        Returns: {
          evento_id: number;
          nombre: string;
          servicio_id: number | null;
          /** Fecha de imputación: coalesce(fecha_fin, fecha_inicio). */
          fecha: string;
          utilidad: number;
        }[];
      };
      /** Facturado de eventos ABIERTOS que cae en el periodo: lo que el dashboard aún no muestra. */
      eventos_retenido: {
        Args: { p_desde: string; p_hasta: string };
        Returns: { eventos: number; facturado: number }[];
      };
      siigo_ingreso_servicio: {
        Args: { p_desde: string; p_hasta: string };
        Returns: { servicio_id: number; monto: number }[];
      };
      siigo_cartera: {
        Args: Record<string, never>;
        Returns: { cliente_id: number; saldo: number }[];
      };
      siigo_resumen_cliente: {
        Args: { p_cliente: number };
        Returns: { servicio_id: number; facturado: number; pagado: number }[];
      };
      /**
       * `p_excluir_eventos` (solo lo usa el dashboard) deja fuera las facturas atadas a un
       * evento: su aporte entra como utilidad neta vía `eventos_resultado_periodo`, no como
       * bruto. Con el default (false) las cifras son las de siempre y cuadran con Siigo.
       */
      paquete_consumir: {
        Args: { p_clase: number; p_delta?: number };
        Returns: { restante: number; total: number }[];
      };
      // ─── Registro público y consentimiento digital (1-oct-2026) ───
      /** Versión vigente del texto (o null si está "En preparación"). */
      consentimiento_version_vigente: {
        Args: { p_publico?: string };
        Returns: Database["public"]["Tables"]["consentimiento_version"]["Row"] | null;
      };
      /** Solo service_role. Cuenta el intento y dice si esa IP puede seguir (10/10 min · 40/día). */
      registro_permitido: { Args: { p_ip_hash: string }; Returns: boolean };
      /** Solo service_role. Crea la evidencia de la firma con la hora del servidor; devuelve su uuid. */
      consentimiento_firmar: { Args: { p_datos: Json }; Returns: string };
      /** Solo service_role. Guarda rutas y huella del PDF; crea el documento en la ficha si la firma está asignada. */
      consentimiento_adjuntar: {
        Args: { p_firma: string; p_pdf_path: string; p_png_path: string; p_sha256: string };
        Returns: number | null;
      };
      /** Solo superadministrador (valida por dentro). Estado + motivo; el archivo no se toca. */
      consentimiento_anular: { Args: { p_firma: string; p_motivo: string }; Returns: undefined };
      /** Solo service_role / cron. Expira, purga payloads a los 90 días y limpia intentos. */
      registro_limpiar: { Args: Record<string, never>; Returns: Json };
      /** Solo service_role. Aplica una solicitud de datos en UNA transacción (crear / hermano / actualizar). */
      registro_aplicar_datos: {
        Args: { p_solicitud: string; p_decision: Json };
        Returns: { cliente_id: number; miembro_id: number; creada: boolean; cambios_pendientes: number };
      };
      /** SA / coord. admin (valida por dentro). Aprueba o rechaza un cambio de facturación. */
      registro_cambio_decidir: { Args: { p_cambio: number; p_aprobar: boolean }; Returns: undefined };
      /** Decide la tarjeta de facturación entera: aprobar agrega un dato más si la ficha ya tenía otro NIT. */
      registro_facturacion_decidir: {
        Args: { p_cambios: number[]; p_aprobar: boolean };
        Returns: { cliente_id: number; modo: "agregado" | "principal" | "rechazado" };
      };
      /** Historial de la bandeja: una fila por persona y visita (datos + firma), paginado. SECURITY INVOKER. */
      registro_historial: {
        Args: { p_solo_revision?: boolean; p_limite?: number; p_desde?: number };
        Returns: { total: number; filas: { clave: string; cuando: string; datos_id: string | null; firma_id: string | null }[] };
      };
      /** SA / coord. admin. Ata una firma `pendiente_asignar` al miembro escogido; devuelve el documento creado. */
      consentimiento_asignar: { Args: { p_firma: string; p_miembro: number }; Returns: number | null };
      siigo_recaudo: {
        Args: { p_desde: string; p_hasta: string; p_excluir_eventos?: boolean };
        Returns: { facturado: number; cobrado: number; pendiente: number }[];
      };
      siigo_ingreso_diario: {
        Args: { p_desde: string; p_hasta: string; p_excluir_eventos?: boolean };
        Returns: { fecha: string; monto: number; facturas: number }[];
      };
      /** Facturado por día (total - nota_credito). OJO: `siigo_ingreso_diario` es lo COBRADO. */
      siigo_facturado_diario: {
        Args: { p_desde: string; p_hasta: string; p_excluir_eventos?: boolean };
        Returns: { fecha: string; monto: number; facturas: number }[];
      };
      /** Facturado por servicio. OJO: `siigo_ingreso_servicio` es lo COBRADO. */
      siigo_facturado_servicio: {
        Args: { p_desde: string; p_hasta: string; p_excluir_eventos?: boolean };
        Returns: { servicio_id: number; monto: number }[];
      };
      siigo_ingreso_dia_servicio: {
        Args: { p_desde: string; p_hasta: string };
        Returns: { fecha: string; servicio_id: number; monto: number }[];
      };
      siigo_clientes_facturacion: {
        Args: Record<string, never>;
        Returns: { nit: string; nombre: string }[];
      };
      siigo_catalogo_aplicar: {
        Args: {
          p_productos: { codigo: string; nombre: string; grupo_id: number | null; grupo: string | null }[];
          p_simulacro?: boolean;
        };
        Returns: {
          servicio_por_codigo: Record<string, number | null>;
          creados: { servicio_id: number; nombre: string; siigo_grupo_id: number }[];
          renombrados: { servicio_id: number; antes: string; ahora: string }[];
          lineas_recategorizadas: number;
        };
      };
      siigo_set_notas_credito: {
        Args: { p: { siigo_id: string; monto: number; numeros: string }[] };
        Returns: number;
      };
      siigo_facturas_cliente_servicio: {
        Args: { p_cliente: number };
        Returns: {
          servicio_id: number | null;
          numero: string;
          fecha: string;
          facturado: number;
          pagado: number;
          pendiente: number;
          nota_credito: number;
          nc_numero: string | null;
        }[];
      };
      siigo_top_clientes: {
        Args: { p_desde: string; p_hasta: string; p_limite?: number };
        Returns: { cliente_id: number | null; nombre: string | null; pagado: number }[];
      };
      // ── Agente IA (migraciones 20261124101000 y 20261124102000) ──
      /** Consulta libre de SOLO LECTURA sobre las vistas del esquema `agente`. Solo
       *  superadministrador (o service_role). Máximo 200 filas; `truncado` avisa si había más. */
      agente_consulta: {
        Args: { p_sql: string };
        Returns: { filas: Json[]; truncado: boolean };
      };
      /** Clases por profesor, deporte, tipo (academia/paquete/particular) y estado. El valor
       *  sigue a la liquidación; la academia va en 0 porque su dinero sale de Siigo. */
      agente_clases_resumen: {
        Args: { p_desde: string; p_hasta: string };
        Returns: {
          profesor_id: string | null;
          profesor: string;
          deporte: string;
          tipo: "academia" | "paquete" | "particular";
          estado: string;
          clases: number;
          horas: number;
          valor: number;
        }[];
      };
      /** Asistencia de las clases de academia CERRADAS, por academia y profesor. */
      agente_asistencia_resumen: {
        Args: { p_desde: string; p_hasta: string };
        Returns: {
          academia: string;
          deporte: string;
          profesor: string;
          clases: number;
          presentes: number;
          ausentes: number;
          excusas_medicas: number;
          reposiciones: number;
          ninos: number;
        }[];
      };
      /** Paquetes por deporte, catálogo y estado. Con fechas: solo los que inician en el rango. */
      agente_paquetes_resumen: {
        Args: { p_desde?: string | null; p_hasta?: string | null };
        Returns: {
          deporte: string;
          paquete: string;
          estado: string;
          paquetes: number;
          clientes: number;
          clases_vendidas: number;
          clases_consumidas: number;
          valor_vendido: number;
          por_vencer_15_dias: number;
        }[];
      };
      /** Indicadores de clientes, cada uno con su descripción. */
      agente_clientes_resumen: {
        Args: { p_desde: string; p_hasta: string };
        Returns: { indicador: string; descripcion: string; valor: number }[];
      };
      /** Pedidos de la carta por QR por estado, día, día de la semana, hora, pago y producto. */
      agente_cafeteria_pedidos: {
        Args: { p_desde: string; p_hasta: string };
        Returns: {
          dimension: "estado" | "dia" | "dia_semana" | "hora" | "pago" | "producto";
          clave: string;
          pedidos: number;
          unidades: number | null;
          monto: number;
        }[];
      };
      /** Ventas por producto de Siigo. Con p_servicio incluye los de esa categoría que no se
       *  vendieron en el periodo (unidades 0). Mide rotación, no margen. */
      agente_productos_vendidos: {
        Args: { p_desde: string; p_hasta: string; p_servicio?: number | null };
        Returns: {
          codigo: string;
          producto: string;
          servicio_id: number | null;
          servicio: string;
          unidades: number;
          facturado: number;
          facturas: number;
          ultima_venta_periodo: string | null;
          ultima_venta_historica: string | null;
          dias_sin_venta: number | null;
        }[];
      };
      /** Ticket por mes y segmento (cliente identificado / mostrador), con totales:
       *  mes = 'todo el periodo', segmento = 'todas'. */
      agente_ticket: {
        Args: { p_desde: string; p_hasta: string; p_servicio?: number | null };
        Returns: {
          mes: string;
          segmento: string;
          facturas: number;
          compradores: number;
          facturado: number;
          ticket_promedio: number;
          ticket_mediana: number;
          facturas_por_comprador: number | null;
          gasto_por_comprador: number | null;
        }[];
      };
      /** Parejas que salen en la misma factura, por categoría o por producto. */
      agente_compras_juntas: {
        Args: { p_desde: string; p_hasta: string; p_nivel?: "servicio" | "producto"; p_limite?: number };
        Returns: { a: string; b: string; facturas_juntas: number; facturas_a: number; facturas_b: number }[];
      };
    };
    Enums: {
      app_role: AppRole;
      cliente_estado: ClienteEstado;
      cliente_documento_tipo: ClienteDocumentoTipo;
      deporte: Deporte;
      clase_tipo: ClaseTipo;
      clase_estado: ClaseEstado;
      paquete_estado: PaqueteEstado;
      pago_estado: PagoEstado;
      compensacion_tipo: CompensacionTipo;
      asistencia_estado: AsistenciaEstado;
    };
    CompositeTypes: Record<string, never>;
  };
};

export type Servicio = Database["public"]["Tables"]["servicios"]["Row"];
export type Evento = Database["public"]["Tables"]["eventos"]["Row"];
export type EventoParticipante = Database["public"]["Tables"]["evento_participantes"]["Row"];
export type EventoProfesor = Database["public"]["Tables"]["evento_profesores"]["Row"];
export type EventoGasto = Database["public"]["Tables"]["evento_gastos"]["Row"];
export type EventoPyg = Database["public"]["Functions"]["eventos_pyg"]["Returns"][number];
export type SiigoFactura = Database["public"]["Tables"]["siigo_facturas"]["Row"];
export type SiigoFacturaLinea = Database["public"]["Tables"]["siigo_factura_lineas"]["Row"];
export type Turno = Database["public"]["Tables"]["turno"]["Row"];
export type TurnoPausa = Database["public"]["Tables"]["turno_pausa"]["Row"];
export type Festivo = Database["public"]["Tables"]["festivo"]["Row"];
export type QuioscoEstado = Database["public"]["Functions"]["quiosco_estado"]["Returns"][number];
export type Nota = Database["public"]["Tables"]["notas"]["Row"];
export type NotaDestinatario = Database["public"]["Tables"]["nota_destinatarios"]["Row"];
export type NotaComentario = Database["public"]["Tables"]["nota_comentarios"]["Row"];
/** Miembro del staff visible para todo el equipo — nunca documento ni teléfono. */
export type StaffMiembro = {
  id: string;
  nombre: string | null;
  role: AppRole;
  activo: boolean;
};

/**
 * Lo que devuelve `staff_docentes` (migración 0089): un miembro del staff que
 * además dicta, con los deportes que dicta. Va aparte de `StaffMiembro` porque
 * `staff_directorio` NO trae `deportes` y mezclarlos haría mentir al tipo.
 */
export type StaffDocente = StaffMiembro & {
  /** Vacío = sin marcar. No se esconde: sale en su propio grupo en los selectores. */
  deportes: Deporte[];
};
