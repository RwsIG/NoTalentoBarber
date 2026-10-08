import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { S3_BUCKET, s3 } from "../lib/s3";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, randomId } from "../lib/security";
import { ownerOnly } from "../middleware/auth";

/**
 * Uploads de imagens exibidas publicamente (foto da equipe e logo).
 * O arquivo vai direto do navegador para o storage com uma URL assinada;
 * depois é servido pela rota pública /api/media/<key>.
 *
 * Segurança: só JPG/PNG/WebP/GIF/AVIF (SVG pode carregar script), tamanho assinado
 * junto com a URL (o storage recusa arquivo maior), nome do arquivo imprevisível
 * e extensão decidida pelo servidor.
 */
export const uploads = {
  presign: ownerOnly
    .input(
      z.object({
        filename: z.string().min(1).max(200),
        contentType: z.string().min(1).max(100),
        sizeBytes: z.number().int().min(1).max(MAX_IMAGE_BYTES),
        folder: z.enum(["equipe", "logo", "site"]),
      }),
    )
    .handler(async ({ input }) => {
      const ext = IMAGE_TYPES[input.contentType.toLowerCase()];
      if (!ext) {
        throw new ORPCError("BAD_REQUEST", { message: "Envie uma imagem JPG, PNG, WebP, GIF ou AVIF." });
      }
      const key = `${input.folder}/${Date.now()}-${randomId()}.${ext}`;
      const url = await getSignedUrl(
        s3,
        new PutObjectCommand({
          Bucket: S3_BUCKET,
          Key: key,
          ContentType: input.contentType,
          ContentLength: input.sizeBytes,
        }),
        { expiresIn: 300, signableHeaders: new Set(["content-type", "content-length"]) },
      );
      return { url, key, publicUrl: `/api/media/${key}` };
    }),
};
