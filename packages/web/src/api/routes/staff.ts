import { ORPCError } from "@orpc/server";
import { and, asc, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { base } from "../__core/app";
import { auth } from "../auth";
import { db } from "../lib/db";
import * as schema from "../database/schema";
import { checkEmail, EMAIL_RE } from "../lib/email-check";
import { getSettings } from "../lib/shop";
import { sendWelcomeEmail } from "../services/email";
import { staffOnly, ownerOnly } from "../middleware/auth";
import { clientIp, hit } from "../lib/rate-limit";
import { imagePathSchema, passwordSchema, withLock } from "../lib/security";
import { timingSafeEqual } from "node:crypto";
import { isHiddenRole, isManager, visibleStaff } from "../lib/roles";

const DEFAULT_SERVICES = [
  { name: "Corte máquina e tesoura", description: "Corte completo finalizado", priceCents: 4000, durationMin: 40, sortOrder: 1 },
  { name: "Corte simples", description: "Máquina com acabamento", priceCents: 3000, durationMin: 30, sortOrder: 2 },
  { name: "Barba", description: "Toalha quente, navalha e finalização", priceCents: 2500, durationMin: 25, sortOrder: 3 },
  { name: "Corte + Barba", description: "Combo completo", priceCents: 6000, durationMin: 60, sortOrder: 4 },
  { name: "Sobrancelha", description: "Alinhamento na navalha", priceCents: 1000, durationMin: 10, sortOrder: 5 },
];

/**
 * E-mail do funcionário. Mantém as maiúsculas do jeito que foram digitadas: o
 * login em si é sempre feito com a versão minúscula (o Better Auth normaliza),
 * mas o texto exato é guardado em `staff.emailLabel` para a tela de edição
 * mostrar de volta o que o dono escreveu.
 */
const emailSchema = z
  .string()
  .trim()
  .min(5, "Informe o e-mail")
  .max(160, "E-mail muito longo")
  .refine((value) => EMAIL_RE.test(value) && !value.includes(".."), {
    message: "E-mail inválido. Use o formato nome@dominio.com",
  });

/**
 * WhatsApp do funcionário: opcional — nem todo barbeiro tem. Se vier preenchido,
 * precisa ter 10 ou 11 dígitos (DDD + número). Vazio = o cliente fala com a barbearia.
 */
const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/\D/g, ""))
  .refine((digits) => digits.length === 0 || digits.length === 10 || digits.length === 11, {
    message: "WhatsApp inválido. Use DDD + número, ex.: (11) 91234-5678 — ou deixe em branco.",
  });

/**
 * Instagram do funcionário. Aceita "@nome", "nome" ou o link completo e guarda
 * sempre só o usuário, para o site montar o link certo.
 */
const instagramSchema = z
  .string()
  .trim()
  .transform((value) => {
    if (!value) return "";
    const handle = value
      .replace(/^https?:\/\//i, "")
      .replace(/^(www\.)?instagram\.com\//i, "")
      .replace(/^@/, "")
      .split(/[/?#]/)[0]
      .trim();
    return handle;
  })
  .refine((handle) => handle === "" || /^[A-Za-z0-9._]{1,30}$/.test(handle), {
    message: "Instagram inválido. Use o @ do perfil, ex.: @barbearia",
  });

async function createStaffUser(input: { name: string; email: string; password: string }) {
  // camadas de validação: formato, domínio descartável, DNS e (se houver chave) caixa real
  const check = await checkEmail(input.email);
  if (!check.ok) throw new ORPCError("BAD_REQUEST", { message: check.reason });
  const email = check.email;
  const [existing] = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, email));
  if (existing) {
    throw new ORPCError("CONFLICT", { message: "Já existe uma conta com esse e-mail." });
  }
  const result = await auth.api
    .signUpEmail({ body: { name: input.name, email, password: input.password } })
    .catch(() => null);
  if (!result?.user?.id) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Não foi possível criar o login. Confira o e-mail e a senha.",
    });
  }
  return result.user.id;
}

type SetupInput = {
  shopName: string;
  name: string;
  email: string;
  phone: string;
  password: string;
};

