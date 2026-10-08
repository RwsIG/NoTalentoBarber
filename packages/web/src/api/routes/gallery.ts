import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ORPCError } from "@orpc/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../lib/db";
import * as schema from "../database/schema";
import { S3_BUCKET, s3 } from "../lib/s3";
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  VIDEO_TYPES,
  randomId,
} from "../lib/security";
import { staffOnly } from "../middleware/auth";

/** Chave válida da galeria: só a nossa pasta, nome gerado pelo servidor. */
const GALLERY_KEY = /^galeria\/\d{10,}-[0-9a-f]{24}\.(jpg|png|webp|gif|avif|mp4|mov|webm)$/;

/** Galeria de fotos da barbearia (para depois postar no Instagram). */
export const gallery = {
  /** URL pré-assinada para o upload direto do celular/computador. */
  presign: staffOnly
    .input(
      z.object({
        filename: z.string().min(1).max(200),
        contentType: z.string().min(1).max(100),
        sizeBytes: z.number().int().min(1).max(MAX_VIDEO_BYTES),
      }),
    )
    .handler(async ({ input }) => {
      const type = input.contentType.toLowerCase();
      const imageExt = IMAGE_TYPES[type];
      const videoExt = VIDEO_TYPES[type];
      const ext = imageExt ?? videoExt;
      if (!ext) {
        throw new ORPCError("BAD_REQUEST", { message: "Envie apenas fotos (JPG, PNG, WebP) ou vídeos (MP4, MOV, WebM)." });
      }
      if (imageExt && input.sizeBytes > MAX_IMAGE_BYTES) {
        throw new ORPCError("BAD_REQUEST", { message: "A foto precisa ter no máximo 8 MB." });
      }
      const key = `galeria/${Date.now()}-${randomId()}.${ext}`;
      const url = await getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: S3_BUCKET,
          Key: key,
          ContentType: input.contentType,
          ContentLength: input.sizeBytes,
        }),
        { expiresIn: 600, signableHeaders: new Set(["content-type", "content-length"]) },
      );
      return { url, key };
    }),

  /** Registra a foto depois do upload. */
  add: staffOnly
    .input(
      z.object({
        key: z.string().regex(GALLERY_KEY, "Arquivo inválido."),
        filename: z.string().min(1).max(200),
        contentType: z.string().max(100).default("image/jpeg"),
        sizeBytes: z.number().int().min(0).max(MAX_VIDEO_BYTES).default(0),
        caption: z.string().max(2200, "Legenda muito longa.").default(""),
      }),
    )
    .handler(async ({ input, context }) => {
      const metadata = await s3.send(new HeadObjectCommand({ Bucket: S3_BUCKET, Key: input.key }))
        .catch(() => null);
      const type = metadata?.ContentType?.toLowerCase() ?? "";
      const ext = IMAGE_TYPES[type] ?? VIDEO_TYPES[type];
      const size = metadata?.ContentLength ?? 0;
      const maxSize = IMAGE_TYPES[type] ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
      if (!metadata || !ext || !input.key.endsWith(`.${ext}`) || size < 1 || size > maxSize) {
        throw new ORPCError("BAD_REQUEST", { message: "Upload ausente ou inválido. Envie o arquivo novamente." });
      }
      const [created] = await db
        .insert(schema.galleryPhotos)
        .values({ ...input, contentType: type, sizeBytes: size, uploadedByStaffId: context.staff.id })
        .returning();
      return created;
    }),

  list: staffOnly.handler(async () => {
    const rows = await db
      .select()
      .from(schema.galleryPhotos)
      .orderBy(desc(schema.galleryPhotos.createdAt), desc(schema.galleryPhotos.id));
    return Promise.all(
      rows.map(async (row) => ({
        ...row,
        url: await getSignedUrl(s3, new GetObjectCommand({ Bucket: S3_BUCKET, Key: row.key }), {
          expiresIn: 60 * 60 * 6,
        }),
      })),
    );
  }),

  update: staffOnly
    .input(
      z.object({
        id: z.number().int(),
        caption: z.string().max(2200, "Legenda muito longa.").optional(),
        posted: z.boolean().optional(),
      }),
    )
    .handler(async ({ input }) => {
      const { id, ...rest } = input;
      const [updated] = await db
        .update(schema.galleryPhotos)
        .set(rest)
        .where(eq(schema.galleryPhotos.id, id))
        .returning();
      if (!updated) throw new ORPCError("NOT_FOUND", { message: "Foto não encontrada." });
      return updated;
    }),

  remove: staffOnly.input(z.object({ id: z.number().int() })).handler(async ({ input }) => {
    const [photo] = await db
      .select()
      .from(schema.galleryPhotos)
      .where(eq(schema.galleryPhotos.id, input.id));
    if (!photo) throw new ORPCError("NOT_FOUND", { message: "Foto não encontrada." });
    // só apaga do storage chaves da própria galeria
    if (GALLERY_KEY.test(photo.key)) {
      await s3.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: photo.key })).catch(() => null);
    }
    await db.delete(schema.galleryPhotos).where(eq(schema.galleryPhotos.id, input.id));
    return { ok: true };
  }),
};
