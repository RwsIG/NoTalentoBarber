import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export * from "./auth-schema";

/** Funcionários da barbearia (dono + barbeiros). Ligado ao usuário do Better Auth. */
export const staff = sqliteTable("staff", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: text("user_id").notNull().unique(),
  name: text("name").notNull(),
  phone: text("phone").notNull().default(""),
  role: text("role", { enum: ["owner", "barber", "admin"] })
    .notNull()
    .default("barber"),
  bio: text("bio").notNull().default(""),
  photoUrl: text("photo_url"),
  /** Perfil do Instagram do funcionário (@ ou link) — abre ao tocar no card do site. */
  instagram: text("instagram").notNull().default(""),
  /**
   * E-mail do jeito exato que o dono digitou. O login sempre usa a versão
   * minúscula (é assim que o Better Auth guarda), mas a tela de edição mostra
   * este texto, para "Alerhand@gmail.com" não voltar como "alerhand@gmail.com".
   */
  emailLabel: text("email_label").notNull().default(""),
  /** Percentual do que o barbeiro fatura que ele repassa para a loja. */
  commissionPct: integer("commission_pct").notNull().default(0),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Serviços oferecidos, com preço em centavos e duração em minutos. */
export const services = sqliteTable("services", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  priceCents: integer("price_cents").notNull(),
  durationMin: integer("duration_min").notNull().default(30),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/**
 * Horário de funcionamento. `staffId` null = horário da barbearia;
 * com `staffId` = horário próprio daquele funcionário (sobrepõe o da loja).
 * Horas em "HH:MM" (fuso da barbearia).
 */
export const businessHours = sqliteTable(
  "business_hours",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    staffId: integer("staff_id"),
    dayOfWeek: integer("day_of_week").notNull(), // 0 = domingo
    isOpen: integer("is_open", { mode: "boolean" }).notNull().default(true),
    openTime: text("open_time").notNull().default("09:00"),
    closeTime: text("close_time").notNull().default("19:00"),
    breakStart: text("break_start"),
    breakEnd: text("break_end"),
    /** Grade individual, nula para seguir o intervalo geral. */
    slotStepMin: integer("slot_step_min"),
  },
  (table) => [uniqueIndex("business_hours_scope_day").on(table.staffId, table.dayOfWeek)],
);

/** Configuração geral (linha única, id = 1). */
export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  shopName: text("shop_name").notNull().default("No Talento"),
  shopPhone: text("shop_phone").notNull().default(""),
  address: text("address").notNull().default(""),
  instagram: text("instagram").notNull().default(""),
  /** Logo da barbearia (caminho servido por /api/media/...). */
  logoUrl: text("logo_url"),
  /** Foto grande do topo da página inicial (ao lado do título). */
  heroPhotoUrl: text("hero_photo_url"),
  /** Fotos da seção de horários na página inicial — até 6. */
  hoursPhoto1Url: text("hours_photo1_url"),
  hoursPhoto2Url: text("hours_photo2_url"),
  hoursPhoto3Url: text("hours_photo3_url"),
  hoursPhoto4Url: text("hours_photo4_url"),
  hoursPhoto5Url: text("hours_photo5_url"),
  hoursPhoto6Url: text("hours_photo6_url"),
  /** Intervalo de descanso entre um corte e outro, em minutos. */
  gapMin: integer("gap_min").notNull().default(10),
  /** Passo da grade de horários, em minutos. */
  slotStepMin: integer("slot_step_min").notNull().default(15),
  /** Antecedência mínima para o cliente agendar, em minutos. */
  minLeadMin: integer("min_lead_min").notNull().default(15),
  /** Até quantos dias à frente o cliente pode agendar. */
  maxAdvanceDays: integer("max_advance_days").notNull().default(60),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
});

/** Agendamentos. `date` em "YYYY-MM-DD", horas em "HH:MM" (fuso da barbearia). */
export const appointments = sqliteTable("appointments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  code: text("code").notNull().unique(),
  clientName: text("client_name").notNull(),
  clientPhone: text("client_phone").notNull(),
  staffId: integer("staff_id").notNull(),
  date: text("date").notNull(),
  startTime: text("start_time").notNull(),
  endTime: text("end_time").notNull(),
  durationMin: integer("duration_min").notNull(),
  totalCents: integer("total_cents").notNull(),
  status: text("status", { enum: ["confirmed", "done", "cancelled", "no_show"] })
    .notNull()
    .default("confirmed"),
  notes: text("notes").notNull().default(""),
  createdBy: text("created_by", { enum: ["client", "staff"] })
    .notNull()
    .default("client"),
  cancelledBy: text("cancelled_by", { enum: ["client", "staff"] }),
  cancelledAt: integer("cancelled_at", { mode: "timestamp" }),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Serviços de cada agendamento (snapshot de nome/preço/duração). */
export const appointmentServices = sqliteTable("appointment_services", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  appointmentId: integer("appointment_id").notNull(),
  serviceId: integer("service_id").notNull(),
  name: text("name").notNull(),
  priceCents: integer("price_cents").notNull(),
  durationMin: integer("duration_min").notNull(),
  /** true quando o barbeiro adicionou o serviço na hora de concluir o atendimento. */
  addedByStaff: integer("added_by_staff", { mode: "boolean" }).notNull().default(false),
});

/** Despesas do estabelecimento. */
export const expenses = sqliteTable("expenses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull().default("Outros"),
  amountCents: integer("amount_cents").notNull(),
  createdByStaffId: integer("created_by_staff_id"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Fotos da galeria (para depois postar no Instagram). */
export const galleryPhotos = sqliteTable("gallery_photos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull(),
  filename: text("filename").notNull(),
  caption: text("caption").notNull().default(""),
  sizeBytes: integer("size_bytes").notNull().default(0),
  contentType: text("content_type").notNull().default("image/jpeg"),
  posted: integer("posted", { mode: "boolean" }).notNull().default(false),
  uploadedByStaffId: integer("uploaded_by_staff_id"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});