/** Cria o dono. Roda dentro de um lock e confere de novo se ainda não há ninguém. */
async function runSetup(input: SetupInput) {
  const existing = await db.select({ id: schema.staff.id }).from(schema.staff).limit(1);
  if (existing.length > 0) {
    throw new ORPCError("FORBIDDEN", { message: "A barbearia já foi configurada." });
  }
  const userId = await createStaffUser(input);
  const [owner] = await db
    .insert(schema.staff)
    .values({
      userId,
      name: input.name,
      phone: input.phone,
      emailLabel: input.email,
      role: "owner",
      active: true,
    })
    .returning();

  await getSettings();
  await db
    .update(schema.settings)
    .set({ shopName: input.shopName, shopPhone: input.phone })
    .where(eq(schema.settings.id, 1));

  const services = await db.select({ id: schema.services.id }).from(schema.services).limit(1);
  if (services.length === 0) {
    await db.insert(schema.services).values(DEFAULT_SERVICES);
  }

  // a senha NÃO vai por e-mail: quem a escolheu já sabe qual é
  const welcome = await sendWelcomeEmail({
    to: input.email.trim().toLowerCase(),
    name: input.name,
    role: "owner",
  }).catch(() => ({ sent: false, reason: "Falha ao enviar o e-mail." }));

  return { ...owner, welcomeEmailSent: welcome.sent };
}

/** Encerra todas as sessões abertas de um usuário (troca de senha, cargo, desativação). */
async function revokeSessions(userId: string) {
  await db.delete(schema.session).where(eq(schema.session.userId, userId));
}

