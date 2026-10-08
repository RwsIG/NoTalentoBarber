import { useMutation } from "@tanstack/react-query";
import { client } from "../lib/api";

/**
 * Envia uma imagem direto para o storage (URL pré-assinada) e devolve o
 * caminho público (/api/media/...) para salvar no banco.
 */
export function useUploadImage() {
  return useMutation({
    mutationFn: async (input: { file: File; folder: "equipe" | "logo" | "site" }) => {
      const contentType = input.file.type || "image/jpeg";
      if (!["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"].includes(contentType)) {
        throw new Error("Escolha uma imagem JPG, PNG, WebP, GIF ou AVIF.");
      }
      if (input.file.size > 8 * 1024 * 1024) {
        throw new Error("A imagem precisa ter no máximo 8 MB.");
      }
      const { url, publicUrl } = await client.uploads.presign({
        filename: input.file.name,
        contentType,
        sizeBytes: input.file.size,
        folder: input.folder,
      });
      const response = await fetch(url, {
        method: "PUT",
        body: input.file,
        headers: { "Content-Type": contentType },
      });
      if (!response.ok) throw new Error("Não conseguimos enviar a imagem. Tente de novo.");
      return publicUrl;
    },
  });
}