/** Equipe da barbearia: dono e barbeiros. */
export const staff = {
  /** A barbearia já tem dono cadastrado? Controla a tela de primeiro acesso. */
  needsSetup: base.handler(async () => {
    const rows = await db.select({ id: schema.staff.id }).from(schema.staff).limit(1);
    return { needsSetup: rows.length === 0 };
  }),

  /** Primeiro acesso: cria a conta do dono, os horários padrão e serviços de exemplo. */
  setupOwner: base
    .input(
      z.object({
        shopName: z.string().min(1).max(80).default("No Talento"),
        name: z.string().min(1, "Informe seu nome").max(80),
        email: emailSchema,
        phone: z.string().max(20).default(""),
        password: passwordSchema,
        /** Código de instalação (SETUP_TOKEN do servidor). */
        setupToken: z.string().max(200).default(""),
      }),
    )
    .handler(async ({ input, context }) => {
      // Sem esta trava, qualquer visitante poderia virar dono enquanto a barbearia está sem cadastro.
      if (!await hit(`setup:${clientIp(context.headers)}`, 5, 15 * 60 * 1000)) {
        throw new ORPCError("TOO_MANY_REQUESTS", { message: "Muitas tentativas. Aguarde 15 minutos." });
      }
      const expected = process.env.SETUP_TOKEN ?? "";
      if (expected) {
        const a = Buffer.from(input.setupToken);
        const b = Buffer.from(expected);
        if (a.length !== b.length || !timingSafeEqual(a, b)) {
          throw new ORPCError("FORBIDDEN", { message: "Código de instalação incorreto." });
        }
      } else {
        throw new ORPCError("FORBIDDEN", {
          message: "Primeiro acesso bloqueado: configure o código de instalação.",
        });
      }
      // uma configuração por vez (duas chamadas simultâneas criariam dois donos)
      return withLock("setup-owner", () => runSetup(input));
    }),

  /** Barbeiros ativos — usado no agendamento público. */
  barbers: base.handler(async () => {
    const rows = await db
      .select({
        id: schema.staff.id,
        name: schema.staff.name,
        bio: schema.staff.bio,
        photoUrl: schema.staff.photoUrl,
        instagram: schema.staff.instagram,
        role: schema.staff.role,
      })
      .from(schema.staff)
      .where(and(eq(schema.staff.active, true), visibleStaff))
      .orderBy(asc(schema.staff.id));
    return rows;
  }),

  /** Quem está logado (com papel). */
  me: staffOnly.handler(({ context }) => context.staff),

  /** O ADM só pode alterar a senha da própria sessão. */
  changeOwnPassword: staffOnly
    .input(z.object({
      currentPassword: z.string().min(1, "Informe a senha atual.").max(128),
      newPassword: passwordSchema,
      confirmation: z.string().max(128),
    }).strict())
    .handler(async ({ input, context }) => {
      if (!isHiddenRole(context.staff.role)) {
        throw new ORPCError("FORBIDDEN", { message: "Opção disponível apenas para o ADM." });
      }
      if (input.newPassword !== input.confirmation) {
        throw new ORPCError("BAD_REQUEST", { message: "A confirmação não coincide com a nova senha." });
      }
      if (input.currentPassword === input.newPassword) {
        throw new ORPCError("BAD_REQUEST", { message: "Escolha uma senha diferente da atual." });
      }
      const { id: userId, email } = context.user;
      if (!(await hit(`staff:password:${userId}`, 5, 15 * 60 * 1000))) {
        throw new ORPCError("TOO_MANY_REQUESTS", { message: "Muitas tentativas. Aguarde 15 minutos e tente de novo." });
      }
      const { password } = await auth.$context;
      const [credential] = await db.select({ id: schema.account.id, hash: schema.account.password })
        .from(schema.account)
        .where(and(eq(schema.account.userId, userId), eq(schema.account.providerId, "credential")))
        .limit(1);
      if (!credential?.hash || !(await password.verify({ hash: credential.hash, password: input.currentPassword }))) {
        throw new ORPCError("BAD_REQUEST", { message: "Senha atual incorreta." });
      }
      const oldHash = credential.hash;
      const newHash = await password.hash(input.newPassword);

      // Usa a mesma trava por e-mail do login para não criar uma sessão com a senha antiga
      // em paralelo. Senha e sessões mudam juntas, ou nenhuma delas muda.
      await withLock(`login:email:${email.toLowerCase()}`, () => db.transaction(async (tx) => {
        const [activeSession] = await tx.select({ id: schema.session.id })
          .from(schema.session)
          .innerJoin(schema.staff, eq(schema.staff.userId, schema.session.userId))
          .where(and(
            eq(schema.session.id, context.sessionId),
            eq(schema.session.userId, userId),
            gt(schema.session.expiresAt, new Date()),
            eq(schema.staff.role, "admin"),
            eq(schema.staff.active, true),
          ));
        if (!activeSession) {
          throw new ORPCError("UNAUTHORIZED", { message: "Sua sessão expirou. Entre novamente." });
        }
        const [changed] = await tx.update(schema.account).set({ password: newHash })
          .where(and(eq(schema.account.id, credential.id), eq(schema.account.password, oldHash)))
          .returning({ id: schema.account.id });
        if (!changed) {
          throw new ORPCError("CONFLICT", { message: "A senha mudou desde o início da operação. Entre novamente." });
        }
        await tx.delete(schema.session).where(eq(schema.session.userId, userId));
      }));
      return { ok: true };
    }),

  list: staffOnly.handler(async ({ context }) => {
    const isOwner = isManager(context.staff.role);
    const rows = await db
      .select({
        id: schema.staff.id,
        userId: schema.staff.userId,
        name: schema.staff.name,
        phone: schema.staff.phone,
        role: schema.staff.role,
        bio: schema.staff.bio,
        instagram: schema.staff.instagram,
        photoUrl: schema.staff.photoUrl,
        commissionPct: schema.staff.commissionPct,
        active: schema.staff.active,
        email: schema.user.email,
        emailLabel: schema.staff.emailLabel,
      })
      .from(schema.staff)
      .leftJoin(schema.user, eq(schema.user.id, schema.staff.userId))
      .where(visibleStaff)
      .orderBy(asc(schema.staff.id));
    // barbeiro não vê e-mail, comissão nem ids internos dos colegas
    return rows.map((row) =>
      isOwner || row.id === context.staff.id
        ? { ...row, email: row.emailLabel || row.email }
        : { ...row, email: "", emailLabel: "", userId: "", commissionPct: 0 },
    );
  }),

  create: ownerOnly
    .input(
      z.object({
        name: z.string().min(1, "Informe o nome").max(80),
        email: emailSchema,
        password: passwordSchema,
        phone: phoneSchema,
        bio: z.string().max(300, "Descrição muito longa (máx. 300 letras).").default(""),
        instagram: instagramSchema.default(""),
        role: z.enum(["owner", "barber"]).default("barber"),
        photoUrl: imagePathSchema.nullable().default(null),
        commissionPct: z.number().int().min(0).max(100).default(0),
      }),
    )
    .handler(async ({ input }) => {
      const userId = await createStaffUser(input);
      const [created] = await db
        .insert(schema.staff)
        .values({
          userId,
          name: input.name,
          phone: input.phone,
          bio: input.bio,
          instagram: input.instagram,
          emailLabel: input.email,
          role: input.role,
          photoUrl: input.photoUrl,
          commissionPct: input.commissionPct,
          active: true,
        })
        .returning();

      // boas-vindas com os dados de acesso (só sai se o e-mail estiver configurado)
      const welcome = await sendWelcomeEmail({
        to: input.email,
        name: input.name,
        role: input.role,
      }).catch(() => ({ sent: false, reason: "Falha ao enviar o e-mail." }));

      return { ...created, welcomeEmailSent: welcome.sent };
    }),

  update: ownerOnly
    .input(
      z.object({
        id: z.number().int(),
        name: z.string().min(1).max(80).optional(),
        phone: phoneSchema.optional(),
        bio: z.string().max(300, "Descrição muito longa (máx. 300 letras).").optional(),
        instagram: instagramSchema.optional(),
        role: z.enum(["owner", "barber"]).optional(),
        active: z.boolean().optional(),
        photoUrl: imagePathSchema.nullable().optional(),
        commissionPct: z.number().int().min(0).max(100).optional(),
        /** Troca o e-mail de acesso (vazio = mantém o atual). */
        email: emailSchema.optional(),
        /** Troca a senha de acesso (vazio = mantém a atual). */
        password: passwordSchema.optional(),
      }),
    )
    .handler(async ({ input, context }) => {
      const { id, email, password, ...rest } = input;
      // o texto exato digitado fica no staff; o login usa a versão minúscula
      const extra: { emailLabel?: string } = email ? { emailLabel: email } : {};
      if (id === context.staff.id && rest.active === false) {
        throw new ORPCError("BAD_REQUEST", { message: "Você não pode desativar a si mesmo." });
      }
      if (id === context.staff.id && rest.role && rest.role !== "owner") {
        // sem isto o próprio dono podia se rebaixar e deixar a barbearia sem administrador
        throw new ORPCError("BAD_REQUEST", { message: "Você não pode tirar o seu próprio cargo de proprietário." });
      }
      const [member] = await db.select().from(schema.staff).where(eq(schema.staff.id, id));
      if (!member || isHiddenRole(member.role)) throw new ORPCError("NOT_FOUND", { message: "Funcionário não encontrado." });

      const emailChanged = Boolean(email && email !== member.emailLabel);
      if (email && emailChanged) {
        const check = await checkEmail(email);
        if (!check.ok) throw new ORPCError("BAD_REQUEST", { message: check.reason });
        const [taken] = await db
          .select({ id: schema.user.id })
          .from(schema.user)
          .where(eq(schema.user.email, check.email));
        if (taken && taken.id !== member.userId) {
          throw new ORPCError("CONFLICT", { message: "Já existe uma conta com esse e-mail." });
        }
        await db
          .update(schema.user)
          .set({ email: check.email })
          .where(eq(schema.user.id, member.userId));
        // o login por e-mail e senha guarda o e-mail também no accountId
        await db
          .update(schema.account)
          .set({ accountId: check.email })
          .where(
            and(
              eq(schema.account.userId, member.userId),
              eq(schema.account.providerId, "credential"),
            ),
          );
      }

      if (password) {
        const ctx = await auth.$context;
        const hashed = await ctx.password.hash(password);
        const updatedRows = await db
          .update(schema.account)
          .set({ password: hashed })
          .where(
            and(
              eq(schema.account.userId, member.userId),
              eq(schema.account.providerId, "credential"),
            ),
          )
          .returning({ id: schema.account.id });
        if (updatedRows.length === 0) {
          throw new ORPCError("BAD_REQUEST", {
            message: "Esta conta não usa senha — não foi possível trocá-la.",
          });
        }
      }

      // O formulário envia o cargo em toda edição. Só mudanças reais de acesso
      // revogam sessões; foto/nome/bio/comissão e cargo inalterado não fazem logout.
      const roleChanged = rest.role !== undefined && rest.role !== member.role;
      const accessDisabled = rest.active === false && member.active;
      if (emailChanged || password || roleChanged || accessDisabled) {
        await revokeSessions(member.userId);
      }

      const fields = {
        ...Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)),
        ...extra,
      };
      if (Object.keys(fields).length === 0) return member;
      const [updated] = await db
        .update(schema.staff)
        .set(fields)
        .where(eq(schema.staff.id, id))
        .returning();
      return updated ?? member;
    }),

  /** Remove o funcionário (o histórico de agendamentos é mantido). */
  remove: ownerOnly.input(z.object({ id: z.number().int() })).handler(async ({ input, context }) => {
    if (input.id === context.staff.id) {
      throw new ORPCError("BAD_REQUEST", { message: "Você não pode remover a si mesmo." });
    }
    const [member] = await db.select().from(schema.staff).where(eq(schema.staff.id, input.id));
    if (!member || isHiddenRole(member.role)) throw new ORPCError("NOT_FOUND", { message: "Funcionário não encontrado." });
    await db.delete(schema.businessHours).where(eq(schema.businessHours.staffId, input.id));
    await db.delete(schema.staff).where(eq(schema.staff.id, input.id));
    await db.delete(schema.session).where(eq(schema.session.userId, member.userId));
    await db.delete(schema.account).where(eq(schema.account.userId, member.userId));
    await db.delete(schema.user).where(eq(schema.user.id, member.userId));
    return { ok: true };
  }),
};
